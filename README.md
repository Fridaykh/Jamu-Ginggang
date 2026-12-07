# Jamu Ginggang — Buku Menu Digital & Tanya Mbok Jamu (Budget Rp 0)

Website UMKM **Jamu Ginggang (Sejak 1950)** dengan desain responsif ramah lansia & wisatawan asing, AI *"Tanya Mbok Jamu"* (sistem Hybrid), pemesanan WhatsApp otomatis per cabang/meja, serta Generator QR Code gratis.

## Struktur Folder
- `public/index.html` & `public/app.js` — Halaman utama responsif (HP & Laptop).
- `public/qr.html` — Halaman Generator QR Code per cabang dan meja.
- `public/data/menu.json` — Data cadangan lokal menu, cabang, harga, dan pantangan.
- `public/images/` — `logo.png` dan ilustrasi/foto jamu.
- `api/menu.js` — Pembaca menu dari Google Sheets (dengan fallback otomatis ke `menu.json`).
- `api/chat.js` — Backend AI "Tanya Mbok Jamu" (Gemini Free Tier + guardrail non-klaim medis + rate limit sesi).
- `dev-server.js` — Server lokal untuk uji coba di komputer.

## Uji Coba di Komputer Lokal
1. Buka terminal di folder `jamu-ginggang`, lalu jalankan:
   ```bash
   node dev-server.js
   ```
2. Buka di browser:
   - Menu Meja 5 Jogja: `http://localhost:3000/?cabang=jogja&meja=5`
   - Menu Cabang Jakarta 1: `http://localhost:3000/?cabang=jkt1&meja=2`
   - Generator QR Code: `http://localhost:3000/qr.html`

> Catatan: Tanpa `GEMINI_API_KEY`, tombol keluhan cepat tetap berjalan 100% dan chat bebas memakai pencocokan lokal otomatis. Jika ingin menguji Gemini AI di komputer lokal, buat file `.env.local` (lihat contoh di `.env.example`).

## Menghubungkan Google Sheets (Admin Panel Gratis)
Buat Google Sheets dengan baris pertama (header) persis seperti ini:
`id,name_id,name_en,name_zh,price,available,is_best_seller,ingredients_id,ingredients_en,ingredients_zh,benefit_id,benefit_en,benefit_zh,caution_id,caution_en,caution_zh,image`

- Pisahkan daftar bahan dengan tanda `|` (misal: `Kunyit Segar|Asam Jawa|Gula Aren`).
- Kolom `available` & `is_best_seller` isi `true` atau `false`.
- Klik **File → Share → Publish to web → pilih format CSV**, lalu salin link-nya ke variabel `MENU_SHEET_CSV_URL`.

## Deploy Gratis ke Vercel (Rp 0)
1. Upload folder `jamu-ginggang` ke repository **GitHub**.
2. Login ke [vercel.com](https://vercel.com) pakai GitHub → **Add New Project** → pilih repository tersebut.
3. Di menu **Environment Variables**, masukkan:
   - `GEMINI_API_KEY` (ambil gratis di [aistudio.google.com](https://aistudio.google.com/))
   - `MENU_SHEET_CSV_URL` (opsional, jika sudah pakai Google Sheets)
   - `WA_JOGJA` dan `WA_JKT1` (nomor WA asli kasir format `62812...`)
4. Klik **Deploy**. Setelah jadi, buka `https://namaproject.vercel.app/qr.html` untuk mencetak QR meja.
