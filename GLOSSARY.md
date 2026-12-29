**Pembelian Seragam Bertahap (Multi-Order Seragam)**:
Mekanisme di mana wali murid dapat melakukan pemesanan seragam lebih dari satu kali untuk murid yang sama pada waktu yang berbeda dengan permintaan berbeda maupun tambahan paket lagi (misalnya Order 1 berupa paket, Order 2 berupa satuan kain, Order 3 berupa seragam olahraga atau tambahan paket seragam). Setiap checkout menghasilkan pesanan terpisah (`uniform_orders`) dengan nomor order, rincian item, tagihan/pembayaran, serta pengiriman dan resi masing-masing; jika terdapat lebih dari satu pesanan `belum_dikirim` untuk NIS yang sama, impor resi massal memerlukan `orderNumber` spesifik agar tidak ambigu.
_Avoid_: Menimpa atau menggabungkan pesanan seragam lama secara otomatis, memblokir pembelian seragam kedua untuk murid yang sama, menempelkan resi massal secara acak saat ada >1 order aktif

**Pemesanan Stok Kosong (Backorder / Zero-Stock Order Permitted)**:
Kebijakan operasional pemesanan buku dan seragam di portal publik di mana saldo stok fisik gudang bernilai nol (0) tidak lagi menjadi penghalang (*non-blocking / no-stopper*) bagi orang tua untuk menyelesaikan pesanan. Pesanan tetap tercatat sah dengan status pengiriman `belum_dikirim` (dan `waiting_preparation` untuk buku), dengan angka stok fisik aktual disembunyikan sepenuhnya dari publik dan diserahkan kepada koordinasi pemenuhan tim logistik.
_Avoid_: Memblokir submit order dengan peringatan stok habis, mengekspos angka stok ke publik, menolak checkout karena shortage

**Konsolidasi Master Buku Lintas Jenjang (Cross-Grade Shared Book Master)**:
Penyatuan entitas buku fisik yang memiliki judul dan spesifikasi/harga sama menjadi satu baris master buku global (`books`), meskipun buku tersebut digunakan bersama oleh beberapa paket tingkat kelas atau jenjang yang berbeda (misalnya buku ibadah, dzikir, atau buku tulis/khat yang dipakai di SD, SMP, dan SMA). Saldo persediaan gudang fisik dihitung secara agregat, sedangkan pemetaannya ke jenjang dikelola via relasi Bill of Materials paket (`book_package_items`).
_Avoid_: Membuat duplikasi judul buku dengan sufiks jenjang buatan (misal "Buku A SD", "Buku A SMP") saat fisik barangnya identik, memecah saldo stok fisik gudang untuk barang yang sama

**Kode Buku Deterministik / Fallback ISBN (Deterministic Internal Book Code)**:
Pengidentifikasi unik internal buku berformat standar (misalnya `BK-...-<HASH>`) yang digenerate secara deterministik dari judul ternormalisasi, tingkat kelas/harga, dan algoritma hash ketika input data katalog buku dari pengguna atau spreadsheet tidak memiliki nomor ISBN resmi fisik. Menjamin idempotensi impor berkala agar tidak menghasilkan baris buku baru yang duplikat di basis data.
_Avoid_: Menggunakan UUID random tanpa identitas saat impor katalog tanpa ISBN, menghasilkan kode buku yang berbeda untuk judul yang sama di setiap impor ulang


**Ambang Batas Peringatan Stok Menipis (Configurable Low Stock Threshold)**:
Nilai batas minimum saldo persediaan yang dikonfigurasikan secara terpusat melalui `system_settings` untuk masing-masing kelompok inventaris: buku satuan (`low_stock_threshold_book`), paket buku (`low_stock_threshold_book_package`), varian seragam satuan/olahraga (`low_stock_threshold_uniform_variant`), dan paket seragam (`low_stock_threshold_uniform_package`). Digunakan untuk memicu tanda bahaya/warning operasional bagi staf logistik serta peringatan halus pada portal bila stok menipis.
_Avoid_: Ambang batas hardcoded di kode sumber, angka stok publik, notifikasi alarm tanpa konfigurasi

**Pre-seleksi Ukuran Khimar SD (Pre-selected Khimar SD Size)**:
Penetapan ukuran default secara otomatis (*pre-selection*) untuk seragam Khimar SD (akhwat) berdasarkan tingkat kelas murid: Size 1 untuk siswa kelas 1 & 2, dan Size 4 untuk siswa kelas 3 s/d 6, baik pada alur pemesanan portal publik mandiri maupun pembuatan/intake massal, dengan dropdown ukuran tetap fleksibel untuk diganti bila postur anak membutuhkan.
_Avoid_: Membiarkan dropdown Khimar SD kosong tanpa default, salah memetakan ukuran ke jenjang selain SD

**Partisi Ukuran Olahraga Sesuai Jenjang (Grade-Partitioned Sports Sizes)**:
Pembatasan opsi dropdown ukuran dan tabel panduan ukuran seragam olahraga agar hanya menampilkan rentang ukuran resmi Al-Wildan yang sesuai dengan jenjang murid bersangkutan (TK: S–XL; SD: S–4XL; SMP/SMA: S–5XL) sesuai standar size chart resmi.
_Avoid_: Menampilkan seluruh ukuran lintas jenjang di satu dropdown, ukuran SMP/SMA muncul di pilihan anak TK/SD

