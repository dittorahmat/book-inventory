# Coding & Workflow Conventions for Book Inventory

Panduan implementasi terpusat dan navigasi aturan kanonik untuk agen dan developer. Standar review (katalog gate, smell baseline, checklist UI) ada di [CODING_STANDARDS.md](./CODING_STANDARDS.md).

---

## 0. Navigasi Aturan Domain (Context Pointers)

Aturan anti-kambuh domain (§0.1+) dimodularisasi ke `docs/rules/` (ditegakkan `check:rule-pointers`, maks. 150 baris untuk `AGENTS.md`). Sebelum mengubah kode pada area terkait, **wajib baca dokumen aturan yang sesuai**:

| Domain / Area Modifikasi | Path Target Kode | File Aturan Wajib |
|---|---|---|
| **Portal Publik & UI Klien** | `src/components/portal/**`, `src/server/routes/public-*`, `src/lib/public-portal-url.ts` | [`docs/rules/portal-client.md`](./docs/rules/portal-client.md) |
| **Pesanan, Kasir & Keuangan** | `src/server/services/payment-ledger.ts`, `src/server/services/order-*`, `src/views/StudentOrdersView.tsx` | [`docs/rules/orders-payments.md`](./docs/rules/orders-payments.md) |
| **Gudang, Seragam & Logistik** | `src/server/services/stock/**`, `src/server/services/uniform/**`, `src/views/Uniform*.tsx` | [`docs/rules/logistics-stock.md`](./docs/rules/logistics-stock.md) |
| **Database & Cloudflare D1** | `src/db/**`, `drizzle/**`, `src/server/lib/d1-*`, `src/server/seed*.ts` | [`docs/rules/database-d1.md`](./docs/rules/database-d1.md) |
| **Testing, CI & Otomasi** | `test/**`, `scripts/**`, `playwright.config.ts`, `tsconfig.json` | [`docs/rules/testing-tooling.md`](./docs/rules/testing-tooling.md) |
| **Standar Review Arsitektur** | — (Dibaca saat review PR) | [`CODING_STANDARDS.md`](./CODING_STANDARDS.md) |

---

## 1. Post-Modification Quality Checklist

1. **Loop per tiket**: `bun test <file> -t "..."` untuk umpan balik cepat, cek staged diff (`bun x eslint <staged>` & nol `any`), lalu `bun run check:fast` sebelum commit (`check:all` cukup sekali per PR sebelum merge).
2. **Skema & Master D1**: jika skema berubah, jalankan `bun run db:push` & `bun run db:generate` (wajib sebelum `bun test`) → migrasi D1 remote, lalu `bun run check:d1-drift` dan `bun run check:d1-catalog`. Migrasi destruktif (`DROP`, ubah kolom breaking) pakai pola expand-contract dua PR (ADR-0013).
3. **Tipe & API**: `bun run type-check` nol error; biarkan inferensi `AppDatabase` tanpa `any`. Identifier memakai `idSchema`. Setiap file route wajib berpasangan `*.test.ts` yang memanggil router Hono (`check:route-tests --diff`).
4. **Frontend**: dilarang `fetch` tanpa penanganan error (`lib/api.ts`). Test UI meniru `StudentSearchStep.test.tsx`. Pemesanan seragam terikat gender wajib reset keranjang saat gender berubah.
5. **Tooling**: pemanggilan `read_file`/`write_file`/`edit_file` wajib memakai path absolut (`D:\development\book-inventory\...`). Isi bagian **“Perubahan perilaku”** di PR.

---

## 2. Stack, Shell & Bun Version

- **Stack**: Bun (`bun@1.2.15` untuk lockfile/build Cloudflare; ubah lockfile via `npx -y bun@1.2.15 install`), Hono + TypeScript, Drizzle ORM (SQLite / Cloudflare D1), React + Vite, R2/S3.
- **Shell (`pwsh`)**: tanpa `head`/`awk`/`wc`/`printf`/`cat`/`grep`/`tail`/`rm`/`rg`; langsung gunakan `Select-String`, `Select-Object`/`Measure-Object`, `Remove-Item`. Jika `bun` belum ada di `PATH` sandbox, gunakan `& "$env:USERPROFILE\.bun\bin\bun.exe"`. Chaining perintah di Windows wajib pakai `;` (dilarang `&&`).

