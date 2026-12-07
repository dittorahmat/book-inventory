# ADR 0026: Konsolidasi Laporan Keuangan Transfer Bank, Pivot Alokasi Multi-Target, dan Integrasi Tab Laporan

## Status
Accepted

## Konteks
1. Pada portal publik, orang tua/wali murid mengunggah satu bukti transfer bank (Struk Bayar) yang dapat dialokasikan ke pesanan buku, pesanan seragam, atau keduanya sekaligus.
2. Tim Keuangan (Finance) membutuhkan laporan terpadu untuk melakukan pencocokan 1-to-1 dengan rekening koran mutasi bank secara konsolidasi nasional (semua cabang) maupun per cabang.
3. Sebelumnya, fitur rekonsiliasi transfer berada pada sub-view `ReconciliationView` yang tab utamanya disembunyikan dari navigasi staf (`staff-tabs.ts`), sementara view laporan aktif (`SalesReportView`) hanya menampilkan agregasi omzet buku dan serah terima fisik tanpa detail mutasi resi transfer.

## Keputusan
1. **Penyatuan Navigasi ke Tab Laporan (`reports`)**:
   - Menghadirkan sub-tab "Rekonsiliasi Transfer Bank (Finance)" di dalam `SalesReportView`.
   - Mengizinkan staf finance (`branch_finance`, `finance`, `super_admin`) mengakses laporan ini dengan kontrol filter periode dan sekolah.
2. **Konsolidasi Nasional vs Cabang**:
   - Pengguna dengan peran pusat (`isCentralRole`) memiliki akses melihat seluruh cabang ("Konsolidasi Nasional / Semua Cabang") atau memilih cabang tertentu.
   - Staf keuangan cabang terkunci pada sekolah penugasannya (`lockedSchoolId`).
3. **Format Pivot Resi Transfer (1 Baris per Resi)**:
   - Data transfer disajikan berbasis resi (`paymentReceipts.id`), bukan baris alokasi granular.
   - Kolom laporan mencakup: Tanggal Transfer, Nama Siswa, NIS, Sekolah, Bank, Nomor Referensi / Resi, Total Transfer Masuk, Alokasi Buku, Alokasi Seragam, Sisa Belum Teralokasi (Unallocated), dan Status Verifikasi.
   - Ekspor Excel (.xlsx) menyajikan tabel format pivot yang sama untuk kebutuhan audit finance.

## Konsekuensi
- **Positif**:
  - Rekonsiliasi mutasi rekening koran menjadi jauh lebih cepat dan akurat.
  - Tidak menambah tab navigasi baru di antarmuka staf (tetap terpusat di `Laporan`).
- **Negatif / Hal yang Harus Diperhatikan**:
  - Query backend perlu mengagregasi alokasi buku dan seragam per receipt ID secara efisien menggunakan chunking D1 yang aman.
