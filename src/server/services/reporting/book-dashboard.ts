import { and, eq, inArray } from "drizzle-orm";
import type { AppDatabase } from "../../../db";
import {
  paymentAllocations,
  paymentReceipts,
  schools,
  studentBookOrders,
  students,
} from "../../../db/schema";
import { selectInChunks } from "../../lib/d1-write";
import type { AccessActor } from "../access-scope";

export interface BookDashboardBucket {
  qty: number;
  nominal: number;
}

export interface BookDashboardRow {
  key: string;
  gradeLevel: string;
  program: string;
  stream: string | null;
  confirmedStudents: number;
  existingStudents: number;
  billAmount: number;
  paymentAmount: number;
  remainingAmount: number;
  newStudent: BookDashboardBucket;
  continuingStudent: BookDashboardBucket;
  satuan: BookDashboardBucket;
  virtualAccount: BookDashboardBucket;
  developmentAccount: BookDashboardBucket;
  spk: BookDashboardBucket;
  paymentStatus: {
    paid: BookDashboardBucket;
    underpaid: BookDashboardBucket;
    partial: BookDashboardBucket;
    unpaid: BookDashboardBucket;
    spkDiscount: BookDashboardBucket;
  };
  pickupStatus: {
    pickedUp: number;
    notPickedUp: number;
    notOrdering: number;
    cancelled: number;
  };
  refund: BookDashboardBucket;
}

export interface BookDashboardSummaryData {
  schoolId: string | null;
  schoolName: string;
  academicYear: string;
  availableAcademicYears: string[];
  total: BookDashboardRow;
  rows: BookDashboardRow[];
}

export class BookDashboardHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const emptyBucket = (): BookDashboardBucket => ({ qty: 0, nominal: 0 });

const createEmptyRow = (
  key: string,
  gradeLevel: string,
  program: string,
  stream: string | null
): BookDashboardRow => ({
  key,
  gradeLevel,
  program,
  stream,
  confirmedStudents: 0,
  existingStudents: 0,
  billAmount: 0,
  paymentAmount: 0,
  remainingAmount: 0,
  newStudent: emptyBucket(),
  continuingStudent: emptyBucket(),
  satuan: emptyBucket(),
  virtualAccount: emptyBucket(),
  developmentAccount: emptyBucket(),
  spk: emptyBucket(),
  paymentStatus: {
    paid: emptyBucket(),
    underpaid: emptyBucket(),
    partial: emptyBucket(),
    unpaid: emptyBucket(),
    spkDiscount: emptyBucket(),
  },
  pickupStatus: {
    pickedUp: 0,
    notPickedUp: 0,
    notOrdering: 0,
    cancelled: 0,
  },
  refund: emptyBucket(),
});

const addBucket = (target: BookDashboardBucket, src: BookDashboardBucket) => {
  target.qty += src.qty;
  target.nominal += src.nominal;
};

const gradeSortOrder = (grade: string): number => {
  const g = grade.trim().toUpperCase();
  if (g === "PG") return 0;
  if (g === "K-1" || g === "K1" || g === "TK A") return 1;
  if (g === "K-2" || g === "K2" || g === "TK B") return 2;
  const parsed = Number.parseInt(g, 10);
  return Number.isNaN(parsed) ? 99 : parsed + 2;
};

