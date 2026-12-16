require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("node:path");
const fs = require("node:fs/promises");
const { initializeDatabase, pool } = require("./db");
const authRoutes = require("./routes/auth");
const storageRoutes = require("./routes/storage");
const { requireAuth } = require("./middleware/auth");
const { notFound, errorHandler } = require("./middleware/errors");

const app = express();
const port = Number(process.env.PORT || 4000);
const frontendOrigins = (process.env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim());

app.use(cors({
  origin(origin, callback) {
    if (!origin || frontendOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin tidak diizinkan oleh kebijakan CORS."));
  },
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", async (req, res, next) => {
  try {
    await pool.query("SELECT 1");
    return res.json({ status: "ok", service: "kampus-cloud-storage-api" });
  } catch (error) {
    return next(error);
  }
});
app.use("/api/auth", authRoutes);
app.use("/api", requireAuth, storageRoutes);
app.use(notFound);
app.use(errorHandler);

async function start() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET wajib diisi dengan minimal 32 karakter.");
  }
  const uploads = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads"));
  await fs.mkdir(uploads, { recursive: true });
  await initializeDatabase();
  app.listen(port, () => {
    console.log(`Kampus Cloud Storage API berjalan di http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error("API gagal dijalankan:", error);
  process.exitCode = 1;
});
