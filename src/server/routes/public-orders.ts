import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { eq, and, ne } from "drizzle-orm";
import { db } from "../../db";
import { students, studentBookOrders, bookPackages, schools } from "../../db/schema";
import { matchAnyLower } from "../lib/partitioned-search";
import { listPackagesWithBom, PACKAGE_LIST_LIMIT } from "../services/package-stock";
import {
  getCurrentSatuanStatus,
  getSatuanCatalogIfOpen,
  getSatuanStatus,
  submitPublicOrder,
  MIN_ORDER_BOOK_QTY,
  MAX_ORDER_BOOK_QTY,
} from "../services/order-intake";
import { MetaWhatsAppSender, type SendWhatsAppResult } from "../services/whatsapp";
import { needsWprForStudent } from "../services/pricing";
import { registerPublicStudent } from "../services/student-lifecycle";
import { confirmBookPayment, lookupBookByToken } from "../services/order-invoice";
import { BOOK_RETURN_MIN_QUERY } from "../../lib/book-return";
import { WPR_BOOK_ID, WPR_TITLE, wprFeeForEligibility } from "../../lib/wpr";
import { effectiveSellPrice, resolvePublicBookTitle } from "../../lib/book-pricing";
import { formatRupiah } from "../../lib/transfer-pricing";
import { idSchema, base64UploadSchema } from "../lib/validators";
import { getWarehouseReturnAddress } from "../services/return-address";
import { handleOrderReplacement } from "../services/order-reallocation";
import { findPendingOrdersForStudent } from "../services/order-supersede";
import {
  searchVerifiedStudents,
  toBookSearchView,
  toConfirmOrderView,
} from "../services/public-order";
import { updateStudentCurriculum } from "../services/student-curriculum-override";
import { resolveRequestActor } from "../services/access-scope";
import { CURRICULUM_TYPES, STREAMS } from "../../db/schema";
import { publicOrderReturnsRouter } from "./public-order-returns";
export const publicOrdersRouter = new Hono();
publicOrdersRouter.route("/", publicOrderReturnsRouter);

// Pengecekan pesanan gantung murid sebelum submit portal (ADR-0021)
publicOrdersRouter.get("/check-pending/:studentId", async (c) => {
  const studentId = c.req.param("studentId");
  if (!studentId) {
    return c.json({ success: false, message: "ID murid wajib diisi" }, 400);
  }
  const pending = await findPendingOrdersForStudent(db, studentId);
  return c.json({ success: true, data: pending });
});

// Schema for student search
const searchStudentSchema = z.object({
  query: z.string().min(2, "Minimal 2 karakter untuk pencarian"),
  schoolId: z.string().min(1, "Pilih sekolah terlebih dahulu"),
});

// Schema for new student registration (when student not found)
const createNewStudentSchema = z.object({
  schoolId: z.string().min(1, "Sekolah wajib dipilih"),
  name: z.string().min(1, "Nama murid wajib diisi"),
  gender: z.enum(["male", "female"], { errorMap: () => ({ message: "Jenis kelamin wajib dipilih" }) }),
  gradeLevel: z.string().min(1, "Kelas wajib dipilih"),
  stream: z.enum(STREAMS).optional().nullable(),
  curriculumType: z.enum(CURRICULUM_TYPES).default("INTER"),
  academicYear: z.string().min(1, "Tahun ajaran wajib diisi"),
  parentName: z.string().min(1, "Nama orang tua wajib diisi"),
  parentEmail: z.string().email("Format email orang tua tidak valid"),
  parentPhone: z.string().min(6, "Nomor telepon/WA wajib diisi"),
});

// Schema for book order submission
const looseOrderItemSchema = z.object({
  bookId: z.string().min(1, "Judul buku wajib dipilih"),
  quantity: z
    .number()
    .int()
    .min(MIN_ORDER_BOOK_QTY, `Jumlah minimal ${MIN_ORDER_BOOK_QTY} per judul buku`)
    .max(MAX_ORDER_BOOK_QTY, `Jumlah maksimal ${MAX_ORDER_BOOK_QTY} per judul buku`),
});