export async function getBookDashboardSummary(
  database: AppDatabase,
  params: { actor: AccessActor; schoolId?: string; academicYear?: string }
): Promise<BookDashboardSummaryData> {
  const { actor } = params;
  const isCentral = actor.role === "central_admin";
  const resolvedSchoolId = isCentral ? params.schoolId ?? null : actor.schoolId;

  if (!isCentral && !resolvedSchoolId) {
    throw new BookDashboardHttpError(403, "Akun ini belum terhubung ke sekolah cabang.");
  }

  let schoolName = "Semua Cabang";
  if (resolvedSchoolId) {
    const [school] = await database
      .select({ id: schools.id, name: schools.name })
      .from(schools)
      .where(eq(schools.id, resolvedSchoolId));
    if (!school) {
      throw new BookDashboardHttpError(404, "Sekolah tidak ditemukan.");
    }
    schoolName = school.name;
  }

  const allStudents = await database
    .select({
      id: students.id,
      schoolId: students.schoolId,
      gradeLevel: students.gradeLevel,
      curriculumType: students.curriculumType,
      stream: students.stream,
      intakeType: students.intakeType,
      academicYear: students.academicYear,
      status: students.status,
      isScholarship: students.isScholarship,
    })
    .from(students)
    .where(resolvedSchoolId ? eq(students.schoolId, resolvedSchoolId) : undefined);

  const yearsSet = new Set<string>();
  for (const s of allStudents) {
    if (s.academicYear) yearsSet.add(s.academicYear);
  }
  const availableAcademicYears = [...yearsSet].sort((a, b) => b.localeCompare(a));
  const activeAcademicYear = params.academicYear ?? availableAcademicYears[0] ?? "2026/2027";

  const scopedStudents = allStudents.filter((s) => s.academicYear === activeAcademicYear);
  const studentMap = new Map(scopedStudents.map((s) => [s.id, s]));
  const studentIds = scopedStudents.map((s) => s.id);

  const orders = studentIds.length
    ? await selectInChunks(studentIds, (chunk) =>
        database
          .select({
            id: studentBookOrders.id,
            studentId: studentBookOrders.studentId,
            schoolId: studentBookOrders.schoolId,
            packageId: studentBookOrders.packageId,
            orderType: studentBookOrders.orderType,
            paymentStatus: studentBookOrders.paymentStatus,
            fulfillmentStatus: studentBookOrders.fulfillmentStatus,
            totalAmount: studentBookOrders.totalAmount,
            paidAmount: studentBookOrders.paidAmount,
            discountAmount: studentBookOrders.discountAmount,
            shippingCost: studentBookOrders.shippingCost,
          })
          .from(studentBookOrders)
          .where(
            and(
              inArray(studentBookOrders.studentId, chunk),
              resolvedSchoolId ? eq(studentBookOrders.schoolId, resolvedSchoolId) : undefined
            )
          )
      )
    : [];

  const orderIds = orders.map((o) => o.id);
  const allocations = orderIds.length
    ? await selectInChunks(orderIds, (chunk) =>
        database
          .select({
            orderId: paymentAllocations.orderId,
            amount: paymentAllocations.amount,
            direction: paymentReceipts.direction,
            destinationAccount: paymentReceipts.destinationAccount,
            verifiedAt: paymentReceipts.verifiedAt,
            rejectedAt: paymentReceipts.rejectedAt,
          })
          .from(paymentAllocations)
          .innerJoin(paymentReceipts, eq(paymentReceipts.id, paymentAllocations.receiptId))
          .where(
            and(eq(paymentAllocations.kind, "buku"), inArray(paymentAllocations.orderId, chunk))
          )
      )
    : [];

  const rowMap = new Map<string, BookDashboardRow>();
  const getOrCreateRow = (student: (typeof scopedStudents)[number]): BookDashboardRow => {
    const streamLabel = student.stream ? ` ${student.stream}` : "";
    const key = `${student.gradeLevel} ${student.curriculumType}${streamLabel}`.trim();
    const existing = rowMap.get(key);
    if (existing) return existing;
    const created = createEmptyRow(key, student.gradeLevel, student.curriculumType, student.stream);
    rowMap.set(key, created);
    return created;
  };

  const studentsWithActiveOrder = new Set<string>();
  const orderStudentMap = new Map<string, (typeof scopedStudents)[number]>();

  for (const s of scopedStudents) {
    const row = getOrCreateRow(s);
    if (s.status !== "rejected") {
      row.confirmedStudents += 1;
    }
    if (s.status === "active" || s.status === "promoted") {
      row.existingStudents += 1;
    }
  }

  for (const order of orders) {
    const student = studentMap.get(order.studentId);
    if (!student) continue;
    orderStudentMap.set(order.id, student);
    const row = getOrCreateRow(student);

    if (order.fulfillmentStatus === "superseded" || order.fulfillmentStatus === "return_in_progress") {
      row.pickupStatus.cancelled += 1;
      continue;
    }

    studentsWithActiveOrder.add(order.studentId);
    const due = order.totalAmount + (order.shippingCost ?? 0);
    const remaining = Math.max(0, due - order.paidAmount);
    row.billAmount += due;
    row.paymentAmount += order.paidAmount;
    row.remainingAmount -= remaining;

    if (!order.packageId) {
      row.satuan.qty += 1;
      row.satuan.nominal += due;
    } else if (student.intakeType === "kenaikan") {
      row.continuingStudent.qty += 1;
      row.continuingStudent.nominal += due;
    } else {
      row.newStudent.qty += 1;
      row.newStudent.nominal += due;
    }

    if (order.orderType === "scholarship" || order.discountAmount > 0) {
      row.spk.qty += 1;
      row.spk.nominal -= order.discountAmount || due;
      row.paymentStatus.spkDiscount.qty += 1;
      row.paymentStatus.spkDiscount.nominal -= order.discountAmount || due;
    }

    if (order.paymentStatus === "paid" || order.paymentStatus === "scholarship_approved") {
      row.paymentStatus.paid.qty += 1;
      row.paymentStatus.paid.nominal += order.paidAmount;
    } else if (order.paymentStatus === "partial") {
      row.paymentStatus.partial.qty += 1;
      row.paymentStatus.partial.nominal -= remaining;
    } else if (order.paymentStatus === "unpaid" || order.paymentStatus === "scholarship_pending" || order.paymentStatus === "scholarship_rejected") {
      row.paymentStatus.unpaid.qty += 1;
      row.paymentStatus.unpaid.nominal -= remaining;
    }

    if (order.fulfillmentStatus === "picked_up") {
      row.pickupStatus.pickedUp += 1;
    } else {
      row.pickupStatus.notPickedUp += 1;
    }
  }

  for (const s of scopedStudents) {
    if (s.status !== "rejected" && !studentsWithActiveOrder.has(s.id)) {
      const row = getOrCreateRow(s);
      row.pickupStatus.notOrdering += 1;
    }
  }

  for (const alloc of allocations) {
    if (alloc.rejectedAt || !alloc.verifiedAt) continue;
    const student = orderStudentMap.get(alloc.orderId);
    if (!student) continue;
    const row = getOrCreateRow(student);
    if (alloc.direction === "out") {
      row.refund.qty += 1;
      row.refund.nominal += alloc.amount;
      continue;
    }
    if (alloc.destinationAccount === "rekening_pembangunan") {
      row.developmentAccount.qty += 1;
      row.developmentAccount.nominal += alloc.amount;
    } else {
      row.virtualAccount.qty += 1;
      row.virtualAccount.nominal += alloc.amount;
    }
  }

  const rows = [...rowMap.values()].sort((a, b) => {
    const gDiff = gradeSortOrder(a.gradeLevel) - gradeSortOrder(b.gradeLevel);
    if (gDiff !== 0) return gDiff;
    const pDiff = a.program.localeCompare(b.program);
    if (pDiff !== 0) return pDiff;
    return (a.stream ?? "").localeCompare(b.stream ?? "");
  });

  const total = createEmptyRow("TOTAL", "TOTAL", "", null);
  for (const row of rows) {
    total.confirmedStudents += row.confirmedStudents;
    total.existingStudents += row.existingStudents;
    total.billAmount += row.billAmount;
    total.paymentAmount += row.paymentAmount;
    total.remainingAmount += row.remainingAmount;
    addBucket(total.newStudent, row.newStudent);
    addBucket(total.continuingStudent, row.continuingStudent);
    addBucket(total.satuan, row.satuan);
    addBucket(total.virtualAccount, row.virtualAccount);
    addBucket(total.developmentAccount, row.developmentAccount);
    addBucket(total.spk, row.spk);
    addBucket(total.paymentStatus.paid, row.paymentStatus.paid);
    addBucket(total.paymentStatus.underpaid, row.paymentStatus.underpaid);
    addBucket(total.paymentStatus.partial, row.paymentStatus.partial);
    addBucket(total.paymentStatus.unpaid, row.paymentStatus.unpaid);
    addBucket(total.paymentStatus.spkDiscount, row.paymentStatus.spkDiscount);
    total.pickupStatus.pickedUp += row.pickupStatus.pickedUp;
    total.pickupStatus.notPickedUp += row.pickupStatus.notPickedUp;
    total.pickupStatus.notOrdering += row.pickupStatus.notOrdering;
    total.pickupStatus.cancelled += row.pickupStatus.cancelled;
    addBucket(total.refund, row.refund);
  }

  return {
    schoolId: resolvedSchoolId,
    schoolName,
    academicYear: activeAcademicYear,
    availableAcademicYears,
    total,
    rows,
  };
}