# Book Inventory

Inventaris buku B2B untuk logistik pendidikan: melacak eksemplar fisik antar sekolah cabang, transfer antar gudang, dan pesanan siswa.

## Language

**Paginasi Bertingkat (Tiered Table Pagination)**:
Strategi pembagian tampilan data tabular menjadi dua pendekatan: server-side pagination untuk tabel transaksi bervolume tinggi di Cloudflare D1 (`orders`, `uniform_orders`, dsb.) dengan parameter `page` dan `limit`, serta client-side pagination untuk daftar data yang di-cache lokal (`packages`, `book_stocks`, dsb.) menggunakan pemotong array terpadu.
_Avoid_: Merender ribuan baris tabel sekaligus ke DOM, infinite scroll tanpa nomor halaman di tabel audit, query D1 tanpa LIMIT untuk transaksi publik

**Navigasi Halaman Kanonik (Canonical Table Pagination UI)**:
Komponen UI standar (`TablePagination.tsx`) yang menampilkan indikator rentang baris data aktif ("Menampilkan X - Y dari Z data"), tombol Previous/Next berstatus disabled sesuai batas, serta nomor halaman aktif. Terintegrasi dengan auto-reset ke halaman 1 saat filter atau pencarian diubah.
_Avoid_: Navigasi pagination yang diimplementasikan ulang berbeda-beda di setiap view, UI pagination tanpa rincian jumlah total baris

**Pencarian Ter-debounce (Debounced Search Input)**:
Pola input pencarian teks di mana eksekusi pemfilteran atau query server ditunda selama ~300ms setelah pengetikan terakhir pengguna, dan secara otomatis mereset pointer halaman aktif kembali ke halaman 1.
_Avoid_: Memicu query/filter pada setiap keystroke tanpa jeda, membiarkan pointer halaman menggantung di luar total halaman hasil pencarian baru


**PO Konveksi Multi-Ukuran (Matrix Uniform PO Line)**:
Struktur baris pesanan produksi seragam ke mitra konveksi di mana satu model seragam (`UniformVariant`) dipesan sekaligus untuk beberapa ukuran via matriks kuantitas per ukuran (`sizeQuantities: Record<string, number>`), dengan harga satuan konveksi flat per model, yang saat dikirim ke sistem dipecah menjadi baris rincian PO per ukuran (`variantId`, `size`, `quantityOrdered`, `unitPrice`).
_Avoid_: Menggelar ratusan tombol chip seragam tanpa pencarian, input ukuran manual teks bebas yang rentan typo, baris duplikat untuk model seragam yang sama dalam satu PO

**Program (sebelumnya Kurikulum)**:
Klasifikasi peminatan, jalur studi, atau kurikulum belajar siswa (misalnya: Reguler, Tahfidz, Cambridge, Bilingual) yang menentukan komposisi Bill of Materials (BOM) paket buku dan buku satuan yang berhak dipesan siswa. Di seluruh antarmuka pengguna, label laporan, dan pesan notifikasi, istilah ini wajib menggunakan kata "Program".
_Avoid_: Kurikulum, peminatan bebas tanpa program, duplikasi label kurikulum di UI

**Rombel / Ruang Kelas (Student Classroom Section)**:
Identitas rombongan belajar atau ruang kelas penempatan siswa dalam jenjang tertentu (misalnya: `INTER 1`, `INTER 2`, `MQ 1`, `MQ 2`). Jika digabungkan dengan jenjang kelas (`gradeLevel` "1" + `rombel` "INTER 1"), membentuk nama kelas utuh (`"1 INTER 1"`). Digunakan untuk filter data murid, rekapitulasi, serta agregat summary/laporan pemenuhan dan distribusi buku maupun seragam. Bersifat opsional/nullable bagi siswa baru yang masih dalam tahap registrasi mandiri.
_Avoid_: Mencampuradukkan rombel ke dalam nama siswa, menyimpan rombel kaku tanpa relasi jenjang, membuang data rombel saat impor Excel

**Surat Jalan Pengiriman Cabang (Branch Transfer Shipment)**:
Dokumen resmi pengiriman buku/paket dari Gudang Pusat ke Sekolah Cabang. Diterbitkan dengan nomor resmi, dicetak dan dibubuhi tanda tangan & cap basah oleh Gudang Pusat sebelum dikirim. Status pengiriman ini langsung memotong saldo stok Gudang Pusat saat status menjadi `in_transit`.
_Avoid_: Pengiriman tanpa nomor resmi, pemotongan stok manual, surat jalan non-sistem

**Konfirmasi Penerimaan Cabang (Branch Delivery Checklist & Acceptance)**:
Proses verifikasi fisik oleh staf cabang saat menerima buku kiriman Gudang Pusat bersama fisik Surat Jalan. Cabang memeriksa kelengkapan barang via formulir checklist digital, menandatangani dan mencap basah fisik Surat Jalan, lalu mengunggah foto/scan bukti Surat Jalan tersebut ke sistem. Tombol konfirmasi penerimaan terkunci hingga berkas bukti diunggah; setelah dikonfirmasi, saldo stok cabang otomatis bertambah.
_Avoid_: Penerimaan sepihak tanpa bukti ttd basah, tombol terima aktif tanpa checklist

