const { Router } = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const { z } = require("zod");
const { pool } = require("../db");
const { DEFAULT_BUCKETS } = require("../constants");
const { requireAuth } = require("../middleware/auth");

const router = Router();

const credentialsSchema = z.object({
  email: z.string().trim().email().max(190),
  password: z.string().min(8).max(72),
});

const registerSchema = credentialsSchema.extend({
  name: z.string().trim().min(2).max(100),
});
const profileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(190),
});
const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: z.string().min(8).max(72),
});

function createToken(user) {
  return jwt.sign({ id: user.id, email: user.email, name: user.name }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
}

router.post("/register", async (req, res, next) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }

  const { name, password } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  const connection = await pool.getConnection();
  const user = { id: randomUUID(), name, email };

  try {
    const [existing] = await connection.execute("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.length) return res.status(409).json({ message: "Email sudah terdaftar." });

    await connection.beginTransaction();
    const passwordHash = await bcrypt.hash(password, 12);
    await connection.execute(
      "INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)",
      [user.id, user.name, user.email, passwordHash],
    );

    for (const definition of DEFAULT_BUCKETS) {
      const bucketId = randomUUID();
      await connection.execute(
        "INSERT INTO buckets (id, user_id, name, description) VALUES (?, ?, ?, ?)",
        [bucketId, user.id, definition.name, definition.description],
      );
      for (const folderName of definition.folders) {
        await connection.execute(
          "INSERT INTO folders (id, bucket_id, parent_folder_id, name) VALUES (?, ?, NULL, ?)",
          [randomUUID(), bucketId, folderName],
        );
      }
    }

    await connection.commit();
    return res.status(201).json({ token: createToken(user), user });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email sudah terdaftar." });
    }
    return next(error);
  } finally {
    connection.release();
  }
});

router.post("/login", async (req, res, next) => {
  const parsed = credentialsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const [rows] = await pool.execute(
      "SELECT id, name, email, password_hash FROM users WHERE email = ?",
      [email],
    );
    const account = rows[0];
    if (!account || !(await bcrypt.compare(parsed.data.password, account.password_hash))) {
      return res.status(401).json({ message: "Email atau kata sandi tidak sesuai." });
    }

    const user = { id: account.id, name: account.name, email: account.email };
    return res.json({ token: createToken(user), user });
  } catch (error) {
    return next(error);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      "SELECT id, name, email, created_at FROM users WHERE id = ?",
      [req.user.id],
    );
    if (!rows[0]) return res.status(401).json({ message: "Akun tidak ditemukan." });
    return res.json({ user: rows[0] });
  } catch (error) {
    return next(error);
  }
});

router.patch("/me", requireAuth, async (req, res, next) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }

  const user = {
    id: req.user.id,
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
  };
  try {
    await pool.execute(
      "UPDATE users SET name = ?, email = ? WHERE id = ?",
      [user.name, user.email, user.id],
    );
    return res.json({ token: createToken(user), user });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "Email tersebut sudah digunakan akun lain." });
    }
    return next(error);
  }
});

router.patch("/password", requireAuth, async (req, res, next) => {
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: parsed.error.issues[0].message });
  }
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    return res.status(400).json({ message: "Kata sandi baru harus berbeda dari kata sandi saat ini." });
  }

  try {
    const [rows] = await pool.execute(
      "SELECT password_hash FROM users WHERE id = ?",
      [req.user.id],
    );
    const account = rows[0];
    if (!account) return res.status(404).json({ message: "Akun tidak ditemukan." });
    if (!(await bcrypt.compare(parsed.data.currentPassword, account.password_hash))) {
      return res.status(400).json({ message: "Kata sandi saat ini tidak sesuai." });
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await pool.execute(
      "UPDATE users SET password_hash = ? WHERE id = ?",
      [passwordHash, req.user.id],
    );
    return res.json({ message: "Kata sandi berhasil diperbarui." });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
