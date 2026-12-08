import { useEffect, useState } from "react";
import { signIn } from "../lib/auth-client";
import { postJson } from "../lib/api";
import { Shield, Sparkles, School, ArrowRight, Loader2 } from "lucide-react";

interface LoginViewProps {
  onLoginSuccess: () => void;
  onNavigateToPublicPortal?: () => void;
}

interface QuickLoginSchool {
  id: string;
  name: string;
  code: string;
  email: string;
  label: string;
}

const CENTRAL_DEMO_ACCOUNTS = [
  { email: "admin.gudang@alwildan.sch.id", label: "Central Admin (Logistik)", tag: "Semua Lokasi", Icon: Shield },
  { email: "admin.buku@alwildan.sch.id", label: "Admin Gudang Buku", tag: "Gudang Buku", Icon: Shield },
  { email: "admin.seragam@alwildan.sch.id", label: "Admin Gudang Seragam", tag: "Gudang Seragam", Icon: Shield },
  { email: "admin.logistik@alwildan.sch.id", label: "Admin Logistik", tag: "Gudang Buku + Seragam", Icon: Shield },
];

export function LoginView({ onLoginSuccess, onNavigateToPublicPortal }: LoginViewProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [quickSchools, setQuickSchools] = useState<QuickLoginSchool[]>([]);
  const [selectedSchoolEmail, setSelectedSchoolEmail] = useState("");
  const [quickLoginEnabled, setQuickLoginEnabled] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/demo/quick-login-schools")
      .then(async (res) => {
        if (!active) return;
        if (res.status === 404) {
          setQuickLoginEnabled(false);
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as { schools?: QuickLoginSchool[] };
        const list = data.schools ?? [];
        setQuickSchools(list);
        if (list.length > 0) {
          setSelectedSchoolEmail((prev) => prev || list[0].email);
        }
      })
      .catch(() => {
        // Keep central quick login available if network/test stubbing omits this endpoint
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e?: React.FormEvent, customEmail?: string, customPass?: string) => {
    if (e) e.preventDefault();
    setErrorMsg("");
    setIsLoading(true);

    const targetEmail = customEmail || email;
    const targetPassword = customPass || password;

    try {
      const { error } = await signIn.email({
        email: targetEmail,
        password: targetPassword,
      });

      if (error) {
        setErrorMsg(error.message || "Failed to sign in. Please verify credentials.");
      } else {
        onLoginSuccess();
      }
    } catch (err: any) {
      setErrorMsg(err.message || "An unexpected error occurred.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("password123");
    handleLogin(undefined, demoEmail, "password123");
  };

  const handleSeedDemo = async () => {
    setIsLoading(true);
    try {
      await postJson("/api/demo/seed", {}, "Gagal memuat data demo.");
      alert("Data demo 4 kampus Al Wildan & Buku Cambridge berhasil di-load!");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal memuat data demo.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F2F5] flex flex-col justify-center items-center px-4 py-10 antialiased">
      <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Modern Facebook Brand Hero Section */}
        <div className="lg:col-span-7 text-center lg:text-left space-y-3 pr-0 lg:pr-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E7F3FF] text-[#1877F2] text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-[#1877F2]"></span>
            Al Wildan Islamic School Logistics
          </div>
          <h1 className="text-3xl sm:text-5xl font-black text-[#1877F2] tracking-tight">
            School Book
          </h1>
          <p className="text-base sm:text-xl text-[#050505] font-normal leading-relaxed max-w-lg mx-auto lg:mx-0">
            Kelola distribusi buku Cambridge, lacak inventaris fisik tiap cabang, dan transfer antar sekolah secara real-time.
          </p>
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-4 pt-2 text-xs text-[#65676B] font-medium">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#31A24C]"></span> 4 Kampus Al Wildan
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1877F2]"></span> Kurikulum Cambridge
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Barcode & Fisik
            </span>
          </div>
        </div>

        {/* Facebook-style Auth Card */}
        <div className="lg:col-span-5 w-full max-w-md mx-auto">
          <div className="bg-white border border-[#CED0D4] shadow-xl rounded-2xl p-6 sm:p-7">
            <form onSubmit={handleLogin} className="space-y-3.5">
              {errorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-lg">
                  {errorMsg}
                </div>
              )}

              <div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email atau nama akun"
                  className="w-full px-4 py-3 text-sm bg-white border border-[#CED0D4] rounded-lg focus:outline-none focus:border-[#1877F2] focus:ring-2 focus:ring-[#1877F2]/20 text-[#050505] placeholder-[#8A8D91] transition-all"
                />
              </div>

              <div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kata sandi"
                  className="w-full px-4 py-3 text-sm bg-white border border-[#CED0D4] rounded-lg focus:outline-none focus:border-[#1877F2] focus:ring-2 focus:ring-[#1877F2]/20 text-[#050505] placeholder-[#8A8D91] transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-[#1877F2] hover:bg-[#166FE5] active:bg-[#0E5ECE] text-white py-3 rounded-lg text-base font-bold flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-50"
              >
                {isLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    Masuk ke Sistem <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {onNavigateToPublicPortal && (
                <button
                  type="button"
                  onClick={onNavigateToPublicPortal}
                  className="w-full mt-2 py-2.5 px-4 bg-[#F0F2F5] hover:bg-[#E4E6EB] text-[#050505] rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                >
                  <span>&larr; Buka Portal Orang Tua (Pemesanan & Retur)</span>
                </button>
              )}
            </form>

            {/* Quick Demo Access Switcher */}
            {quickLoginEnabled && (
              <div className="mt-6 pt-5 border-t border-[#E4E6EB]">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-[#65676B] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#1877F2]" /> Akses Demo Cepat
                  </span>
                  <button
                    type="button"
                    onClick={handleSeedDemo}
                    className="text-xs font-semibold text-[#1877F2] hover:underline"
                  >
                    Seed Cambridge Demo
                  </button>
                </div>

                <div className="space-y-2">
                  {CENTRAL_DEMO_ACCOUNTS.map(({ email: demoEmail, label, tag, Icon }) => (
                    <button
                      key={demoEmail}
                      type="button"
                      onClick={() => handleQuickDemo(demoEmail)}
                      className="w-full text-left p-2.5 rounded-xl border border-[#E4E6EB] hover:border-[#1877F2] hover:bg-[#E7F3FF]/40 transition-all flex items-center justify-between gap-2 group active:scale-[0.98]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-2 rounded-full bg-[#E7F3FF] text-[#1877F2] shrink-0">
                          <Icon className="w-4 h-4 text-[#1877F2]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#050505] truncate">{label}</div>
                          <div className="text-[11px] text-[#65676B] truncate">{demoEmail}</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold bg-[#F0F2F5] px-2 py-0.5 rounded-full text-[#050505] group-hover:bg-[#1877F2] group-hover:text-white transition-colors shrink-0 whitespace-nowrap">
                        {tag}
                      </span>
                    </button>
                  ))}
                </div>

                {quickSchools.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-[#F0F2F5]">
                    <label htmlFor="quick-login-school-select" className="block text-[11px] font-bold text-[#65676B] mb-1.5 flex items-center gap-1.5">
                      <School className="w-3.5 h-3.5 text-[#1877F2]" /> Admin Cabang / Sekolah
                    </label>
                    <div className="flex gap-2">
                      <select
                        id="quick-login-school-select"
                        aria-label="Pilih Sekolah Branch Admin"
                        value={selectedSchoolEmail}
                        onChange={(e) => setSelectedSchoolEmail(e.target.value)}
                        className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-[#CED0D4] rounded-lg focus:outline-none focus:border-[#1877F2] text-[#050505]"
                      >
                        {quickSchools.map((s) => (
                          <option key={s.id} value={s.email}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedSchoolEmail || isLoading}
                        onClick={() => handleQuickDemo(selectedSchoolEmail)}
                        className="px-3 py-2 bg-[#1877F2] hover:bg-[#166FE5] text-white rounded-lg text-xs font-bold shrink-0 disabled:opacity-50 transition-colors"
                      >
                        Quick Login
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="text-center text-xs text-[#65676B] mt-4">
            Password demo: <code className="bg-[#E4E6EB] px-2 py-0.5 rounded-md font-semibold text-[#050505]">password123</code>
          </div>
        </div>
      </div>
    </div>
  );
}
