import { describe, expect, it, beforeEach, afterEach } from "bun:test";
import { mockActor, restoreActor } from "./test-actor";

beforeEach(() => mockActor("central_admin", null));
afterEach(() => {
  restoreActor();
});
import { dashboardRouter } from "./dashboard";
import { db } from "../../db";
import {
  bookItems,
  bookPackages,
  books,
  bookStocks,
  packageItems,
  packageStocks,
  schools,
  stockAdjustments,
  studentBookOrders,
  students,
  transferShipments,
} from "../../db/schema";
import { eq } from "drizzle-orm";
import { DashboardHttpError } from "../services/reporting";
import { resolveLocationScope, type AccessActor } from "../services/access-scope";

const scopeOf = (
  actor: AccessActor | null,
  requestedSchoolId: string | undefined,
  allSchoolIds: string[],
): string[] => resolveLocationScope(actor, requestedSchoolId, allSchoolIds.map((id) => ({ id })));

const SCH = "TEST-DSH-SCH";
const UUID_SCH = crypto.randomUUID();
const now = new Date().toISOString();

async function seed() {
  await db.insert(schools).values({ id: SCH, name: "Test Dashboard School", code: "TEST-DSH", type: "branch", createdAt: now, updatedAt: now });
  await db.insert(schools).values({ id: UUID_SCH, name: "Test UUID School", code: "TEST-DSH-UUID", type: "branch", createdAt: now, updatedAt: now });
  await db.insert(bookPackages).values({
    id: "TEST-DSH-PKG", code: "TEST-DSH-PKG", name: "Paket Uji", gradeLevel: "1",
    curriculumType: "international", academicYear: "2026/2027", createdAt: now, updatedAt: now,
  });
  for (let i = 1; i <= 2; i++) {
    await db.insert(packageItems).values({
      id: `TEST-DSH-PI-${i}`, packageId: "TEST-DSH-PKG", currentSchoolId: SCH,
      barcode: `TEST-DSH-BC-${i}`, status: "in_stock", createdAt: now, updatedAt: now,
    });
  }
  for (let i = 1; i <= 2; i++) {
    await db.insert(students).values({
      id: `TEST-DSH-ST-${i}`, schoolId: SCH, nis: `TEST-DSH-NIS-${i}`, name: `Siswa Uji ${i}`,
      gradeLevel: "1", curriculumType: "international", academicYear: "2026/2027",
      createdAt: now, updatedAt: now,
    });
  }
  const orders = [
    { id: "TEST-DSH-O-1", student: "TEST-DSH-ST-1", payment: "unpaid", fulfill: "waiting_preparation", total: 100000, paid: 0 },
    { id: "TEST-DSH-O-2", student: "TEST-DSH-ST-2", payment: "partial", fulfill: "waiting_preparation", total: 100000, paid: 40000 },
    { id: "TEST-DSH-O-3", student: "TEST-DSH-ST-1", payment: "paid", fulfill: "ready_for_pickup", total: 100000, paid: 100000 },
    { id: "TEST-DSH-O-4", student: "TEST-DSH-ST-2", payment: "unpaid", fulfill: "waiting_preparation", total: 50000, paid: 0 },
  ] as const;
  for (const o of orders) {
    await db.insert(studentBookOrders).values({
      id: o.id, orderNumber: o.id, studentId: o.student, schoolId: SCH,
      paymentStatus: o.payment, fulfillmentStatus: o.fulfill,
      totalAmount: o.total, paidAmount: o.paid, createdAt: now, updatedAt: now,
    });
  }
}

