<div align="center">

<img src="./public/favicon.svg" width="64" height="64" alt="Logo ReadBIO" />

# ReadBIO

**Website CV & portofolio online pribadi — rapi, cepat, dan mudah diedit tanpa perlu ngoding.**

Pembuatan ulang (*recreate*) tidak resmi (*unofficial*) dan *open-source* dari **Read.cv** — platform pembuat CV & portofolio online agar siapa saja—termasuk pengguna awam—bisa membuat situs CV minimalis, mengeditnya secara visual lewat dashboard bawaan, lalu mempublikasikannya ke internet secara gratis.

<p>
  <a href="#pratinjau-website">Pratinjau</a> •
  <a href="#daftar-isi">Daftar Isi</a> •
  <a href="#opsi-1-langsung-online-lewat-vercel">Langsung Online</a> •
  <a href="#opsi-2-coba-di-komputer-sendiri">Coba di Laptop</a> •
  <a href="#pertanyaan-yang-sering-ditanyakan">FAQ</a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-19-171717?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-171717?style=flat-square&logo=typescript&logoColor=3178C6" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-171717?style=flat-square&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Deploy-Vercel_Ready-171717?style=flat-square&logo=vercel&logoColor=white" alt="Vercel Ready" />
  <img src="https://img.shields.io/badge/License-MIT-171717?style=flat-square" alt="Lisensi MIT" />
</p>

**Bahasa:** [🇬🇧 English](./README.md) · 🇮🇩 Bahasa Indonesia

</div>

---

## Pratinjau Website

<p align="center">
  <img src="./docs/screenshots/cv-page.png" alt="Preview Utama ReadBIO" width="100%" />
</p>

| Owner Dashboard & Live Preview (`/admin`) | Halaman Tulisan (`/writing/:slug`) |
| :---: | :---: |
| <img src="./docs/screenshots/admin-dashboard.png" alt="Owner Dashboard ReadBIO" width="100%" /> | <img src="./docs/screenshots/writing.png" alt="Halaman Tulisan ReadBIO" width="100%" /> |

---

## Daftar Isi

Pilih bagian yang ingin Anda baca terlebih dahulu:

