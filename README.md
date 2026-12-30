# KiraKira — Bajet Gaji, Komitmen & Penjejak Hutang (PWA)

Aplikasi Progressive Web App (PWA) *mobile-first* dalam Bahasa Melayu (dengan sokongan dwibahasa BM/EN) untuk mengurus gaji bulanan, komitmen tetap, hutang, analisis DSR, dan penyegerakan awan menggunakan **Google Sheets**.

## Ciri Utama
- **Kunci Biometrik & PIN**: Skrin kunci automatik menggunakan **WebAuthn** (Cap Jari / Face ID) dan pad kekunci PIN 4–6 digit (dihash dengan SHA-256).
- **Bajet Bulanan & Komitmen**: Rekod Gaji Bersih, Pendapatan Sampingan, serta komitmen mengikut kategori (`Tetap`, `Hutang`, `Berubah`, `Simpanan`), lengkap dengan fungsi **Salin Komitmen Tetap ke Bulan Baru**.
- **Analisis Visual & DSR**: Kad ringkasan **Baki Bersih (Selamat Belanja)**, carta Chart.js (Agihan Kategori & Trend 6 Bulan), dan kiraan automatik *Debt Service Ratio (DSR)*.
- **Peringatan Bil**: Seksyen *Perlu Dibayar Segera (≤ 3 Hari)*, Web Notifications API, dan muat turun fail kalendar `.ics`.
- **Offline-First + Google Sheets DB**: Simpanan pantas melalui `localStorage` dengan butang manual & penyegerakan automatik ke Google Sheets apabila *online*.

## Struktur Fail
- `index.html` — Aplikasi penuh satu fail (HTML + CSS + JS).
- `manifest.json` — Konfigurasi pemasangan PWA.
- `sw.js` — Service Worker untuk sokongan luar talian (*offline*).
- `Code.gs` — Skrip backend Google Apps Script (`doGet` & `doPost`) untuk Google Sheets.

## Cara Sambung ke Google Sheets
1. Buka satu **Google Sheet** baharu → klik **Extensions → Apps Script**.
2. Salin keseluruhan kod dalam `Code.gs`, tampal ke dalam editor Apps Script, dan klik **Save**.
3. Klik **Deploy → New deployment** → pilih jenis **Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
4. Klik **Deploy**, benarkan akses, dan salin URL Web App (`https://script.google.com/macros/s/.../exec`).
5. Buka aplikasi **KiraKira** → tab **Tetapan** → tampal URL tersebut dan tekan **Simpan URL & Sync ke GSheet Sekarang**. Tab `Incomes`, `Commitments`, dan `DeletedLog` akan dibina secara automatik.