**Finance Cabang (Branch Finance Access)**:
Peran pengguna staf (`branch_finance`) dengan hak akses baca-saja (*read-only*) yang terisolasi ketat pada cabang penugasannya (`current_school_id = branch_id`). Digunakan untuk memantau rekapitulasi invoice resmi, status konfirmasi pembayaran wali murid, serta breakdown tagihan per jenjang dan program.
_Avoid_: Akses mutasi stok oleh finance, akses lintas cabang tanpa isolasi, finance merangkap kasir

**Template WhatsApp Konfirmasi Pembayaran (Configurable WhatsApp Blast Template)**:
Format pesan WhatsApp resmi yang dikonfigurasi melalui pengaturan sistem (`system_settings`) dan dikirimkan secara otomatis kepada wali murid segera setelah konfirmasi pembayaran berhasil dicatat. Memuat ucapan terima kasih, instruksi penantian jadwal pembagian buku dari sekolah, dan instruksi wajib membawa pesan tersebut sebagai bukti pengambilan fisik.
_Avoid_: Pesan hardcoded di kode sumber, blast tanpa placeholder dinamis, pesan tanpa instruksi pengambilan

**Pergantian Program Terkunci (Locked Program Change)**:
Mekanisme perubahan program belajar siswa yang dibatasi secara ketat hanya dapat dieksekusi oleh Logistik Pusat atau PIC Cabang dengan mengunggah bukti dokumen resmi persetujuan mutasi program dari pihak sekolah.
_Avoid_: Murid ganti program mandiri di portal, ganti program tanpa bukti dokumen resmi

**Retur Fisik Pergantian Program (Post-Pickup Program Change Return)**:
Prosedur khusus ketika siswa hendak berpindah program setelah buku program lama terlanjur diserahterimakan fisik (`picked_up`). Logistik Pusat atau PIC Cabang memvalidasi kondisi fisik buku lama yang dikembalikan, mengunggah bukti surat sekolah dan foto fisik buku, mencatat penerimaan retur ke stok cabang, melepaskan status serah terima pesanan lama, lalu menerbitkan pesanan program baru dengan penyesuaian dana (*Payment Re-allocation*).
_Avoid_: Ganti program tanpa retur fisik buku lama, buku lama hilang dari stok, manipulasi status pickup

**Tarik & Bongkar Paket Cabang (Branch Package Recall & Auto-Unbundle)**:
Aksi logistik pada menu Rakit Paket dengan memanfaatkan fitur Penjelajahan Stok Lintas Cabang (*Cross-Branch Stock Roaming*). Logistik Pusat dapat memilih cabang tertentu, melihat sisa stok paket terdistribusi yang belum terjual, dan menariknya kembali ke Gudang Pusat sekaligus otomatis membongkarnya (*auto-unbundle*) menjadi buku-buku satuan komponen BOM di saldo stok Gudang Pusat.
_Avoid_: Penarikan paket fiktif, pembongkaran manual satu per satu, cabang membongkar paket mandiri

**Penjelajahan Stok Lintas Cabang (Cross-Branch Stock Roaming)**:
Hak akses peninjauan dan pengelolaan saldo stok satuan (`book_stocks`) serta paket kitting (`package_stocks`) di gudang pusat maupun cabang-cabang sekolah fisik oleh role global (`central_admin` dan seluruh role logistik/gudang `LOGISTICS_ROLES`) melalui in-view selector di antarmuka tab, tanpa memanipulasi penugasan akun global di header utama.
_Avoid_: Dropdown switcher di header navbar yang menimpa penugasan sesi login, penguncian kaku tampilan stok hanya pada gudang penugasan, isolasi buta bagi pengelola logistik terpusat

**Paket Khusus Cabang (Branch-Assigned Package)**:
Penugasan paket buku ke satu atau beberapa sekolah cabang spesifik (`book_package_schools`). Paket tanpa relasi cabang berlaku universal untuk semua cabang; paket yang di-assign khusus hanya terlihat dan dapat dipesan oleh murid di sekolah cabang tersebut (contoh: paket Al-Wildan 1 berbeda kurikulum/komposisi dari Al-Wildan 4).
_Avoid_: Paket hardcoded per sekolah, duplikasi redundan paket umum

**Katalog Satuan Terkunci BOM (BOM-Locked Standalone Books)**:
Batasan pilihan buku satuan pada portal pemesanan murid di mana daftar buku yang dapat dibeli eceran dibatasi secara ketat hanya pada buku-buku yang terdaftar dalam komponen (BOM) paket kelas & sekolah murid bersangkutan, ditambah buku satuan suplemen yang secara eksplisit di-override/diizinkan oleh admin untuk jenjang/sekolah tersebut (`school_grade_allowed_books`).
_Avoid_: Katalog satuan terbuka bebas tanpa filter jenjang, pembelian buku lintas kurikulum

