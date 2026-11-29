import { useState } from "react";
import { Package, Shirt } from "lucide-react";
import { formatRupiah } from "../../lib/transfer-pricing";
import { SearchableSingleSelect } from "../ui/SearchableSingleSelect";
import { FormSummaryAlert } from "../ui/FormFieldFeedback";
import { UniformSizeGuideModal } from "./UniformSizeGuideModal";
import { formatUniformSizeLabel, getOfficialSportSizesForJenjang, normalizeUniformJenjang } from "../../lib/uniform-size-chart";
import { formatKhimarSdSizeLabel, isKhimarSdVariant } from "../../lib/khimar-sd";
import { isVariantSizeLowStock } from "../../lib/low-stock-threshold";
import { UniformGenderPrompt } from "./UniformGenderPrompt";
import type { UniformOrder } from "./useUniformOrder";

const stepper = (qty: number, onChange: (delta: number) => void, disabled = false) => (
  <div className="flex items-center gap-2">
    <button
      type="button"
      disabled={disabled || qty === 0}
      onClick={() => onChange(-1)}
      className="w-8 h-8 rounded-lg border border-[#CED0D4] text-sm font-bold text-[#050505] disabled:opacity-30 hover:bg-[#F0F2F5] active:scale-[0.98]"
    >
      −
    </button>
    <span className="w-6 text-center text-sm font-bold">{qty}</span>
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(1)}
      className="w-8 h-8 rounded-lg bg-[#1877F2] text-sm font-bold text-white disabled:opacity-30 hover:bg-[#1664D9] active:scale-[0.98]"
    >
      +
    </button>
  </div>
);