---

## 3. Architecture & Domain Invariants

1. **Aggregate Inventory**: saldo buku/paket dikelola agregat (`book_stocks`, `package_stocks`); `book_items` read-only historis.
2. **Branch Isolation**: admin cabang hanya mengakses inventori sekolahnya (`current_school_id = branch_id`).
3. **Inter-school Transfers**: perpindahan buku lewat shipment formal (`draft` → `pending_dispatch` → `in_transit` → `completed`/`discrepancy`).
4. **Staff Roles**: backend di `src/server/services/access-scope.ts`; frontend di `src/lib/staff-roles.ts`; tab di `src/components/layout/staff-tabs.ts`.

---

## 4. Agent Workflow (Delegation, Lanes, CI)

1. **Retry**: delegasi gagal → coba ulang 1×, setelah itu kerjakan langsung.
2. **Branching & PR**: dilarang commit ke `main`/`master` atau commit kosong. Default sekuensial; paralel hanya jika `docs/agents/lanes.json` dideklarasikan (`CODING_STANDARDS.md` §8).
3. **CI & Merge**: pantau CI hingga hijau (`gh pr checks <id> --watch`). **Dilarang keras `gh pr merge` tanpa izin eksplisit user di chat.**

---

## 5. Test Isolation, D1 Safety & Worktree

1. `bun test` wajib di DB sementara terisolasi (`test/setup.ts`). Dilarang `db.delete(<table>)` tanpa `.where(...)` pada tabel master, dan dilarang membuat data uji (`*Test*`, `school-*`, `SUP-WF-*`) di production (`*.workers.dev`).
2. Eksekusi SQL remote D1 wajib via Bun (`bun run db:d1:exec`, `bun run db:d1:batch`, `bun run wrangler ...`), dilarang `npx wrangler` (crash Node v26 GC di Windows). Chunking `INSERT` maks. 10 baris (`check:d1-writes`), baca `inArray` pakai `selectInChunks`, dan filter wajib di `WHERE` SQL.
3. **Worktree Windows**: gunakan `bun run worktree:add <branch> <dir>`, `bun run wt <dir> <cmd>`, dan `bun run worktree:remove <dir>`. Skill `implement-spec` wajib memakai worktree (`book1`/`book2`/`book3`), dan dilarang cleanup sebelum PR direview + CI hijau + izin merge.
4. Referensi sekolah memakai `SCHOOL_IDS` (`src/server/lib/school-constants.ts`); fixture uji memakai `test-fixtures.ts` / `test/fixtures.ts`.
5. **Deploy multi-akun Cloudflare**: `wrangler.toml` sengaja tidak meng-hardcode `account_id`. Set `CLOUDFLARE_ACCOUNT_ID` sebelum `wrangler deploy`: `f09a2eb64166455bfb082af32c2ab00c` (`ditto.asnar@gmail.com`) atau `a28347a5fd37568ed80d28e9d1dbdecf` (`debroskuy@gmail.com`).

---

## 6. Maintainability, Single-Writer & Edit Discipline

- **File-size gate**: maks. **400 baris** untuk `src/**/*.ts(x)` (`check:file-size`).
- **Single-writer & Smell**: dilarang wrapper sekali pakai, helper duplikat (`check:canonical-helpers`, `check:single-writer`), kode mati (`check:dead`), hardcoded path (`check:no-hardcoded-paths`), `any`, atau silent-catch (`check:no-silent-catch`).
- **Edit anchor**: `oldString` minimal 3 baris dengan pengenal unik; dilarang jangkar satu baris generik. Pastikan nama variabel/properti hasil destructuring hook sudah dibaca sebelum mengedit JSX.

---

## 7. Quick Navigation Pointers

- **Issue tracker**: `gh` (`dittorahmat/book-inventory`) — `docs/agents/issue-tracker.md` & `docs/agents/triage-labels.md`.
- **Domain docs**: `GLOSSARY.md` + `docs/adr/` (`docs/agents/domain.md`).
- **Skill lokal**: `.agents/skills/` (`skills/` dan `.claude/skills/` adalah junction).
- **Portal publik**: `src/lib/public-portal-url.ts`, `src/components/portal/portal-tabs.ts`, `portal-api.ts`, `src/server/routes/public-*.ts`.

