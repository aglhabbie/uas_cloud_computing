# RuangSimpan — Cloud Storage Kampus

Aplikasi simulasi bucket storage untuk pengelolaan dokumen akademik. Frontend dan REST API dipisah agar mudah dikembangkan dan di-deploy secara terpisah.

## Fitur

- Registrasi dan login menggunakan MySQL, kata sandi disimpan dalam bentuk hash bcrypt.
- Setiap akun baru mendapat lima bucket sesuai kisi-kisi: `bucket-akademik`, `bucket-dosen`, `bucket-materi`, `bucket-administrasi`, dan `bucket-arsip`.
- Folder awal yang relevan dibuat otomatis untuk setiap bucket; pengguna dapat menambahkan folder lagi.
- Unggah banyak file melalui panel file pada folder yang dipilih, dengan tombol atau drag-and-drop (PDF, DOCX, XLSX, JPG/JPEG, maksimal 20 MB per file). Upload langsung ke root bucket tidak diizinkan agar file selalu terorganisasi.
- Dashboard berisi diagram penggunaan ruang dan jumlah file per bucket; memilih bucket menampilkan isi bucket saja.
- Edit/hapus bucket dari navigasi samping, rename/hapus folder, rename/unggah ulang/hapus file.
- Ukuran penyimpanan ditampilkan untuk setiap bucket, ukuran kumulatif folder termasuk subfolder, dan ukuran setiap file.
- Pencarian nama file di seluruh bucket dan navigasi folder dengan breadcrumb serta tombol kembali.
- Profil dapat mengubah nama/email dan mengganti kata sandi setelah memverifikasi kata sandi saat ini.
- Data dan file setiap akun dipisahkan. API memeriksa kepemilikan bucket sebelum mengakses isinya.

## Struktur

```text
backend/       Express REST API, autentikasi, MySQL, dan penyimpanan file
  database/    Skema MySQL
  src/         Server, middleware, dan routes API
  uploads/     File unggahan (tidak masuk version control)
frontend/      Next.js App Router, antarmuka, dan formulir autentikasi
```

## Menjalankan secara lokal

Persyaratan: Node.js 20+, npm, dan MySQL 8+.

1. Buat database MySQL:

   ```sql
   CREATE DATABASE kampus_cloud_storage CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

2. Salin `backend/.env.example` menjadi `backend/.env`, lalu isi kredensial MySQL dan ganti `JWT_SECRET` dengan nilai acak minimal 32 karakter. Backend membuat tabel secara otomatis saat pertama kali dijalankan.
3. Jalankan API:

   ```powershell
   cd backend
   npm install
   npm run dev
   ```

   API tersedia di `http://localhost:4000`; pemeriksaan status: `http://localhost:4000/api/health`.

4. Salin `frontend/.env.example` menjadi `frontend/.env.local`, lalu jalankan frontend pada terminal lain:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Buka `http://localhost:3000`, lalu buat akun baru. Lima bucket dan folder awal akan dibuat saat registrasi berhasil.

## Konfigurasi

| Variabel | Lokasi | Keterangan |
| --- | --- | --- |
| `JWT_SECRET` | backend | Secret token minimal 32 karakter; wajib diganti sebelum deploy. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | backend | Koneksi MySQL. Database harus dibuat terlebih dahulu. |
| `DB_SSL` | backend | Host database remote otomatis memakai TLS 1.2+; set `true` untuk memaksa TLS pada MySQL lokal. |
| `STORAGE_PROVIDER` | backend | `local` untuk disk lokal; gunakan `vercel-blob` untuk menyimpan file di Vercel Blob private. |
| `BLOB_READ_WRITE_TOKEN` | backend | Token read-write Vercel Blob; rahasia dan hanya disetel di environment backend. |
| `NEXT_PUBLIC_UPLOAD_MODE` | frontend | Gunakan `vercel-blob` di production Vercel agar browser mengunggah langsung ke Blob; default `proxy` untuk lokal. |
| `FRONTEND_URL` | backend | Origin frontend yang diizinkan CORS; pisahkan beberapa origin dengan koma. |
| `UPLOAD_DIR` | backend | Direktori unggahan saat `STORAGE_PROVIDER=local`; default `backend/uploads`. |
| `MAX_FILE_SIZE_MB` | backend | Batas ukuran setiap file; default 20 MB. |
| `NEXT_PUBLIC_API_URL` | frontend | URL API, misalnya `https://api.domainanda.id/api`. |