**Master Paket Buku (Book Package BOM)**:
Definisi katalog terpusat komponen bahan ajar per jenjang & kurikulum yang memetakan daftar buku komponen beserta kuantitasnya (Bill of Materials / BOM). Perubahan komponen buku memicu rekalkulasi harga paket terkomputasi dan secara otomatis membongkar (*auto-unbundle*) bundel fisik lama yang belum terdistribusi menjadi stok buku satuan lepas di rak gudang agar fisik barang tidak mengalami mismatch dengan BOM terbaru.
_Avoid_: Paket dinamis tanpa BOM, bundel mismatch

**Pesanan Tertimpa (Superseded Order)**:
Status pesanan gantung (buku atau seragam) yang secara resmi digantikan oleh pesanan baru dari murid yang sama (berdasarkan NIS dan domain yang sama) akibat perubahan kurikulum, ukuran, atau revisi pemesanan. Pesanan lama kehilangan alokasi fisik barangnya, dan statusnya dikunci menjadi riwayat tanpa di-hard delete.
_Avoid_: Pesanan terhapus, pesanan overwrite liar

**Penggantian Pesanan Gantung (Order Revision / Replacement)**:
Alur konfirmasi eksplisit di portal publik ketika murid dengan pesanan gantung (belum serah terima untuk buku, belum dikirim/belum ada resi untuk seragam) mengajukan pesanan baru. Pemesan memilih secara sadar untuk merevisi/mengganti pesanan lama atau membuat pesanan tambahan baru.
_Avoid_: Otomatis timpa tanpa tanya, pesanan ganda diam-diam

**Realokasi Pembayaran Antar-Pesanan (Payment Re-allocation)**:
Pemindahan alokasi dana sah (struk bank di `payment_receipts`) dari pesanan lama yang digantikan ke pesanan baru via `payment-ledger`. Jika pesanan baru lebih mahal, pesanan berstatus `partial`; jika lebih murah, selisih lebih bayar dicatat sebagai antrean refund (Refund Pending) Finance.
_Avoid_: Uang menguap, double bayar, hapus struk bank

**Surat Pengunduran Diri Murid**:
Dokumen resmi pengunduran diri siswa yang wajib diunggah oleh orang tua/wali murid saat mengajukan pembatalan pesanan buku atau seragam di portal publik; menjadi syarat mutlak bagi verifikasi gudang sebelum pelepasan alokasi fisik barang.
_Avoid_: Surat keterangan biasa, form pembatalan lisan

**Slip Bukti Pengembalian Barang**:
Dokumen tanda terima digital bernomor resmi (`RET-B-*` untuk buku, `RET-U-*` untuk seragam) yang digenerate otomatis oleh sistem saat gudang menyetujui pembatalan/pengembalian fisik siswa mundur; menjadi instrumen bukti sah yang dibawa wali murid ke bagian Finance untuk pencairan dana refund.
_Avoid_: Kuitansi manual, memo finance informal

**Pembatalan Siswa Mundur (Student Withdrawal)**:
Alur pembatalan pesanan terpadu akibat siswa batal mendaftar atau mengundurkan diri dari sekolah. Memisahkan secara tegas wewenang fisik (Gudang memverifikasi keabsahan surat/resi pengembalian, menyetujui di sistem, melepas alokasi fisik barang menjadi stok bebas, dan menerbitkan slip resmi) dan wewenang finansial (Finance mencairkan refund dana berdasarkan slip resmi via payment ledger).
_Avoid_: Pembatalan sepihak kasir, refund tanpa bukti pengembalian fisik

**Pelepasan Alokasi Fisik (Stock Unassign)**:
Pengembalian otomatis ikatan unit fisik buku (bundel paket `package_items` maupun buku satuan `book_items`) dari pesanan yang dibatalkan kembali menjadi stok bebas cabang/gudang dalam batch transaksi yang sama, sehingga langsung tersedia untuk dialokasikan ke siswa lain.
_Avoid_: Stok menggantung, penghapusan data fisik tanpa unassign

**Tiket Penukaran Seragam**:
Permohonan pergantian seragam olahraga (tukar ukuran / jenis karena salah kirim) yang diajukan wali murid via portal dengan bukti resi pengiriman retur ke Gudang Pusat; diverifikasi kondisi fisiknya oleh gudang sebelum unit pengganti dikirim kembali ke siswa.
_Avoid_: Retur bebas seragam, refund seragam dipakai

**Umpan Balik Validasi Formulir (Form Validation Feedback Loop)**:
Pola interaksi formulir di portal publik dan antarmuka admin di mana tombol aksi tidak dinonaktifkan secara pasif saat isian belum lengkap, melainkan tetap responsif ketika ditekan. Jika terdapat input yang kurang atau tidak memenuhi spesifikasi, sistem seketika menampilkan garis batas peringatan, pesan bantuan eksplisit (misal: jumlah digit yang dibutuhkan, format telepon yang valid, atau kelengkapan berkas bukti), banner ringkasan kesalahan, serta memfokuskan kursor secara otomatis ke elemen pertama yang tidak valid.
_Avoid_: Tombol submit lumpuh tanpa keterangan, form hening tanpa reaksi, penolakan diam-diam tanpa pesan spesifik


