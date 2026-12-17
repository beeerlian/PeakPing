# Glosarium Data Lapangan PeakPing

Arti setiap kolom di file **trajectory** dan **record manual** yang direkam PeakPing.
Isi kolomnya sama di semua format export (CSV, Excel, GeoJSON). GPX hanya berisi posisi, `ele` (= `alt_msl_egm96_m`) dan waktu.

## Aturan umum

| Hal | Keterangan |
|---|---|
| File trajectory | `trajectory_<yyyyMMdd_HHmmss>.csv`, satu file per sesi Mulai–Stop. Satu baris untuk setiap fix lokasi baru (±1 per detik). |
| File record | `records.csv`, satu baris per tombol Simpan di form Catat. Semua record ada di satu file. |
| Sel kosong | HP atau GPS **tidak melaporkan** nilai itu saat baris ditulis. Kosong tidak sama dengan 0. |
| Waktu | ISO 8601 dengan zona waktu HP, contoh `2026-12-08T17:27:20.080+07:00`. |
| Angka | Selalu memakai titik desimal (`36.83`), apa pun setelan bahasa HP. |
| Satuan | Lihat akhiran nama kolom: `_m` meter, `_kmh` km/jam, `_deg` derajat, `_s` detik, `_hpa` hektopascal, `_dbhz` dB-Hz. |
| Kolom baru | Kolom baru selalu ditambahkan di ujung kanan. File lama yang kolomnya lebih sedikit tetap cocok bila dibaca menurut nama kolom. |

## Kolom khusus record manual

| Kolom | Arti |
|---|---|
| `record_time` | Waktu operator menekan Simpan. |
| `trajectory` | Nama file trajectory yang sedang merekam saat record dibuat. Kosong bila tidak ada rekaman. Dipakai untuk menghubungkan record dengan jalurnya. |
| `ruas` | Nama ruas tol yang diketik operator, misalnya `Japek` atau `MBZ`. |
| `km` | Nomor kilometer (KM) yang diketik operator. |
| `patok` | Posisi patok setelah KM, misalnya `+100`. Tanda `+` ditambahkan otomatis bila tidak diketik. |
| `arah` | Arah lajur, misalnya `Bandung` atau `Jakarta`. |
| `catatan` | Catatan bebas dari operator. |
| `fix_time` | Waktu fix GPS yang dipakai untuk record ini. Semua kolom posisi di sebelah kanannya berasal dari fix ini. |
| `fix_age_s` | Selisih detik antara fix itu dan saat Simpan. Idealnya di bawah ±2 s. Nilai besar berarti posisi sudah basi (misalnya GPS hilang di bawah jalan layang), jadi record perlu dicurigai. |

## Kolom khusus trajectory

| Kolom | Arti |
|---|---|
| `time` | Waktu fix GPS di baris itu. |

## Kolom posisi dan altitude (trajectory dan record)

Sumber utamanya adalah **fused location provider** Android dengan akurasi tinggi. Ini metode yang sama dengan Travoy ("metode 2").

| Kolom | Arti |
|---|---|
| `lat`, `lon` | Lintang dan bujur dalam derajat desimal (WGS84). Tujuh angka desimal adalah presisi tampilan, bukan akurasi. Akurasinya ada di `h_acc_m`. |
| `alt_raw_m` | Altitude mentah dari Android, yaitu tinggi di atas **elipsoid WGS84**. Bukan tinggi di atas permukaan laut. Di Jabodetabek nilainya ±18–20 m lebih tinggi daripada MSL. Nilai ini yang dibaca Travoy di Android sebelum dikonversi. |
| `alt_msl_egm96_m` | Tinggi di atas **permukaan laut rata-rata (MSL)**, dihitung dari `alt_raw_m − N`. N adalah undulasi geoid EGM96 di titik itu (±18.1 m di Cawang sampai ±19.8 m di Karawang). Ini nilai MSL utama, dan sama dengan yang dipakai Travoy setelah konversi. |
| `alt_msl_android_m` | MSL hasil hitungan Android sendiri (`mslAltitudeMeters`, Android 14 ke atas). Sering kosong karena tidak semua fix menyertakannya. Dipakai sebagai pembanding `alt_msl_egm96_m`. |
| `alt_msl_android_acc_m` | Akurasi `alt_msl_android_m` menurut Android, dalam meter. |
| `h_acc_m` | Akurasi horizontal, dalam meter. Posisi sebenarnya ada di dalam lingkaran radius ini dengan peluang ±68%. |
| `v_acc_m` | Akurasi vertikal (altitude), dalam meter, dengan peluang ±68%. Untuk membedakan MBZ dan Japek (selisih tinggi ±10–20 m), **v_acc idealnya ≤ 5 m**. |
| `speed_kmh` | Kecepatan, dalam km/jam. |
| `speed_acc_kmh` | Akurasi kecepatan, dalam km/jam. |
| `bearing_deg` | Arah gerak (heading), 0–360° searah jarum jam dari **utara sejati** (0 utara, 90 timur, 180 selatan, 270 barat). Ini arah kendaraan bergerak, bukan arah HP menghadap. **Kosong saat diam**. |
| `bearing_acc_deg` | Akurasi `bearing_deg`, dalam derajat. |
| `sats_used` | Jumlah satelit yang dipakai untuk menghitung posisi (semua konstelasi). |
| `pressure_hpa` | Tekanan udara dari sensor barometer HP. Kosong bila HP tidak punya barometer (misalnya Samsung A23). Berguna untuk perubahan tinggi relatif, misalnya saat naik ramp ke jalan layang. |
| `mock` | `1` bila lokasi berasal dari aplikasi fake GPS. Baris dengan nilai 1 **harus dibuang**. |
| `provider` | Sumber fix. Biasanya `fused`. |

