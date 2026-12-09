import { Hono } from "hono";
import { bookBulkRouter } from "./books-bulk";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  bookItems,
  bookPackageItems,
  bookPackages,
  bookStocks,
  books,
  bookSuppliers,
  purchaseOrderItems,
  purchaseOrders,
  CURRICULUM_TYPES,
} from "../../db/schema";
import { idSchema } from "../lib/validators";
import { defaultStorage } from "../../services/storage";
import {
  effectiveBuyPrice,
  effectiveSellPrice,
} from "../../lib/book-pricing";
import { resolveBookIsbn } from "../../lib/isbn";
import { recalcPackagesUsingBook } from "../services/pricing";
import {
  getPackagesForBook,
  getPackagesForBooksMap,
  replaceBookPackages,
} from "../services/book-packages";
import {
  accessErrorResponse,
  requireAuthenticatedActor,
  resolveLogisticsActor,
  resolveRequestActor,
} from "../services/access-scope";
import {
  replaceBookSuppliers,
  withSuppliers,
} from "../services/book-suppliers";
import { selectInChunks } from "../lib/d1-write";

export const booksRouter = new Hono();
booksRouter.route("/", bookBulkRouter);

const createBookSchema = z.object({
  isbn: z.string().trim().optional(),
  title: z.string().min(1, "Title is required"),
  publicTitle: z.string().optional(),
  gradeLevel: z.string().optional().nullable(),
  curriculumType: z.enum(CURRICULUM_TYPES).optional().nullable(),
  semester: z.string().optional().nullable(),
  supplierIds: z.array(idSchema).default([]),
  packageIds: z.array(idSchema).default([]),
  author: z.string().min(1, "Author is required"),
  publisher: z.string().min(1, "Publisher is required"),
  publishYear: z.number().int().optional(),
  category: z.string().optional(),
  description: z.string().optional(),
  coverUrl: z.string().optional(),
  price: z.number().int().min(0, "Price must be >= 0").default(0),
  buyPrice: z.number().int().min(0, "Buy price must be >= 0").optional(),
  sellPrice: z.number().int().min(0, "Sell price must be >= 0").optional(),
});

const updateBookSchema = z.object({
  title: z.string().min(1).optional(),
  publicTitle: z.string().nullable().optional(),
  gradeLevel: z.string().nullable().optional(),
  curriculumType: z.enum(CURRICULUM_TYPES).nullable().optional(),
  semester: z.string().nullable().optional(),
  supplierIds: z.array(idSchema).optional(),
  packageIds: z.array(idSchema).optional(),
  author: z.string().min(1).optional(),
  publisher: z.string().min(1).optional(),
  publishYear: z.number().int().optional(),
  category: z.string().optional(),
  description: z.string().optional(),
  coverUrl: z.string().optional(),
  price: z.number().int().min(0, "Price must be >= 0").optional(),
  buyPrice: z.number().int().min(0, "Buy price must be >= 0").optional(),
  sellPrice: z.number().int().min(0, "Sell price must be >= 0").optional(),
});

/** Sajikan harga beli/jual efektif (fallback ke harga lama) agar daftar/detail selalu terisi. */
function withEffectivePrices<T extends { price: number; buyPrice: number; sellPrice: number }>(book: T) {
  return { ...book, buyPrice: effectiveBuyPrice(book), sellPrice: effectiveSellPrice(book) };
}

booksRouter.get("/", async (c) => {
  try {
    requireAuthenticatedActor(await resolveRequestActor(c));
    const allBooks: Array<typeof books.$inferSelect> = await db.select().from(books);
    const byBook = new Map<string, string[]>();

    const bookIds = allBooks.map((b: typeof books.$inferSelect) => b.id);
    const packagesMap = await getPackagesForBooksMap(db, bookIds);

    if (allBooks.length > 0) {
      // Chunking agar tidak melanggar batas variabel SQLite / D1 parameter limit saat katalog memuat ratusan buku
      const links = await selectInChunks(bookIds, (idChunk) =>
        db
          .select({ bookId: bookSuppliers.bookId, supplierId: bookSuppliers.supplierId })
          .from(bookSuppliers)
          .where(inArray(bookSuppliers.bookId, idChunk))
      );

      for (const l of links) {
        const list = byBook.get(l.bookId) ?? [];
        list.push(l.supplierId);
        byBook.set(l.bookId, list);
      }
    }

    return c.json({
      success: true,
      data: allBooks.map((b: typeof books.$inferSelect) => ({
        ...withEffectivePrices(b),
        supplierIds: byBook.get(b.id) ?? [],
        packages: packagesMap.get(b.id) ?? [],
      })),
    });
  } catch (err) {
    return accessErrorResponse(c, err);
  }
});