**Alamat Retur Gudang Pusat**:
Alamat resmi gudang logistik pusat yang dikonfigurasi pada pengaturan sistem (`system_settings`) dan disajikan secara publik kepada orang tua murid sebagai alamat tujuan pengiriman barang retur/penukaran.
_Avoid_: Alamat cabang penukaran, alamat kirim manual

**Khimar SD Berukuran (Sized Primary School Khimar)**:
Varian seragam penutup kepala khusus jenjang SD (akhwat) yang memiliki klasifikasi ukuran bertingkat: Size 1 (untuk kelas 1–2) dan Size 4 (untuk kelas 3–6). Dikelola secara terpisah dari kain harian tanpa ukuran (`"—"`), dengan alokasi dan pengurangan stok fisik mandiri per ukuran. Varian khimar jenjang lain (TK, SMP, SMA) tetap diklasifikasikan sebagai kain harian tanpa pilihan ukuran.
_Avoid_: Menjadikan khimar SD kain tanpa ukuran, menerapkan ukuran 1 dan 4 ke jenjang selain SD

**Alamat Pengiriman Terstruktur (Structured Shipping Address)**:
Komposisi alamat pengiriman paket seragam yang dikumpulkan melalui formulir modular wajib isi: Nama Penerima, Nomor Telepon/WhatsApp, Nama Jalan, RT, RW, Nomor Rumah, Kelurahan, Kecamatan, dan Kota. Disimpan dalam bentuk snapshot teks terformat deterministik pada `homeAddressSnapshot` untuk keperluan cetak label dan verifikasi logistik.
_Avoid_: Alamat teks bebas satu baris di portal publik seragam, isian alamat tidak lengkap

**Unggah Massal Resi Pengiriman (Bulk Courier Resi Ingestion)**:
Fasilitas input massal nomor resi kurir oleh staf logistik melalui data tabular/CSV dengan format `NIS | NAMA | Resi`. Dilengkapi tahap verifikasi awal (preview & review) yang mencocokkan NIS dan nama siswa dengan pesanan seragam berstatus `belum_dikirim` sebelum melakukan pembaruan status pengiriman menjadi `sudah_dikirim`.
_Avoid_: Input nomor resi satu per satu tanpa alternatif massal, update resi tanpa validasi kesesuaian nama siswa

**Template WhatsApp Pesanan Seragam (Configurable Uniform Order WhatsApp Template)**:
Pola pesan teks notifikasi WhatsApp yang dikonfigurasikan melalui pengaturan sistem (`system_settings`) dengan kunci kanonik `uniform_order_wa_template`. Dikirimkan secara otomatis kepada wali murid setelah pengisian formulir pemesanan seragam selesai, memuat ucapan terima kasih dan ringkasan pesanan tanpa tautan pelacakan kurir publik.
_Avoid_: Teks notifikasi seragam hardcoded, notifikasi memuat tautan pelacakan otomatis jika pelacakan resi ditangani manual logistik

**Bukti Pengambilan**:
Dokumen / tanda terima resmi dengan kode konfirmasi unik (digenerate instan saat submit form publik konfirmasi pembayaran dan dikirim ke nomor WhatsApp manual inputan wali murid) yang wajib ditunjukkan ke admin cabang untuk serah-terima buku/paket fisik. Berfungsi sebagai instrumen rekonsiliasi mandiri yang mengizinkan penyerahan buku baik untuk status lunas (`paid`), cicilan (`partial`), maupun beasiswa (`scholarship_approved`).
_Avoid_: Invoice wali, bukti bayar manual, penahanan buku cicilan

**Rekonsiliasi Gudang**:
Pencatatan dan audit berkala atas status pembayaran buku (lunas, parsial, beasiswa, atau diskon) yang mendampingi penyerahan fisik, difasilitasi oleh nomor Surat Jalan Serah Terima (`SJ-SERAH`) tanpa memblokir hak siswa menerima bahan ajar.
_Avoid_: Kasir verifikasi gerbang, validasi serah terima kaku

**Surat Keterangan Finance**:
Dokumen otorisasi dari bagian Finance (diunggah bersama/sebagai ganti bukti transfer) yang memicu flag khusus admin (cicilan parsial atau pembayaran ditunda) sehingga Bukti Pengambilan buku tetap dapat terbit dan buku dapat diserahkan ke siswa.
_Avoid_: Disposisi lisan, memo finance informal

**Inventory Paket Cabang**:
Saldo fisik paket buku/seragam terkemas (bundle unit) yang disimpan dan dilacak di tingkat cabang (hasil kiriman Gudang Pusat via IPO/Transfer), siap diserahkan utuh ke siswa tanpa proses perakitan di cabang.
_Avoid_: Rakit cabang, stok bayangan

**Book**:
Buku katalog (judul + harga dasar), bukan eksemplar fisik.
_Avoid_: Item, copy

**Book Item**:
Satu eksemplar fisik dengan barcode unik dan sekolah penempatan saat ini.
_Avoid_: Book copy, stock unit

