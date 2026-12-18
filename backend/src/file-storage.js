const fs = require("node:fs/promises");
const { createReadStream } = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const { randomUUID } = require("node:crypto");
const { del, get, put } = require("@vercel/blob");
const { pool } = require("./db");

const provider = process.env.STORAGE_PROVIDER || "local";
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads"));
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

if (!["local", "tidb", "vercel-blob"].includes(provider)) {
  throw new Error("STORAGE_PROVIDER harus bernilai local, tidb, atau vercel-blob.");
}

async function initializeFileStorage() {
  if (provider === "tidb") return;
  if (provider === "vercel-blob") {
    if (!blobToken) {
      throw new Error("BLOB_READ_WRITE_TOKEN wajib diisi saat STORAGE_PROVIDER=vercel-blob.");
    }
    return;
  }
  await fs.mkdir(uploadDirectory, { recursive: true });
}

async function saveUploadedFile(file) {
  const storedName = `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`;
  if (provider === "tidb") return storedName;
  if (provider === "vercel-blob") {
    const blob = await put(storedName, file.buffer, {
      access: "private",
      addRandomSuffix: false,
      contentType: file.mimetype,
      token: blobToken,
    });
    return blob.pathname;
  }

  await fs.writeFile(path.join(uploadDirectory, storedName), file.buffer, { flag: "wx" });
  return storedName;
}

async function removeStoredFile(storedName) {
  if (provider === "tidb") return;
  if (provider === "vercel-blob") {
    await del(storedName, { token: blobToken });
    return;
  }

  try {
    await fs.unlink(path.join(uploadDirectory, storedName));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function openStoredFile(storedName) {
  if (provider === "tidb") {
    const [[storedFile]] = await pool.execute(
      "SELECT file_data FROM files WHERE stored_name = ?",
      [storedName],
    );
    if (!storedFile || storedFile.file_data === null) return null;
    const fileData = Buffer.from(storedFile.file_data);
    return {
      stream: Readable.from([fileData]),
      size: fileData.length,
      contentType: null,
    };
  }

  if (provider === "vercel-blob") {
    const blob = await get(storedName, { access: "private", token: blobToken });
    if (!blob || blob.statusCode !== 200 || !blob.stream) return null;
    return {
      stream: Readable.fromWeb(blob.stream),
      size: blob.blob.size,
      contentType: blob.blob.contentType,
    };
  }

  const filePath = path.join(uploadDirectory, storedName);
  try {
    const stats = await fs.stat(filePath);
    return { stream: createReadStream(filePath), size: stats.size, contentType: null };
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

module.exports = { initializeFileStorage, openStoredFile, removeStoredFile, saveUploadedFile };