async function cleanup() {
  for (const id of ["TEST-DSH-O-1", "TEST-DSH-O-2", "TEST-DSH-O-3", "TEST-DSH-O-4"]) {
    await db.delete(studentBookOrders).where(eq(studentBookOrders.id, id));
  }
  for (const id of ["TEST-DSH-PI-1", "TEST-DSH-PI-2"]) {
    await db.delete(packageItems).where(eq(packageItems.id, id));
  }
  for (const id of ["TEST-DSH-ST-1", "TEST-DSH-ST-2"]) {
    await db.delete(students).where(eq(students.id, id));
  }
  await db.delete(bookPackages).where(eq(bookPackages.id, "TEST-DSH-PKG"));
  await db.delete(schools).where(eq(schools.id, SCH));
  await db.delete(schools).where(eq(schools.id, UUID_SCH));
}

describe("Dashboard summary API", () => {
  it("computes detail metrics for a seeded string school id", async () => {
    try {
      await cleanup();
      await seed();
      const res = await dashboardRouter.request(`/summary?schoolId=${SCH}`, { method: "GET" });
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.mode).toBe("detail");
      const [s] = json.data.schools;
      expect(s.coverage.readyPackages).toBe(2);
      expect(s.coverage.waitingOrders).toBe(3);
      expect(s.coverage.shortfall).toBe(1);
      expect(s.coverage.ratio).toBeCloseTo(2 / 3);
      expect(s.funnel).toMatchObject({ waiting: 3, ready: 1, picked: 0 });
      expect(s.payments.outstandingRp).toBe(210000);
      expect(s.payments.unpaidCount).toBe(3);
      expect(s.payments.paidShare).toBeCloseTo(0.25);
      expect(s.payments.totalOrders).toBe(4);
      expect(s.payments.paidCount).toBe(1);
      expect(s.payments.partialCount).toBe(1);
      expect(s.payments.unpaidOnlyCount).toBe(2);
      const tier = s.breakdown.find((b: { gradeLevel: string }) => b.gradeLevel === "1");
      expect(tier.waitingOrders).toBe(3);
      expect(tier.readyStock).toBe(2);
      expect(tier.shortfall).toBe(1);
    } finally {
      await cleanup();
    }
  });

  it("accepts UUID school ids and reports empty states cleanly", async () => {
    try {
      await cleanup();
      await seed();
      const res = await dashboardRouter.request(`/summary?schoolId=${UUID_SCH}`, { method: "GET" });
      const json = await res.json();
      expect(res.status).toBe(200);
      const [s] = json.data.schools;
      expect(s.coverage.ratio).toBeNull();
      expect(s.coverage.waitingOrders).toBe(0);
      expect(s.payments.paidShare).toBe(1);
    } finally {
      await cleanup();
    }
  });

  it("reads loose stock and package stock from aggregate tables (book_stocks & package_stocks)", async () => {
    const stamp = Date.now();
    const schoolAggr = `school-aggr-${stamp}`;
    const bookAggr = `book-aggr-${stamp}`;
    const pkgAggr = `pkg-aggr-${stamp}`;
    const nowAggr = new Date().toISOString();

    await db.insert(schools).values({
      id: schoolAggr, name: `Aggr School ${stamp}`, code: `AGGR-${stamp}`, type: "branch",
      createdAt: nowAggr, updatedAt: nowAggr,
    });
    await db.insert(books).values({
      id: bookAggr, isbn: `ISBN-AGGR-${stamp}`, title: `Buku Aggr ${stamp}`,
      author: "Test", publisher: "Test", createdAt: nowAggr, updatedAt: nowAggr,
    });
    await db.insert(bookPackages).values({
      id: pkgAggr, code: `PKG-AGGR-${stamp}`, name: `Paket Aggr ${stamp}`, gradeLevel: "1",
      curriculumType: "international", academicYear: "2026/2027", createdAt: nowAggr, updatedAt: nowAggr,
    });

    // Seed into aggregate tables book_stocks and package_stocks (no bookItems / packageItems)
    await db.insert(bookStocks).values({
      id: `bs-${stamp}`, bookId: bookAggr, schoolId: schoolAggr,
      availableQuantity: 45, reservedQuantity: 5, updatedAt: nowAggr,
    });
    await db.insert(packageStocks).values({
      id: `ps-${stamp}`, packageId: pkgAggr, schoolId: schoolAggr,
      availableQuantity: 12, reservedQuantity: 0, updatedAt: nowAggr,
    });
    await db.insert(stockAdjustments).values({
      id: `adj-${stamp}`, schoolId: schoolAggr, itemType: "loose", bookId: bookAggr,
      quantity: -2, reason: "damaged", createdAt: nowAggr,
    });

    try {
      const res = await dashboardRouter.request(`/summary?schoolId=${schoolAggr}`, { method: "GET" });
      expect(res.status).toBe(200);
      const [s] = (await res.json()).data.schools;
      expect(s.stock.looseInStock).toBe(45);
      expect(s.stock.packagesReady).toBe(12);
      expect(s.stock.byCondition).toMatchObject({
        new: 45,
        good: 5,
        fair: 0,
        damaged: 2,
      });
      expect(s.stock.byTitle.find((t: { bookId: string }) => t.bookId === bookAggr)).toMatchObject({
        bookId: bookAggr,
        totalQty: 50,
        availableQty: 45,
      });
      expect(s.stock.byPackage.find((p: { packageId: string }) => p.packageId === pkgAggr)).toMatchObject({
        packageId: pkgAggr,
        totalQty: 12,
        readyQty: 12,
      });
    } finally {
      await db.delete(stockAdjustments).where(eq(stockAdjustments.schoolId, schoolAggr));
      await db.delete(bookStocks).where(eq(bookStocks.schoolId, schoolAggr));
      await db.delete(packageStocks).where(eq(packageStocks.schoolId, schoolAggr));
      await db.delete(bookPackages).where(eq(bookPackages.id, pkgAggr));
      await db.delete(books).where(eq(books.id, bookAggr));
      await db.delete(schools).where(eq(schools.id, schoolAggr));
    }
  });

  it("rejects unknown schools and empty identifiers", async () => {
    const res404 = await dashboardRouter.request("/summary?schoolId=NOPE-NOT-REAL", { method: "GET" });
    expect(res404.status).toBe(404);
    expect((await res404.json()).success).toBe(false);
    const res400 = await dashboardRouter.request("/summary?schoolId=", { method: "GET" });
    expect(res400.status).toBe(400);
  });

  it("returns comparison mode without schoolId", async () => {
    try {
      await cleanup();
      await seed();
      const res = await dashboardRouter.request("/summary", { method: "GET" });
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.mode).toBe("comparison");
      expect(json.data.schools.some((s: { school: { id: string } }) => s.school.id === SCH)).toBe(true);
    } finally {
      await cleanup();
    }
  });

  it("comparison entry matches detail numbers for the same school (single-fetch regression)", async () => {
    try {
      await cleanup();
      await seed();
      const detailRes = await dashboardRouter.request(`/summary?schoolId=${SCH}`, { method: "GET" });
      const detail = (await detailRes.json()).data.schools[0];
      const cmpRes = await dashboardRouter.request("/summary", { method: "GET" });
      const cmp = (await cmpRes.json()).data.schools.find(
        (s: { school: { id: string } }) => s.school.id === SCH
      );
      expect(cmp).toBeDefined();
      expect(cmp.coverage).toMatchObject(detail.coverage);
      expect(cmp.funnel).toMatchObject(detail.funnel);
      expect(cmp.payments.outstandingRp).toBe(detail.payments.outstandingRp);
      expect(cmp.stock.looseInStock).toBe(detail.stock.looseInStock);
    } finally {
      await cleanup();
    }
  });

  it("partitions rows by school: scoped school sees zero of another school's stock (T3)", async () => {
    try {
      await cleanup();
      await seed();
      const other = await dashboardRouter.request(`/summary?schoolId=${UUID_SCH}`, { method: "GET" });
      const [s] = (await other.json()).data.schools;
      expect(s.stock.looseInStock).toBe(0);
      expect(s.stock.packagesReady).toBe(0);
      expect(s.payments.totalOrders).toBe(0);
      expect(s.coverage.waitingOrders).toBe(0);
    } finally {
      await cleanup();
    }
  });

  it("partitions loose stock per school through the grouped seam (T4)", async () => {
    const stamp = Date.now();
    const schoolA = `school-t4-a-${stamp}`;
    const schoolB = `school-t4-b-${stamp}`;
    const bookId = `b-t4-${stamp}`;
    const nowT4 = new Date().toISOString();
    await db.insert(schools).values([
      { id: schoolA, name: `T4 A ${stamp}`, code: `T4-A-${stamp}`, type: "branch", createdAt: nowT4, updatedAt: nowT4 },
      { id: schoolB, name: `T4 B ${stamp}`, code: `T4-B-${stamp}`, type: "branch", createdAt: nowT4, updatedAt: nowT4 },
    ]);
    await db.insert(books).values({
      id: bookId, isbn: `ISBN-T4-${stamp}`, title: `Buku T4 ${stamp}`,
      author: "Test", publisher: "Test", createdAt: nowT4, updatedAt: nowT4,
    });
    const item = (id: string, schoolId: string, status: (typeof bookItems.$inferInsert)["status"]): typeof bookItems.$inferInsert => ({
      id, bookId, currentSchoolId: schoolId, barcode: `T4-BC-${id}`, condition: "new", status,
      createdAt: nowT4, updatedAt: nowT4,
    });
    await db.insert(bookItems).values([
      item(`bi-t4-a1-${stamp}`, schoolA, "in_stock"),
      item(`bi-t4-a2-${stamp}`, schoolA, "in_stock"),
      item(`bi-t4-a3-${stamp}`, schoolA, "in_transit"),
      item(`bi-t4-b1-${stamp}`, schoolB, "lost"),
      item(`bi-t4-b2-${stamp}`, schoolB, "in_stock"),
    ]);
    try {
      const res = await dashboardRouter.request("/summary", { method: "GET" });
      expect(res.status).toBe(200);
      const rows = (await res.json()).data.schools;
      const a = rows.find((s: { school: { id: string } }) => s.school.id === schoolA);
      const b = rows.find((s: { school: { id: string } }) => s.school.id === schoolB);
      expect(a.stock.looseInStock).toBe(2);
      expect(a.stock.inTransit).toBe(1);
      expect(a.stock.byTitle.find((t: { bookId: string }) => t.bookId === bookId)).toMatchObject({
        totalQty: 3, availableQty: 2, inTransitQty: 1,
      });
      expect(b.stock.looseInStock).toBe(1);
      expect(b.stock.byTitle.find((t: { bookId: string }) => t.bookId === bookId)).toMatchObject({
        totalQty: 2, availableQty: 1,
      });
    } finally {
      await db.delete(bookItems).where(eq(bookItems.bookId, bookId));
      await db.delete(books).where(eq(books.id, bookId));
      await db.delete(schools).where(eq(schools.id, schoolA));
      await db.delete(schools).where(eq(schools.id, schoolB));
    }
  });

  it("returns aggregate total equal to the sum of per-school summaries", async () => {
    const stamp = Date.now();
    const warehouseId = `school-wh-${stamp}`;
    const nowW = new Date().toISOString();
    try {
      await cleanup();
      await seed();
      await db.insert(schools).values({ id: warehouseId, name: `Gudang ${stamp}`, code: `WH-${stamp}`, type: "warehouse", createdAt: nowW, updatedAt: nowW });
      await db.insert(students).values({
        id: `wh-st-${stamp}`, schoolId: warehouseId, nis: `WH-NIS-${stamp}`, name: "Siswa Gudang",
        gradeLevel: "1", curriculumType: "international", academicYear: "2026/2027",
        createdAt: nowW, updatedAt: nowW,
      });
      await db.insert(studentBookOrders).values({
        id: `wh-o-${stamp}`, orderNumber: `wh-o-${stamp}`, studentId: `wh-st-${stamp}`, schoolId: warehouseId,
        paymentStatus: "unpaid", fulfillmentStatus: "waiting_preparation",
        totalAmount: 50000, paidAmount: 0, createdAt: nowW, updatedAt: nowW,
      });
      const res = await dashboardRouter.request("/summary", { method: "GET" });
      expect(res.status).toBe(200);
      const data = (await res.json()).data;
      const schoolsArr = data.schools as Array<{
        school: { id: string; type: string };
        coverage: { waitingOrders: number; shortfall: number };
        funnel: { ready: number; picked: number };
        stock: { looseInStock: number; packagesReady: number; inTransit: number; lost: number };
        payments: { totalOrders: number; outstandingRp: number; scholarshipPending: number };
      }>;
      const warehouse = schoolsArr.find((s) => s.school.id === warehouseId);
      expect(warehouse).toBeDefined();
      expect(warehouse?.payments.totalOrders).toBe(1);
      expect(data.total.schools).toBe(schoolsArr.length);
      expect(data.total.waitingOrders).toBe(schoolsArr.reduce((n, s) => n + s.coverage.waitingOrders, 0));
      expect(data.total.shortfall).toBe(schoolsArr.reduce((n, s) => n + s.coverage.shortfall, 0));
      expect(data.total.looseInStock).toBe(schoolsArr.reduce((n, s) => n + s.stock.looseInStock, 0));
      expect(data.total.packagesReady).toBe(schoolsArr.reduce((n, s) => n + s.stock.packagesReady, 0));
      expect(data.total.totalOrders).toBe(schoolsArr.reduce((n, s) => n + s.payments.totalOrders, 0));
      expect(data.total.outstandingRp).toBe(schoolsArr.reduce((n, s) => n + s.payments.outstandingRp, 0));
    } finally {
      await db.delete(studentBookOrders).where(eq(studentBookOrders.id, `wh-o-${stamp}`));
      await db.delete(students).where(eq(students.id, `wh-st-${stamp}`));
      await db.delete(schools).where(eq(schools.id, warehouseId));
      await cleanup();
    }
  });

  it("counts a cross-school shipment once per school (from/to split dedupe)", async () => {
    const stamp = Date.now();
    const schoolA = `school-sh-a-${stamp}`;
    const schoolB = `school-sh-b-${stamp}`;
    const shipId = `ship-${stamp}`;
    const nowS = new Date().toISOString();
    await db.insert(schools).values([
      { id: schoolA, name: `SH A ${stamp}`, code: `SH-A-${stamp}`, type: "branch", createdAt: nowS, updatedAt: nowS },
      { id: schoolB, name: `SH B ${stamp}`, code: `SH-B-${stamp}`, type: "branch", createdAt: nowS, updatedAt: nowS },
    ]);
    await db.insert(transferShipments).values({
      id: shipId, shipmentNumber: `SH-NO-${stamp}`, fromSchoolId: schoolA, toSchoolId: schoolB,
      status: "in_transit", totalDeclaredValue: 0, createdAt: nowS, updatedAt: nowS,
    });
    try {
      const res = await dashboardRouter.request("/summary", { method: "GET" });
      expect(res.status).toBe(200);
      const rows = (await res.json()).data.schools as Array<{ school: { id: string }; attention: { transfersInTransit: number } }>;
      expect(rows.find((s) => s.school.id === schoolA)?.attention.transfersInTransit).toBe(1);
      expect(rows.find((s) => s.school.id === schoolB)?.attention.transfersInTransit).toBe(1);
    } finally {
      await db.delete(transferShipments).where(eq(transferShipments.id, shipId));
      await db.delete(schools).where(eq(schools.id, schoolA));
      await db.delete(schools).where(eq(schools.id, schoolB));
    }
  });

  it("handles production volume: 30 orders in one school (D1 chunk regression)", async () => {
    const stamp = Date.now();
    const schoolId = `school-vol-${stamp}`;
    const nowV = new Date().toISOString();
    await db.insert(schools).values({ id: schoolId, name: `Vol ${stamp}`, code: `VOL-${stamp}`, type: "branch", createdAt: nowV, updatedAt: nowV });
    try {
      for (let i = 1; i <= 30; i++) {
        const sid = `vol-st-${stamp}-${i}`;
        await db.insert(students).values({
          id: sid, schoolId, nis: `VOL-NIS-${stamp}-${i}`, name: `Vol Siswa ${i}`,
          gradeLevel: "1", curriculumType: "international", academicYear: "2026/2027",
          createdAt: nowV, updatedAt: nowV,
        });
        await db.insert(studentBookOrders).values({
          id: `vol-o-${stamp}-${i}`, orderNumber: `vol-o-${stamp}-${i}`, studentId: sid, schoolId,
          paymentStatus: i % 3 === 0 ? "paid" : "unpaid", fulfillmentStatus: "waiting_preparation",
          totalAmount: 100000, paidAmount: i % 3 === 0 ? 100000 : 0, createdAt: nowV, updatedAt: nowV,
        });
      }
      const res = await dashboardRouter.request(`/summary?schoolId=${schoolId}`, { method: "GET" });
      expect(res.status).toBe(200);
      const [s] = (await res.json()).data.schools;
      expect(s.coverage.waitingOrders).toBe(30);
      expect(s.payments.totalOrders).toBe(30);
      expect(s.payments.paidCount).toBe(10);
      expect(s.payments.outstandingRp).toBe(20 * 100000);
    } finally {
      for (let i = 1; i <= 30; i++) {
        await db.delete(studentBookOrders).where(eq(studentBookOrders.id, `vol-o-${stamp}-${i}`));
        await db.delete(students).where(eq(students.id, `vol-st-${stamp}-${i}`));
      }
      await db.delete(schools).where(eq(schools.id, schoolId));
    }
  });
});

