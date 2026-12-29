import { useCallback, useEffect, useState } from "react";
import { getJson } from "../../lib/api";
export { formatRupiah } from "../../lib/transfer-pricing";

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

export const formatQty = (qty: number): string => new Intl.NumberFormat("id-ID").format(qty);

export function useBookDashboard(schoolId: string | null, academicYear: string | null) {
  const [data, setData] = useState<BookDashboardSummaryData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const retry = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);

    const params = new URLSearchParams();
    if (schoolId) params.set("schoolId", schoolId);
    if (academicYear) params.set("academicYear", academicYear);
    const qs = params.toString();

    getJson<BookDashboardSummaryData>(`/api/dashboard/book-summary${qs ? `?${qs}` : ""}`)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat dashboard buku.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [schoolId, academicYear, tick]);

  return { data, isLoading, error, retry };
}
