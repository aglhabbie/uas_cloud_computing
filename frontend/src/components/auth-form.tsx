"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles, UserRound } from "lucide-react";

type Props = {
  mode: "login" | "register";
  error: string;
  busy: boolean;
  onSubmit: (email: string, password: string, name: string) => Promise<void>;
};

export default function AuthForm({ mode, error, busy, onSubmit }: Props) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const isRegister = mode === "register";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await onSubmit(email, password, name);
  }

  return <main className="auth-page">
    <div className="auth-visual">
      <div className="auth-visual-glow glow-one" /><div className="auth-visual-glow glow-two" />
      <Link href="/login" className="brand auth-brand"><span className="brand-copy"><strong>ruang<span>simpan</span></strong><small>Cloud Storage</small></span></Link>
      <div className="visual-content">
        <div className="visual-pill"><Sparkles size={14} /> Ruang penyimpanan digital</div>
        <h1>Semua dokumen.<br /><span>Satu ruang.</span></h1>
        <p>Simpan, atur, dan temukan kembali dokumen Anda dengan lebih mudah dan aman.</p>
        <div className="visual-preview">
          <div className="preview-top"><span className="preview-dots"><i /><i /><i /></span><span>ruangsimpan.app</span><span className="preview-lock"><LockKeyhole size={12} /> Aman</span></div>
          <div className="preview-body"><div className="preview-side"><div className="preview-brand"><span>R</span> ruang<span>simpan</span></div><div className="preview-line active"><span /> bucket-dokumen</div><div className="preview-line"><span /> bucket-proyek</div><div className="preview-line"><span /> bucket-arsip</div></div>
            <div className="preview-main"><small>RUANG KERJA</small><strong>Dokumen terbaru</strong><div className="preview-file"><span className="preview-file-icon mint"><Check size={13} /></span><span><b>Data_Mahasiswa_2026.xlsx</b><small>bucket-dokumen · 2.4 MB</small></span><i /></div><div className="preview-file"><span className="preview-file-icon purple">P</span><span><b>RPS_Pemrograman.pdf</b><small>bucket-proyek · 1.8 MB</small></span><i /></div></div></div>
        </div>
      </div>
      <div className="visual-bottom"><ShieldCheck size={15} /> Penyimpanan aman untuk dokumen Anda</div>
    </div>
    <section className="auth-panel"><div className="auth-card">
      <div className="auth-mobile-brand"><span className="brand-copy"><strong>ruang<span>simpan</span></strong></span></div>
      <div className="auth-kicker">{isRegister ? "MULAI SEKARANG" : "SELAMAT DATANG KEMBALI"}</div>
      <h2>{isRegister ? "Buat akun baru" : "Masuk ke akun Anda"}</h2>
      <p className="auth-subtitle">{isRegister ? "Siapkan ruang penyimpanan Anda dalam hitungan menit." : "Masuk untuk mengakses ruang penyimpanan dokumen Anda."}</p>
      <form className="auth-form" onSubmit={handleSubmit}>
        {isRegister && <label>Nama lengkap<div className="auth-input-wrap"><UserRound size={17} /><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nama Anda" autoComplete="name" required minLength={2} maxLength={100} /></div></label>}
        <label>Email<div className="auth-input-wrap"><Mail size={17} /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@email.com" autoComplete="email" required /></div></label>
        <label>Kata sandi<div className="auth-input-wrap"><LockKeyhole size={17} /><input type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={isRegister ? "Minimal 8 karakter" : "Masukkan kata sandi"} autoComplete={isRegister ? "new-password" : "current-password"} minLength={8} required /><button className="show-password" type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        {isRegister && <div className="auth-hint"><Check size={14} /> Lima bucket akademik akan disiapkan otomatis untuk akun Anda.</div>}
        <button className="auth-submit" disabled={busy}>{busy ? "Memproses..." : isRegister ? "Buat akun" : "Masuk"} {!busy && <ArrowRight size={17} />}</button>
      </form>
      <div className="auth-switch">{isRegister ? "Sudah punya akun?" : "Belum memiliki akun?"} <Link href={isRegister ? "/login" : "/register"}>{isRegister ? "Masuk" : "Daftar sekarang"}</Link></div>
      <div className="auth-safe"><ShieldCheck size={15} /> Data akun Anda dilindungi dengan enkripsi.</div>
    </div><div className="auth-footer">© 2026 RuangSimpan <span>·</span> Cloud Storage</div></section>
  </main>;
}