describe("Dashboard scope resolution (branch isolation)", () => {
  const all = ["school-alw-1", "school-alw-2"];
  it("forces branch admin to their own school", () => {
    expect(scopeOf({ role: "branch_admin", schoolId: "school-alw-2" }, undefined, all)).toEqual(["school-alw-2"]);
    expect(() => scopeOf({ role: "branch_admin", schoolId: "school-alw-2" }, "school-alw-1", all)).toThrow(DashboardHttpError);
    expect(() => scopeOf({ role: "branch_admin", schoolId: null }, undefined, all)).toThrow(DashboardHttpError);
  });
  it("lets central admin scope freely but rejects unknown ids", () => {
    expect(scopeOf({ role: "central_admin", schoolId: null }, undefined, all)).toEqual(all);
    expect(scopeOf(null, "school-alw-1", all)).toEqual(["school-alw-1"]);
    expect(() => scopeOf(null, "unknown", all)).toThrow(DashboardHttpError);
  });
});

describe("Executive Dashboard Summary API", () => {
  const stamp = Date.now().toString(36);
  const schId = `exec-sch-${stamp}`;

  it("denies access to non-central-admin roles", async () => {
    mockActor("branch_admin", schId);
    const res = await dashboardRouter.request("/executive/summary", { method: "GET" });
    expect(res.status).toBe(403);
  });

  it("returns executive summary with KPIs and breakdowns for central_admin", async () => {
    mockActor("central_admin", null);
    const nowIso = new Date().toISOString();
    await db.insert(schools).values({ id: schId, name: "Exec Test School", code: `EX-${stamp}`.slice(0, 10), type: "branch", createdAt: nowIso, updatedAt: nowIso });
    const stu1 = `exec-stu-1-${stamp}`;
    const stu2 = `exec-stu-2-${stamp}`;
    await db.insert(students).values([
      { id: stu1, schoolId: schId, nis: `NIS-1-${stamp}`.slice(0, 20), name: "Siswa 1", gradeLevel: "1", rombel: "INTER 1", academicYear: "2026/2027", createdAt: nowIso, updatedAt: nowIso },
      { id: stu2, schoolId: schId, nis: `NIS-2-${stamp}`.slice(0, 20), name: "Siswa 2", gradeLevel: "1", rombel: "MQ 1", academicYear: "2025/2026", createdAt: nowIso, updatedAt: nowIso },
    ]);
    const ord1 = `exec-ord-1-${stamp}`;
    await db.insert(studentBookOrders).values({
      id: ord1,
      orderNumber: `ORD-1-${stamp}`.slice(0, 30),
      studentId: stu1,
      schoolId: schId,
      paymentStatus: "paid",
      fulfillmentStatus: "picked_up",
      totalAmount: 150000,
      paidAmount: 150000,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    try {
      const res = await dashboardRouter.request("/executive/summary?academicYear=2026/2027&compareAcademicYear=2025/2026", { method: "GET" });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.academicYear).toBe("2026/2027");
      expect(body.data.compareAcademicYear).toBe("2025/2026");
      expect(body.data.kpis.cash.realizedRp.current).toBeGreaterThanOrEqual(150000);
      expect(body.data.kpis.orders.totalOrders.current).toBeGreaterThanOrEqual(1);
      expect(body.data.kpis.students.totalStudents.current).toBeGreaterThanOrEqual(1);
      const schCash = body.data.breakdowns.cash.find((c: { schoolId: string }) => c.schoolId === schId);
      expect(schCash).toBeDefined();
      expect(schCash.realizedRp).toBe(150000);
      expect(body.data.breakdowns.cash.length).toBeGreaterThan(0);

      const schStudent = body.data.breakdowns.students.find((s: { schoolId: string }) => s.schoolId === schId);
      expect(schStudent).toBeDefined();
      expect(schStudent.byRombel).toBeDefined();
      expect(schStudent.byRombel.some((r: { rombel: string }) => r.rombel === "1 INTER 1")).toBe(true);
    } finally {
      await db.delete(studentBookOrders).where(eq(studentBookOrders.id, ord1));
      await db.delete(students).where(eq(students.id, stu1));
      await db.delete(students).where(eq(students.id, stu2));
      await db.delete(schools).where(eq(schools.id, schId));
    }
  });

  it("delegates to getSchoolDashboardSummary deep seam with query object", async () => {
    mockActor("central_admin", null);
    const res = await dashboardRouter.request("/summary", { method: "GET" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.mode).toBe("comparison");
    expect(body.data.total).toBeDefined();
  });

  it("returns 2-tab book dashboard summary with dynamic grade rows and total", async () => {
    try {
      await cleanup();
      await seed();
      const res = await dashboardRouter.request(`/book-summary?schoolId=${SCH}&academicYear=2026/2027`, {
        method: "GET",
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data.academicYear).toBe("2026/2027");
      expect(body.data.total.confirmedStudents).toBe(2);
      expect(body.data.total.existingStudents).toBe(2);
      expect(body.data.total.billAmount).toBe(350000);
      expect(body.data.total.paymentAmount).toBe(140000);
      expect(body.data.total.remainingAmount).toBe(-210000);
      expect(body.data.total.pickupStatus.notPickedUp).toBe(4);
      expect(body.data.rows.length).toBeGreaterThan(0);

      mockActor("branch_admin", SCH);
      const forbiddenRes = await dashboardRouter.request(`/book-summary?schoolId=${UUID_SCH}`, {
        method: "GET",
      });
      expect(forbiddenRes.status).toBe(403);
    } finally {
      restoreActor();
      await cleanup();
    }
  });
});
