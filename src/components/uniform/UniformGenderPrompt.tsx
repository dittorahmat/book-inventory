import type { Gender } from "../../lib/uniform-types";

interface UniformGenderPromptProps {
  selectedGender: Gender | "";
  onSelect: (gender: Gender) => void;
  showError: boolean;
}

export function UniformGenderPrompt({ selectedGender, onSelect, showError }: UniformGenderPromptProps) {
  return (
    <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-4 space-y-2">
      <p className="text-xs font-bold text-[#92400E]">
        Jenis Kelamin Murid Wajib Dipilih (Ikhwan / Akhwat)
      </p>
      <div className="flex gap-3">
        {(["male", "female"] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => onSelect(g)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              selectedGender === g
                ? "bg-[#1877F2] text-white border-[#1877F2]"
                : "bg-white text-[#050505] border-[#CED0D4] hover:bg-[#F0F2F5]"
            }`}
          >
            {g === "male" ? "Ikhwan (Laki-laki)" : "Akhwat (Perempuan)"}
          </button>
        ))}
      </div>
      {showError && !selectedGender && (
        <p className="text-xs text-[#DC2626] font-medium">
          Silakan pilih Ikhwan atau Akhwat sebelum melanjutkan.
        </p>
      )}
    </div>
  );
}
