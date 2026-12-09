import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { booksRouter } from "./books";
import { db } from "../../db";
import { books } from "../../db/schema";
import { eq, inArray } from "drizzle-orm";
import { mockActor, restoreActor } from "./test-actor";
import { createTestSupplier } from "../lib/test-fixtures";

beforeEach(() => mockActor("central_admin", null));
afterEach(() => {
  restoreActor();
});

describe("Books Catalog API", () => {
  it("creates a book in catalog and supports cover image upload", async () => {
    // Cleanup existing test book
    await db.delete(books).where(eq(books.isbn, "978-0132350884"));

    const createRes = await booksRouter.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isbn: "978-0132350884",
        title: "Clean Code",
        author: "Robert C. Martin",
        publisher: "Prentice Hall",
        publishYear: 2008,
        category: "Software Engineering",
        gradeLevel: "10",
        curriculumType: "AE",
        semester: "1",
      }),
    });
    const createJson = await createRes.json();
    expect(createRes.status).toBe(201);
    expect(createJson.data.title).toBe("Clean Code");
    expect(createJson.data.gradeLevel).toBe("10");
    expect(createJson.data.curriculumType).toBe("AE");
    expect(createJson.data.semester).toBe("1");
    const bookId = createJson.data.id;

    // Upload cover image
    const formData = new FormData();
    const fakeImage = new Blob(["test-image-bytes"], { type: "image/jpeg" });
    formData.append("cover", fakeImage, "clean-code.jpg");

    const uploadRes = await booksRouter.request(`/${bookId}/cover`, {
      method: "POST",
      body: formData,
    });
    const uploadJson = await uploadRes.json();
    expect(uploadRes.status).toBe(200);
    expect(uploadJson.data.coverUrl).toContain("covers/");

    // Verify persisted coverUrl in book record
    const getRes = await booksRouter.request(`/${bookId}`, { method: "GET" });
    const getJson = await getRes.json();
    expect(getJson.data.coverUrl).toBe(uploadJson.data.coverUrl);

    // Books without explicit price default to 0
    expect(getJson.data.price).toBe(0);

    // Verify round-trip media serving: fetch the actual image URL via the main app
    const { app } = await import("../index");
    const mediaRes = await app.request(uploadJson.data.coverUrl, { method: "GET" });
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get("Content-Type")).toBe("image/jpeg");
    const imageBytes = await mediaRes.text();
    expect(imageBytes).toBe("test-image-bytes");
  });

  it("creates a book with manual unit price and rejects negative prices", async () => {
    await db.delete(books).where(eq(books.isbn, "978-0000000001"));

    const createRes = await booksRouter.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isbn: "978-0000000001",
        title: "Priced Book",
        author: "Test Author",
        publisher: "Test Publisher",
        price: 95000,
      }),
    });
    const createJson = await createRes.json();
    expect(createRes.status).toBe(201);
    expect(createJson.data.price).toBe(95000);

    const patchRes = await booksRouter.request(`/${createJson.data.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        price: 120000,
        gradeLevel: "11",
        curriculumType: "ME",
        semester: "2",
      }),
    });
    const patchJson = await patchRes.json();
    expect(patchRes.status).toBe(200);
    expect(patchJson.data.price).toBe(120000);
    expect(patchJson.data.gradeLevel).toBe("11");
    expect(patchJson.data.curriculumType).toBe("ME");
    expect(patchJson.data.semester).toBe("2");

    const badRes = await booksRouter.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isbn: "978-0000000002",
        title: "Bad Price Book",
        author: "Test Author",
        publisher: "Test Publisher",
        price: -1000,
      }),
    });
    expect(badRes.status).toBe(400);

    await db.delete(books).where(eq(books.isbn, "978-0000000001"));
  });

  it("supports creating book with short internal code or without ISBN (auto-generates identifier)", async () => {
    // 1. Create with short identifier (< 10 digits)
    const shortRes = await booksRouter.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isbn: "3343242",
        title: "Buku Flowchart SD",
        author: "Penulis SD",
        publisher: "Penerbit SD",
      }),
    });
    const shortJson = await shortRes.json();
    expect(shortRes.status).toBe(201);
    expect(shortJson.data.isbn).toBe("3343242");

    // 2. Create without ISBN (empty string or omitted)
    const autoRes = await booksRouter.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Buku Tematik Tanpa ISBN",
        author: "Penulis Guru",
        publisher: "Penerbit Mandiri",
      }),
    });
    const autoJson = await autoRes.json();
    expect(autoRes.status).toBe(201);
    expect(autoJson.data.isbn).toMatch(/^AUTO-/);

    // Cleanup
    await db.delete(books).where(inArray(books.id, [shortJson.data.id, autoJson.data.id]));
  });

  it("rejects deleting a book bound to a package and returns package names in error", async () => {
    const { bookPackages, bookPackageItems } = await import("../../db/schema");
    const testBookId = `test-del-book-${Date.now()}`;
    const testPkgId = `test-del-pkg-${Date.now()}`;

    // Seed book
    await db.insert(books).values({
      id: testBookId,
      isbn: `978-TEST-${Date.now()}`,
      title: "Matematika Dasar Kurikulum",
      author: "Penulis Uji",
      publisher: "Penerbit Uji",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Seed package
    await db.insert(bookPackages).values({
      id: testPkgId,
      code: `PKG-TEST-${Date.now()}`,
      name: "Paket Tematik Kelas 1 SD",
      gradeLevel: "1",
      academicYear: "2026/2027",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Link book to package
    await db.insert(bookPackageItems).values({
      id: `bpi-${Date.now()}`,
      packageId: testPkgId,
      bookId: testBookId,
      quantity: 1,
      createdAt: new Date().toISOString(),
    });

    // Attempt delete -> should fail with 400 and list the package name
    const delRes = await booksRouter.request(`/${testBookId}`, { method: "DELETE" });
    const delJson = await delRes.json();
    expect(delRes.status).toBe(400);
    expect(delJson.success).toBe(false);
    expect(delJson.message).toContain("Paket Tematik Kelas 1 SD");

    // Unlink / cleanup package link
    await db.delete(bookPackageItems).where(eq(bookPackageItems.packageId, testPkgId));
    await db.delete(bookPackages).where(eq(bookPackages.id, testPkgId));

    // Attempt delete again -> should succeed now
    const delSuccessRes = await booksRouter.request(`/${testBookId}`, { method: "DELETE" });
    const delSuccessJson = await delSuccessRes.json();
    expect(delSuccessRes.status).toBe(200);
    expect(delSuccessJson.success).toBe(true);

    // Verify removed
    const checkRes = await booksRouter.request(`/${testBookId}`, { method: "GET" });
    expect(checkRes.status).toBe(404);
  });

  it("rejects deleting a book if it has physical inventory items (book_items)", async () => {
    const { bookItems, schools } = await import("../../db/schema");
    const { createTestSchool, createTestBook } = await import("../lib/test-fixtures");
    const stamp = Date.now();

    const school = await createTestSchool(db, { name: "Sekolah Item Test" });
    const book = await createTestBook(db, { title: "Buku Fisik Tersimpan" });

    await db.insert(bookItems).values({
      id: `bi-phys-${stamp}`,
      bookId: book.id,
      currentSchoolId: school.id,
      barcode: `BC-PHYS-${stamp}`,
      status: "in_stock",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Delete should fail because of physical copy
    const delRes = await booksRouter.request(`/${book.id}`, { method: "DELETE" });
    expect(delRes.status).toBe(400);
    const delJson = await delRes.json();
    expect(delJson.message).toContain("eksemplar fisik");

    // Clean up physical item
    await db.delete(bookItems).where(eq(bookItems.id, `bi-phys-${stamp}`));

    // Now delete succeeds
    const delSuccessRes = await booksRouter.request(`/${book.id}`, { method: "DELETE" });
    expect(delSuccessRes.status).toBe(200);

    await db.delete(schools).where(eq(schools.id, school.id));
  });
});

describe("Books master RBAC (#43)", () => {
  const stamp = Date.now().toString().slice(-6);
  const seedId = `b-rbac43-${stamp}`;

  async function seedBook() {
    await db.insert(books).values({
      id: seedId,
      isbn: `978-RBAC43-${stamp}`,
      title: "Buku Kunci Master",
      author: "QA",
      publisher: "QA Press",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }).onConflictDoNothing();
  }

  function bookPayload(isbn: string) {
    return {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isbn, title: "X", author: "X", publisher: "X" }),
    } as const;
  }

  it("menolak mutasi katalog tanpa sesi (401) dan oleh peran sekolah (403)", async () => {
    await seedBook();
    try {
      mockActor(null, null);
      expect((await booksRouter.request("/", bookPayload(`978-A43-${stamp}`))).status).toBe(401);
      expect((await booksRouter.request(`/${seedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Coba Ubah" }),
      })).status).toBe(401);
      const anonCover = new FormData();
      anonCover.append("cover", new Blob(["x"], { type: "image/jpeg" }), "c.jpg");
      expect((await booksRouter.request(`/${seedId}/cover`, { method: "POST", body: anonCover })).status).toBe(401);
      expect((await booksRouter.request(`/${seedId}`, { method: "DELETE" })).status).toBe(401);

      mockActor("school_admin", "school-alw-1");
      expect((await booksRouter.request("/", bookPayload(`978-S43-${stamp}`))).status).toBe(403);
      expect((await booksRouter.request(`/${seedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Coba Ubah" }),
      })).status).toBe(403);
      const schoolCover = new FormData();
      schoolCover.append("cover", new Blob(["x"], { type: "image/jpeg" }), "c.jpg");
      expect((await booksRouter.request(`/${seedId}/cover`, { method: "POST", body: schoolCover })).status).toBe(403);
      expect((await booksRouter.request(`/${seedId}`, { method: "DELETE" })).status).toBe(403);
    } finally {
      await db.delete(books).where(eq(books.id, seedId));
    }
  });

  it("menolak baca katalog tanpa sesi (401, anti window-shopping) dan mengizinkan staf", async () => {
    await seedBook();
    try {
      mockActor(null, null);
      expect((await booksRouter.request("/", { method: "GET" })).status).toBe(401);
      expect((await booksRouter.request(`/${seedId}`, { method: "GET" })).status).toBe(401);
      mockActor("warehouse_admin", "school-warehouse");
      expect((await booksRouter.request("/", { method: "GET" })).status).toBe(200);
      expect((await booksRouter.request(`/${seedId}`, { method: "GET" })).status).toBe(200);
    } finally {
      await db.delete(books).where(eq(books.id, seedId));
    }
  });

  it("mengizinkan mutasi katalog oleh gudang dan pusat", async () => {
    await db.delete(books).where(eq(books.isbn, `978-W43-${stamp}`));
    mockActor("warehouse_admin", "school-warehouse");
    const created = await booksRouter.request("/", bookPayload(`978-W43-${stamp}`));
    expect(created.status).toBe(201);
    const createdId = ((await created.json()) as any).data.id;
    try {
      mockActor("central_admin", null);
      const patched = await booksRouter.request(`/${createdId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Judul Gudang" }),
      });
      expect(patched.status).toBe(200);
    } finally {
      await db.delete(books).where(eq(books.id, createdId));
    }
  });
});

