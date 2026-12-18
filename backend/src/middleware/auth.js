const jwt = require("jsonwebtoken");

function requireAuth(req, res, next) {
  if (
    req.method === "POST"
    && req.originalUrl.split("?")[0].endsWith("/files/upload")
    && req.body?.type === "blob.upload-completed"
  ) {
    return next();
  }

  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!token) {
    return res.status(401).json({ message: "Silakan masuk untuk melanjutkan." });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ message: "Sesi tidak valid atau sudah berakhir. Silakan masuk kembali." });
  }
}

module.exports = { requireAuth };