## Deploy ke cloud

Frontend dan backend dapat dideploy sebagai dua project Vercel dari repository yang sama, masing-masing dengan Root Directory `frontend` dan `backend`. Backend mengekspor Express app untuk Vercel Functions. Alternatifnya, jalankan backend sebagai layanan Node.js persisten (misalnya Render, Railway, atau VM). Metadata akun dan file production disimpan di TiDB Cloud dan Vercel Blob.

1. Buat database MySQL di server cloud, batasi akses jaringan database hanya untuk API, lalu buat user database khusus aplikasi.
2. Buat Vercel Blob store dengan akses **Private**. Salin token read-write ke environment backend sebagai `BLOB_READ_WRITE_TOKEN`; jangan pernah menaruhnya di frontend atau Git.
3. Buat project Vercel untuk `backend` dengan Root Directory `backend`. Atur `STORAGE_PROVIDER=vercel-blob`, kredensial TiDB Cloud, `JWT_SECRET`, `BLOB_READ_WRITE_TOKEN`, dan `FRONTEND_URL` ke origin frontend production. `BLOB_READ_WRITE_TOKEN` diperlukan untuk membuat token unggahan langsung. Untuk menjalankan di luar Vercel, gunakan `npm start`. Host database remote otomatis menggunakan TLS 1.2+ dengan verifikasi sertifikat.
4. Buat project Vercel kedua untuk `frontend` dengan Root Directory `frontend`. Atur `NEXT_PUBLIC_API_URL` ke URL publik project backend + `/api` dan `NEXT_PUBLIC_UPLOAD_MODE=vercel-blob`, lalu deploy ulang. File dikirim langsung dari browser ke Blob sehingga tidak melewati batas body Vercel Function 4.5 MB; endpoint backend hanya menerima metadata dan callback yang ditandatangani Blob.
5. Aktifkan HTTPS, gunakan secret JWT yang kuat, batasi origin CORS, dan pastikan port API dapat dijangkau dari frontend.
6. Uji registrasi, login, lima bucket, pembuatan folder, unggah minimal tiga dokumen per bucket sesuai ketentuan ujian, pencarian, unduh, serta penghapusan. Periksa `https://alamat-api/api/health`.

Untuk pengembangan lokal, gunakan `STORAGE_PROVIDER=local` dan `NEXT_PUBLIC_UPLOAD_MODE=proxy`; file disimpan di `UPLOAD_DIR`. Di production, gunakan `STORAGE_PROVIDER=vercel-blob` dan `NEXT_PUBLIC_UPLOAD_MODE=vercel-blob`; file diunggah langsung ke private Blob, sementara akses download tetap melalui endpoint API terautentikasi.

## Endpoint API utama

- `POST /api/auth/register`, `POST /api/auth/login`, `GET/PATCH /api/auth/me`, `PATCH /api/auth/password`
- `GET /api/buckets`, `POST /api/buckets`, `PATCH/DELETE /api/buckets/:bucketId`
- `GET /api/buckets/:bucketId/items?folderId=...`
- `POST /api/buckets/:bucketId/folders`, `PATCH/DELETE /api/buckets/:bucketId/folders/:folderId`
- `POST /api/buckets/:bucketId/files`, `PATCH/PUT/DELETE /api/files/:fileId`
- `GET /api/files/search?q=...`, `GET /api/files/:fileId/download`

Endpoint selain health dan autentikasi memerlukan header `Authorization: Bearer <token>`.