---

## 8. E2E Regression Guardrails

- **Uniform order list & review**: `listUniformOrders` wajib memilih `receivedAt` agar status `Diterima` ter-render; `fetchUniformOrderPayments` wajib membaca `payments` & `pendingCount` dari top-level response `GET /api/uniforms/orders/:id`.
- **Uniform gender & public tabs**: `useUniformOrder` wajib mengosongkan `visibleVariants`/`visiblePackages` saat `gender` belum dipilih; `PortalTabs` wajib `lg:flex-nowrap whitespace-nowrap` agar 4 tab tetap satu baris di desktop.
- **Auth routing**: `App.tsx` wajib mengganti `/login` menjadi `/admin` saat `session` aktif.
- **Uniform Khimar pre-selection**: `useUniformOrder` wajib membatasi pre-seleksi Khimar SD hanya untuk siswa perempuan (`s.gender === "female"`).
- **Student search min-length**: `useStudentSearch` wajib memvalidasi `query.trim().length >= 2` di klien sebelum memanggil API pencarian.
- **Uniform return empty state**: `PublicUniformReturnView` wajib menyediakan tombol `Ganti Murid` saat `orders.length === 0`.
- **Book return withdrawal toggle**: `BookReturnFormStep` wajib mereset `fieldErrors` saat toggle `Siswa Mengundurkan Diri?` berubah.
- **Books read access & dashboard fetch**: `GET /api/books` wajib memakai `requireAuthenticatedActor` (bukan `resolveLogisticsActor`) agar semua peran staf dapat membaca katalog; `DashboardView` wajib menonaktifkan `useDashboard` saat `isCentralAdmin && !drillId` atau `schoolId` belum tersedia.
- **Uniform shipment mobile padding**: `UniformShipmentSection` wajib memiliki `pb-24 md:pb-0` agar tombol aksi kartu terakhir tidak tertutup bottom navigation bar di layar sempit; `TeacherHandbooksView` wajib memiliki `pb-24` agar tombol form bawah tidak tertutup bottom navigation bar.
- **Branch package stock auto-refresh**: `InternalProcurementView` wajib me-remount `BranchPackageStockCard` saat status `shipments` berubah (via `key`) agar stok paket cabang langsung ter-refresh setelah penerimaan barang; `BranchPackageStockCard` wajib memakai `min-w-0 flex-1` pada container judul agar badge kurikulum tidak overflow.
- **Sign-out school reset**: `App.tsx` wajib mereset `setSelectedSchool(null)` saat `handleSignOut` agar `schoolId` sesi sebelumnya tidak memicu request 403 saat switch akun tanpa reload.
- **Book return min-query**: `BOOK_RETURN_MIN_QUERY` di `src/lib/book-return.ts` wajib `2` agar konsisten dengan seluruh tab portal publik.
- **Full E2E scope**: setiap pengujian E2E wajib mencakup alur transaksi penuh dari sisi pengirim DAN penerima hingga status selesai (kirim/terima paket cabang, submit portal → verifikasi/handover admin, PO inbound, rakit paket, pegangan guru kirim → terima, serta viewport mobile), bukan hanya cek tampilan atau pembuatan awal.
- **Dashboard Buku 2-Tab**: `getBookDashboardSummary` wajib memfilter `academicYear` di klausa SQL `WHERE` (dilarang filter in-memory), memakai `dueOf(order)` kanonik dari `src/lib/order-money.ts`, mengembalikan `403` saat non-`central_admin` meminta `schoolId` cabang lain, serta berbagi tipe response lewat `src/lib/dashboard-types.ts`.
- **Refactor hapus komponen**: saat mengganti view/komponen lama, jalankan `bun run check:fast` sebelum `git commit` agar temuan `check:dead`, `check:canonical-helpers`, dan `check:no-silent-catch` bisa dibereskan sekaligus dalam satu siklus.
- **Kolom skema baru di alur tulis**: setiap field baru pada `cashierPaymentSchema` / mutasi pembayaran wajib disertai test persistensi eksplisit di `*.test.ts` (tidak cukup hanya test lama lulus).
