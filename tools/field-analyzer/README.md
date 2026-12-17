# PeakPing Field Analyzer

Web lokal (Vite + React, Plotly, Leaflet) untuk menganalisis dan membandingkan CSV trajectory (`trajectory_*.csv`) dan record manual (`records.csv`) dari PeakPing. Semua diproses di browser; tidak ada data yang diunggah. Hanya ubin peta (OSM / Esri / Carto) yang butuh internet.

## Menjalankan

Butuh Node.js 20+.

```bash
cd tools/field-analyzer
npm install        # sekali saja
npm run dev        # buka http://localhost:5173 otomatis
```

Muat CSV dengan tombol **+ Muat CSV** / **+ Muat folder** atau seret file/folder ke jendela. Bisa banyak file sekaligus, dari HP berbeda. File dikelompokkan per **grup**: nama folder, atau awalan nama file sebelum ` - ` (mis. `mbz a - samsung SM-F956B.csv` → grup `mbz a`), atau rute di nama `traj_<rute>_<device>.csv` (mis. `traj_MBZA_samsung-SM-F956B.csv` → grup `MBZA`). Baris **Grup** di atas: klik pil grup untuk menampilkan/menyembunyikan grup itu di semua tab (✓ = semua file tampil, – = sebagian). **Daftar file** (bisa dibuka/tutup) untuk memilih file satu per satu, mengganti grup, atau menghapus. Grafik altitude terhadap waktu, terhadap jarak, dan altitude per posisi punya checklist sendiri (**Tampil di grafik ini**), jadi misalnya Xiaomi di mbz a bisa dibandingkan langsung dengan Samsung di japek a tanpa mengubah tab lain. **Sumber posisi** (fused / GPS murni) dan **Sumber altitude** berlaku untuk semua tab. Tombol **Coba data demo** memuat data sintetis (dua HP di satu mobil) untuk mencoba semua grafik.

`npm run build` membuat versi statis di `dist/` (jalankan dengan `npm run preview`). `npm test` menguji `src/analysis.js`.

## Isi

| Tab | Isi |
|---|---|
| Ringkasan | Kartu per file, peringatan kualitas data, tabel ±40 metrik berdampingan (altitude, akurasi, satelit, heading, celah data) |
| Altitude per Posisi | Semua trajectory diproyeksikan ke satu jalur referensi, jadi altitude dibandingkan menurut tempat (km sepanjang jalur), bukan waktu. Median per bin per grup atau per file, **posisi lateral** (jarak menyamping dari jalur referensi, + = kiri), selisih altitude & lateral terhadap pembanding dengan persentase **bin ambigu** (lateral < 5 m dan altitude < 8 m: ruas tidak bisa dibedakan), dan cek altitude di satu posisi (klik peta/grafik atau ketik lat, lon) |
| Peta | Sub-tab **Trajectory** dan **Manual**. Mode tampilan: Lokasi, Altitude (garis berwarna), Bearing (warna + panah arah), Kombinasi (titik/panah: warna = altitude, arah = bearing). Panel **Sumber data**: tiap sumber = file + posisi (fused / GPS murni) + sumber altitude, dengan preset Fused vs GPS murni dan Semua sumber altitude. Komparasi terhadap sumber referensi (trajectory: menurut waktu; record: menurut ruas/KM/patok/arah) berupa tabel Δaltitude/jarak/bearing dan grafik. Untuk trajectory juga ada grafik **Altitude per posisi** dan **Selisih altitude per posisi**: tiap sumber diproyeksikan ke jalur sumber referensi, median per 50 m, jadi rekaman di waktu berbeda tetap sejajar menurut tempat. Klik jalur/titik untuk melihat nilai semua sumber pada waktu/titik itu. Peta dasar bisa satelit |
| Altitude | Waktu (pita ±v_acc) & profil jarak, box/histogram, selisih sumber MSL (Android/NMEA/GPS murni), barometer, v_acc, VDOP, grade, laju vertikal, geoid |
| Lokasi & Sinyal | h_acc, DOP, jarak fused–GPS murni, kecepatan, satelit per konstelasi, C/N0, interval fix |
| Heading / Bearing | Rose, bearing & akurasinya vs waktu, bearing vs arah dari posisi, laju belok, statistik sirkular |
| Komparasi Device | File lain diinterpolasi ke waktu trajectory referensi: Δaltitude (bias, SD, RMS, p95), jarak antar HP, Δbearing, peta selisih |
| Record Manual | Altitude per KM/patok, usia fix, titik yang sama antar HP (selisih altitude & posisi), tabel semua record |

Filter global: sumber altitude, buang fix tanpa satelit, batas h_acc / v_acc, tampil/sembunyi per file. Arti kolom: `docs/field-data-glossary.md`.

## Struktur

- `src/analysis.js` — parsing CSV dan semua perhitungan (tanpa DOM), diuji `analysis.test.js`
- `src/demo.js` — generator data demo
- `src/ui.jsx` — format angka, pembungkus Plotly, peta Leaflet
- `src/MapTab.jsx` — tab Peta (mode tampilan, sumber data, komparasi)
- `src/PosTab.jsx` — tab Altitude per Posisi (proyeksi ke jalur referensi, cek posisi)
- `src/tabs.jsx` — komponen tab lainnya; `src/App.jsx` — muat file, filter, navigasi

Kolom CSV baru dari `FieldLog` tetap terbaca (dibaca menurut nama), tapi baru muncul di analisis setelah ditambahkan di `analysis.js` / `tabs.jsx`.