**Transfer Shipment**:
Perpindahan formal eksemplar antar sekolah (`draft` → `pending_dispatch` → `in_transit` → `completed` / `discrepancy`).
_Avoid_: Transfer, mutation

**Supplier PO**:
Dokumen pengadaan buku dari gudang pusat ke penerbit/supplier eksternal (nomor `PO-…`, alur `draft` → `printed` → `signed_uploaded` → `sent` → `received`).
_Avoid_: PO supplier, purchase order manual

**Internal PO**:
Pesanan paket buku dari sekolah cabang ke gudang pusat (nomor `IPO-…`, status `submitted` → `partial_fulfilled` → `completed`), dipenuhi lewat surat jalan pengiriman internal.
_Avoid_: IPO, pesanan cabang

**YAGNI**:
Disiplin hapus kode mati dan kanonikalisasi helper ke modul kanonik, tanpa fitur spekulatif.
_Avoid_: Generalisasi dini, future-proofing

**One-liner**:
Guard/loop setara yang ditulis sebagai `map`/`filter`/`reduce`/`??`/`||`/ternary satu baris tanpa mengubah perilaku.
_Avoid_: Verbose guard, helper sekali-pakai

**Chunked Insert**:
Satu statement `INSERT ... VALUES` maksimal 10 baris, dieksekusi sekuensial agar lolos batas bound-parameter D1.
_Avoid_: Bulk insert, multi-row besar

**Write Batch**:
Tulis induk+anak atomik via satu `db.batch()` di D1 dengan fallback sekuensial di bun-sqlite; `Promise.all` untuk tulis dilarang.
_Avoid_: Concurrent write, parallel insert

**Pencarian Partisi**:
Pencarian substring (`LIKE '%q%'`) yang didahului kesetaraan terindeks (`school_id = ?`); "Salsa" tetap ketemu "Annisa Salsabila" dalam satu sekolah tanpa pindai global.
_Avoid_: Pencarian global, substring tanpa sekolah

**Pindai Penuh**:
Eksekusi `SCAN` tanpa indeks: `SELECT`-all + filter JS atau `LIKE '%q%'` tanpa `schoolId`. Dilarang oleh §11 kecuali katalog kecil.
_Avoid_: Full table scan, filter memori

**FTS**:
Pencarian full-text SQLite (virtual table + trigger) dengan query token-prefix (`salsa*`); hanya Tahap 2 untuk pencarian global bervolume, bukan default.
_Avoid_: LIKE persen-depan global, pencarian fuzzy spekulatif

**Refund**:
Pengembalian dana + restorasi satu baris stok fisik (`RFD-*`) atas komplain buku yang disetujui (`book_returns` → `refunded` + `refundAmount`).
_Avoid_: Retur dana manual, void pembayaran

**Rakit Bundling**:
Perakitan paket buku fisik dari stok satuan lepas sesuai BOM (`book_package_items`), hanya di gudang pusat.
_Avoid_: Perakitan manual, mencampuradukkan dengan SPK (Beasiswa/Diskon)

**SPK (Beasiswa / Diskon SPK)**:
Potongan harga, dispensasi, atau beasiswa resmi pada tagihan buku siswa yang mengurangi nilai tagihan bersih (`DISCOUNT SPK (-)`). Dicatat sebagai pengurang nominal di ringkasan dashboard (`QTY` dan `NOMINAL` negatif).
_Avoid_: Menyamakan SPK dengan Rakit Bundling gudang, potongan tanpa catatan alasan/otorisasi

**Kategori Penerima Buku**:
Klasifikasi penerima pada ringkasan dan rekapan pembagian buku menjadi tiga kelompok: `Murid Baru` (siswa baru/pindahan), `Kenaikan` (siswa lanjutan naik kelas), dan `Satuan` (pembelian buku eceran non-paket).
_Avoid_: Mencampuradukkan pembelian paket dan satuan dalam satu angka

**Rekening Tujuan**:
Klasifikasi akun bank penerima dana pembayaran buku siswa pada laporan dashboard: `Virtual Account` (`VA`) dan `Rekening Pembangunan`.
_Avoid_: Rekening tidak terklasifikasi, menggabungkan VA dan Rekening Pembangunan tanpa penanda

**Tidak Ambil Buku**:
Kategori pada rekapan distribusi buku untuk siswa terkonfirmasi yang tidak atau belum memiliki pesanan buku aktif pada periode berjalan (bukan status mutasi order baru).
_Avoid_: Status order fiktif, menghapus siswa dari total terkonfirmasi

**Bongkar Paket**:
Pengembalian paket rakitan yang tak terpakai menjadi stok satuan lepas (wajib alasan).
_Avoid_: Unbundle manual, retur paket

**Surat Jalan Pemasok**:
Nomor surat jalan dari supplier saat penerimaan PO; duplikat per PO ditolak.
_Avoid_: Delivery note manual, SJ supplier ganda

**Surat Jalan Internal**:
Nomor surat jalan administratif gudang ke cabang; tidak menggerakkan stok fisik — gerakan fisik lewat Transfer Shipment tertaut.
_Avoid_: SJ transfer, surat jalan fisik

