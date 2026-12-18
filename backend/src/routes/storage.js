const { Router } = require("express");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const multer = require("multer");
const { del, head } = require("@vercel/blob");
const { handleUpload } = require("@vercel/blob/client");
const { z } = require("zod");
const { pool } = require("../db");
const { ALLOWED_TYPES } = require("../constants");
const { openStoredFile, removeStoredFile, saveUploadedFile } = require("../file-storage");

const router = Router();
const configuredMaxFileSize = Number(process.env.MAX_FILE_SIZE_MB || 20) * 1024 * 1024;
const vercelTiDBLimit = process.env.VERCEL && process.env.STORAGE_PROVIDER === "tidb"
  ? 4 * 1024 * 1024
  : Infinity;
const maxFileSize = Math.min(configuredMaxFileSize, vercelTiDBLimit);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxFileSize, files: 1 },
  fileFilter: (req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const acceptedMimes = ALLOWED_TYPES[extension];
    if (!acceptedMimes || (file.mimetype && !acceptedMimes.includes(file.mimetype))) {
      const error = new Error("Format file harus PDF, DOCX, XLSX, atau JPG.");
      error.status = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

function receiveSingleFile(req, res, next) {
  upload.single("file")(req, res, (error) => {
    if (error) return next(error);
    return next();
  });
}

function cleanName(value) {
  return value.trim().replace(/[\\/]/g, "-");
}

const bucketSchema = z.object({
  name: z.string().trim().min(3).max(63).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Nama bucket gunakan huruf kecil, angka, dan tanda hubung."),
  description: z.string().trim().max(255).optional().default(""),
});
const folderSchema = z.object({
  name: z.string().trim().min(1).max(120),
  parentFolderId: z.string().uuid().nullable().optional(),
});
const fileNameSchema = z.object({
  originalName: z.string().trim().min(1).max(255),
});
const directUploadSchema = z.object({
  uploadId: z.string().uuid(),
  folderId: z.string().uuid(),
  originalName: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(150),
});
const directUploadTokenSchema = directUploadSchema.extend({
  userId: z.string().uuid(),
  bucketId: z.string().uuid(),
});

function parseUploadPayload(value, schema) {
  let payload;
  try {
    payload = JSON.parse(value || "");
  } catch {
    const error = new Error("Informasi unggahan tidak valid.");
    error.status = 400;
    throw error;
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const error = new Error("Informasi unggahan tidak valid.");
    error.status = 400;
    throw error;
  }
  return parsed.data;
}

function validateDirectUpload(pathname, metadata) {
  const originalName = metadata.originalName.trim().replace(/[\\/]/g, "-");
  const extension = path.extname(originalName).toLowerCase();
  const acceptedMimes = ALLOWED_TYPES[extension];
  if (!originalName || !acceptedMimes || !acceptedMimes.includes(metadata.mimeType)) {
    const error = new Error("Format file harus PDF, DOCX, XLSX, atau JPG.");
    error.status = 400;
    throw error;
  }
  if (pathname !== `files/${metadata.uploadId}${extension}`) {
    const error = new Error("Tujuan unggahan tidak valid.");
    error.status = 400;
    throw error;
  }
  return { originalName, extension };
}

router.post("/buckets/:bucketId/files/upload", async (req, res, next) => {
  if (process.env.STORAGE_PROVIDER !== "vercel-blob" || !process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ message: "Unggah langsung Vercel Blob belum dikonfigurasi." });
  }

  try {
    const result = await handleUpload({
      body: req.body,
      request: req,
      token: process.env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const metadata = parseUploadPayload(clientPayload, directUploadSchema);
        const { originalName } = validateDirectUpload(pathname, metadata);
        const bucketId = req.params.bucketId;
        const [[bucket]] = await pool.execute(
          "SELECT id FROM buckets WHERE id = ? AND user_id = ?",
          [bucketId, req.user.id],
        );
        if (!bucket) {
          const error = new Error("Bucket tidak ditemukan.");
          error.status = 404;
          throw error;
        }
        const [[folder]] = await pool.execute(
          "SELECT id FROM folders WHERE id = ? AND bucket_id = ?",
          [metadata.folderId, bucket.id],
        );
        if (!folder) {
          const error = new Error("Folder tujuan tidak valid.");
          error.status = 400;
          throw error;
        }

        return {
          allowedContentTypes: [metadata.mimeType],
          maximumSizeInBytes: maxFileSize,
          addRandomSuffix: false,
          tokenPayload: JSON.stringify({
            ...metadata,
            originalName,
            userId: req.user.id,
            bucketId: bucket.id,
          }),
        };
      },
      onUploadCompleted: async ({ blob, tokenPayload }) => {
        const metadata = parseUploadPayload(tokenPayload, directUploadTokenSchema);
        const { originalName } = validateDirectUpload(blob.pathname, metadata);
        try {
          const [[existing]] = await pool.execute(
            "SELECT id FROM files WHERE stored_name = ?",
            [blob.pathname],
          );
          if (existing) return;

          const [[bucket]] = await pool.execute(
            "SELECT id FROM buckets WHERE id = ? AND user_id = ?",
            [metadata.bucketId, metadata.userId],
          );
          const [[folder]] = await pool.execute(
            "SELECT id FROM folders WHERE id = ? AND bucket_id = ?",
            [metadata.folderId, metadata.bucketId],
          );
          if (!bucket || !folder) throw new Error("Bucket atau folder tujuan sudah tidak tersedia.");

          const blobMetadata = await head(blob.pathname, { token: process.env.BLOB_READ_WRITE_TOKEN });
          if (blobMetadata.size > maxFileSize || blobMetadata.contentType !== metadata.mimeType) {
            throw new Error("File tidak memenuhi batas ukuran atau tipe yang diizinkan.");
          }
          await pool.execute(
            `INSERT INTO files
              (id, bucket_id, folder_id, uploaded_by, original_name, stored_name, mime_type, size_bytes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              randomUUID(),
              bucket.id,
              folder.id,
              metadata.userId,
              originalName,
              blob.pathname,
              blobMetadata.contentType,
              blobMetadata.size,
            ],
          );
        } catch (error) {
          try {
            await del(blob.pathname, { token: process.env.BLOB_READ_WRITE_TOKEN });
          } catch (cleanupError) {
            console.error("Gagal membersihkan unggahan Blob yang tidak tersimpan:", cleanupError);
          }
          throw error;
        }
      },
    });
    return res.json(result);
  } catch (error) {
    return next(error);
  }
});

router.get("/buckets", async (req, res, next) => {
  try {
    const [buckets] = await pool.execute(
      `SELECT b.id, b.name, b.description, b.created_at,
        (SELECT COUNT(*) FROM files f WHERE f.bucket_id = b.id) AS file_count,
        (SELECT COUNT(*) FROM folders fo WHERE fo.bucket_id = b.id) AS folder_count,
        (SELECT COALESCE(SUM(f.size_bytes), 0) FROM files f WHERE f.bucket_id = b.id) AS total_bytes
       FROM buckets b WHERE b.user_id = ? ORDER BY b.created_at ASC`,
      [req.user.id],
    );
    return res.json({ buckets });
  } catch (error) {
    return next(error);
  }
});

router.post("/buckets", async (req, res, next) => {
  const parsed = bucketSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  try {
    const bucket = { id: randomUUID(), ...parsed.data };
    await pool.execute(
      "INSERT INTO buckets (id, user_id, name, description) VALUES (?, ?, ?, ?)",
      [bucket.id, req.user.id, bucket.name, bucket.description],
    );
    return res.status(201).json({ bucket: { ...bucket, file_count: 0, total_bytes: 0 } });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Bucket dengan nama tersebut sudah ada." });
    return next(error);
  }
});

router.patch("/buckets/:bucketId", async (req, res, next) => {
  const parsed = bucketSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  try {
    const [[bucket]] = await pool.execute(
      "SELECT id FROM buckets WHERE id = ? AND user_id = ?",
      [req.params.bucketId, req.user.id],
    );
    if (!bucket) return res.status(404).json({ message: "Bucket tidak ditemukan." });
    await pool.execute(
      "UPDATE buckets SET name = ?, description = ? WHERE id = ? AND user_id = ?",
      [parsed.data.name, parsed.data.description, req.params.bucketId, req.user.id],
    );
    return res.json({ bucket: { id: req.params.bucketId, ...parsed.data } });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Bucket dengan nama tersebut sudah ada." });
    return next(error);
  }
});

router.delete("/buckets/:bucketId", async (req, res, next) => {
  try {
    const [files] = await pool.execute(
      `SELECT f.stored_name FROM files f
       INNER JOIN buckets b ON b.id = f.bucket_id
       WHERE b.id = ? AND b.user_id = ?`,
      [req.params.bucketId, req.user.id],
    );
    const [result] = await pool.execute(
      "DELETE FROM buckets WHERE id = ? AND user_id = ?",
      [req.params.bucketId, req.user.id],
    );
    if (!result.affectedRows) return res.status(404).json({ message: "Bucket tidak ditemukan." });
    await Promise.all(files.map((file) => removeStoredFile(file.stored_name)));
    return res.json({ message: "Bucket berhasil dihapus." });
  } catch (error) {
    return next(error);
  }
});

router.get("/buckets/:bucketId/items", async (req, res, next) => {
  try {
    const [[bucket]] = await pool.execute(
      "SELECT id, name, description FROM buckets WHERE id = ? AND user_id = ?",
      [req.params.bucketId, req.user.id],
    );
    if (!bucket) return res.status(404).json({ message: "Bucket tidak ditemukan." });

    const folderId = req.query.folderId || null;
    if (folderId) {
      const [[folder]] = await pool.execute(
        "SELECT id FROM folders WHERE id = ? AND bucket_id = ?",
        [folderId, bucket.id],
      );
      if (!folder) return res.status(404).json({ message: "Folder tidak ditemukan." });
    }

    const [folders] = await pool.execute(
      `SELECT id, bucket_id, parent_folder_id, name, created_at
       FROM folders WHERE bucket_id = ? AND parent_folder_id ${folderId ? "= ?" : "IS NULL"}
       ORDER BY name ASC`,
      folderId ? [bucket.id, folderId] : [bucket.id],
    );
    const [folderSizes] = await pool.execute(
      `WITH RECURSIVE folder_descendants AS (
         SELECT id AS root_id, id AS descendant_id FROM folders WHERE bucket_id = ?
         UNION ALL
         SELECT d.root_id, child.id
         FROM folder_descendants d
         INNER JOIN folders child ON child.parent_folder_id = d.descendant_id AND child.bucket_id = ?
       )
       SELECT d.root_id AS folder_id, COALESCE(SUM(f.size_bytes), 0) AS total_bytes,
         COUNT(f.id) AS file_count
       FROM folder_descendants d
       LEFT JOIN files f ON f.folder_id = d.descendant_id
       GROUP BY d.root_id`,
      [bucket.id, bucket.id],
    );
    const sizeByFolder = new Map(folderSizes.map((folder) => [
      folder.folder_id,
      { total_bytes: Number(folder.total_bytes), file_count: Number(folder.file_count) },
    ]));
    const [files] = await pool.execute(
      `SELECT id, bucket_id, folder_id, original_name, mime_type, size_bytes, created_at
       FROM files WHERE bucket_id = ? AND folder_id ${folderId ? "= ?" : "IS NULL"}
       ORDER BY created_at DESC`,
      folderId ? [bucket.id, folderId] : [bucket.id],
    );

    const breadcrumbs = [];
    let currentFolderId = folderId;
    while (currentFolderId) {
      const [[folder]] = await pool.execute(
        "SELECT id, name, parent_folder_id FROM folders WHERE id = ? AND bucket_id = ?",
        [currentFolderId, bucket.id],
      );
      if (!folder) break;
      breadcrumbs.unshift({ id: folder.id, name: folder.name });
      currentFolderId = folder.parent_folder_id;
    }

    return res.json({
      bucket,
      folders: folders.map((folder) => ({
        ...folder,
        ...(sizeByFolder.get(folder.id) || { total_bytes: 0, file_count: 0 }),
      })),
      files: files.map((file) => ({ ...file, size_bytes: Number(file.size_bytes) })),
      breadcrumbs,
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/buckets/:bucketId/folders", async (req, res, next) => {
  const parsed = folderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const name = cleanName(parsed.data.name);
  if (!name) return res.status(400).json({ message: "Nama folder tidak valid." });

  try {
    const [[bucket]] = await pool.execute(
      "SELECT id FROM buckets WHERE id = ? AND user_id = ?",
      [req.params.bucketId, req.user.id],
    );
    if (!bucket) return res.status(404).json({ message: "Bucket tidak ditemukan." });
    const parentFolderId = parsed.data.parentFolderId || null;
    if (parentFolderId) {
      const [[parent]] = await pool.execute(
        "SELECT id FROM folders WHERE id = ? AND bucket_id = ?",
        [parentFolderId, bucket.id],
      );
      if (!parent) return res.status(400).json({ message: "Folder induk tidak valid." });
    }

    const [[duplicate]] = await pool.execute(
      "SELECT id FROM folders WHERE bucket_id = ? AND parent_folder_id <=> ? AND name = ?",
      [bucket.id, parentFolderId, name],
    );
    if (duplicate) return res.status(409).json({ message: "Folder dengan nama tersebut sudah ada di lokasi ini." });

    const folder = { id: randomUUID(), bucket_id: bucket.id, parent_folder_id: parentFolderId, name };
    await pool.execute(
      "INSERT INTO folders (id, bucket_id, parent_folder_id, name) VALUES (?, ?, ?, ?)",
      [folder.id, folder.bucket_id, folder.parent_folder_id, folder.name],
    );
    return res.status(201).json({ folder });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Folder dengan nama tersebut sudah ada di lokasi ini." });
    return next(error);
  }
});

router.patch("/buckets/:bucketId/folders/:folderId", async (req, res, next) => {
  const parsed = folderSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const name = cleanName(parsed.data.name);
  if (!name) return res.status(400).json({ message: "Nama folder tidak valid." });

  try {
    const [[folder]] = await pool.execute(
      `SELECT f.id, f.parent_folder_id FROM folders f
       INNER JOIN buckets b ON b.id = f.bucket_id
       WHERE f.id = ? AND f.bucket_id = ? AND b.user_id = ?`,
      [req.params.folderId, req.params.bucketId, req.user.id],
    );
    if (!folder) return res.status(404).json({ message: "Folder tidak ditemukan." });
    const [[duplicate]] = await pool.execute(
      `SELECT id FROM folders
       WHERE bucket_id = ? AND parent_folder_id <=> ? AND name = ? AND id <> ?`,
      [req.params.bucketId, folder.parent_folder_id, name, folder.id],
    );
    if (duplicate) return res.status(409).json({ message: "Folder dengan nama tersebut sudah ada di lokasi ini." });

    await pool.execute("UPDATE folders SET name = ? WHERE id = ?", [name, folder.id]);
    return res.json({ folder: { id: folder.id, name } });
  } catch (error) {
    return next(error);
  }
});

router.delete("/buckets/:bucketId/folders/:folderId", async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const [[root]] = await connection.execute(
      `SELECT f.id FROM folders f
       INNER JOIN buckets b ON b.id = f.bucket_id
       WHERE f.id = ? AND f.bucket_id = ? AND b.user_id = ?`,
      [req.params.folderId, req.params.bucketId, req.user.id],
    );
    if (!root) return res.status(404).json({ message: "Folder tidak ditemukan." });

    const folderIds = [root.id];
    for (let index = 0; index < folderIds.length; index += 1) {
      const [children] = await connection.execute(
        "SELECT id FROM folders WHERE bucket_id = ? AND parent_folder_id = ?",
        [req.params.bucketId, folderIds[index]],
      );
      folderIds.push(...children.map((child) => child.id));
    }

    const placeholders = folderIds.map(() => "?").join(", ");
    const [files] = await connection.execute(
      `SELECT id, stored_name FROM files WHERE folder_id IN (${placeholders})`,
      folderIds,
    );
    await connection.beginTransaction();
    if (files.length) {
      await connection.execute(
        `DELETE FROM files WHERE id IN (${files.map(() => "?").join(", ")})`,
        files.map((file) => file.id),
      );
    }
    await connection.execute(
      "DELETE FROM folders WHERE id = ? AND bucket_id = ?",
      [root.id, req.params.bucketId],
    );
    await connection.commit();
    await Promise.all(files.map((file) => removeStoredFile(file.stored_name)));
    return res.json({ message: "Folder dan seluruh isi di dalamnya berhasil dihapus." });
  } catch (error) {
    await connection.rollback();
    return next(error);
  } finally {
    connection.release();
  }
});

router.post("/buckets/:bucketId/files", receiveSingleFile, async (req, res, next) => {
  if (!req.file) return res.status(400).json({ message: "Pilih file yang akan diunggah." });
  let storedName;
  try {
    const [[bucket]] = await pool.execute(
      "SELECT id FROM buckets WHERE id = ? AND user_id = ?",
      [req.params.bucketId, req.user.id],
    );
    if (!bucket) return res.status(404).json({ message: "Bucket tidak ditemukan." });
    const folderId = req.body.folderId;
    if (!folderId) return res.status(400).json({ message: "Pilih folder tujuan sebelum mengunggah file." });
    const [[folder]] = await pool.execute(
      "SELECT id FROM folders WHERE id = ? AND bucket_id = ?",
      [folderId, bucket.id],
    );
    if (!folder) return res.status(400).json({ message: "Folder tujuan tidak valid." });

    storedName = await saveUploadedFile(req.file);
    const file = {
      id: randomUUID(),
      bucketId: bucket.id,
      folderId,
      userId: req.user.id,
      originalName: path.basename(req.file.originalname),
      storedName,
      mimeType: req.file.mimetype,
      size: req.file.size,
    };
    await pool.execute(
      `INSERT INTO files
        (id, bucket_id, folder_id, uploaded_by, original_name, stored_name, mime_type, size_bytes, file_data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        file.id,
        file.bucketId,
        file.folderId,
        file.userId,
        file.originalName,
        file.storedName,
        file.mimeType,
        file.size,
        process.env.STORAGE_PROVIDER === "tidb" ? req.file.buffer : null,
      ],
    );
    return res.status(201).json({
      file: {
        id: file.id,
        bucket_id: file.bucketId,
        folder_id: file.folderId,
        original_name: file.originalName,
        mime_type: file.mimeType,
        size_bytes: file.size,
      },
    });
  } catch (error) {
    if (storedName) {
      try {
        await removeStoredFile(storedName);
      } catch (cleanupError) {
        console.error("Gagal membersihkan file unggahan yang batal:", cleanupError);
      }
    }
    return next(error);
  }
});

router.patch("/files/:fileId", async (req, res, next) => {
  const parsed = fileNameSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const originalName = cleanName(parsed.data.originalName);
  if (!originalName) return res.status(400).json({ message: "Nama file tidak valid." });

  try {
    const [[file]] = await pool.execute(
      `SELECT f.id, f.original_name FROM files f
       INNER JOIN buckets b ON b.id = f.bucket_id
       WHERE f.id = ? AND b.user_id = ?`,
      [req.params.fileId, req.user.id],
    );
    if (!file) return res.status(404).json({ message: "File tidak ditemukan." });
    if (path.extname(originalName).toLowerCase() !== path.extname(file.original_name).toLowerCase()) {
      return res.status(400).json({ message: "Ekstensi file tidak dapat diubah saat mengganti nama." });
    }

    await pool.execute("UPDATE files SET original_name = ? WHERE id = ?", [originalName, file.id]);
    return res.json({ file: { id: file.id, original_name: originalName } });
  } catch (error) {
    return next(error);
  }
});

router.put("/files/:fileId", receiveSingleFile, async (req, res, next) => {
  if (!req.file) return res.status(400).json({ message: "Pilih file pengganti." });
  let existing;
  let newStoredName;
  const originalName = path.basename(req.file.originalname);
  try {
    const [rows] = await pool.execute(
      `SELECT f.id, f.original_name, f.stored_name, f.mime_type FROM files f
       INNER JOIN buckets b ON b.id = f.bucket_id
       WHERE f.id = ? AND b.user_id = ?`,
      [req.params.fileId, req.user.id],
    );
    existing = rows[0];
    if (!existing) return res.status(404).json({ message: "File tidak ditemukan." });
    if (req.file.mimetype !== existing.mime_type) {
      return res.status(400).json({ message: "Format file pengganti harus sama dengan file sebelumnya." });
    }

    newStoredName = await saveUploadedFile(req.file);
    await pool.execute(
      `UPDATE files SET stored_name = ?, mime_type = ?, size_bytes = ?,
        file_data = ?, created_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [
        newStoredName,
        req.file.mimetype,
        req.file.size,
        process.env.STORAGE_PROVIDER === "tidb" ? req.file.buffer : null,
        existing.id,
      ],
    );
  } catch (error) {
    if (newStoredName) {
      try {
        await removeStoredFile(newStoredName);
      } catch (cleanupError) {
        console.error("Gagal membersihkan file pengganti yang batal:", cleanupError);
      }
    }
    return next(error);
  }

  await removeStoredFile(existing.stored_name);
  return res.json({
    file: {
      id: existing.id,
      original_name: existing.original_name,
      mime_type: req.file.mimetype,
      size_bytes: req.file.size,
    },
  });
});

router.get("/files/search", async (req, res, next) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  if (!query) return res.json({ buckets: [], folders: [], files: [] });
  try {
    const pattern = `%${query}%`;
    const [buckets] = await pool.execute(
      `SELECT b.id, b.name, b.description,
        (SELECT COUNT(*) FROM files f WHERE f.bucket_id = b.id) AS file_count,
        (SELECT COUNT(*) FROM folders fo WHERE fo.bucket_id = b.id) AS folder_count,
        (SELECT COALESCE(SUM(f.size_bytes), 0) FROM files f WHERE f.bucket_id = b.id) AS total_bytes
       FROM buckets b
       WHERE b.user_id = ? AND b.name LIKE ?
       ORDER BY b.name ASC LIMIT 100`,
      [req.user.id, pattern],
    );
    const [folders] = await pool.execute(
      `WITH RECURSIVE folder_paths AS (
         SELECT id, bucket_id, parent_folder_id, name, CAST(name AS CHAR(2048)) AS folder_path
         FROM folders WHERE parent_folder_id IS NULL
         UNION ALL
         SELECT child.id, child.bucket_id, child.parent_folder_id, child.name,
           CONCAT(parent.folder_path, ' / ', child.name)
         FROM folders child
         INNER JOIN folder_paths parent ON parent.id = child.parent_folder_id
           AND parent.bucket_id = child.bucket_id
       )
       SELECT fp.id, fp.bucket_id, fp.parent_folder_id, fp.name, fp.folder_path,
         b.name AS bucket_name
       FROM folder_paths fp
       INNER JOIN buckets b ON b.id = fp.bucket_id
       WHERE b.user_id = ? AND (fp.folder_path LIKE ? OR b.name LIKE ?)
       ORDER BY b.name ASC, fp.folder_path ASC LIMIT 100`,
      [req.user.id, pattern, pattern],
    );
    const [files] = await pool.execute(
      `WITH RECURSIVE folder_paths AS (
         SELECT id, bucket_id, parent_folder_id, name, CAST(name AS CHAR(2048)) AS folder_path
         FROM folders WHERE parent_folder_id IS NULL
         UNION ALL
         SELECT child.id, child.bucket_id, child.parent_folder_id, child.name,
           CONCAT(parent.folder_path, ' / ', child.name)
         FROM folders child
         INNER JOIN folder_paths parent ON parent.id = child.parent_folder_id
           AND parent.bucket_id = child.bucket_id
       )
       SELECT f.id, f.bucket_id, f.folder_id, f.original_name, f.mime_type, f.size_bytes, f.created_at,
         b.name AS bucket_name, fp.name AS folder_name, fp.folder_path
       FROM files f
       INNER JOIN buckets b ON b.id = f.bucket_id
       LEFT JOIN folder_paths fp ON fp.id = f.folder_id
       WHERE b.user_id = ?
         AND (f.original_name LIKE ? OR b.name LIKE ? OR fp.folder_path LIKE ?)
       ORDER BY f.created_at DESC LIMIT 100`,
      [req.user.id, pattern, pattern, pattern],
    );
    return res.json({
      buckets,
      folders,
      files: files.map((file) => ({ ...file, size_bytes: Number(file.size_bytes) })),
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/files/:fileId/download", async (req, res, next) => {
  try {
    const [[file]] = await pool.execute(
      `SELECT f.stored_name, f.original_name FROM files f
       INNER JOIN buckets b ON b.id = f.bucket_id
       WHERE f.id = ? AND b.user_id = ?`,
      [req.params.fileId, req.user.id],
    );
    if (!file) return res.status(404).json({ message: "File tidak ditemukan." });
    const storedFile = await openStoredFile(file.stored_name);
    if (!storedFile) return res.status(404).json({ message: "File tidak ditemukan di penyimpanan." });
    res.attachment(file.original_name);
    res.type(storedFile.contentType || file.mime_type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (storedFile.size !== null) res.setHeader("Content-Length", storedFile.size);
    storedFile.stream.on("error", (error) => {
      if (!res.headersSent) return next(error);
      return res.destroy(error);
    });
    return storedFile.stream.pipe(res);
  } catch (error) {
    return next(error);
  }
});

router.delete("/files/:fileId", async (req, res, next) => {
  try {
    const [[file]] = await pool.execute(
      `SELECT f.id, f.stored_name FROM files f
       INNER JOIN buckets b ON b.id = f.bucket_id
       WHERE f.id = ? AND b.user_id = ?`,
      [req.params.fileId, req.user.id],
    );
    if (!file) return res.status(404).json({ message: "File tidak ditemukan." });
    await pool.execute("DELETE FROM files WHERE id = ?", [file.id]);
    await removeStoredFile(file.stored_name);
    return res.json({ message: "File berhasil dihapus." });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