const submitOrderSchema = z
  .object({
    studentId: z.string().min(1, "Student ID wajib diisi"),
    packageId: idSchema.optional(),
    looseItems: z.array(looseOrderItemSchema).default([]),
    homeAddress: z.string().optional(),
    orderType: z.enum(["regular", "scholarship"]).default("regular"),
    scholarshipProofBase64: base64UploadSchema, // For scholarship 100% discount
    financeProofBase64: base64UploadSchema, // Surat Keterangan Finance
    parentPhoneManual: z.string().min(6, "Nomor WhatsApp pembayar wajib diisi minimal 6 karakter").optional(),
    replacePendingOrderId: idSchema.optional(),
    // Optional payment info submitted immediately
    payment: z
      .object({
        transferAmount: z.number().int().min(0),
        allocationAmount: z.number().int().min(0).optional(),
        /** @deprecated alias backward-compatible untuk allocationAmount (Rule 21) */
        bookAllocationAmount: z.number().int().min(0).optional(),
        bankName: z.string().optional(),
        referenceNumber: z.string().optional(),
        transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal transfer YYYY-MM-DD"),
        paymentProofBase64: base64UploadSchema,
      })
      .transform((p) => ({
        ...p,
        allocationAmount: p.allocationAmount ?? p.bookAllocationAmount ?? 0,
        bookAllocationAmount: p.allocationAmount ?? p.bookAllocationAmount ?? 0,
      }))
      .optional(),
    notes: z.string().optional(),
  })
  .refine((v) => !!v.packageId || v.looseItems.length > 0, {
    message: "Pilih paket atau minimal satu judul buku satuan",
  });

// 0. Alamat retur Gudang Pusat (public, tanpa login)
publicOrdersRouter.get("/return-address", async (c) => {
  const address = await getWarehouseReturnAddress(db);
  return c.json({ success: true, data: address });
});

// 0. Status order satuan (public, tanpa login) + katalog satuan saat terbuka
publicOrdersRouter.get("/satuan-status", async (c) => {
  const academicYear = c.req.query("academicYear")?.trim();
  const status = academicYear
    ? await getSatuanStatus(db, academicYear)
    : await getCurrentSatuanStatus(db);
  return c.json({ success: true, data: status });
});

publicOrdersRouter.get("/satuan-catalog", async (c) => {
  const academicYear = c.req.query("academicYear")?.trim();
  const schoolId = c.req.query("schoolId")?.trim();
  const gradeLevel = c.req.query("gradeLevel")?.trim();
  const catalog = await getSatuanCatalogIfOpen(db, {
    academicYear: academicYear || undefined,
    schoolId: schoolId || undefined,
    gradeLevel: gradeLevel || undefined,
  });
  return c.json({ success: true, data: catalog });
});

// 0b. Katalog publik paket + sekolah (tanpa login): harga + BOM wajib terlihat.
// Anti window-shopping: judul memakai alias samaran (fallback generik, bukan
// judul real), tanpa ISBN/penulis/penerbit/cover agar tak bisa dicari di
// online shop. Endpoint staf /api/packages tetap terkunci.
publicOrdersRouter.get("/packages", async (c) => {
  const pkgs = await listPackagesWithBom(db, PACKAGE_LIST_LIMIT);
  return c.json({
    success: true,
    data: pkgs.map((p) => ({
      ...p,
      items: p.items.map((it) => ({
        id: it.id,
        bookId: it.bookId,
        title: it.bookId === WPR_BOOK_ID ? WPR_TITLE : resolvePublicBookTitle(it),
        quantity: it.quantity,
        unitPrice: effectiveSellPrice(it),
      })),
    })),
  });
});

// 0c. Pilihan judul untuk retur publik: alias samaran saja, tanpa ISBN.
publicOrdersRouter.get("/book-choices", async (c) => {
  const pkgs = await listPackagesWithBom(db, PACKAGE_LIST_LIMIT);
  const seen = new Map<string, string>();
  for (const p of pkgs) {
    for (const it of p.items) {
      if (!seen.has(it.bookId)) {
        seen.set(it.bookId, it.bookId === WPR_BOOK_ID ? WPR_TITLE : resolvePublicBookTitle(it));
      }
    }
  }
  return c.json({
    success: true,
    data: [...seen].map(([bookId, title]) => ({ bookId, title })),
  });
});

publicOrdersRouter.get("/schools", async (c) => {
  const rows = await db
    .select({ id: schools.id, name: schools.name, code: schools.code })
    .from(schools)
    .where(ne(schools.type, "warehouse"));
  return c.json({ success: true, data: rows });
});

// 0d. Kelayakan WPR satuan: hijau bila murid sudah punya order paket (reguler/beasiswa).
publicOrdersRouter.get("/wpr-eligibility", async (c) => {
  const studentId = c.req.query("studentId")?.trim();
  if (!studentId) return c.json({ success: false, message: "studentId wajib diisi" }, 400);
  const [student] = await db.select({ id: students.id }).from(students).where(eq(students.id, studentId));
  if (!student) return c.json({ success: false, message: "Murid tidak ditemukan" }, 404);
  const needsWpr = await needsWprForStudent(db, studentId);
  return c.json({ success: true, data: { needsWpr, wprPrice: wprFeeForEligibility(needsWpr) } });
});

