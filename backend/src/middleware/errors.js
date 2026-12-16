function notFound(req, res) {
  res.status(404).json({ message: "Endpoint tidak ditemukan." });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ message: "Ukuran file melebihi batas yang diizinkan." });
  }
  if (error.code === "LIMIT_UNEXPECTED_FILE") {
    return res.status(400).json({ message: "Kolom unggah file tidak valid." });
  }
  if (error.status && error.status < 500) {
    return res.status(error.status).json({ message: error.message });
  }

  console.error(error);
  return res.status(500).json({ message: "Terjadi kesalahan pada server." });
}

module.exports = { notFound, errorHandler };