export function UniformItemStep({ order }: { order: UniformOrder }) {
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [sizeWarningId, setSizeWarningId] = useState<string | null>(null);
  const kain = order.visibleVariants.filter((v) => v.kind === "kain_harian" && !isKhimarSdVariant(v));
  const olahraga = order.visibleVariants.filter((v) => v.kind === "olahraga");
  const khimarSd = order.visibleVariants.filter((v) => isKhimarSdVariant(v));
  const studentJenjang = normalizeUniformJenjang(order.jenjang ?? order.student?.gradeLevel);
  const officialSportSizes = getOfficialSportSizesForJenjang(studentJenjang);

  const isPackageMode = order.uniformMode !== "satuan";

  const handleLanjut = () => {
    setAttempted(true);
    if (order.student && !order.student.gender && !order.selectedGender) return;
    if (order.itemCount === 0) return;
    if (order.hasMissingOlahragaSize) {
      if (order.missingOlahragaVariants.length > 0) {
        const targetId = order.missingOlahragaVariants[0].id;
        setSizeWarningId(targetId);
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.focus();
        }
      }
      return;
    }
    order.setStep(3);
  };

  return (
    <div className="space-y-6">
      {order.student && !order.student.gender && (
        <UniformGenderPrompt
          selectedGender={order.selectedGender}
          onSelect={order.setSelectedGender}
          showError={attempted}
        />
      )}
      {order.satuanOpen && (
        <div className="inline-flex rounded-xl border border-[#CED0D4] overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => order.setUniformMode("package")}
            className={`px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-[0.98] ${
              isPackageMode ? "bg-[#1877F2] text-white" : "text-[#65676B] hover:bg-[#F0F2F5]"
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Paket Lengkap</span>
          </button>
          <button
            type="button"
            onClick={() => order.setUniformMode("satuan")}
            className={`px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors border-l border-[#CED0D4] active:scale-[0.98] ${
              !isPackageMode ? "bg-[#1877F2] text-white" : "text-[#65676B] hover:bg-[#F0F2F5]"
            }`}
          >
            <Shirt className="w-3.5 h-3.5" />
            <span>Satuan</span>
          </button>
        </div>
      )}

      {isPackageMode && order.visiblePackages.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold text-[#050505]">Paket Bahan Seragam Harian</h3>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
              Bahan Kain / Tanpa Ukuran
            </span>
          </div>
          <p className="text-xs text-[#65676B] mb-3">Bundel bahan kain kemeja, celana/rok, dan jilbab/batik (tanpa ukuran) yang dijahit sendiri oleh orang tua.</p>
          <div className="space-y-3">
            {order.visiblePackages.map((p) => {
              const needsSize = p.bom.some((b) => {
                const v = order.catalog?.variants.find((x) => x.id === b.variantId);
                return v?.kind === "olahraga" && b.size === "—";
              });
              const rawSizes = [
                ...new Set(
                  p.bom.flatMap((b) => {
                    const v = order.catalog?.variants.find((x) => x.id === b.variantId);
                    return v?.kind === "olahraga" && b.size === "—" ? v.sizes : [];
                  })
                ),
              ];
              const filteredPackageSizes = rawSizes.filter((s) => officialSportSizes.includes(s));
              const finalPackageSizes = filteredPackageSizes.length > 0 ? filteredPackageSizes : officialSportSizes;
              return (
                <div key={p.id} className="bg-white rounded-2xl border border-[#E4E6EB] p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold">{p.name}</div>
                      <div className="text-xs text-[#65676B]">{p.bom.map((b) => b.variantName).join(" + ")}</div>
                      <div className="text-xs font-semibold text-[#1877F2] mt-0.5">{formatRupiah(p.price)}</div>
                    </div>
                    {stepper(order.packageQty[p.id] ?? 0, (d) => order.bumpPackage(p.id, d))}
                  </div>
                  {needsSize && (order.packageQty[p.id] ?? 0) > 0 && (
                    <div>
                      <SearchableSingleSelect
                        label="Ukuran olahraga dalam paket"
                        options={finalPackageSizes.map((s) => ({ value: s, label: s }))}
                        value={order.sizeFor[p.id] ?? ""}
                        onChange={(v) => order.setSizeFor((s) => ({ ...s, [p.id]: v }))}
                        placeholder="— Pilih ukuran —"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!isPackageMode && kain.length > 0 && (
        <section>
          <h3 className="text-sm font-bold text-[#050505] mb-1">Kain Harian Satuan</h3>
          <p className="text-xs text-[#65676B] mb-3">Paket kain tanpa ukuran.</p>
          <div className="bg-white rounded-2xl border border-[#E4E6EB] divide-y divide-[#E4E6EB]">
            {kain.map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="text-sm font-semibold">{v.name}</div>
                  <div className="text-xs text-[#65676B]">{formatRupiah(v.price)}</div>
                </div>
                {stepper(order.satuanQty[v.id] ?? 0, (d) => order.bumpSatuan(v.id, d))}
              </div>
            ))}
          </div>
        </section>
      )}

      {khimarSd.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold text-[#050505]">Khimar SD (Berukuran)</h3>
          </div>
          <p className="text-xs text-[#65676B] mb-3">Pilihan size resmi: Size 1 (untuk kelas 1-2) dan Size 4 (untuk kelas 3-6).</p>
          <div className="space-y-3">
            {khimarSd.map((v) => {
              const picked = order.sizeFor[v.id] ?? "";
              const key = picked ? `${v.id}::${picked}` : v.id;
              const currentQty = order.satuanQty[key] ?? order.satuanQty[v.id] ?? 0;
              const sizeOptions = (v.sizes.length > 0 ? v.sizes : ["1", "4"]).map((s) => ({
                value: s,
                label: formatKhimarSdSizeLabel(s),
              }));

              const handleSizeChange = (val: string) => {
                order.setSizeFor((s) => ({ ...s, [v.id]: val }));
                setSizeWarningId(null);
                if (currentQty > 0) {
                  order.bumpSatuan(key, -currentQty);
                  const newKey = val ? `${v.id}::${val}` : v.id;
                  order.bumpSatuan(newKey, currentQty);
                }
              };

              const handleStepperChange = (delta: number) => {
                if (!picked && delta > 0) {
                  setSizeWarningId(v.id);
                  return;
                }
                order.bumpSatuan(key, delta);
              };

              const isMissingSize = (attempted || sizeWarningId === v.id) && currentQty > 0 && !picked;
              const errorMessage = isMissingSize ? "Wajib memilih ukuran Khimar SD sebelum melanjutkan." : undefined;

              return (
                <div
                  key={v.id}
                  className="bg-white rounded-2xl border border-[#E4E6EB] p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold">{v.name}</div>
                      <div className="text-xs text-[#65676B]">{formatRupiah(v.price)}</div>
                    </div>
                    {stepper(currentQty, handleStepperChange, false)}
                  </div>
                  <div>
                    <SearchableSingleSelect
                      id={v.id}
                      label="Pilih Ukuran Khimar SD (Wajib)"
                      options={sizeOptions}
                      value={picked}
                      onChange={handleSizeChange}
                      placeholder="— Pilih ukuran Khimar SD —"
                      error={errorMessage}
                    />
                    {!errorMessage && !picked && (
                      <p className="mt-1 text-[11px] text-[#65676B]">
                        ⚠️ Wajib memilih ukuran Khimar SD (Size 1 atau Size 4) sebelum menambahkan atau melanjutkan pesanan.
                      </p>
                    )}
                    {Boolean(order.catalog?.showLowStockWarning) && picked && isVariantSizeLowStock(v.stock, picked) && (
                      <p className="mt-1 text-[11px] text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                        ℹ️ Persediaan ukuran ini sedang diproses konveksi — pesanan Anda tetap diproses mengikuti antrean persediaan.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {olahraga.length > 0 && (
        <section>
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold text-[#050505]">Seragam Olahraga</h3>
            <button
              type="button"
              onClick={() => setIsGuideOpen(true)}
              className="text-xs font-semibold text-[#1877F2] hover:underline flex items-center gap-1"
            >
              📏 Lihat Panduan Ukuran (cm)
            </button>
          </div>
          <p className="text-xs text-[#65676B] mb-3">Pakaian jadi konveksi — wajib memilih ukuran sesuai lebar dada (LD) dan panjang (P).</p>
          <div className="space-y-3">
            {olahraga.map((v) => {
              const picked = order.sizeFor[v.id] ?? "";
              const key = picked ? `${v.id}::${picked}` : v.id;
              const currentQty = order.satuanQty[key] ?? order.satuanQty[v.id] ?? 0;
              const filteredSizes = v.sizes.filter((s) => officialSportSizes.includes(s));
              const availableSizes = filteredSizes.length > 0 ? filteredSizes : officialSportSizes;
              const sizeOptions = availableSizes.map((s) => {
                const detail = v.sizeDetails?.find((d) => d.size === s);
                const label = detail ? formatUniformSizeLabel(detail) : s;
                return { value: s, label };
              });

              const handleSizeChange = (val: string) => {
                order.setSizeFor((s) => ({ ...s, [v.id]: val }));
                setSizeWarningId(null);
                // Jika sudah ada kuantitas, migrasikan kuantitas ke kunci baru
                if (currentQty > 0) {
                  order.bumpSatuan(key, -currentQty);
                  const newKey = val ? `${v.id}::${val}` : v.id;
                  order.bumpSatuan(newKey, currentQty);
                }
              };

              const handleStepperChange = (delta: number) => {
                if (!picked && delta > 0) {
                  setSizeWarningId(v.id);
                  return;
                }
                order.bumpSatuan(key, delta);
              };

              const isMissingSize = (attempted || sizeWarningId === v.id) && currentQty > 0 && !picked;
              const errorMessage = isMissingSize ? "Wajib memilih ukuran seragam olahraga sebelum melanjutkan." : undefined;

              return (
                <div
                  key={v.id}
                  className="bg-white rounded-2xl border border-[#E4E6EB] p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold">{v.name}</div>
                      <div className="text-xs text-[#65676B]">{formatRupiah(v.price)}</div>
                    </div>
                    {stepper(currentQty, handleStepperChange, false)}
                  </div>
                  <div>
                    <SearchableSingleSelect
                      id={v.id}
                      label="Pilih Ukuran Olahraga (Wajib)"
                      options={sizeOptions}
                      value={picked}
                      onChange={handleSizeChange}
                      placeholder="— Pilih ukuran olahraga —"
                      error={errorMessage}
                    />
                    {!errorMessage && !picked && (
                      <p className="mt-1 text-[11px] text-[#65676B]">
                        ⚠️ Wajib memilih ukuran seragam olahraga sebelum menambahkan atau melanjutkan pesanan.
                      </p>
                    )}
                    {Boolean(order.catalog?.showLowStockWarning) && picked && isVariantSizeLowStock(v.stock, picked) && (
                      <p className="mt-1 text-[11px] text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                        ℹ️ Persediaan ukuran ini sedang diproses konveksi — pesanan Anda tetap diproses mengikuti antrean persediaan.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {order.visiblePackages.length + olahraga.length === 0 && (
        <div className="bg-white rounded-2xl border border-[#E4E6EB] p-6 text-center text-xs text-[#65676B]">
          Belum ada katalog seragam untuk jenjang/gender murid ini pada tahun ajaran tersebut.
        </div>
      )}

      {attempted && order.itemCount === 0 && (
        <FormSummaryAlert
          title="Pesanan Masih Kosong"
          errors={{
            items: "Silakan pilih minimal 1 paket seragam atau seragam satuan sebelum melanjutkan.",
          }}
        />
      )}

      {attempted && order.hasMissingOlahragaSize && (
        <FormSummaryAlert
          title="Pilihan Ukuran Belum Lengkap"
          errors={{
            olahraga: "Ada seragam olahraga yang belum dipilih ukurannya. Silakan tentukan ukuran seragam olahraga sebelum melanjutkan.",
          }}
        />
      )}

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={order.backToSearch}
          className="px-5 py-2.5 bg-[#F0F2F5] rounded-xl text-xs font-semibold hover:bg-[#E4E6EB] active:scale-[0.98]"
        >
          Kembali
        </button>
        <div className="text-sm font-bold">Total: {formatRupiah(order.total)}</div>
        <button
          type="button"
          onClick={handleLanjut}
          className="px-5 py-2.5 bg-[#1877F2] text-white rounded-xl text-xs font-semibold hover:bg-[#1664D9] active:scale-[0.98]"
        >
          Lanjut
        </button>
      </div>
      <UniformSizeGuideModal
        jenjang={studentJenjang}
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />
    </div>
  );
}