**Surat Jalan Serah-Terima**:
Nomor serah-terima paket/satuan-ambil ke siswa saat handover ambil-langsung di sekolah (`SJ-SERAH-*`); tidak dipakai untuk kirim-rumah.
_Avoid_: Resi kurir, SJ pengiriman rumah

**Kirim-Rumah Satuan**:
Distribusi buku satuan ke alamat rumah per order dengan flag `belum_dikirim` → `sudah_dikirim` oleh gudang; ongkir + resi diinput manual gudang, invoice dikirim setelah ongkir terisi (ongkir 0 sah bila ada resi). Paket-ambil tetap diambil di sekolah; paket-kirim ke rumah wajib ongkir sebelum serah-terima.
_Avoid_: Ekspedisi, SJ-SERAH satuan

**Kirim-Rumah**:
Distribusi seragam ke alamat rumah per order dengan flag `belum_dikirim` → `sudah_dikirim` oleh gudang; ongkir + resi diinput manual gudang, invoice dikirim setelah ongkir terisi.
_Avoid_: SJ-SERAH, ekspedisi

**Sisa Stock**:
Stok cabang yang tak terbagi ke siswa; penarikannya memakai pola transfer generik cabang → gudang, tanpa endpoint khusus.
_Avoid_: Pull otomatis, penarikan terjadwal

**Penyesuaian Selisih**:
Penetapan status selisih atas baris berkondisi non-baik (`damaged`/`missing`) saat penerimaan, dengan mutasi stok yang mengikuti.
_Avoid_: Adjust manual, koreksi diam-diam

**Ambil Langsung**:
Model distribusi v1: paket selalu diambil di sekolah dengan berita serah-terima; satuan-ambil juga di sekolah, satuan-kirim ikut Kirim-Rumah Satuan. Tanpa kurir, ongkir, atau pelacakan.
_Avoid_: Delivery paket ke rumah, ekspedisi

**Seragam**:
Katalog varian seragam (bukan buku): kain harian atau olahraga jadi, dibedakan gender × jenjang.
_Avoid_: Pakaian umum, uniform

**Kain Harian**:
Paket kain seragam harian per gender (L/P) × jenjang, tanpa ukuran; pakaian jadi bukan kain harian.
_Avoid_: Seragam harian jadi

**Olahraga Jadi**:
Pakaian olahraga jadi bersize (subset S–10L per jenjang) dengan file size chart per varian.
_Avoid_: Seragam olahraga kain

**Paket Seragam**:
Bundel 1 kain harian + 1 olahraga (gender × jenjang × size), dirakit di gudang pusat.
_Avoid_: Paket campuran bebas

**Kirim-Rumah**:
Distribusi seragam ke alamat rumah per order dengan flag `belum_dikirim` → `sudah_dikirim` oleh gudang; ongkir + resi diinput manual gudang, invoice dikirim setelah ongkir terisi.
_Avoid_: SJ-SERAH, ekspedisi

**Tukar Ukuran**:
Exchange olahraga belum-dipakai ≤14 hari (size lama kembali ke stok, size baru keluar); kain yang sudah dipotong = final sale kecuali cacat.
_Avoid_: Retur tukar umum

**Refund Seragam**:
Dana kembali atas order seragam (cacat/gagal kirim), terpisah dari Tukar Ukuran.
_Avoid_: Void, retur dana manual

**Klaim Cabang**:
Snapshot rekonsiliasi gudang → cabang per periode + sekolah (nomor `CLM-*`, bisa lock); tukar/refund pasca-lock masuk periode berikut.
_Avoid_: Tagihan manual, invoice campur

**Struk Bayar**:
Satu bukti transfer bank milik murid, dicatat sekali; identitasnya (bank, nomor referensi) unik dan dipecah menjadi Alokasi lintas order. Pembagian di luar buku (SPP, uang gedung) tidak dicatat aplikasi.
_Avoid_: Bukti per order, pembayaran ganda

**Alokasi**:
Porsi satu Struk Bayar yang dibebankan ke satu order (`buku` | `seragam`); totalnya tidak boleh melebihi nominal struk.
_Avoid_: Split manual, nominal buku

**Tagihan Cabang**:
Kewajiban cabang ke gudang per order (`TGH-*`): `open` sampai ongkir diinput, lalu `final` dan masuk klaim periode; nilainya barang + ongkir pass-through, bukan omzet.
_Avoid_: Invoice wali, tagihan manual

**WPR**:
Buku Weekly Progress Report 750rb, wajib di BOM semua paket buku dan ditagihkan ke order satuan yang belum punya order paket (termasuk beasiswa). Bukan stok fisik rakitan: dikecualikan dari konsumsi stok saat kitting.
_Avoid_: Fee admin, buku opsional

**Invoice WhatsApp**:
Tagihan satuan dikirim gudang via WA Meta Official setelah ongkir diinput; memuat link konfirmasi `/bayar/buku|seragam/:token` untuk bayar lunas/bertahap termin bebas.
_Avoid_: Tagihan kertas, invoice tanpa link bayar

**Tahap Seragam**:
Status order seragam turunan: pemesanan (belum invoice) → tagihan (invoice terkirim) → konfirmasi (parsial) → lunas.
_Avoid_: Status kirim, status bayar mentah

