import { Download } from "lucide-react";
import { exportCsvFile } from "../../lib/csv-export";
import { formatQty, formatRupiah, type BookDashboardRow } from "./useBookDashboard";

interface BookDashboardBreakdownTabProps {
  rows: BookDashboardRow[];
  total: BookDashboardRow;
  schoolName: string;
  academicYear: string;
}

const csvCell = (val: string | number): string => {
  const s = String(val);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

const exportCsv = (rows: BookDashboardRow[], total: BookDashboardRow, schoolName: string, academicYear: string) => {
  const headers = [
    "Jenjang / Program",
    "Terkonfirmasi",
    "Existing",
    "Nominal Tagihan",
    "Pembayaran",
    "Sisa Tagihan",
    "Murid Baru (Qty)",
    "Murid Baru (Nominal)",
    "Kenaikan (Qty)",
    "Kenaikan (Nominal)",
    "Satuan (Qty)",
    "Satuan (Nominal)",
    "VA (Qty)",
    "VA (Nominal)",
    "Rek. Pembangunan (Qty)",
    "Rek. Pembangunan (Nominal)",
    "SPK (Qty)",
    "SPK (Nominal)",
    "Lunas (Qty)",
    "Lunas (Nominal)",
    "Kurang Bayar (Qty)",
    "Kurang Bayar (Nominal)",
    "Bertahap (Qty)",
    "Bertahap (Nominal)",
    "Belum Bayar (Qty)",
    "Belum Bayar (Nominal)",
    "Disc SPK (Qty)",
    "Disc SPK (Nominal)",
    "Buku Diambil",
    "Belum Ambil Buku",
    "Tidak Ambil Buku",
    "Cancel",
    "Refund (Qty)",
    "Refund (Nominal)",
  ];

  const toLine = (r: BookDashboardRow) =>
    [
      r.key,
      r.confirmedStudents,
      r.existingStudents,
      r.billAmount,
      r.paymentAmount,
      r.remainingAmount,
      r.newStudent.qty,
      r.newStudent.nominal,
      r.continuingStudent.qty,
      r.continuingStudent.nominal,
      r.satuan.qty,
      r.satuan.nominal,
      r.virtualAccount.qty,
      r.virtualAccount.nominal,
      r.developmentAccount.qty,
      r.developmentAccount.nominal,
      r.spk.qty,
      r.spk.nominal,
      r.paymentStatus.paid.qty,
      r.paymentStatus.paid.nominal,
      r.paymentStatus.underpaid.qty,
      r.paymentStatus.underpaid.nominal,
      r.paymentStatus.partial.qty,
      r.paymentStatus.partial.nominal,
      r.paymentStatus.unpaid.qty,
      r.paymentStatus.unpaid.nominal,
      r.paymentStatus.spkDiscount.qty,
      r.paymentStatus.spkDiscount.nominal,
      r.pickupStatus.pickedUp,
      r.pickupStatus.notPickedUp,
      r.pickupStatus.notOrdering,
      r.pickupStatus.cancelled,
      r.refund.qty,
      r.refund.nominal,
    ]
      .map(csvCell)
      .join(",");

  const content = [headers.map(csvCell).join(","), ...rows.map(toLine), toLine(total)].join("\n");
  exportCsvFile(
    `rekapan-buku-${schoolName.toLowerCase().replaceAll(/\s+/g, "-")}-${academicYear.replaceAll("/", "-")}.csv`,
    `\uFEFF${content}`
  );
};

function renderDataCells(r: BookDashboardRow) {
  return (
    <>
      <td className="px-2.5 py-2 text-right tabular-nums">{formatQty(r.confirmedStudents)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums">{formatQty(r.existingStudents)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.billAmount)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.paymentAmount)}</td>
      <td className={`px-2.5 py-2 text-right tabular-nums whitespace-nowrap ${r.remainingAmount < 0 ? "text-rose-600 font-semibold" : ""}`}>
        {formatRupiah(r.remainingAmount)}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.newStudent.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.newStudent.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.continuingStudent.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.continuingStudent.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.satuan.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.satuan.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.virtualAccount.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.virtualAccount.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.developmentAccount.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.developmentAccount.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.spk.qty)}</td>
      <td className={`px-2.5 py-2 text-right tabular-nums whitespace-nowrap ${r.spk.nominal < 0 ? "text-rose-600" : ""}`}>
        {formatRupiah(r.spk.nominal)}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.paymentStatus.paid.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.paymentStatus.paid.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.paymentStatus.underpaid.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.paymentStatus.underpaid.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.paymentStatus.partial.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.paymentStatus.partial.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.paymentStatus.unpaid.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.paymentStatus.unpaid.nominal)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.paymentStatus.spkDiscount.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.paymentStatus.spkDiscount.nominal)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums">{formatQty(r.pickupStatus.pickedUp)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums">{formatQty(r.pickupStatus.notPickedUp)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums">{formatQty(r.pickupStatus.notOrdering)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums">{formatQty(r.pickupStatus.cancelled)}</td>
      <td className="px-2 py-2 text-right tabular-nums">{formatQty(r.refund.qty)}</td>
      <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{formatRupiah(r.refund.nominal)}</td>
    </>
  );
}