## Kolom satelit (GNSS)

Status satelit yang dilaporkan chip GPS saat baris ditulis. Satelit yang memancarkan dua frekuensi dihitung **satu kali**.

| Kolom | Arti |
|---|---|
| `sats_visible` | Jumlah satelit yang terlihat atau dilacak chip, termasuk yang tidak dipakai. |
| `sats_used_gps` | Satelit GPS (Amerika) yang dipakai. |
| `sats_used_glonass` | Satelit GLONASS (Rusia) yang dipakai. |
| `sats_used_galileo` | Satelit Galileo (Eropa) yang dipakai. |
| `sats_used_beidou` | Satelit BeiDou (Tiongkok) yang dipakai. |
| `sats_used_qzss` | Satelit QZSS (Jepang, juga terlihat dari Indonesia) yang dipakai. |
| `sats_used_other` | Satelit lain yang dipakai, misalnya SBAS atau NavIC. |
| `sats_used_l5` | Satelit yang dipakai lewat sinyal frekuensi kedua (L5/E5a/B2a, ±1176 MHz). Nilai > 0 berarti HP memakai **dual-frequency**, yang biasanya lebih akurat dan lebih tahan pantulan sinyal. |
| `cn0_mean_used_dbhz` | Rata-rata kekuatan sinyal (C/N0) satelit yang dipakai. Panduan kasar: **> 35** langit terbuka, bagus. **25–35** sebagian terhalang. **< 25** lemah, misalnya di bawah dek jalan layang, di dalam gedung, atau di bawah pohon lebat. Penurunan tajam bisa jadi penanda kendaraan sedang di bawah MBZ. |
| `cn0_max_dbhz` | Sinyal terkuat di antara semua satelit yang terlihat. |

## Kolom NMEA (langsung dari chip GPS)

Diambil dari pesan NMEA chip: **GSA** untuk DOP, **GGA** untuk data fix. Hanya terisi bila chip GPS sedang punya fix. Biasanya kosong di dalam ruangan.

| Kolom | Arti |
|---|---|
| `pdop` | *Position Dilution of Precision*, kualitas susunan (geometri) satelit untuk posisi 3D. Makin kecil makin baik: **< 2** sangat baik, **2–5** baik, **> 5** buruk. |
| `hdop` | DOP horizontal, untuk lat/lon. |
| `vdop` | DOP vertikal, untuk altitude. **Paling relevan untuk pengecekan altitude.** Biasanya lebih besar dari HDOP, karena satelit tidak ada di bawah kaki. |
| `nmea_fix_quality` | Jenis fix dari GGA: `0` tidak ada fix, `1` GPS biasa, `2` DGPS/SBAS (dikoreksi), `4` RTK fixed, `5` RTK float, `6` perkiraan (dead reckoning). |
| `nmea_alt_msl_m` | Altitude MSL menurut chip GPS sendiri, dengan model geoid milik chip. Pembanding ketiga untuk `alt_msl_egm96_m`. |
| `nmea_geoid_sep_m` | Undulasi geoid (N) menurut chip. `nmea_alt_msl_m + nmea_geoid_sep_m` ≈ tinggi elipsoid. Selisih dengan N EGM96 kita menunjukkan perbedaan model geoid. |

## Kolom fix GPS murni (GPS_PROVIDER)

Fix terakhir dari **hardware GPS saja**, tanpa bantuan WiFi atau BTS. Dicatat di samping fix fused sebagai pembanding.

| Kolom | Arti |
|---|---|
| `gps_lat`, `gps_lon` | Posisi menurut GPS murni. |
| `gps_alt_raw_m` | Altitude elipsoid WGS84 menurut GPS murni. Untuk MSL, kurangi dengan N yang sama dengan baris itu, yaitu `alt_raw_m − alt_msl_egm96_m`. |
| `gps_h_acc_m`, `gps_v_acc_m` | Akurasi horizontal dan vertikal GPS murni. |
| `gps_age_s` | Selisih detik antara fix GPS murni dan fix fused di baris itu. Nilai kecil (≤ 2 s) berarti GPS hardware aktif. Nilai besar berarti chip sedang kehilangan sinyal, dan fix fused kemungkinan berasal dari WiFi atau BTS. |

## Kolom perangkat

| Kolom | Arti |
|---|---|
| `device` | Merek dan model HP, misalnya `samsung SM-A235F`. Dipakai untuk membandingkan atau menggabungkan data dari beberapa HP. |

## Tips membaca data

- **Altitude bisa dipercaya bila** `v_acc_m` kecil, `vdop` < 3, `gps_age_s` kecil, dan `cn0_mean_used_dbhz` > 30.
- **Fix dari jaringan, bukan GPS:** di dalam ruangan pernah terlihat `alt_raw_m` tetap 55.60 dengan `v_acc_m` 1.0 dan `sats_used` 0. Itu fix dari WiFi atau BTS, dan **altitudenya tidak bermakna** walaupun akurasi vertikalnya terlihat bagus. Saring dengan `sats_used` > 0.
- **Nilai satelit dan NMEA adalah kondisi terakhir saat baris ditulis.** Nilai itu bisa sedikit lebih baru atau lebih lama (< 1 s) daripada fix di baris yang sama.
