const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
require("dotenv").config();

const databaseHost = process.env.DB_HOST || "localhost";
const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const ssl = process.env.DB_SSL === "true" || !localHosts.has(databaseHost)
  ? { minVersion: "TLSv1.2", rejectUnauthorized: true }
  : undefined;

const pool = mysql.createPool({
  host: databaseHost,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "kampus_cloud_storage",
  ssl,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

async function initializeDatabase() {
  const schemaPath = path.join(__dirname, "..", "database", "schema.sql");
  const schema = await fs.readFile(schemaPath, "utf8");
  const connection = await pool.getConnection();
  try {
    for (const statement of schema.split(";").map((part) => part.trim()).filter(Boolean)) {
      await connection.query(statement);
    }
    const [[fileDataColumn]] = await connection.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'files' AND COLUMN_NAME = 'file_data'`,
    );
    if (!fileDataColumn) {
      try {
        await connection.query("ALTER TABLE files ADD COLUMN file_data LONGBLOB NULL");
      } catch (error) {
        if (error.code !== "ER_DUP_FIELDNAME") throw error;
      }
    }
  } finally {
    connection.release();
  }
}

module.exports = { pool, initializeDatabase };