1. [Pratinjau Website](#pratinjau-website) — Tempat menaruh screenshot tampilan web & dashboard
2. [Apa Itu ReadBIO?](#apa-itu-readbio) — Penjelasan singkat dengan bahasa sederhana
3. [Fitur Utama](#fitur-utama) — Kemampuan yang sudah tersedia di ReadBIO
4. [Pilih Cara Memulai](#pilih-cara-memulai) — Perbandingan langsung online vs. coba di laptop dulu
5. [Opsi 1: Langsung Online lewat Vercel](#opsi-1-langsung-online-lewat-vercel) — Paling praktis, tanpa perlu instal aplikasi coding
6. [Opsi 2: Coba di Komputer Sendiri](#opsi-2-coba-di-komputer-sendiri) — Jalankan secara pribadi di laptop/PC Anda
7. [Cara Mengisi CV Lewat Dashboard](#cara-mengisi-cv-lewat-dashboard) — Panduan singkat mengisi profil di `/admin`
8. [Pertanyaan yang Sering Ditanyakan](#pertanyaan-yang-sering-ditanyakan) — Jawaban untuk kendala umum pemula
9. [Untuk Developer](#untuk-developer) — [Teknologi yang Digunakan](#teknologi-yang-digunakan) · [Perintah yang Tersedia](#perintah-yang-tersedia) · [Struktur Proyek](#struktur-proyek)
10. [Lisensi](#lisensi) — Bebas dipakai dan dimodifikasi

---

## Apa Itu ReadBIO?

**ReadBIO** adalah proyek *open-source* yang dibuat ulang (*recreate*) dari **Read.cv** (platform CV online terkenal yang kini sudah tutup).

Proyek ini dibuat agar **siapa saja**—termasuk orang awam yang tidak bisa *coding* sama sekali—bisa punya website **CV & portofolio pribadi** dengan link sendiri. Anda tidak perlu mengotak-atik kode setiap kali ingin menambah pengalaman, pendidikan, atau proyek baru: cukup buka halaman **Admin Dashboard**, isi formulir seperti biasa, lihat pratinjaunya langsung, lalu simpan.

---

## Fitur Utama

- **Tampilan CV Minimalis & Rapi di HP maupun Laptop**
  - Tersedia halaman utama CV (`/`), daftar artikel/tulisan (`/writing`), dan halaman baca artikel (`/writing/:slug`).
  - Mendukung **Mode Terang & Mode Gelap** (*Light / Dark Theme*).
  - Dimulai dalam keadaan kosong bersih (**clean-state**), tidak ada data contoh palsu atau data milik orang lain.
- **Owner Dashboard Visual (`/admin`)** — *Edit semuanya langsung dari browser*
  - **Profile & About:** Unggah dan potong foto profil bulat (`400×400`), atur nama, deskripsi singkat (*headline*), lokasi, *pronouns*, pengaturan SEO (agar rapi saat dibagikan), serta tulis bagian *About* dengan format teks rapi (*Markdown*).
  - **Content Manager:** Kelola bagian bawaan (*Volunteering*, *Education*, *Awards*, *Speaking*, *Contact*, *Writing*) maupun kategori buatan sendiri. Bisa cari item, geser urutan (*drag-and-drop*), duplikat item, dan unggah gambar (`JPEG`, `PNG`, `WebP`, `AVIF` hingga `5 MB`).
  - **6 Pilihan Tata Letak Kategori:** Pilih gaya tampilan `timeline`, `project`, `certification`, `skill`, `list`, atau `blank`.
  - **Live Preview:** Lihat hasil perubahan CV Anda secara langsung sebelum disimpan.
- **Panduan Pengaturan Awal Otomatis (`/onboarding`)**
  - Saat pertama kali dibuka tanpa password (baik di komputer lokal maupun di Vercel setelah Blob Storage terhubung), `/admin` otomatis mengarahkan Anda ke layar `/onboarding` untuk membuat password Admin (`STUDIOPIN`) dalam hitungan detik.

---

## Pilih Cara Memulai

| Pilihan Jalur | Cocok Untuk | Yang Anda Butuhkan | Tingkat Kemudahan |
| :--- | :--- | :--- | :--- |
| **[Opsi 1: Langsung Online lewat Vercel](#opsi-1-langsung-online-lewat-vercel)** | Ingin CV langsung punya link internet | Akun **GitHub** & **Vercel** gratis (cukup pakai browser) | ⭐ Paling Mudah untuk Pemula |
| **[Opsi 2: Coba di Komputer Sendiri](#opsi-2-coba-di-komputer-sendiri)** | Ingin coba-coba dulu di laptop pribadi | Aplikasi gratis **Node.js** terpasang di komputer | ⭐⭐ Panduan Langkah demi Langkah |

---

## Opsi 1: Langsung Online lewat Vercel

**Vercel** adalah layanan gratis untuk menayangkan website ke internet (*hosting*), sedangkan **Vercel Blob** adalah penyimpanan *cloud* tempat foto dan isi CV Anda disimpan agar tidak hilang saat diedit dari `/admin`. Semua langkah di bawah ini cukup dilakukan lewat browser.

### Langkah 1: Salin Proyek Ini ke Akun GitHub Anda
1. Pastikan Anda sudah masuk (*Sign In*) ke [GitHub](https://github.com/).
2. Klik tombol **Fork** di pojok kanan atas halaman repositori ini, lalu klik **Create fork**. Ini membuat salinan proyek ReadBIO di akun GitHub Anda sendiri.

### Langkah 2: Impor & Publikasikan ke Vercel
1. Buka [vercel.com](https://vercel.com/) dan masuk (*Sign In*) menggunakan akun **GitHub** Anda.
2. Klik **Add New...** → **Project**.
3. Pilih repositori **ReadBIO** milik Anda, lalu klik **Import**.
4. Biarkan pengaturan build seperti bawaannya (sudah otomatis diatur dari `vercel.json`):
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
5. Klik **Deploy** dan tunggu 1–2 menit sampai proses selesai.

### Langkah 3: Aktifkan Penyimpanan Cloud (Vercel Blob)
> [!IMPORTANT]
> **Jangan lewatkan langkah ini!** Tanpa Vercel Blob Storage, perubahan CV dan foto yang Anda unggah lewat `/admin` tidak akan tersimpan permanen di website online.

1. Buka proyek Anda di **Dashboard Vercel**, lalu klik tab **Storage** di bagian atas.
2. Klik **Create Database** (atau **Create Store**) → pilih **Blob** → lanjutkan sampai selesai.
3. Hubungkan (*Connect*) ke proyek Anda untuk **Production** dan **Preview**. Vercel otomatis mengisi kunci penyimpanan (`BLOB_STORE_ID` / `BLOB_READ_WRITE_TOKEN`).

> [!WARNING]
> **Menghubungkan Blob TIDAK otomatis me-redeploy website!** Website Anda masih akan menampilkan status merah **`Vercel Blob: Not Connected`** sampai Anda melakukan **Redeploy** di **Langkah 4** di bawah.

### Langkah 4: Redeploy di Vercel & Buat Password lewat `/onboarding`
Karena Vercel hanya menerapkan Storage baru pada deployment yang baru dibuat, Anda wajib melakukan redeploy satu kali sebelum membuka `/admin`:

1. Di **Dashboard Proyek Vercel** Anda, klik tab **Deployments** pada menu navigasi bagian atas.
2. Cari baris deployment paling atas (yang berlabel **Production** / **Current**), lalu klik tombol **titik tiga (`...`)** di ujung kanan baris tersebut.
3. Pilih **Redeploy**, lalu klik tombol **Redeploy** sekali lagi pada jendela konfirmasi yang muncul.
4. Tunggu sekitar 1–2 menit sampai deployment baru selesai dan berstatus **Ready** (hijau).
5. Buka alamat website Anda lalu tambahkan **`/admin`** di belakangnya (misalnya `https://nama-proyek.vercel.app/admin`). Status akan berubah menjadi hijau (**`Vercel Blob: Connected`**) dan Anda otomatis diarahkan ke **`/onboarding`** untuk membuat password Admin (`STUDIOPIN`) langsung dari browser!

> *(Opsional)* Anda **tidak perlu** mengisi `STUDIOPIN` di Environment Variables Vercel saat setup awal. Pengaturan di **Settings → Environment Variables** hanya dibutuhkan jika suatu saat Anda ingin mengganti atau mereset password lewat dashboard Vercel.

<details>
<summary>Alternatif: Deploy lewat Vercel CLI (jika lebih suka pakai Terminal)</summary>

1. Instal Vercel CLI dan masuk ke akun Anda:
   ```bash
   npm install -g vercel
   vercel login
   ```
2. Di dalam folder proyek, jalankan deploy awal:
   ```bash
   vercel
   ```
3. Hubungkan **Vercel Blob Storage** lewat Dashboard Vercel (**Storage → Blob**), lalu publikasikan ke alamat produksi (*live*):
   ```bash
   vercel --prod
   ```
4. Buka URL produksi Anda dan kunjungi **`/admin`** untuk membuat password `STUDIOPIN` lewat `/onboarding`.

</details>

---

## Opsi 2: Coba di Komputer Sendiri

Ingin melihat dan mencoba ReadBIO di laptop sendiri terlebih dahulu? Ikuti 3 langkah ini.

### Langkah 1: Instal Node.js
**Node.js** adalah program gratis yang dibutuhkan komputer untuk menjalankan website ini secara lokal (di dalamnya sudah termasuk **npm** untuk mengunduh komponen proyek).

1. Buka [nodejs.org](https://nodejs.org/) dan unduh versi **LTS** (minimal **Node.js 20** atau lebih baru).
2. Jalankan file installer sampai selesai dengan setelan bawaan (*Next → Install*).
3. Cek apakah sudah terpasang dengan membuka **Terminal / Command Prompt / PowerShell**, lalu ketik:
   ```bash
   node -v
   npm -v
   ```
   Jika keduanya memunculkan nomor versi (misalnya `v20.x.x` atau `v24.x.x`), berarti siap lanjut.

### Langkah 2: Unduh Proyek & Pasang Paket Pendukung
Pilih salah satu cara yang paling nyaman:

- **Cara A — Unduh ZIP (Paling Mudah, Tanpa Git):**
  1. Klik tombol hijau **`<> Code`** di bagian atas halaman ini → pilih **Download ZIP**.
  2. Ekstrak (*unzip*) file tersebut ke folder pilihan Anda.
  3. Buka **Terminal / PowerShell** di dalam folder hasil ekstrak tadi.

- **Cara B — Menggunakan Git:**
  ```bash
  git clone https://github.com/KashkaRasendriya/ReadBIO.git
  cd ReadBIO
  ```

Setelah masuk ke dalam folder proyek, jalankan perintah ini satu kali untuk mengunduh semua paket pendukung:

```bash
npm install
```

### Langkah 3: Jalankan Website & Buat Password
Ketik perintah berikut di terminal:

```bash
npm run dev
```

Perintah ini menyalakan server lokal (`http://localhost:3001`) dan tampilan web (`http://localhost:5173`) sekaligus.

Sekarang buka browser dan kunjungi **`http://localhost:5173`**:
1. Karena baru pertama kali dijalankan, Anda otomatis diarahkan ke **`http://localhost:5173/onboarding`**.
2. Buat password Admin Dashboard yang kuat, lalu klik **Save Password & Continue**.
3. Kunjungi **`http://localhost:5173/admin`** kapan saja untuk mulai mengisi dan melihat pratinjau CV Anda!

<details>
<summary>Opsional: Mengatur password secara manual lewat file <code>.env</code></summary>

Untuk pemakaian lokal, Anda **tidak perlu** membuat file `.env` karena halaman `/onboarding` sudah mengaturnya secara otomatis. Namun jika ingin mengatur `STUDIOPIN` lewat file:

1. Salin `.env.example` menjadi `.env`:
   - Windows PowerShell: `Copy-Item .env.example .env`
   - macOS / Linux / Git Bash: `cp .env.example .env`
2. Buka `.env` lalu isi `STUDIOPIN=` dengan password kuat (min 8 karakter, ada huruf besar, huruf kecil, dan angka).

> Jangan pernah membagikan atau mengunggah file `.env` maupun folder `data/` ke GitHub. Keduanya sudah otomatis dikecualikan di `.gitignore`.

</details>

---

## Cara Mengisi CV Lewat Dashboard

Setelah berhasil masuk ke **`/admin`**, Anda bisa langsung menyusun CV dalam beberapa menit:

1. **Profile & About:** Unggah foto profil (tersedia pemotong lingkaran otomatis), isi nama, deskripsi singkat, lokasi, dan perkenalan diri.
2. **Categories & Order:** Aktifkan bagian yang diinginkan (*Education*, *Awards*, *Volunteering*, *Speaking*, *Contact*, *Writing*) atau buat kategori baru dengan 6 pilihan tata letak (`timeline`, `project`, `certification`, `skill`, `list`, `blank`).
3. **Content:** Tambah isi tiap bagian, geser posisi dengan *drag-and-drop*, unggah gambar karya/proyek (`JPEG`, `PNG`, `WebP`, `AVIF` maks. `5 MB`), lalu cek hasilnya lewat **Live Preview** sebelum menyimpan.

> [!NOTE]
> **📌 Slot Opsional untuk GIF / Screenshot Editor:** Jika Anda ingin menunjukkan betapa mudahnya mengedit CV di `/admin`, bagian bawah ini juga cocok untuk menaruh GIF singkat atau screenshot tampilan editor-nya!

---

## Pertanyaan yang Sering Ditanyakan

<details>
<summary><strong>Apakah saya harus bisa coding untuk memakai ReadBIO?</strong></summary>

**Tidak perlu.** Setelah website online di Vercel (Opsi 1) atau jalan di laptop (Opsi 2), seluruh pengisian dan pengeditan CV dilakukan lewat halaman `/admin` di browser — cukup isi kolom dan klik simpan.

</details>

<details>
<summary><strong>Di mana data CV dan foto yang saya unggah disimpan?</strong></summary>

- **Di komputer lokal:** Tersimpan otomatis di dalam folder `data/`.
- **Di website Vercel:** Tersimpan aman di **Vercel Blob Storage** sehingga isi CV dan gambar tetap ada secara permanen.

</details>

<details>
<summary><strong>Bagaimana cara mengganti atau mereset password Admin jika lupa?</strong></summary>

- **Di Vercel:** Buka **Project Settings → Environment Variables**, ubah nilai `STUDIOPIN`, lalu lakukan **Redeploy**.
- **Di komputer lokal:** Ubah `STUDIOPIN` di `.env` (jika pakai), atau hentikan server lalu hapus `data/auth.json` agar layar `/onboarding` muncul kembali.

</details>

<details>
<summary><strong>Kenapa perubahan di `/admin` tidak tersimpan setelah deploy ke Vercel?</strong></summary>

Pastikan Anda sudah menyelesaikan **Langkah 3** dan **Langkah 5** pada panduan Vercel: **Vercel Blob Storage** harus sudah dibuat dan dihubungkan ke proyek, lalu lakukan **Redeploy** setelah menambahkan `STUDIOPIN` dan Blob Storage.

</details>

---

## Untuk Developer

### Teknologi yang Digunakan

- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router v7, `lucide-react`, `react-markdown` + `remark-gfm`
- **Backend:** Node.js + Express (`server/`) dan Vercel Serverless Function (`api/index.ts`), validasi `zod`, hashing password `scrypt`, cookie sesi bertanda tangan HMAC-SHA256
- **Penyimpanan:** Folder lokal `data/` untuk mode lokal; Vercel Blob (`@vercel/blob`) untuk produksi
- **Pengujian & Kualitas Kode:** Vitest, Testing Library, ESLint

### Perintah yang Tersedia

| Perintah | Kegunaan |
| :--- | :--- |
| `npm run dev` | Menjalankan server API (`3001`) + frontend Vite (`5173`) bersamaan |
| `npm run typecheck` | Mengecek error tipe TypeScript pada frontend & server |
| `npm run lint` | Mengecek kualitas & aturan kode dengan ESLint |
| `npm test` | Menjalankan seluruh pengujian otomatis dengan Vitest |
| `npm run build` | Mem-build aplikasi frontend (`dist/`) dan server (`dist-server/`) |
| `npm start` | Menjalankan hasil build produksi secara lokal (default port `3001`) |

### Struktur Proyek

```text
ReadBIO/
├── api/index.ts         # Entry point Serverless Function untuk Vercel
├── public/              # Aset statis (favicon, avatar default, inisialisasi tema)
├── server/              # Backend Node.js + Express (auth, routes, storage, upload validator)
├── shared/              # Tipe data, nilai awal kosong (clean-state), sanitasi & utilitas
├── src/                 # Kode frontend React + TypeScript + Tailwind CSS
├── tests/               # Pengujian otomatis (Vitest & Testing Library)
├── .env.example         # Contoh konfigurasi environment variables
├── vercel.json          # Konfigurasi build, header keamanan, dan rewrite Vercel
└── package.json         # Daftar dependensi dan skrip npm
```

---

## Lisensi

Proyek ini menggunakan lisensi [MIT](./LICENSE). Anda bebas menggunakan, memodifikasi, dan mempublikasikan CV pribadi Anda sendiri dari proyek ini.
