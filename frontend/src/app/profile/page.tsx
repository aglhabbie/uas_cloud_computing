"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Cloud, KeyRound, LogOut, Moon, Save, ShieldCheck, Sun, UserRound } from "lucide-react";
import { apiRequest, clearSession, getSavedUser, getToken, setSession, User } from "@/lib/api";
import { applyTheme, getStoredTheme, type Theme } from "@/lib/theme";

export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [profileBusy, setProfileBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    if (!getToken()) {
      window.location.replace("/login");
      return;
    }
    setTheme(getStoredTheme());
    const savedUser = getSavedUser();
    if (savedUser) {
      setUser(savedUser);
      setName(savedUser.name);
      setEmail(savedUser.email);
    }
    apiRequest<{ user: User }>("/auth/me")
      .then(({ user: account }) => {
        setUser(account);
        setName(account.name);
        setEmail(account.email);
        setSession(getToken() || "", account);
      })
      .catch((error: Error) => setProfileError(error.message))
      .finally(() => setLoading(false));
  }, []);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setProfileBusy(true);
    setProfileError("");
    setProfileMessage("");
    try {
      const { token, user: account } = await apiRequest<{ token: string; user: User }>("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name, email }),
      });
      setUser(account);
      setName(account.name);
      setEmail(account.email);
      setSession(token, account);
      setProfileMessage("Profil berhasil diperbarui.");
    } catch (error) {
      setProfileError((error as Error).message);
    } finally {
      setProfileBusy(false);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError("");
    setPasswordMessage("");
    if (newPassword !== confirmPassword) {
      setPasswordError("Konfirmasi kata sandi baru belum cocok.");
      return;
    }
    setPasswordBusy(true);
    try {
      const result = await apiRequest<{ message: string }>("/auth/password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage(result.message);
    } catch (error) {
      setPasswordError((error as Error).message);
    } finally {
      setPasswordBusy(false);
    }
  }

  function signOut() {
    clearSession();
    window.location.assign("/login");
  }

  if (loading) {
    return <main className="loading-screen"><span className="loading-mark"><Cloud size={25} /></span><span>Memuat profil...</span></main>;
  }

  return <main className="profile-page">
    <header className="profile-topbar">
      <Link className="brand" href="/"><span className="brand-copy"><strong>ruang<span>simpan</span></strong><small>Cloud Storage</small></span></Link>
      <div className="profile-topbar-actions">
        <button className="icon-button theme-toggle" title={theme === "dark" ? "Mode terang" : "Mode gelap"} onClick={() => { const next = theme === "dark" ? "light" : "dark"; setTheme(next); applyTheme(next); }}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button>
        <button className="profile-signout" onClick={signOut}><LogOut size={16} /> Keluar</button>
      </div>
    </header>
    <div className="profile-content">
      <Link className="back-link" href="/"><ArrowLeft size={16} /> Kembali ke ruang penyimpanan</Link>
      <div className="profile-heading"><span className="profile-heading-icon"><UserRound size={22} /></span><div><div className="eyebrow"><span className="eyebrow-dot" /> PENGATURAN AKUN</div><h1>Profil saya</h1><p>Kelola informasi akun dan keamanan kata sandi Anda.</p></div></div>
      <div className="profile-grid">
        <form className="profile-card" onSubmit={saveProfile}>
          <div className="profile-card-title"><span className="profile-card-icon"><UserRound size={18} /></span><div><h2>Informasi pribadi</h2><p>Nama dan email yang digunakan pada akun.</p></div></div>
          <label>Nama lengkap<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={100} required /></label>
          <label>Alamat email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={190} required /></label>
          {profileError && <div className="profile-feedback error">{profileError}</div>}
          {profileMessage && <div className="profile-feedback success"><Check size={15} />{profileMessage}</div>}
          <div className="profile-card-footer"><span><ShieldCheck size={15} /> Email harus unik untuk setiap akun.</span><button className="primary-button" disabled={profileBusy}><Save size={15} />{profileBusy ? "Menyimpan..." : "Simpan perubahan"}</button></div>
        </form>

        <form className="profile-card" onSubmit={changePassword}>
          <div className="profile-card-title"><span className="profile-card-icon lavender"><KeyRound size={18} /></span><div><h2>Ubah kata sandi</h2><p>Masukkan kata sandi saat ini untuk mengatur yang baru.</p></div></div>
          <label>Kata sandi saat ini<input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required /></label>
          <label>Kata sandi baru<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required /><small>Minimal 8 karakter.</small></label>
          <label>Ulangi kata sandi baru<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required /></label>
          {passwordError && <div className="profile-feedback error">{passwordError}</div>}
          {passwordMessage && <div className="profile-feedback success"><Check size={15} />{passwordMessage}</div>}
          <div className="profile-card-footer"><span><ShieldCheck size={15} /> Kata sandi dienkripsi sebelum disimpan.</span><button className="primary-button" disabled={passwordBusy}><KeyRound size={15} />{passwordBusy ? "Memperbarui..." : "Perbarui kata sandi"}</button></div>
        </form>
      </div>
      <div className="profile-security-note"><ShieldCheck size={17} /><div><strong>Keamanan akun</strong><p>Perubahan email dan kata sandi berlaku langsung untuk sesi Anda.</p></div></div>
    </div>
  </main>;
}