// 1. Search student by partial NIS or Name (Auto-detection of promotion)
publicOrdersRouter.get("/search-students", zValidator("query", searchStudentSchema), async (c) => {
  const { query, schoolId } = c.req.valid("query");
  const foundStudents = await searchVerifiedStudents(db, query, schoolId);

  // Kelayakan order diiklankan server dari seam validasi yang sama dengan
  // submit (satu sumber aturan): hook portal me-render verbatim, bukan
  // menebak status mana yang boleh memesan.
  const results = foundStudents.map(toBookSearchView);

  return c.json({ success: true, data: results });
});

const updateCurriculumSchema = z.object({
  nis: z.string().min(1, "NIS wajib diisi"),
  parentName: z.string().min(2, "Nama orang tua wajib diisi minimal 2 karakter"),
  parentPhone: z.string().min(6, "Nomor telepon/WA wajib diisi minimal 6 karakter"),
  curriculumType: z.enum(CURRICULUM_TYPES),
  stream: z.enum(STREAMS).optional().nullable(),
  schoolApprovalProofBase64: base64UploadSchema,
});

// 1b. Update student curriculum & stream independently by parent / staff (Issue #338 & #385)
publicOrdersRouter.patch(
  "/students/:id/curriculum",
  zValidator("param", z.object({ id: idSchema })),
  zValidator("json", updateCurriculumSchema),
  async (c) => {
    const { id: studentId } = c.req.valid("param");
    const body = c.req.valid("json");
    const actor = await resolveRequestActor(c);
    const result = await updateStudentCurriculum(db, studentId, { ...body, actor });
    if (!result.ok) {
      return c.json({ success: false, message: result.message }, result.status);
    }
    return c.json({
      success: true,
      message: "Program berhasil diperbarui",
      data: result.data,
      replacementResult: result.replacementResult,
    });
  }
);

// 2. Register New Student via Public Form (Status: new_pending)
publicOrdersRouter.post("/register-student", zValidator("json", createNewStudentSchema), async (c) => {
  const body = c.req.valid("json");
  try {
    const result = await registerPublicStudent(db, body);
    if (!result.ok) return c.json({ success: false, message: result.message }, result.status);
    return c.json({ success: true, message: "Pendaftaran siswa baru berhasil disimpan", data: result.data }, 201);
  } catch {
    return c.json({ success: false, message: "Pendaftaran siswa gagal disimpan" }, 500);
  }
});

// 3. Submit Order (Regular or Scholarship 100%)
publicOrdersRouter.post("/submit", zValidator("json", submitOrderSchema), async (c) => {
  const body = c.req.valid("json");
  const result = await submitPublicOrder(body, { database: db });

  if (!result.ok) {
    return c.json({ success: false, message: result.message }, result.status);
  }

  // Jika opsi penggantian pesanan lama dipilih (ADR-0021)
  if (body.replacePendingOrderId) {
    const rep = await handleOrderReplacement(db, {
      kind: "buku",
      oldOrderId: body.replacePendingOrderId,
      newOrderId: result.data.order.id,
    });
    if (!rep.ok) {
      return c.json({ success: false, message: rep.message ?? "Gagal mengganti pesanan lama" }, rep.status ?? 400);
    }
  }

  // Notifikasi WhatsApp ke orang tua: ditunggu hasilnya dan dilaporkan ke
  // pemanggil (bukan fire-and-forget). Kegagalan notifikasi TIDAK menggagalkan
  // pesanan yang sudah terbentuk — hanya tercatat di respons.
  const [st] = await db.select().from(students).where(eq(students.id, body.studentId));
  let notification: SendWhatsAppResult | null = null;
  const recipientPhone = body.parentPhoneManual?.trim() || st?.parentPhone;
  if (recipientPhone) {
    const paymentLabel =
      result.data.paymentStatus === "paid"
        ? "Lunas"
        : result.data.paymentStatus === "partial"
          ? `Cicilan (${formatRupiah(result.data.paidAmount)} terbayar)`
          : result.data.paymentStatus === "scholarship_approved"
            ? "Beasiswa (Disetujui)"
            : "Belum Bayar / Menunggu Verifikasi";
    const waText = `Halo Bapak/Ibu ${st?.parentName || "Wali Murid"},\n\nKonfirmasi Pembayaran Buku untuk ananda ${st?.name || "Siswa"} telah berhasil diterima!\n\nNo. Order / Bukti Pengambilan: *${result.data.order.orderNumber}*\nTotal Tagihan: ${formatRupiah(result.data.totalAmount)}\nStatus Pembayaran: ${paymentLabel}\n\n*PENTING:* Wajib menunjukkan Bukti Pengambilan dan No. Order ini kepada petugas Admin Cabang untuk serah terima paket buku fisik.\n\nTerima kasih,\nAl Wildan Logistics`;
    try {
      notification = await new MetaWhatsAppSender(db).send({ to: recipientPhone, text: waText });
    } catch (e: unknown) {
      notification = { success: false, error: e instanceof Error ? e.message : "Gagal mengirim notifikasi WhatsApp" };
    }
  }

  return c.json({
    success: true,
    message: "Konfirmasi pembayaran buku berhasil diterima! Simpan No. Order sebagai Bukti Pengambilan.",
    data: { ...result.data, notification },
  }, 201);
});

