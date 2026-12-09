import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { checkPendingOrders, type PendingOrderSummary } from "../portal/portal-api";
import { gradeToJenjang, type UniformCatalog, type UniformStudent } from "../../lib/uniform-types";
import type { SchoolOption } from "../../lib/portal-types";
import {
  fetchUniformSchools,
  searchUniformStudents,
  fetchUniformCatalog,
  fetchUniformSatuanStatus,
  submitUniformOrder,
} from "../portal/portal-api";
import { validateHomeAddress } from "../../lib/home-address";
import { useStudentSearch } from "../portal/useStudentSearch";
import { findMatchingUniformSelection } from "../../lib/uniform-selection";
import { getDefaultKhimarSdSize, isKhimarSdVariant } from "../../lib/khimar-sd";
import {
  formatStructuredHomeAddress,
  validateStructuredAddress,
  type StructuredAddressInput,
} from "../../lib/structured-address";

export type UniformStep = 1 | 2 | 3 | 4;

export type UseUniformOrderReturn = ReturnType<typeof useUniformOrder>;

export function useUniformOrder() {
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [student, setStudent] = useState<UniformStudent | null>(null);
  const [catalog, setCatalog] = useState<UniformCatalog | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [packageQty, setPackageQty] = useState<Record<string, number>>({});
  const [satuanQty, setSatuanQty] = useState<Record<string, number>>({});
  const [sizeFor, setSizeFor] = useState<Record<string, string>>({});
  const [address, setAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [street, setStreet] = useState("");
  const [rt, setRt] = useState("");
  const [rw, setRw] = useState("");
  const [houseNumber, setHouseNumber] = useState("");
  const [kelurahan, setKelurahan] = useState("");
  const [kecamatan, setKecamatan] = useState("");
  const [city, setCity] = useState("");
  const [notes, setNotes] = useState("");
  const [orderType, setOrderType] = useState<"regular" | "scholarship">("regular");
  const [scholarshipProof, setScholarshipProof] = useState("");
  const [paymentProof, setPaymentProof] = useState("");
  const [bankName, setBankName] = useState("BCA");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [transferDate, setTransferDate] = useState("");
  const [transferAmount, setTransferAmount] = useState<number>(0);
  const [satuanOpen, setSatuanOpen] = useState(true);
  const [uniformMode, setUniformMode] = useState<"package" | "satuan">("package");
  const [step, setStep] = useState<UniformStep>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ orderNumber: string; total: number } | null>(null);
  const [pendingUniformOrder, setPendingUniformOrder] = useState<PendingOrderSummary | null>(null);
  const [pendingStudentTarget, setPendingStudentTarget] = useState<UniformStudent | null>(null);
  const [replacePendingOrderId, setReplacePendingOrderId] = useState<string | null>(null);
  const [selectedGender, setSelectedGender] = useState<"male" | "female" | "">("");

  const search = useStudentSearch<UniformStudent>({
    schools,
    onSelectStudent: async (s) => {
      try {
        const pending = await checkPendingOrders(s.id);
        if (pending.uniformOrder) {
          setPendingStudentTarget(s);
          setPendingUniformOrder(pending.uniformOrder);
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gagal memeriksa status pesanan aktif murid.");
        return;
      }
      selectStudent(s);
    },
    onError: setError,
    searchFn: searchUniformStudents,
  });

  const {
    searchSchoolId: schoolId,
    setSearchSchoolId: setSchoolId,
    searchQuery: query,
    setSearchQuery: setQuery,
    isSearching: searching,
    searchResults: results,
    handleSearch,
  } = search;

  const searched = results.length > 0 || (!searching && query.trim().length >= 2);

  const jenjang = useMemo(() => (student ? gradeToJenjang(student.gradeLevel) : null), [student]);
  const gender = student?.gender ?? (selectedGender || null);

  const visibleVariants = useMemo(
    () => (gender ? catalog?.variants.filter((v) => v.jenjang === jenjang && v.gender === gender) ?? [] : []),
    [catalog, jenjang, gender]
  );
  const visiblePackages = useMemo(() => {
    if (!catalog || !gender) return [];
    const variantById = new Map(catalog.variants.map((v) => [v.id, v]));
    return catalog.packages.filter((p) =>
      p.bom.every((b) => {
        const v = variantById.get(b.variantId);
        return v && v.jenjang === jenjang && v.gender === gender;
      })
    );
  }, [catalog, jenjang, gender]);

  const priceByVariant = useMemo(() => new Map((catalog?.variants ?? []).map((v) => [v.id, v.price])), [catalog]);
  const priceByPackage = useMemo(() => new Map((catalog?.packages ?? []).map((p) => [p.id, p.price])), [catalog]);
  const total = useMemo(
    () =>
      Object.entries(packageQty).reduce((s, [id, q]) => s + (priceByPackage.get(id) ?? 0) * q, 0) +
      Object.entries(satuanQty).reduce((s, [key, q]) => s + (priceByVariant.get(key.split("::")[0]) ?? 0) * q, 0),
    [packageQty, satuanQty, priceByPackage, priceByVariant]
  );
  const itemCount = useMemo(
    () => Object.values(packageQty).reduce((s, q) => s + q, 0) + Object.values(satuanQty).reduce((s, q) => s + q, 0),
    [packageQty, satuanQty]
  );

  const bump = (setter: Dispatch<SetStateAction<Record<string, number>>>) => (key: string, delta: number) =>
    setter((prev: Record<string, number>) => {
      const next = (prev[key] ?? 0) + delta;
      const copy = { ...prev };
      if (next <= 0) delete copy[key];
      else copy[key] = Math.min(next, 50);
      return copy;
    });
  const bumpPackage = (id: string, delta: number) => bump(setPackageQty)(id, delta);
  const bumpSatuan = (key: string, delta: number) => bump(setSatuanQty)(key, delta);

  const loadSchools = async () => {
    try {
      setSchools(await fetchUniformSchools());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar sekolah.");
    }
  };

  const selectStudent = async (s: UniformStudent) => {
    // Kelayakan milik server (aturan yang sama dengan submit buku & seragam).
    if (s.canOrder === false) {
      setError(s.orderBlockedReason ?? "Data siswa masih menunggu verifikasi admin sekolah.");
      return;
    }
    setStudent(s);
    setLoadingCatalog(true);
    setError(null);
    try {
      const [catalogData, satuan] = await Promise.all([fetchUniformCatalog(s.academicYear), fetchUniformSatuanStatus()]);
      setCatalog(catalogData);
      setSatuanOpen(satuan.open);

      // Otomatis pilih paket bahan kain harian dan varian olahraga yang cocok (hanya jika gender siswa sudah diketahui)
      if (s.gender) {
        const matched = findMatchingUniformSelection(s, catalogData);
        if (matched.package) {
          setPackageQty({ [matched.package.id]: 1 });
        }
        if (matched.olahraga) {
          // Otomatis siapkan 1 stel olahraga (namun menunggu ukuran dipilih di UI)
          setSatuanQty({ [matched.olahraga.id]: 1 });
        }
      }

      // Pre-seleksi ukuran Khimar SD sesuai kelas siswa (ADR-0024):
      // Kelas 1-2 -> Size 1, Kelas 3-6 -> Size 4 (hanya untuk siswa perempuan / Akhwat)
      // Dan otomatis set default qty = 1 untuk setiap varian Khimar SD (Issue #533)
      const defaultKhimarSize = s.gender === "female" ? getDefaultKhimarSdSize(s.gradeLevel) : null;
      if (defaultKhimarSize) {
        const initialSizes: Record<string, string> = {};
        const initialKhimarQty: Record<string, number> = {};
        for (const v of catalogData.variants) {
          if (isKhimarSdVariant(v)) {
            initialSizes[v.id] = defaultKhimarSize;
            initialKhimarQty[`${v.id}::${defaultKhimarSize}`] = 1;
          }
        }
        if (Object.keys(initialSizes).length > 0) {
          setSizeFor((prev) => ({ ...prev, ...initialSizes }));
        }
        if (Object.keys(initialKhimarQty).length > 0) {
          setSatuanQty((prev) => ({ ...prev, ...initialKhimarQty }));
        }
      }

      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat katalog seragam.");
    } finally {
      setLoadingCatalog(false);
    }
  };

  const backToSearch = () => {
    setStudent(null);
    setCatalog(null);
    setPackageQty({});
    setSatuanQty({});
    setSizeFor({});
    setAddress("");
    setPostalCode("");
    setRecipientName("");
    setRecipientPhone("");
    setStreet("");
    setRt("");
    setRw("");
    setHouseNumber("");
    setKelurahan("");
    setKecamatan("");
    setCity("");
    setNotes("");
    setOrderType("regular");
    setScholarshipProof("");
    setUniformMode("package");
    setSuccess(null);
    setStep(1);
  };

  const structuredInput: StructuredAddressInput = useMemo(
    () => ({
      recipientName: recipientName.trim() || student?.parentName || student?.name || "",
      recipientPhone: recipientPhone.trim() || student?.parentPhone || "",
      street,
      rt,
      rw,
      houseNumber,
      kelurahan,
      kecamatan,
      city,
      postalCode,
    }),
    [recipientName, recipientPhone, student, street, rt, rw, houseNumber, kelurahan, kecamatan, city, postalCode]
  );

  const structuredValidation = useMemo(() => validateStructuredAddress(structuredInput), [structuredInput]);

  const isPostalCodeValid = postalCode.trim() === "" || /^\d{5}$/.test(postalCode.trim());
  const combinedAddress = useMemo(() => {
    if (street.trim() && rt.trim() && rw.trim() && kelurahan.trim()) {
      return formatStructuredHomeAddress(structuredInput);
    }
    return postalCode.trim() ? `${address.trim()}, Kode Pos ${postalCode.trim()}` : address.trim();
  }, [street, rt, rw, kelurahan, structuredInput, postalCode, address]);

  // Getter domain untuk seragam olahraga atau Khimar SD yang belum dipilih ukurannya
  const missingOlahragaVariants = useMemo(() => {
    return visibleVariants.filter((v) => {
      const isSized = v.kind === "olahraga" || isKhimarSdVariant(v);
      if (!isSized) return false;
      const picked = sizeFor[v.id] ?? "";
      const key = picked ? `${v.id}::${picked}` : v.id;
      const currentQty = satuanQty[key] ?? satuanQty[v.id] ?? 0;
      return currentQty > 0 && !picked;
    });
  }, [visibleVariants, sizeFor, satuanQty]);

  const missingPackageOlahraga = useMemo(() => {
    return visiblePackages.filter((p) => {
      const qty = packageQty[p.id] ?? 0;
      if (qty <= 0) return false;
      const needsSize = p.bom.some((b) => {
        const v = catalog?.variants.find((x) => x.id === b.variantId);
        return v?.kind === "olahraga" && b.size === "—";
      });
      return needsSize && !(sizeFor[p.id] ?? "");
    });
  }, [visiblePackages, packageQty, catalog, sizeFor]);

  const hasMissingOlahragaSize = missingOlahragaVariants.length > 0 || missingPackageOlahraga.length > 0;

  const isTransferDateValid = orderType !== "regular" || !paymentProof || (transferDate.trim() !== "" && /^\d{4}-\d{2}-\d{2}$/.test(transferDate.trim()));

  const canSubmit =
    itemCount > 0 &&
    isPostalCodeValid &&
    (structuredValidation.isValid || validateHomeAddress(combinedAddress).ok) &&
    (orderType === "regular" || scholarshipProof !== "") &&
    !hasMissingOlahragaSize;

  const handleSubmit = async () => {
    if (!student) return;
    if (!canSubmit) {
      setError("Silakan lengkapi data pesanan dan alamat terlebih dahulu.");
      return;
    }
    if (!isTransferDateValid) {
      setError("Tanggal transfer bank wajib diisi dengan format YYYY-MM-DD.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const overrides: Record<string, string> = {};
      for (const [pkgId, size] of Object.entries(sizeFor)) {
        const pkg = catalog?.packages.find((p) => p.id === pkgId);
        pkg?.bom
          .filter((b) => {
            const v = catalog?.variants.find((x) => x.id === b.variantId);
            return v?.kind === "olahraga" && b.size === "—";
          })
          .forEach((b) => {
            overrides[b.variantId] = size;
          });
      }
      const items = [
        ...Object.entries(packageQty).map(([packageId, quantity]) => ({ packageId, quantity })),
        ...Object.entries(satuanQty).map(([key, quantity]) => {
          const [variantId, size] = key.split("::");
          return size ? { variantId, size, quantity } : { variantId, quantity };
        }),
      ];
      const res = await submitUniformOrder({
        studentId: student.id,
        academicYear: student.academicYear,
        homeAddress: combinedAddress,
        items,
        sizeOverrides: Object.keys(overrides).length > 0 ? overrides : undefined,
        notes: notes.trim() || undefined,
        ...(selectedGender ? { gender: selectedGender } : {}),
        ...(replacePendingOrderId ? { replacePendingOrderId } : {}),
        ...(orderType === "scholarship"
          ? { orderType, scholarshipProofBase64: scholarshipProof }
          : {
              orderType,
              paymentProofBase64: paymentProof || undefined,
              bankName: bankName || undefined,
              referenceNumber: referenceNumber || undefined,
              transferDate: transferDate || undefined,
              transferAmount: transferAmount || total || undefined,
            }),
      });
      setSuccess({ orderNumber: res.order.orderNumber, total: res.totalAmount });
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses pesanan seragam.");
    } finally {
      setSubmitting(false);
    }
  };

  return {
    schools, schoolId, setSchoolId, query, setQuery, searching, results, searched,
    student, catalog, loadingCatalog, visibleVariants, visiblePackages,
    packageQty, satuanQty, sizeFor, setSizeFor, bumpPackage, bumpSatuan,
    address, setAddress, postalCode, setPostalCode, isPostalCodeValid, notes, setNotes, step, setStep,
    recipientName, setRecipientName, recipientPhone, setRecipientPhone,
    street, setStreet, rt, setRt, rw, setRw, houseNumber, setHouseNumber,
    kelurahan, setKelurahan, kecamatan, setKecamatan, city, setCity,
    structuredValidation,
    orderType, setOrderType, scholarshipProof, setScholarshipProof,
    paymentProof, setPaymentProof, bankName, setBankName, referenceNumber, setReferenceNumber,
    transferDate, setTransferDate, transferAmount, setTransferAmount,
    satuanOpen,
    uniformMode, setUniformMode, jenjang,
    missingOlahragaVariants, missingPackageOlahraga, hasMissingOlahragaSize,
    submitting, error, setError, success, total, itemCount, canSubmit,
    loadSchools, handleSearch, selectStudent, backToSearch, handleSubmit,
    pendingUniformOrder,
    confirmReplaceOrder: () => {
      if (pendingStudentTarget && pendingUniformOrder) {
        setReplacePendingOrderId(pendingUniformOrder.id);
        selectStudent(pendingStudentTarget);
        setPendingUniformOrder(null);
        setPendingStudentTarget(null);
      }
    },
    confirmKeepAndAddOrder: () => {
      if (pendingStudentTarget) {
        setReplacePendingOrderId(null);
        selectStudent(pendingStudentTarget);
        setPendingUniformOrder(null);
        setPendingStudentTarget(null);
      }
    },
    cancelPendingModal: () => {
      setPendingUniformOrder(null);
      setPendingStudentTarget(null);
    },
    selectedGender,
    setSelectedGender: (g: "male" | "female" | "") => {
      setSelectedGender(g);
      setPackageQty({});
      setSatuanQty({});
    },
  };
}

export type UniformOrder = ReturnType<typeof useUniformOrder>;
