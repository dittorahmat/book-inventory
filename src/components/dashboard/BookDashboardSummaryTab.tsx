import { formatQty, formatRupiah, type BookDashboardRow } from "./useBookDashboard";

interface BookDashboardSummaryTabProps {
  total: BookDashboardRow;
  schoolName: string;
  academicYear: string;
}

function MetricCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#E4E6EB] bg-white overflow-hidden">
      <div className="bg-[#0F4C81] px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-white">
        {title}
      </div>
      <div className="divide-y divide-[#F0F2F5]">{children}</div>
    </section>
  );
}

function RowLine({
  label,
  qty,
  nominal,
  highlightNegative = false,
}: {
  label: string;
  qty?: number;
  nominal?: number;
  highlightNegative?: boolean;
}) {
  const nominalClass =
    highlightNegative || (nominal ?? 0) < 0 ? "text-rose-600" : "text-[#050505]";

  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
      <span className="font-medium text-[#3B4045]">{label}</span>
      <div className="flex items-center gap-4 tabular-nums">
        {qty !== undefined && (
          <span className="min-w-[3.5rem] text-right font-semibold text-[#050505]">
            {formatQty(qty)}
          </span>
        )}
        {nominal !== undefined && (
          <span className={`min-w-[8.5rem] text-right font-bold ${nominalClass}`}>
            {nominal === 0 ? "Rp -" : formatRupiah(nominal)}
          </span>
        )}
      </div>
    </div>
  );
}

function DonutChart({
  continuing,
  newStudent,
  satuan,
}: {
  continuing: number;
  newStudent: number;
  satuan: number;
}) {
  const sum = continuing + newStudent + satuan;
  const pct = (v: number) => (sum > 0 ? Math.round((v / sum) * 1000) / 10 : 0);
  const pCont = pct(continuing);
  const pNew = pct(newStudent);
  const pSat = pct(satuan);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const seg = (val: number) => (sum > 0 ? (val / sum) * circumference : 0);

  const cCont = seg(continuing);
  const cNew = seg(newStudent);
  const cSat = seg(satuan);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-6 px-4 py-5">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" aria-label="Persentase penerima buku">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="#F0F2F5" strokeWidth="22" />
          {cCont > 0 && (
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#1877F2"
              strokeWidth="22"
              strokeDasharray={`${cCont} ${circumference}`}
              strokeDashoffset="0"
            />
          )}
          {cNew > 0 && (
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#F59E0B"
              strokeWidth="22"
              strokeDasharray={`${cNew} ${circumference}`}
              strokeDashoffset={-cCont}
            />
          )}
          {cSat > 0 && (
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#10B981"
              strokeWidth="22"
              strokeDasharray={`${cSat} ${circumference}`}
              strokeDashoffset={-(cCont + cNew)}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] font-semibold uppercase text-[#65676B]">Total</span>
          <span className="text-xl font-bold tabular-nums text-[#050505]">{formatQty(sum)}</span>
        </div>
      </div>

      <div className="grid gap-2 text-sm min-w-[11rem]">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2 text-[#3B4045]">
            <span className="h-3 w-3 rounded-sm bg-[#1877F2]" /> Kenaikan
          </span>
          <span className="font-bold tabular-nums">{pCont.toFixed(1)}%</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2 text-[#3B4045]">
            <span className="h-3 w-3 rounded-sm bg-[#F59E0B]" /> Murid Baru
          </span>
          <span className="font-bold tabular-nums">{pNew.toFixed(1)}%</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2 text-[#3B4045]">
            <span className="h-3 w-3 rounded-sm bg-[#10B981]" /> Satuan
          </span>
          <span className="font-bold tabular-nums">{pSat.toFixed(1)}%</span>
        </div>
      </div>
    </div>
  );
}

export function BookDashboardSummaryTab({
  total,
  schoolName,
  academicYear,
}: BookDashboardSummaryTabProps) {
  return (
    <div className="grid gap-4">
      <div className="rounded-2xl border border-[#E4E6EB] bg-white px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[#050505] uppercase">
            Dashboard Pembagian Buku — {schoolName}
          </h2>
          <p className="text-xs font-medium text-[#65676B]">Periode {academicYear}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#E4E6EB] bg-white p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-[#65676B]">
            Total Siswa Existing
          </div>
          <div className="mt-2 text-3xl font-extrabold tabular-nums text-[#050505]">
            {formatQty(total.existingStudents)}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E4E6EB] bg-white p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-[#65676B]">
            Total Murid Terkonfirmasi
          </div>
          <div className="mt-2 text-3xl font-extrabold tabular-nums text-[#0F4C81]">
            {formatQty(total.confirmedStudents)}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <MetricCard title="Persentase Penerima Buku">
          <DonutChart
            continuing={total.continuingStudent.qty}
            newStudent={total.newStudent.qty}
            satuan={total.satuan.qty}
          />
        </MetricCard>

        <MetricCard title="Kategori Penerima Buku">
          <RowLine label="Murid Baru" qty={total.newStudent.qty} nominal={total.newStudent.nominal} />
          <RowLine label="Kenaikan" qty={total.continuingStudent.qty} nominal={total.continuingStudent.nominal} />
          <RowLine label="Satuan" qty={total.satuan.qty} nominal={total.satuan.nominal} />
        </MetricCard>

        <MetricCard title="Rekening Tujuan">
          <RowLine
            label="Virtual Account"
            qty={total.virtualAccount.qty}
            nominal={total.virtualAccount.nominal}
          />
          <RowLine
            label="Rekening Pembangunan"
            qty={total.developmentAccount.qty}
            nominal={total.developmentAccount.nominal}
          />
        </MetricCard>

        <MetricCard title="SPK (Beasiswa / Diskon)">
          <RowLine label="QTY & Nominal" qty={total.spk.qty} nominal={total.spk.nominal} highlightNegative />
        </MetricCard>

        <MetricCard title="Status Pembayaran Buku">
          <RowLine
            label="Kurang Bayar (-)"
            qty={total.paymentStatus.underpaid.qty}
            nominal={total.paymentStatus.underpaid.nominal}
            highlightNegative
          />
          <RowLine
            label="Pembayaran Bertahap (-)"
            qty={total.paymentStatus.partial.qty}
            nominal={total.paymentStatus.partial.nominal}
            highlightNegative
          />
          <RowLine
            label="Belum Bayar (-)"
            qty={total.paymentStatus.unpaid.qty}
            nominal={total.paymentStatus.unpaid.nominal}
            highlightNegative
          />
          <RowLine
            label="Discount SPK (-)"
            qty={total.paymentStatus.spkDiscount.qty}
            nominal={total.paymentStatus.spkDiscount.nominal}
            highlightNegative
          />
        </MetricCard>

        <div className="grid gap-4">
          <MetricCard title="Transaksi Pembayaran">
            <RowLine label="Harga Buku" nominal={total.billAmount} />
            <RowLine label="Pembayaran" nominal={total.paymentAmount} />
            <RowLine label="Tagihan" nominal={total.remainingAmount} highlightNegative />
          </MetricCard>

          <MetricCard title="Refund">
            <RowLine label="QTY & Nominal" qty={total.refund.qty} nominal={total.refund.nominal} />
          </MetricCard>
        </div>
      </div>
    </div>
  );
}