describe("Books alias + supplier M2M (#143)", () => {
  it("menyimpan alias dan relasi multi-supplier; menolak supplier tak dikenal", async () => {
    const stamp = Date.now();
    const { suppliers, bookSuppliers } = await import("../../db/schema");
    const supA = `sup143a-${stamp}`;
    const supB = `sup143b-${stamp}`;
    await createTestSupplier(db, { id: supA, code: `S143A-${stamp}` });
    await createTestSupplier(db, { id: supB, code: `S143B-${stamp}` });
    try {
      mockActor("central_admin", null);
      const created = await booksRouter.request("/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isbn: `978-143-${String(stamp).slice(-6)}`,
          title: "Judul Real",
          publicTitle: "Judul Ramah",
          author: "A",
          publisher: "P",
          supplierIds: [supA, supB],
        }),
      });
      expect(created.status).toBe(201);
      const createdJson = await created.json();
      const bookId = createdJson.data.id as string;
      expect(createdJson.data.publicTitle).toBe("Judul Ramah");
      expect(createdJson.data.supplierIds.sort()).toEqual([supA, supB].sort());

      const bad = await booksRouter.request("/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isbn: `978-143bad-${String(stamp).slice(-6)}`,
          title: "Bad",
          author: "A",
          publisher: "P",
          supplierIds: ["supplier-ghost-143"],
        }),
      });
      expect(bad.status).toBe(400);

      const patched = await booksRouter.request(`/${bookId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ supplierIds: [supA], publicTitle: null }),
      });
      expect(patched.status).toBe(200);
      expect(((await patched.json()) as any).data.supplierIds).toEqual([supA]);

      await db.delete(bookSuppliers).where(eq(bookSuppliers.bookId, bookId));
      await db.delete(books).where(eq(books.id, bookId));
    } finally {
      await db.delete(suppliers).where(inArray(suppliers.id, [supA, supB]));
    }
  });

  it("rejects DELETE when book has active stock in book_stocks even without book_items", async () => {
    const stamp = Date.now();
    const bookId = `b-del-aggr-${stamp}`;
    const schoolId = `sch-del-aggr-${stamp}`;
    const now = new Date().toISOString();
    const { schools, bookStocks } = await import("../../db/schema");

    await db.insert(schools).values({
      id: schoolId,
      name: "Sekolah Uji Hapus Aggr",
      code: `DELA-${String(stamp).slice(-6)}`,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(books).values({
      id: bookId,
      isbn: `978-DEL-${String(stamp).slice(-6)}`,
      title: "Buku Uji Hapus Aggr",
      author: "Penulis",
      publisher: "Penerbit",
      sellPrice: 50000,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(bookStocks).values({
      id: `bs-del-${stamp}`,
      bookId,
      schoolId,
      availableQuantity: 7,
      reservedQuantity: 0,
      updatedAt: now,
    });

    const delRes = await booksRouter.request(`/${bookId}`, { method: "DELETE" });
    expect(delRes.status).toBe(400);
    const delJson = await delRes.json();
    expect(delJson.success).toBe(false);
    expect(delJson.message).toContain("saldo stok aktif");

    // Clean up
    await db.delete(bookStocks).where(eq(bookStocks.id, `bs-del-${stamp}`));
    const cleanDel = await booksRouter.request(`/${bookId}`, { method: "DELETE" });
    expect(cleanDel.status).toBe(200);
    await db.delete(schools).where(eq(schools.id, schoolId));
  });

  it("supports reading and updating package associations (packageIds) via books API", async () => {
    const stamp = Date.now();
    const bookId = `b-pkg-assoc-${stamp}`;
    const pkgId1 = `pkg-assoc-1-${stamp}`;
    const pkgId2 = `pkg-assoc-2-${stamp}`;
    const now = new Date().toISOString();
    const { bookPackages, bookPackageItems } = await import("../../db/schema");

    mockActor("warehouse_admin", "school-warehouse");

    await db.insert(bookPackages).values([
      {
        id: pkgId1,
        code: `PKG-A-${String(stamp).slice(-6)}`,
        name: "Paket Kelas 1 Inter",
        gradeLevel: "1",
        curriculumType: "international",
        academicYear: "2026/2027",
        price: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: pkgId2,
        code: `PKG-B-${String(stamp).slice(-6)}`,
        name: "Paket Kelas 2 Inter",
        gradeLevel: "2",
        curriculumType: "international",
        academicYear: "2026/2027",
        price: 0,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await db.insert(books).values({
      id: bookId,
      isbn: `978-PKG-${String(stamp).slice(-6)}`,
      title: "Buku Multi Paket",
      author: "Penulis Uji",
      publisher: "Penerbit Uji",
      sellPrice: 35000,
      createdAt: now,
      updatedAt: now,
    });

    try {
      // 1. Update book untuk mengaitkan ke pkgId1
      const patchRes = await booksRouter.request(`/${bookId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageIds: [pkgId1] }),
      });
      expect(patchRes.status).toBe(200);
      const patchJson = await patchRes.json();
      expect(patchJson.data.packages).toHaveLength(1);
      expect(patchJson.data.packages[0].packageId).toBe(pkgId1);

      // 2. Baca single detail
      const getRes = await booksRouter.request(`/${bookId}`, { method: "GET" });
      expect(getRes.status).toBe(200);
      const getJson = await getRes.json();
      expect(getJson.data.packages).toHaveLength(1);
      expect(getJson.data.packages[0].name).toBe("Paket Kelas 1 Inter");

      // 3. Update book untuk mengganti ke pkgId1 dan pkgId2
      const patchRes2 = await booksRouter.request(`/${bookId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageIds: [pkgId1, pkgId2] }),
      });
      expect(patchRes2.status).toBe(200);
      const patchJson2 = await patchRes2.json();
      expect(patchJson2.data.packages).toHaveLength(2);

      // 4. Verifikasi di list GET /
      const listRes = await booksRouter.request("/", { method: "GET" });
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      const found = listJson.data.find((b: { id: string }) => b.id === bookId);
      expect(found).toBeDefined();
      expect(found.packages).toHaveLength(2);
    } finally {
      await db.delete(bookPackageItems).where(eq(bookPackageItems.bookId, bookId));
      await db.delete(books).where(eq(books.id, bookId));
      await db.delete(bookPackages).where(inArray(bookPackages.id, [pkgId1, pkgId2]));
    }
  });

  it("allows school_admin to read book catalog via GET /", async () => {
    mockActor("school_admin", "school-alwildan-1");
    const res = await booksRouter.request("/", { method: "GET" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(Array.isArray(json.data)).toBe(true);
  });
});
