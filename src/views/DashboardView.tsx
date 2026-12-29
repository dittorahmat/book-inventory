import { useEffect, useState } from "react";
import type { School } from "../types";
import { getJson } from "../lib/api";
import { useBookDashboard } from "../components/dashboard/useBookDashboard";
import { BookDashboardSummaryTab } from "../components/dashboard/BookDashboardSummaryTab";
import { BookDashboardBreakdownTab } from "../components/dashboard/BookDashboardBreakdownTab";

interface DashboardViewProps {
  activeSchool: School | null;
  isCentralAdmin: boolean;
  onNavigateTab: (tab: string) => void;
}

function LoadingSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-label="Memuat dashboard buku">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-white rounded-2xl border border-[#E4E6EB] p-5">
          <div className="h-4 w-32 rounded bg-[#F0F2F5] animate-pulse" />
          <div className="mt-3 h-8 w-24 rounded bg-[#F0F2F5] animate-pulse" />
          <div className="mt-3 h-2 rounded-full bg-[#F0F2F5] animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export function DashboardView({ activeSchool, isCentralAdmin }: DashboardViewProps) {
  const [activeTab, setActiveTab] = useState<"summary" | "breakdown">("summary");
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>("");
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>("");
  const [schoolsList, setSchoolsList] = useState<School[]>([]);

  useEffect(() => {
    if (!isCentralAdmin) return;
    let active = true;
    getJson<School[]>("/api/schools")
      .then((res) => {
        if (active && Array.isArray(res)) setSchoolsList(res);
      })
      .catch((err: unknown) => {
        if (active) console.warn("Gagal memuat daftar cabang:", err instanceof Error ? err.message : err);
      });
    return () => {
      active = false;
    };
  }, [isCentralAdmin]);

  const effectiveSchoolId = isCentralAdmin ? selectedSchoolId || null : activeSchool?.id ?? null;
  const { data, isLoading, error, retry } = useBookDashboard(
    effectiveSchoolId,
    selectedAcademicYear || null
  );

  if (!isCentralAdmin && !activeSchool) {
    return (
      <div className="bg-white rounded-2xl border border-[#E4E6EB] p-8 text-center text-sm text-[#65676B]">
        Belum ada sekolah yang ditetapkan untuk akun ini. Hubungi admin pusat.
      </div>
    );
  }

  return (
    <div className="grid gap-4 pb-24 md:pb-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E4E6EB] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl bg-[#F0F2F5] p-1 self-start" role="tablist" aria-label="Tab Dashboard Buku">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "summary"}
            onClick={() => setActiveTab("summary")}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              activeTab === "summary"
                ? "bg-[#0F4C81] text-white shadow-sm"
                : "text-[#4B4F56] hover:text-[#050505]"
            }`}
          >
            Ringkasan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "breakdown"}
            onClick={() => setActiveTab("breakdown")}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              activeTab === "breakdown"
                ? "bg-[#0F4C81] text-white shadow-sm"
                : "text-[#4B4F56] hover:text-[#050505]"
            }`}
          >
            Rekapan per Jenjang
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isCentralAdmin && (
            <select
              aria-label="Filter Cabang"
              value={selectedSchoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="rounded-xl border border-[#CED0D4] bg-white px-3 py-2 text-xs font-semibold text-[#050505] focus:border-[#0F4C81] focus:outline-none"
            >
              <option value="">Semua Cabang</option>
              {schoolsList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Filter Tahun Ajaran"
            value={selectedAcademicYear || data?.academicYear || ""}
            onChange={(e) => setSelectedAcademicYear(e.target.value)}
            className="rounded-xl border border-[#CED0D4] bg-white px-3 py-2 text-xs font-semibold text-[#050505] focus:border-[#0F4C81] focus:outline-none"
          >
            {(data?.availableAcademicYears ?? ["2026/2027"]).map((yr) => (
              <option key={yr} value={yr}>
                Periode {yr}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <LoadingSkeleton />
      ) : error || !data ? (
        <div className="bg-white rounded-2xl border border-[#E4E6EB] p-8 text-center">
          <div className="text-sm font-semibold text-[#050505]">Dashboard buku gagal dimuat</div>
          <div className="mt-1 text-sm text-[#65676B]">{error ?? "Terjadi kesalahan tak terduga."}</div>
          <button
            type="button"
            onClick={retry}
            className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-[#0F4C81] rounded-xl hover:bg-[#0D3F6B] active:scale-[0.98] transition cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      ) : activeTab === "summary" ? (
        <BookDashboardSummaryTab
          total={data.total}
          schoolName={data.schoolName}
          academicYear={data.academicYear}
        />
      ) : (
        <BookDashboardBreakdownTab
          rows={data.rows}
          total={data.total}
          schoolName={data.schoolName}
          academicYear={data.academicYear}
        />
      )}
    </div>
  );
}