**Reject**:
Flag ok/reject barang: eksemplar buku via `is_rejected` per barcode; seragam via catatan `uniform_rejects` (varian-size + qty + alasan).
_Avoid_: Kondisi rusak, retur publik

**Push Distribution**:
Distribusi massal satu arah dari Gudang Pusat ke cabang di awal tahun ajaran berbasis kuota siswa aktif (Cap Max) per jenjang (`students.gradeLevel`) tanpa mewajibkan PO internal dari cabang.
_Avoid_: Pengiriman sepihak tanpa kuota, PO massal

**Rekonsiliasi Akhir Periode**:
Audit fisik stok buku di rak cabang pada penutupan periode ajaran: membandingkan Inbound yang sudah diterima (`internalShipments.status` delivered/received/completed) dikurangi penyerahan selesai ke siswa (`studentBookOrders.fulfillmentStatus = 'picked_up'`) terhadap sisa fisik aktual.
_Avoid_: Rekonsiliasi nominal saja, audit parsial

**Berita Acara & Memo Tagihan**:
Dokumen formal hasil audit rekonsiliasi akhir periode (`BA-RECON-*`): mencatat sisa fisik yang ditarik ke gudang pusat dan menagihkan selisih kehilangan buku ke Finance Cabang berbasis harga jual resmi paket/buku (`bookPackages.price`).
_Avoid_: Denda informal, nota lisan

**Serah-Terima Paket (Handover)**:
Proses penyelesaian pesanan buku/paket di mana Admin Cabang menyerahkan fisik bundel paket ke siswa/wali dengan menerbitkan nomor Surat Jalan serah terima (`SJ-SERAH-*`). Pemotongan saldo fisik bundel paket (`package_items`) di cabang terjadi saat titik ini (`fulfillmentStatus = 'picked_up'`), bukan saat submit order di portal publik.
_Avoid_: Pengurangan stok saat submit, serah terima lintas cabang tanpa transfer

**Isolasi Stok Cabang**:
Prinsip kepemilikan persediaan fisik di mana Admin Cabang hanya dapat menyerahkan paket/eksemplar yang berstatus tersedia di sekolahnya sendiri (`current_school_id = branch_id`). Pemenuhan kebutuhan paket antar cabang wajib melalui mutasi pengiriman resmi (`TRF-*`) sebelum fisik dapat diserahterimakan.
_Avoid_: Pinjam stok lisan, handover lintas cabang langsung

**Pengiriman Rutin Via Surat Jalan**:
Pengiriman paket buku dari Gudang Pusat ke Cabang yang diterbitkan secara langsung tanpa didahului Internal PO (IPO) cabang (`internal_shipments` dengan `internalPoId: null`), berstatus awal `in_transit`, dan dikonfirmasi penerimaan fisiknya oleh staf cabang lewat checklist Surat Jalan masuk untuk menambah saldo Inventory Paket Cabang.
_Avoid_: Pengiriman manual bebas, kiriman ad hoc tanpa surat jalan, mutasi lisan

**Pesanan Pegangan Guru (Teacher Handbook Order)**:
Permintaan buku satuan oleh staf cabang melalui Dashboard Staf untuk kebutuhan mengajar guru di cabang tersebut, menggunakan master katalog buku dan stok Gudang Pusat yang sama dengan buku reguler. Dapat direvisi atau dibatalkan oleh cabang selama belum berstatus `in_transit`.
_Avoid_: Pemesanan guru lewat Portal Publik wali murid, pencampuran pesanan guru ke pesanan siswa

**Alokasi Guru (Teacher Allocation)**:
Rincian peruntukan buku pada Pesanan Pegangan Guru yang mencakup nama guru, jenjang/kelas/rombel, dan jumlah eksemplar. Diisi saat pembuatan pesanan dan dapat dialihkan ke guru lain di cabang yang sama setelah buku diterima di cabang.
_Avoid_: Alokasi anonim tanpa nama guru, retur ke Pusat setelah diterima cabang

**Surat Jalan Gabungan (Combined Branch Transfer Shipment)**:
Surat Jalan pengiriman dari Gudang Pusat ke Cabang yang dapat memuat item reguler (buku/paket siswa) sekaligus item Pesanan Pegangan Guru dalam satu pengiriman fisik, dengan pemisahan alokasi sehingga buku Pegangan Guru tidak bercampur dengan stok jual siswa di cabang.
_Avoid_: Mencampur stok Pegangan Guru ke saldo stok jual siswa cabang

**Settlement Tagihan Cabang (Branch Handbook Settlement)**:
Penagihan B2B resmi kepada sekolah cabang atas Pesanan Pegangan Guru berdasarkan harga master buku dan jumlah aktual yang dikirim/diterima cabang. Pelunasannya dicatat melalui unggah bukti transfer cabang dan diverifikasi oleh Finance Pusat, serta dipantau di Dashboard dan Laporan Finance.
_Avoid_: Penagihan berdasarkan jumlah pesan awal saat ada selisih kirim, pelunasan tanpa verifikasi Finance Pusat
