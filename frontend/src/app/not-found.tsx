import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found-page">
      <div className="not-found-card">
        <span className="not-found-code">404</span>
        <h1>Halaman tidak ditemukan</h1>
        <p>Halaman yang Anda cari mungkin sudah dipindahkan atau alamatnya tidak tepat.</p>
        <Link href="/" className="not-found-link">Kembali ke beranda</Link>
      </div>
    </main>
  );
}
