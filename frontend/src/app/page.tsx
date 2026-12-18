"use client";

import { ChangeEvent, DragEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle, Archive, ArrowDownToLine, ArrowLeft, Check, ChevronDown, ChevronRight,
  Cloud, File, FileImage, FileSpreadsheet, FileText, Folder, FolderPlus, HardDrive, LayoutDashboard,
  LogOut, Menu, Moon, Pencil, Plus, RefreshCw, Save, Search, ShieldCheck, Sun, Trash2, Upload, X,
} from "lucide-react";
import { apiRequest, Bucket, Breadcrumb, clearSession, downloadFile, Folder as StorageFolder, getSavedUser, getToken, MAX_FILE_SIZE_MB, StoredFile, uploadFileToFolder, User } from "@/lib/api";
import { applyTheme, getStoredTheme, type Theme } from "@/lib/theme";

type BucketResponse = { buckets: Bucket[] };
type ItemResponse = { bucket: Bucket; folders: StorageFolder[]; files: StoredFile[]; breadcrumbs: Breadcrumb[] };
type SearchFolder = Pick<StorageFolder, "id" | "bucket_id" | "parent_folder_id" | "name"> & {
  folder_path: string;
  bucket_name: string;
};
type SearchResponse = { buckets: Bucket[]; folders: SearchFolder[]; files: StoredFile[] };

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function formatDate(value?: string) {
  if (!value) return "Baru saja";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

function fileIcon(file: StoredFile) {
  const extension = file.original_name.split(".").pop()?.toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return <FileImage size={19} />;
  if (extension === "xlsx") return <FileSpreadsheet size={19} />;
  if (extension === "pdf") return <FileText size={19} />;
  return <File size={19} />;
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [activeBucketId, setActiveBucketId] = useState("");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [contents, setContents] = useState<ItemResponse | null>(null);
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResponse | null>(null);
  const [searchError, setSearchError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploadPanelOpen, setUploadPanelOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState<"success" | "error">("error");
  const [modal, setModal] = useState<"folder" | "bucket" | "editBucket" | "editFolder" | "editFile" | null>(null);
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [editingBucketId, setEditingBucketId] = useState("");
  const [editingFolderId, setEditingFolderId] = useState("");
  const [editingFile, setEditingFile] = useState<StoredFile | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<StoredFile | null>(null);
  const [theme, setTheme] = useState<Theme>("light");
  const [view, setView] = useState<"dashboard" | "bucket">("dashboard");
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const activeBucket = buckets.find((bucket) => bucket.id === activeBucketId) || null;

  const showNotice = useCallback((message: string, type: "success" | "error" = "error") => {
    setNotice(message);
    setNoticeType(type);
  }, []);

  const loadBuckets = useCallback(async (preferredId?: string) => {
    const result = await apiRequest<BucketResponse>("/buckets");
    setBuckets(result.buckets);
    const nextId = preferredId !== undefined
      ? preferredId || result.buckets[0]?.id || ""
      : activeBucketId || result.buckets[0]?.id || "";
    setActiveBucketId(nextId);
    return nextId;
  }, [activeBucketId]);

  const loadContents = useCallback(async (bucketId: string, folderId: string | null) => {
    if (!bucketId) return;
    const params = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
    const result = await apiRequest<ItemResponse>(`/buckets/${bucketId}/items${params}`);
    setContents(result);
  }, []);

  useEffect(() => {
    if (!getToken()) {
      window.location.replace("/login");
      return;
    }
    setTheme(getStoredTheme());
    setUser(getSavedUser());
    loadBuckets().then((bucketId) => loadContents(bucketId, null))
      .catch((error: Error) => showNotice(error.message))
      .finally(() => setLoading(false));
  }, [loadBuckets, loadContents, showNotice]);

  useEffect(() => {
    const query = search.trim();
    let cancelled = false;
    if (!query) {
      setSearchResults(null);
      setSearchError(false);
      return;
    }
    setSearchResults(null);
    setSearchError(false);
    const timeout = window.setTimeout(() => {
      apiRequest<SearchResponse>(`/files/search?q=${encodeURIComponent(query)}`)
        .then((result) => {
          if (!cancelled) setSearchResults(result);
        })
        .catch((error: Error) => {
          if (!cancelled) {
            setSearchError(true);
            setSearchResults({ buckets: [], folders: [], files: [] });
            showNotice(error.message);
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [search, showNotice]);

  const totalFiles = useMemo(() => buckets.reduce((total, bucket) => total + Number(bucket.file_count || 0), 0), [buckets]);
  const usedSpace = useMemo(() => buckets.reduce((total, bucket) => total + Number(bucket.total_bytes || 0), 0), [buckets]);
  const showingSearch = search.trim().length > 0;
  const viewingDashboard = view === "dashboard" && !showingSearch;
  const biggestBucket = Math.max(1, ...buckets.map((bucket) => Number(bucket.total_bytes || 0)));
  const chartColors = ["#108572", "#8872c6", "#d7994e", "#628fc0", "#d07284"];
  let chartOffset = 0;
  const fileSlices = buckets.map((bucket, index) => {
    const sliceSize = totalFiles ? Number(bucket.file_count || 0) / totalFiles * 100 : 0;
    const start = chartOffset;
    chartOffset += sliceSize;
    return `${chartColors[index % chartColors.length]} ${start}% ${chartOffset}%`;
  });
  const fileChartStyle = {
    background: totalFiles ? `conic-gradient(${fileSlices.join(", ")})` : "conic-gradient(#e9efec 0% 100%)",
  };

  async function selectBucket(bucketId: string) {
    setActiveBucketId(bucketId);
    setView("bucket");
    setUploadPanelOpen(false);
    setMobileMenuOpen(false);
    setCurrentFolderId(null);
    setSearch("");
    setNotice("");
    try {
      await loadContents(bucketId, null);
    } catch (error) {
      showNotice((error as Error).message);
    }
  }

  async function openFolder(folderId: string) {
    setUploadPanelOpen(false);
    setCurrentFolderId(folderId);
    try {
      await loadContents(activeBucketId, folderId);
    } catch (error) {
      showNotice((error as Error).message);
    }
  }

  async function goToBreadcrumb(index: number) {
    const breadcrumb = contents?.breadcrumbs[index];
    const parentId = index < 0 ? null : breadcrumb?.id || null;
    setCurrentFolderId(parentId);
    try {
      await loadContents(activeBucketId, parentId);
    } catch (error) {
      showNotice((error as Error).message);
    }
  }

  async function openSearchLocation(bucketId: string, folderId: string | null) {
    setActiveBucketId(bucketId);
    setView("bucket");
    setUploadPanelOpen(false);
    setMobileMenuOpen(false);
    setCurrentFolderId(folderId);
    setSearch("");
    setSearchResults(null);
    setSearchError(false);
    setNotice("");
    try {
      await loadContents(bucketId, folderId);
    } catch (error) {
      showNotice((error as Error).message);
    }
  }

  async function uploadFiles(files: FileList | File[]) {
    if (view !== "bucket" || !uploadPanelOpen || !activeBucketId || !currentFolderId || files.length === 0) return;
    const allowed = /\.(pdf|docx|xlsx|jpe?g)$/i;
    const rejected = Array.from(files).filter((file) => !allowed.test(file.name));
    if (rejected.length) {
      showNotice(`Format tidak didukung: ${rejected.map((file) => file.name).join(", ")}. Gunakan PDF, DOCX, XLSX, atau JPG.`);
      return;
    }
    const oversized = Array.from(files).filter((file) => file.size > MAX_FILE_SIZE_MB * 1024 * 1024);
    if (oversized.length) {
      showNotice(`Ukuran file maksimal ${MAX_FILE_SIZE_MB} MB: ${oversized.map((file) => file.name).join(", ")}.`);
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      for (const file of Array.from(files)) {
        await uploadFileToFolder(activeBucketId, currentFolderId, file);
      }
      await Promise.all([loadContents(activeBucketId, currentFolderId), loadBuckets(activeBucketId)]);
      showNotice(`${files.length} file berhasil diunggah.`, "success");
    } catch (error) {
      showNotice((error as Error).message);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) void uploadFiles(event.target.files);
  }

  async function replaceFile(file: File) {
    if (!replaceTarget) return;
    if (!/\.(pdf|docx|xlsx|jpe?g)$/i.test(file.name)) {
      showNotice("Format tidak didukung. Gunakan PDF, DOCX, XLSX, atau JPG.");
      return;
    }
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      showNotice(`Ukuran file maksimal ${MAX_FILE_SIZE_MB} MB.`);
      return;
    }

    setBusy(true);
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      await apiRequest(`/files/${replaceTarget.id}`, { method: "PUT", body: formData });
      if (showingSearch) {
        const result = await apiRequest<SearchResponse>(`/files/search?q=${encodeURIComponent(search.trim())}`);
        setSearchResults(result);
      } else {
        await loadContents(activeBucketId, currentFolderId);
      }
      await loadBuckets(activeBucketId);
      showNotice("File berhasil diperbarui dengan versi baru.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    } finally {
      setBusy(false);
      setReplaceTarget(null);
      if (replaceInput.current) replaceInput.current.value = "";
    }
  }

  function onReplacementChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void replaceFile(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files) void uploadFiles(event.dataTransfer.files);
  }

  async function createFolder(event: FormEvent) {
    event.preventDefault();
    if (!activeBucketId) return;
    setBusy(true);
    try {
      await apiRequest(`/buckets/${activeBucketId}/folders`, {
        method: "POST",
        body: JSON.stringify({ name: newName, parentFolderId: currentFolderId }),
      });
      setModal(null);
      setNewName("");
      await loadContents(activeBucketId, currentFolderId);
      showNotice("Folder berhasil dibuat.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function createBucket(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await apiRequest<{ bucket: Bucket }>("/buckets", {
        method: "POST",
        body: JSON.stringify({ name: newName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), description: newDescription }),
      });
      setModal(null);
      setNewName("");
      setNewDescription("");
      setView("bucket");
      setUploadPanelOpen(false);
      await loadBuckets(result.bucket.id);
      setCurrentFolderId(null);
      await loadContents(result.bucket.id, null);
      showNotice("Bucket berhasil dibuat.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function openNewBucket() {
    setNewName("");
    setNewDescription("");
    setModal("bucket");
    setMobileMenuOpen(false);
  }

  function openNewFolder() {
    setNewName("");
    setModal("folder");
  }

  function editBucketFromSidebar(bucket: Bucket) {
    setEditingBucketId(bucket.id);
    setNewName(bucket.name);
    setNewDescription(bucket.description);
    setModal("editBucket");
  }

  function openFolderEditor(folder: StorageFolder) {
    setEditingFolderId(folder.id);
    setNewName(folder.name);
    setModal("editFolder");
  }

  function openFileEditor(file: StoredFile) {
    setEditingFile(file);
    setNewName(file.original_name);
    setModal("editFile");
  }

  async function editBucket(event: FormEvent) {
    event.preventDefault();
    if (!editingBucketId) return;
    setBusy(true);
    try {
      const name = newName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      await apiRequest(`/buckets/${editingBucketId}`, {
        method: "PATCH",
        body: JSON.stringify({ name, description: newDescription }),
      });
      setModal(null);
      await loadBuckets(activeBucketId);
      if (editingBucketId === activeBucketId) await loadContents(activeBucketId, currentFolderId);
      showNotice("Informasi bucket berhasil diperbarui.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function editFolder(event: FormEvent) {
    event.preventDefault();
    if (!activeBucketId || !editingFolderId) return;
    setBusy(true);
    try {
      await apiRequest(`/buckets/${activeBucketId}/folders/${editingFolderId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: newName }),
      });
      setModal(null);
      await loadContents(activeBucketId, currentFolderId);
      showNotice("Nama folder berhasil diperbarui.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function editFile(event: FormEvent) {
    event.preventDefault();
    if (!editingFile) return;
    setBusy(true);
    try {
      await apiRequest(`/files/${editingFile.id}`, {
        method: "PATCH",
        body: JSON.stringify({ originalName: newName }),
      });
      setModal(null);
      if (showingSearch) {
        const result = await apiRequest<SearchResponse>(`/files/search?q=${encodeURIComponent(search.trim())}`);
        setSearchResults(result);
      } else {
        await loadContents(activeBucketId, currentFolderId);
      }
      showNotice("Nama file berhasil diperbarui.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function submitModal(event: FormEvent) {
    if (modal === "folder") return createFolder(event);
    if (modal === "bucket") return createBucket(event);
    if (modal === "editBucket") return editBucket(event);
    if (modal === "editFolder") return editFolder(event);
    return editFile(event);
  }

  async function removeBucket(bucket: Bucket) {
    if (!window.confirm(`Hapus ${bucket.name} beserta semua isi di dalamnya? Tindakan ini tidak dapat dibatalkan.`)) return;
    setBusy(true);
    try {
      await apiRequest(`/buckets/${bucket.id}`, { method: "DELETE" });
      if (bucket.id === activeBucketId) {
        setSearch("");
        setContents(null);
        const bucketId = await loadBuckets("");
        setCurrentFolderId(null);
        setUploadPanelOpen(false);
        if (bucketId) await loadContents(bucketId, null);
        else setView("dashboard");
      } else {
        await loadBuckets(activeBucketId);
      }
      showNotice("Bucket dan seluruh isinya berhasil dihapus.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeFolder(folder: StorageFolder) {
    if (!window.confirm(`Hapus folder "${folder.name}" beserta subfolder dan file di dalamnya?`)) return;
    try {
      await apiRequest(`/buckets/${activeBucketId}/folders/${folder.id}`, { method: "DELETE" });
      await Promise.all([loadContents(activeBucketId, currentFolderId), loadBuckets(activeBucketId)]);
      showNotice("Folder dan seluruh isinya berhasil dihapus.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    }
  }

  async function removeFile(file: StoredFile) {
    if (!window.confirm(`Hapus file "${file.original_name}"?`)) return;
    try {
      await apiRequest(`/files/${file.id}`, { method: "DELETE" });
      if (showingSearch) {
        setSearchResults((items) => items ? { ...items, files: items.files.filter((item) => item.id !== file.id) } : items);
      } else {
        await loadContents(activeBucketId, currentFolderId);
      }
      await loadBuckets(activeBucketId);
      showNotice("File berhasil dihapus.", "success");
    } catch (error) {
      showNotice((error as Error).message);
    }
  }

  async function handleDownload(file: StoredFile) {
    try {
      await downloadFile(file);
    } catch (error) {
      showNotice((error as Error).message);
    }
  }

  function startReplacement(file: StoredFile) {
    setReplaceTarget(file);
    if (replaceInput.current) {
      replaceInput.current.value = "";
      replaceInput.current.click();
    }
  }

  function signOut() {
    clearSession();
    window.location.assign("/login");
  }

  function openDashboard() {
    setView("dashboard");
    setSearch("");
    setUploadPanelOpen(false);
    setMobileMenuOpen(false);
  }

  if (loading) {
    return <main className="loading-screen"><span className="loading-mark"><Cloud size={25} /></span><span>Menyiapkan ruang penyimpanan...</span></main>;
  }

  const displayedFiles = showingSearch ? searchResults?.files || [] : contents?.files || [];

  return (
    <main className="app-shell">
      {mobileMenuOpen && <button className="mobile-nav-backdrop" aria-label="Tutup menu" onClick={() => setMobileMenuOpen(false)} />}
      <aside className={`sidebar ${mobileMenuOpen ? "mobile-sidebar-open" : ""}`}>
        <a className="brand" href="/" aria-label="RuangSimpan beranda">
          <span className="brand-copy"><strong>ruang<span>simpan</span></strong><small>Cloud Storage</small></span>
        </a>
        <div className="workspace-switcher">
          <span className="workspace-avatar">{(user?.name || "R").slice(0, 1).toUpperCase()}</span>
          <span className="workspace-label"><strong>Ruang kerja</strong><small>Penyimpanan pribadi</small></span>
          <ChevronDown size={16} className="muted" />
        </div>
        <div className="side-nav">
          <div className="nav-caption">MENU</div>
          <button className={`nav-item ${viewingDashboard ? "selected" : ""}`} onClick={openDashboard}>
            <LayoutDashboard size={17} /> Dashboard
          </button>
          <div className="nav-caption bucket-caption"><span>BUCKET</span><button aria-label="Buat bucket baru" onClick={openNewBucket}><Plus size={16} /></button></div>
          <div className="bucket-list">
            {buckets.map((bucket) => (
              <div key={bucket.id} className={`bucket-item ${view === "bucket" && activeBucketId === bucket.id && !showingSearch ? "active" : ""}`}>
                <button className="bucket-select" onClick={() => void selectBucket(bucket.id)}>
                  <span className="bucket-name-wrap"><span className="bucket-item-name">{bucket.name}</span><small>{bucket.file_count} file · {formatBytes(Number(bucket.total_bytes || 0))}</small></span>
                </button>
                <div className="bucket-item-actions">
                  <button onClick={() => editBucketFromSidebar(bucket)}>Edit</button>
                  <button onClick={() => void removeBucket(bucket)}>Hapus</button>
                </div>
              </div>
            ))}
            {!buckets.length && <p className="sidebar-empty">Belum ada bucket.</p>}
          </div>
        </div>
        <div className="sidebar-bottom">
          <div className="storage-card">
            <div className="storage-heading"><HardDrive size={15} /><span>Penyimpanan</span><span className="storage-percent">Aktif</span></div>
            <div className="storage-track"><span style={{ width: `${Math.min(100, usedSpace / (1024 * 1024 * 1024) * 100)}%` }} /></div>
            <div className="storage-meta"><span>{formatBytes(usedSpace)} digunakan</span><span>{buckets.length} bucket</span></div>
          </div>
          <div className="user-card">
            <div className="user-avatar">{(user?.name || "A").slice(0, 1).toUpperCase()}</div>
            <Link className="user-info" href="/profile"><strong>{user?.name || "Administrator"}</strong><span>Profil saya</span></Link>
            <button title="Keluar" onClick={signOut}><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <div className="mobile-brand"><button className="mobile-menu-toggle" aria-label="Buka menu" onClick={() => setMobileMenuOpen(true)}><Menu size={19} /></button><strong>ruangsimpan</strong></div>
          <div className="topbar-search">
            <Search size={18} />
            <input id="global-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari bucket, folder, atau file..." />
            {search && <button aria-label="Hapus pencarian" onClick={() => setSearch("")}><X size={15} /></button>}
            <kbd>⌘ K</kbd>
          </div>
          <div className="topbar-right"><button className="icon-button theme-toggle" title={theme === "dark" ? "Mode terang" : "Mode gelap"} onClick={() => { const next = theme === "dark" ? "light" : "dark"; setTheme(next); applyTheme(next); }}>{theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}</button><span className="secure-label"><span /> Penyimpanan aman</span><Link className="top-avatar" title="Profil saya" href="/profile">{(user?.name || "A").slice(0, 1).toUpperCase()}</Link></div>
        </header>
        <div className="content-area">
          <div className="page-heading">
            <div><div className="eyebrow"><span className="eyebrow-dot" /> {showingSearch ? "PENCARIAN GLOBAL" : viewingDashboard ? "RINGKASAN PENYIMPANAN" : "RUANG PENYIMPANAN"}</div><h1>{showingSearch ? "Hasil pencarian" : viewingDashboard ? "Dashboard" : activeBucket?.name || "Pilih bucket"}</h1><p>{showingSearch ? `Bucket, folder, dan file yang cocok dengan “${search}”` : viewingDashboard ? "Diagram ringkas penggunaan ruang dan jumlah dokumen setiap bucket." : "Pilih folder untuk melihat dokumen, atau gunakan breadcrumb untuk kembali."}</p></div>
          </div>

          {viewingDashboard && <div className="dashboard-chart-grid">
            <section className="chart-card usage-chart">
              <div className="chart-heading"><div><h2>Pemakaian per bucket</h2><p>Total ruang terpakai: {formatBytes(usedSpace)}</p></div><span className="chart-tag"><HardDrive size={14} /> Kapasitas</span></div>
              <div className="usage-bars">
                {buckets.map((bucket, index) => <div className="usage-bar-row" key={bucket.id}><div className="usage-bar-label"><span style={{ background: chartColors[index % chartColors.length] }} />{bucket.name}</div><div className="usage-bar-track"><span style={{ width: `${Number(bucket.total_bytes || 0) / biggestBucket * 100}%`, background: chartColors[index % chartColors.length] }} /></div><strong>{formatBytes(Number(bucket.total_bytes || 0))}</strong></div>)}
                {!buckets.length && <EmptyState title="Belum ada bucket" text="Tambahkan bucket dari tombol + di menu sebelah kiri." icon={<HardDrive size={21} />} />}
              </div>
            </section>
            <section className="chart-card distribution-chart">
              <div className="chart-heading"><div><h2>Dokumen per bucket</h2><p>{totalFiles} file tersimpan di semua bucket</p></div><span className="chart-tag"><FileText size={14} /> File</span></div>
              <div className="distribution-content"><div className="file-donut" style={fileChartStyle}><div><strong>{totalFiles}</strong><span>dokumen</span></div></div>
                <div className="chart-legend">{buckets.map((bucket, index) => <div key={bucket.id}><span style={{ background: chartColors[index % chartColors.length] }} /><span>{bucket.name}</span><strong>{bucket.file_count}</strong></div>)}</div>
              </div>
            </section>
          </div>}

          {!viewingDashboard && !showingSearch && <div className="section-heading file-section-heading">
            <div className="breadcrumb-area">
              {currentFolderId && <button className="back-folder-button" onClick={() => void goToBreadcrumb((contents?.breadcrumbs.length || 1) - 2)}><ArrowLeft size={14} /> Kembali</button>}
              <div><div className="breadcrumb"><button onClick={() => void goToBreadcrumb(-1)}>{activeBucket?.name || "Bucket"}</button>{contents?.breadcrumbs.map((item, index) => <span key={item.id} className="breadcrumb-part"><ChevronRight size={14} /><button onClick={() => void goToBreadcrumb(index)}>{item.name}</button></span>)}</div><p>Lokasi aktif · pilih nama di atas untuk kembali.</p></div>
            </div>
            <div className="file-actions"><button className="outline-button" onClick={openNewFolder} disabled={!activeBucket}><FolderPlus size={16} /> Folder baru</button></div>
          </div>}

          {notice && <div className={`notice ${noticeType}`} role={noticeType === "error" ? "alert" : "status"}><span>{noticeType === "success" ? <Check size={16} /> : <AlertCircle size={16} />}</span>{notice}<button onClick={() => setNotice("")} aria-label="Tutup notifikasi"><X size={15} /></button></div>}

          <input ref={replaceInput} type="file" accept=".pdf,.docx,.xlsx,.jpg,.jpeg" hidden onChange={onReplacementChange} />

          {showingSearch ? (
            <div className="search-result-groups">
              {searchResults === null ? <div className="file-table-wrap"><div className="table-loading">Mencari bucket, folder, dan file...</div></div> : searchError ? <div className="file-table-wrap"><EmptyState title="Pencarian gagal" text="Tidak dapat memuat hasil. Coba lagi dalam beberapa saat." icon={<AlertCircle size={22} />} /></div> : <>
                {!!searchResults.buckets.length && <section className="file-table-wrap search-result-list">
                  <div className="table-title"><div><h3>Bucket</h3><span>{searchResults.buckets.length} hasil</span></div></div>
                  {searchResults.buckets.map((bucket) => <button key={bucket.id} type="button" className="search-result-row" onClick={() => void selectBucket(bucket.id)}>
                    <span className="search-result-icon bucket-result-icon"><HardDrive size={17} /></span>
                    <span className="search-result-copy"><strong>{bucket.name}</strong><small>{bucket.file_count} file · {formatBytes(Number(bucket.total_bytes || 0))}</small></span>
                    <ChevronRight size={17} />
                  </button>)}
                </section>}
                {!!searchResults.folders.length && <section className="file-table-wrap search-result-list">
                  <div className="table-title"><div><h3>Folder</h3><span>{searchResults.folders.length} hasil</span></div></div>
                  {searchResults.folders.map((folder) => <button key={folder.id} type="button" className="search-result-row" onClick={() => void openSearchLocation(folder.bucket_id, folder.id)}>
                    <span className="search-result-icon folder-result-icon"><Folder size={17} /></span>
                    <span className="search-result-copy"><strong>{folder.name}</strong><small>{folder.bucket_name} / {folder.folder_path}</small></span>
                    <ChevronRight size={17} />
                  </button>)}
                </section>}
                {!!searchResults.files.length && <section className="file-table-wrap search-results">
                  <div className="table-title"><div><h3>File</h3><span>{searchResults.files.length} hasil</span></div></div>
                  <div className="table-header"><span>Nama file</span><span>Lokasi</span><span>Ukuran</span><span>Diunggah</span><span /></div>
                  {searchResults.files.map((file) => <FileRow key={file.id} file={file} location={`${file.bucket_name || ""}${file.folder_path ? ` / ${file.folder_path}` : ""}`} onOpenLocation={() => void openSearchLocation(file.bucket_id, file.folder_id)} onDownload={handleDownload} onEdit={openFileEditor} onReplace={startReplacement} onDelete={removeFile} />)}
                </section>}
                {!searchResults.buckets.length && !searchResults.folders.length && !searchResults.files.length && <div className="file-table-wrap"><EmptyState title="Belum ada hasil" text="Coba kata kunci lain atau periksa ejaan nama bucket, folder, atau file." icon={<Search size={22} />} /></div>}
              </>}
            </div>
          ) : !viewingDashboard && (
            <div className="storage-content-stack">
              <section className="file-table-wrap folder-panel">
                <div className="table-title"><div><h3>Folder</h3><span>{contents?.folders.length || 0} folder</span></div></div>
                <div className="table-header"><span>Nama folder</span><span>Jumlah file</span><span>Ukuran total</span><span>Dibuat</span><span /></div>
                {contents?.folders.map((folder) => <div key={folder.id} className="file-row folder-row">
                  <button type="button" className="file-name-cell folder-name-button" onClick={() => void openFolder(folder.id)}><span className="file-type-icon folder-type"><Folder size={19} fill="currentColor" /></span><strong>{folder.name}</strong></button>
                <span className="file-type-label">{folder.file_count} file</span><span className="file-meta">{formatBytes(folder.total_bytes)}</span><span className="file-meta">{formatDate(folder.created_at)}</span>
                  <span className="row-action"><button type="button" title="Ubah nama folder" onClick={() => openFolderEditor(folder)}><Pencil size={15} /></button><button type="button" title="Hapus folder" onClick={() => void removeFolder(folder)}><Trash2 size={15} /></button><button type="button" title="Buka folder" onClick={() => void openFolder(folder.id)}><ChevronRight size={16} /></button></span>
                </div>)}
                {!contents?.folders.length && <EmptyState title="Belum ada folder di lokasi ini" text="Gunakan tombol Folder baru untuk mengelompokkan dokumen." icon={<Folder size={22} />} />}
              </section>

              <section className="file-table-wrap files-panel">
                <div className="table-title"><div><h3>File</h3><span>{contents?.files.length || 0} file</span></div><button className="primary-button add-file-button" onClick={() => setUploadPanelOpen((open) => !open)} disabled={!currentFolderId}><Plus size={15} /> Tambah file</button></div>
                {!currentFolderId && <p className="folder-required-note">Pilih folder di atas terlebih dahulu agar file tersimpan rapi di dalam folder.</p>}
                {uploadPanelOpen && currentFolderId && <div className={`drop-zone file-drop-zone ${dragging ? "drag-active" : ""} ${busy ? "uploading" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
                  <span className="drop-icon"><Upload size={19} /></span><span><strong>{busy ? "Sedang mengunggah file..." : `Unggah ke ${contents?.breadcrumbs.map((item) => item.name).join(" / ") || activeBucket?.name || "bucket"}`}</strong><small>Tarik file ke area ini atau pilih file · PDF, DOCX, XLSX, JPG (maks. {MAX_FILE_SIZE_MB} MB)</small></span>
                  <button className="outline-button choose-file-button" onClick={() => fileInput.current?.click()} disabled={busy}>Pilih file</button>
                  <input ref={fileInput} type="file" accept=".pdf,.docx,.xlsx,.jpg,.jpeg" multiple hidden onChange={onFileChange} />
                </div>}
                <div className="table-header"><span>Nama file</span><span>Jenis</span><span>Ukuran</span><span>Diunggah</span><span /></div>
                {displayedFiles.map((file) => <FileRow key={file.id} file={file} onDownload={handleDownload} onEdit={openFileEditor} onReplace={startReplacement} onDelete={removeFile} />)}
                {!contents?.files.length && <EmptyState title="Belum ada file di folder ini" text={currentFolderId ? "Tekan Tambah file untuk memilih dokumen atau membuka area seret dan lepas." : "Pilih folder terlebih dahulu untuk melihat dan menambahkan file."} icon={<FileText size={22} />} />}
              </section>
            </div>
          )}

          {!viewingDashboard && <footer className="footer-note"><ShieldCheck size={15} /><span>Dokumen Anda tersimpan aman dan hanya dapat diakses oleh akun Anda.</span><span className="footer-dot">·</span><span>{totalFiles} dokumen di {buckets.length} bucket</span></footer>}
        </div>
      </section>

      {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><form className="modal-card" onSubmit={submitModal}>
        <div className="modal-icon">{modal === "folder" || modal === "editFolder" ? <FolderPlus size={21} /> : modal === "editFile" ? <FileText size={21} /> : modal === "editBucket" ? <Pencil size={21} /> : <Archive size={21} />}</div>
        <button type="button" className="modal-close" onClick={() => setModal(null)}><X size={18} /></button>
        <h2>{modal === "folder" ? "Buat folder baru" : modal === "editFolder" ? "Ubah nama folder" : modal === "editFile" ? "Ubah nama file" : modal === "editBucket" ? "Edit bucket" : "Buat bucket baru"}</h2>
        <p>{modal === "folder" ? `Folder akan ditambahkan ke ${activeBucket?.name || "bucket ini"}.` : modal === "editFolder" ? "Nama baru akan langsung terlihat di seluruh lokasi folder." : modal === "editFile" ? "Ubah nama dokumen tanpa mengubah isi file." : modal === "editBucket" ? "Perbarui nama dan deskripsi ruang penyimpanan." : "Buat ruang baru untuk mengelompokkan dokumen."}</p>
        <label>{modal === "folder" || modal === "editFolder" ? "Nama folder" : modal === "editFile" ? "Nama file" : "Nama bucket"}<input autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} placeholder={modal === "folder" || modal === "editFolder" ? "Contoh: Data_Mahasiswa" : modal === "editFile" ? "Contoh: laporan.pdf" : "Contoh: bucket-penelitian"} required maxLength={modal === "folder" || modal === "editFolder" ? 120 : modal === "editFile" ? 255 : 63} /></label>
        {(modal === "bucket" || modal === "editBucket") && <label>Deskripsi <input value={newDescription} onChange={(event) => setNewDescription(event.target.value)} placeholder="Kegunaan bucket ini" maxLength={255} /></label>}
        {modal === "bucket" && <small className="field-hint">Gunakan huruf kecil, angka, dan tanda hubung. Folder standar dapat dibuat setelah bucket siap.</small>}
        {modal === "editFile" && <small className="field-hint">Ekstensi file harus tetap sama. Gunakan tombol unggah ulang untuk mengganti isinya.</small>}
        <div className="modal-actions"><button type="button" className="outline-button" onClick={() => setModal(null)}>Batal</button><button className="primary-button" disabled={busy}>{busy ? "Menyimpan..." : modal === "folder" || modal === "bucket" ? <><Plus size={15} /> Buat {modal === "folder" ? "folder" : "bucket"}</> : <><Save size={15} /> Simpan perubahan</>}</button></div>
      </form></div>}
    </main>
  );
}

function FileRow({ file, location, onOpenLocation, onDownload, onEdit, onReplace, onDelete }: {
  file: StoredFile;
  location?: string;
  onOpenLocation?: () => void;
  onDownload: (file: StoredFile) => void;
  onEdit: (file: StoredFile) => void;
  onReplace: (file: StoredFile) => void;
  onDelete: (file: StoredFile) => void;
}) {
  return <div className="file-row"><span className="file-name-cell"><span className={`file-type-icon ${file.original_name.endsWith(".pdf") ? "pdf-type" : file.original_name.endsWith(".xlsx") ? "sheet-type" : file.original_name.match(/\.jpe?g$/i) ? "image-type" : "doc-type"}`}>{fileIcon(file)}</span><strong title={file.original_name}>{file.original_name}</strong></span>
    <span className="file-type-label">{location && onOpenLocation ? <button type="button" className="search-location-button" onClick={onOpenLocation} title={`Buka lokasi: ${location}`}>{location}</button> : location || file.original_name.split(".").pop()?.toUpperCase()}</span><span className="file-meta">{formatBytes(Number(file.size_bytes))}</span><span className="file-meta">{formatDate(file.created_at)}</span>
    <span className="row-action"><button type="button" title="Unduh file" onClick={() => onDownload(file)}><ArrowDownToLine size={15} /></button><button type="button" title="Ubah nama file" onClick={() => onEdit(file)}><Pencil size={14} /></button><button type="button" title="Unggah ulang file" onClick={() => onReplace(file)}><RefreshCw size={14} /></button><button type="button" title="Hapus file" onClick={() => onDelete(file)}><Trash2 size={14} /></button></span></div>;
}

function EmptyState({ title, text, icon }: { title: string; text: string; icon: React.ReactNode }) {
  return <div className="empty-state"><span className="empty-icon">{icon}</span><strong>{title}</strong><p>{text}</p></div>;
}