export function BookDashboardBreakdownTab({
  rows,
  total,
  schoolName,
  academicYear,
}: BookDashboardBreakdownTabProps) {
  return (
    <section className="rounded-2xl border border-[#E4E6EB] bg-white overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#E4E6EB] px-4 py-3">
        <div>
          <h2 className="text-sm font-bold uppercase text-[#050505]">
            Rekapan Data Buku Siswa — {schoolName}
          </h2>
          <p className="text-xs text-[#65676B]">
            Periode {academicYear} · {rows.length} jenjang/program aktif
          </p>
        </div>
        <button
          type="button"
          onClick={() => exportCsv(rows, total, schoolName, academicYear)}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F4C81] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0D3F6B] active:scale-[0.98] transition cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" /> Ekspor CSV / Excel
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[#0F4C81] text-white">
              <th rowSpan={2} className="sticky left-0 z-10 bg-[#0F4C81] px-3 py-2 text-left font-bold whitespace-nowrap border-r border-white/20">
                Jenjang / Program
              </th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Siswa</th>
              <th colSpan={3} className="px-2 py-1.5 text-center border-r border-white/20">Transaksi</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Murid Baru</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Kenaikan</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Satuan</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">VA</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Rek. Pbgn</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">SPK</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Lunas</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Kurang Bayar</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Bertahap</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Belum Bayar</th>
              <th colSpan={2} className="px-2 py-1.5 text-center border-r border-white/20">Disc SPK</th>
              <th colSpan={4} className="px-2 py-1.5 text-center border-r border-white/20">Status Pengambilan</th>
              <th colSpan={2} className="px-2 py-1.5 text-center">Refund</th>
            </tr>
            <tr className="bg-[#185D96] text-white text-[11px]">
              <th className="px-2 py-1">Terkonf.</th>
              <th className="px-2 py-1 border-r border-white/20">Existing</th>
              <th className="px-2 py-1">Tagihan</th>
              <th className="px-2 py-1">Bayar</th>
              <th className="px-2 py-1 border-r border-white/20">Sisa</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1 border-r border-white/20">Nom.</th>
              <th className="px-2 py-1">Diambil</th>
              <th className="px-2 py-1">Belum</th>
              <th className="px-2 py-1">Tidak</th>
              <th className="px-2 py-1 border-r border-white/20">Cancel</th>
              <th className="px-2 py-1">Qty</th>
              <th className="px-2 py-1">Nom.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F2F5]">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={34} className="px-4 py-8 text-center text-sm text-[#65676B]">
                  Belum ada data siswa/order buku pada periode ini.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.key} className="hover:bg-[#F7F9FC]">
                  <td className="sticky left-0 z-10 bg-white px-3 py-2 font-semibold text-[#050505] whitespace-nowrap border-r border-[#E4E6EB]">
                    {r.key}
                  </td>
                  {renderDataCells(r)}
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="bg-[#EEF4FA] font-bold text-[#050505] border-t-2 border-[#0F4C81]">
              <td className="sticky left-0 z-10 bg-[#EEF4FA] px-3 py-2.5 whitespace-nowrap border-r border-[#D0DCE8]">
                TOTAL
              </td>
              {renderDataCells(total)}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