booksRouter.get("/:id", async (c) => {
  try {
    await resolveLogisticsActor(c);
    const id = c.req.param("id");
    const [book] = await db.select().from(books).where(eq(books.id, id));
    if (!book) {
      return c.json({ success: false, message: "Book not found" }, 404);
    }
    const packages = await getPackagesForBook(db, id);
    return c.json({
      success: true,
      data: {
        ...withEffectivePrices(await withSuppliers(db, book)),
        packages,
      },
    });
  } catch (err) {
    return accessErrorResponse(c, err);
  }
});

booksRouter.post("/", zValidator("json", createBookSchema), async (c) => {
  try {
    await resolveLogisticsActor(c);
    const body = c.req.valid("json");
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const isbn = resolveBookIsbn(body.isbn);

  const [existingIsbn] = await db.select().from(books).where(eq(books.isbn, isbn));
  if (existingIsbn) {
    return c.json({ success: false, message: "Book with this ISBN already exists" }, 400);
  }

  let newBook: typeof books.$inferSelect;
  try {
    const [inserted] = await db
      .insert(books)
      .values({
        id,
        isbn,
        title: body.title,
        publicTitle: body.publicTitle?.trim() || null,
        gradeLevel: body.gradeLevel?.trim() || null,
        curriculumType: body.curriculumType || null,
        semester: body.semester?.trim() || null,
        author: body.author,
        publisher: body.publisher,
        publishYear: body.publishYear,
        category: body.category,
        description: body.description,
        coverUrl: body.coverUrl,
        price: body.price ?? 0,
        buyPrice: body.buyPrice ?? body.price ?? 0,
        sellPrice: body.sellPrice ?? body.price ?? 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    newBook = inserted;

    await replaceBookSuppliers(db, id, body.supplierIds ?? [], now);
    if (body.packageIds && body.packageIds.length > 0) {
      await replaceBookPackages(db, id, body.packageIds, now);
      await recalcPackagesUsingBook(db, id);
    }
  } catch (err) {
    await db.delete(books).where(eq(books.id, id)).catch(() => {});
    return c.json({ success: false, message: err instanceof Error ? err.message : "Gagal mendaftarkan buku atau relasinya" }, 400);
  }

  return c.json({ success: true, data: withEffectivePrices(await withSuppliers(db, newBook)) }, 201);
  } catch (err) {
    return accessErrorResponse(c, err);
  }
});

// Update book catalog fields (incl. harga beli/jual terpisah)
booksRouter.patch("/:id", zValidator("json", updateBookSchema), async (c) => {
  try {
    await resolveLogisticsActor(c);
    const id = c.req.param("id");
  const body = c.req.valid("json");

  const { supplierIds, packageIds, publicTitle, ...rest } = body;
  const [updated] = await db
    .update(books)
    .set({ ...rest, ...(publicTitle !== undefined ? { publicTitle: publicTitle?.trim() || null } : {}), updatedAt: new Date().toISOString() })
    .where(eq(books.id, id))
    .returning();

  if (!updated) {
    return c.json({ success: false, message: "Book not found" }, 404);
  }

  if (supplierIds !== undefined) {
    try {
      await replaceBookSuppliers(db, id, supplierIds, new Date().toISOString());
    } catch (err) {
      return c.json({ success: false, message: err instanceof Error ? err.message : "Supplier tidak valid" }, 400);
    }
  }

  if (packageIds !== undefined) {
    try {
      await replaceBookPackages(db, id, packageIds, new Date().toISOString());
    } catch (err) {
      return c.json({ success: false, message: err instanceof Error ? err.message : "Paket tidak valid" }, 400);
    }
  }

  // Perubahan harga jual / harga lama memicu hitung ulang semua paket pemakai buku ini.
  if (body.sellPrice !== undefined || body.price !== undefined) {
    const recalcCount = await recalcPackagesUsingBook(db, id);
    if (recalcCount > 0) {
      const packages = await getPackagesForBook(db, id);
      return c.json({
        success: true,
        data: {
          ...withEffectivePrices(await withSuppliers(db, updated)),
          packages,
        },
        message: `Harga jual diperbarui; ${recalcCount} paket dihitung ulang.`,
      });
    }
  }
  const packages = await getPackagesForBook(db, id);
  return c.json({
    success: true,
    data: {
      ...withEffectivePrices(await withSuppliers(db, updated)),
      packages,
    },
  });
  } catch (err) {
    return accessErrorResponse(c, err);
  }
});

// Upload book cover endpoint
booksRouter.post("/:id/cover", async (c) => {
  try {
    await resolveLogisticsActor(c);
    const bookId = c.req.param("id");
  const [book] = await db.select().from(books).where(eq(books.id, bookId));
  if (!book) {
    return c.json({ success: false, message: "Book not found" }, 404);
  }

  const body = await c.req.parseBody();
  const file = body["cover"] as File | undefined;
  if (!file) {
    return c.json({ success: false, message: "No cover file uploaded" }, 400);
  }

  const arrayBuffer = await file.arrayBuffer();
  const extension = file.name.split(".").pop() || "jpg";
  const key = `covers/${bookId}-${Date.now()}.${extension}`;

  const coverUrl = await defaultStorage.upload(key, arrayBuffer, file.type || "image/jpeg");

  await db
    .update(books)
    .set({ coverUrl, updatedAt: new Date().toISOString() })
    .where(eq(books.id, bookId));

  return c.json({ success: true, data: { coverUrl } });
  } catch (err) {
    return accessErrorResponse(c, err);
  }
});

// DELETE book (hapus judul buku jika tidak dipakai di paket/transaksi aktif)
booksRouter.delete("/:id", async (c) => {
  try {
    await resolveLogisticsActor(c);
    const id = c.req.param("id");
  const [book] = await db.select().from(books).where(eq(books.id, id));
  if (!book) {
    return c.json({ success: false, message: "Buku tidak ditemukan" }, 404);
  }

  // Cek apakah dipakai di BOM paket
  const inPackages = await db
    .select({
      packageId: bookPackageItems.packageId,
      packageName: bookPackages.name,
    })
    .from(bookPackageItems)
    .innerJoin(bookPackages, eq(bookPackageItems.packageId, bookPackages.id))
    .where(eq(bookPackageItems.bookId, id));

  if (inPackages.length > 0) {
    const packageNames = Array.from(new Set(inPackages.map((p: { packageName: string }) => p.packageName))).join(", ");
    return c.json(
      {
        success: false,
        message: `Buku tidak dapat dihapus karena masih menjadi komponen dalam paket: "${packageNames}". Silakan hapus atau ubah komponen paket tersebut terlebih dahulu.`,
      },
      400
    );
  }

  // Cek apakah tercatat dalam riwayat Purchase Order (PO)
  const inPOs = await db
    .select({
      poNumber: purchaseOrders.poNumber,
    })
    .from(purchaseOrderItems)
    .innerJoin(purchaseOrders, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
    .where(eq(purchaseOrderItems.bookId, id));

  if (inPOs.length > 0) {
    const poNumbers = Array.from(new Set(inPOs.map((p: { poNumber: string }) => p.poNumber))).join(", ");
    return c.json(
      {
        success: false,
        message: `Buku tidak dapat dihapus karena tercatat dalam dokumen Purchase Order: ${poNumbers}. Buku ini memiliki riwayat pengadaan resmi.`,
      },
      400
    );
  }

  // Cek saldo stok kuantitas agregat di book_stocks
  const activeStocks = await db
    .select({
      schoolId: bookStocks.schoolId,
      availableQuantity: bookStocks.availableQuantity,
      reservedQuantity: bookStocks.reservedQuantity,
    })
    .from(bookStocks)
    .where(and(eq(bookStocks.bookId, id), sql`(${bookStocks.availableQuantity} > 0 OR ${bookStocks.reservedQuantity} > 0)`))
    .limit(5);

  if (activeStocks.length > 0) {
    const totalRemaining = activeStocks.reduce((sum, s) => sum + s.availableQuantity + s.reservedQuantity, 0);
    return c.json(
      {
        success: false,
        message: `Buku tidak dapat dihapus karena masih memiliki saldo stok aktif (${totalRemaining} unit tercatat di ${activeStocks.length} lokasi). Sesuaikan atau musnahkan stok terlebih dahulu.`,
      },
      400
    );
  }

  // Cek apakah ada eksemplar fisik di rak cabang/gudang pusat
  const existingItems = await db
    .select({ id: bookItems.id, barcode: bookItems.barcode, status: bookItems.status })
    .from(bookItems)
    .where(eq(bookItems.bookId, id))
    .limit(5);

  if (existingItems.length > 0) {
    return c.json(
      {
        success: false,
        message: `Buku tidak dapat dihapus karena masih memiliki eksemplar fisik (${existingItems.length} unit tercatat, misal barcode ${existingItems[0].barcode}). Hapus atau musnahkan eksemplar fisik terlebih dahulu.`,
      },
      400
    );
  }

  // Hapus relasi supplier & buku
  await db.delete(bookSuppliers).where(eq(bookSuppliers.bookId, id));
  await db.delete(books).where(eq(books.id, id));

  return c.json({ success: true, message: `Buku "${book.title}" berhasil dihapus` });
  } catch (err) {
    return accessErrorResponse(c, err);
  }
});

