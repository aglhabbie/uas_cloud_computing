import { upload } from "@vercel/blob/client";

export type User = {
  id: string;
  name: string;
  email: string;
};

export type Bucket = {
  id: string;
  name: string;
  description: string;
  file_count: number;
  folder_count: number;
  total_bytes: number;
};

export type Folder = {
  id: string;
  bucket_id: string;
  parent_folder_id: string | null;
  name: string;
  total_bytes: number;
  file_count: number;
  created_at?: string;
};

export type StoredFile = {
  id: string;
  bucket_id: string;
  folder_id: string | null;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  created_at?: string;
  bucket_name?: string;
  folder_name?: string | null;
  folder_path?: string | null;
};

export type Breadcrumb = { id: string; name: string };

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api").replace(/\/$/, "");
const CONNECTION_ERROR_MESSAGE = "Server tidak dapat dihubungi. Pastikan backend sedang berjalan, lalu coba lagi.";
export const MAX_FILE_SIZE_MB = Number(process.env.NEXT_PUBLIC_MAX_FILE_SIZE_MB || 20);
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

async function fetchApi(input: string, init?: RequestInit) {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(CONNECTION_ERROR_MESSAGE);
    }
    throw error;
  }
}

export function getToken() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("kampus-storage-token");
}

export function setSession(token: string, user: User) {
  localStorage.setItem("kampus-storage-token", token);
  localStorage.setItem("kampus-storage-user", JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem("kampus-storage-token");
  localStorage.removeItem("kampus-storage-user");
}

export function getSavedUser(): User | null {
  if (typeof window === "undefined") return null;
  const rawUser = localStorage.getItem("kampus-storage-user");
  if (!rawUser) return null;
  try {
    return JSON.parse(rawUser) as User;
  } catch {
    return null;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetchApi(`${API_URL}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (
      response.status === 401
      && typeof window !== "undefined"
      && path !== "/auth/login"
      && path !== "/auth/register"
    ) {
      clearSession();
      window.location.assign("/login");
    }
    throw new Error(payload.message || "Permintaan tidak dapat diproses.");
  }
  return payload as T;
}

export async function uploadFileToFolder(bucketId: string, folderId: string, file: File) {
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(`Ukuran file maksimal ${MAX_FILE_SIZE_MB} MB.`);
  }

  if (process.env.NEXT_PUBLIC_UPLOAD_MODE === "vercel-blob") {
    const token = getToken();
    if (!token) throw new Error("Silakan masuk untuk mengunggah file.");

    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    const mimeType = file.type || MIME_TYPES[extension];
    if (!mimeType) throw new Error("Format file tidak didukung.");

    const uploadId = crypto.randomUUID();
    await upload(`files/${uploadId}${extension}`, file, {
      access: "private",
      contentType: mimeType,
      handleUploadUrl: `${API_URL}/buckets/${encodeURIComponent(bucketId)}/files/upload`,
      headers: { Authorization: `Bearer ${token}` },
      clientPayload: JSON.stringify({ uploadId, folderId, originalName: file.name, mimeType }),
      multipart: file.size > 4.5 * 1024 * 1024,
    });
    return;
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("folderId", folderId);
  await apiRequest(`/buckets/${bucketId}/files`, { method: "POST", body: formData });
}

export async function downloadFile(file: StoredFile) {
  const token = getToken();
  const response = await fetchApi(`${API_URL}/files/${file.id}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || "File gagal diunduh.");
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.original_name;
  anchor.click();
  URL.revokeObjectURL(url);
}
