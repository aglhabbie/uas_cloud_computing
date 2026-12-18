require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { initializeDatabase, pool } = require("./db");
const authRoutes = require("./routes/auth");
const storageRoutes = require("./routes/storage");
const { requireAuth } = require("./middleware/auth");
const { notFound, errorHandler } = require("./middleware/errors");

const app = express();
const port = Number(process.env.PORT || 4000);
const frontendOriginPatterns = (process.env.FRONTEND_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => {
    const escaped = origin.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${escaped.replace(/\\\*/g, "[^./:]+")}$`);
  });

app.use(cors({
  origin(origin, callback) {
    if (!origin || frontendOriginPatterns.some((pattern) => pattern.test(origin))) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));
app.use(express.json({ limit: "1mb" }));

let initialization;
function initialize() {
  if (!initialization) {
    initialization = (async () => {
      if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
        throw new Error("JWT_SECRET wajib diisi dengan minimal 32 karakter.");
      }
      await initializeDatabase();
    })();
  }
  return initialization;
}

app.use((req, res, next) => {
  initialize().then(() => next(), next);
});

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
  await initialize();
  app.listen(port, () => {
    console.log(`Kampus Cloud Storage API berjalan di http://localhost:${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error("API gagal dijalankan:", error);
    process.exitCode = 1;
  });
}

module.exports = app;