// 6. Konfirmasi pembayaran via link invoice (lunas/bertahap, termin bebas)
publicOrdersRouter.get("/confirm/:token", async (c) => {
  const found = await lookupBookByToken(db, c.req.param("token"));
  if (!found) return c.json({ success: false, message: "Link konfirmasi tidak valid." }, 404);
  return c.json({
    success: true,
    data: toConfirmOrderView(found),
  });
});

const confirmPaymentSchema = z.object({
  transferAmount: z.number().int().min(1, "Nominal transfer minimal Rp 1"),
  allocationAmount: z.number().int().min(1, "Nominal alokasi minimal Rp 1"),
  bankName: z.string().optional(),
  referenceNumber: z.string().optional(),
  transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal transfer YYYY-MM-DD"),
  paymentProofBase64: base64UploadSchema,
});

publicOrdersRouter.post("/confirm/:token", zValidator("json", confirmPaymentSchema), async (c) => {
  const result = await confirmBookPayment(db, c.req.param("token"), c.req.valid("json"));
  if (!result.ok) return c.json({ success: false, message: result.message }, result.status);
  return c.json({ success: true, message: "Konfirmasi pembayaran tercatat.", data: result.data }, 201);
});

// 4. Public Lookup Order for Defect Return (by Order Number or Student NIS)
// Pencarian partisi (ADR-0002): wajib didahului school_id terindeks + LIMIT,
// cerminan search-students. Pencarian global tanpa sekolah dilarang (Pindai Penuh).
// Ubah bentuk WHERE di bawah? Sinkronkan juga query "lookup-order partitioned join"
// di scripts/explain-plan.ts agar gate check:plans tetap mengunci buktinya.
publicOrdersRouter.get("/lookup-order", async (c) => {
  const query = c.req.query("query")?.trim();
  if (!query || query.length < BOOK_RETURN_MIN_QUERY) {
    return c.json(
      { success: false, message: `Masukkan minimal ${BOOK_RETURN_MIN_QUERY} karakter No. Pesanan atau NIS` },
      400,
    );
  }
  const lookupSchoolId = c.req.query("schoolId")?.trim();
  if (!lookupSchoolId) {
    return c.json({ success: false, message: "Pilih sekolah terlebih dahulu untuk mencari pesanan" }, 400);
  }

  // Find order by orderNumber or student NIS within the school partition
  // Pencarian substring terpartisi lewat helper kanonik (kolom `lower()` +
  // pola lowercase). Perilaku tidak berubah: `LIKE` SQLite sudah
  // ASCII-case-insensitive, jadi `lower()` di sini adalah sabuk-pengaman yang
  // membuat keenam situs pencarian berbentuk sama — bukan perbaikan bug.
  const lookupMatch = matchAnyLower([studentBookOrders.orderNumber, students.nis, students.name], query);
  const matchedOrders = await db
    .select({
      id: studentBookOrders.id,
      orderNumber: studentBookOrders.orderNumber,
      studentId: studentBookOrders.studentId,
      studentName: students.name,
      nis: students.nis,
      schoolId: studentBookOrders.schoolId,
      schoolName: schools.name,
      packageId: studentBookOrders.packageId,
      packageName: bookPackages.name,
      fulfillmentStatus: studentBookOrders.fulfillmentStatus,
      paymentStatus: studentBookOrders.paymentStatus,
      handoverDate: studentBookOrders.handoverDate,
      handoverDeliveryNumber: studentBookOrders.handoverDeliveryNumber,
      handoverRecipient: studentBookOrders.handoverRecipient,
      supersededByOrderId: studentBookOrders.supersededByOrderId,
    })
    .from(studentBookOrders)
    .innerJoin(students, eq(studentBookOrders.studentId, students.id))
    .innerJoin(schools, eq(studentBookOrders.schoolId, schools.id))
    .leftJoin(bookPackages, eq(studentBookOrders.packageId, bookPackages.id))
    .where(and(eq(studentBookOrders.schoolId, lookupSchoolId), lookupMatch))
    .limit(10);

  if (matchedOrders.length === 0) {
    return c.json({ success: false, message: "Pesanan buku tidak ditemukan dengan kata kunci tersebut" }, 404);
  }

  return c.json({ success: true, data: matchedOrders });
});


