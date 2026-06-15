function notFound(_req, res) {
  res.status(404).json({ message: "Route not found" });
}

function errorHandler(error, _req, res, _next) {
  if (error && error.code === "COMPANY_EXAM_EXISTS") {
    return res.status(409).json({ message: "This company already has one exam" });
  }

  if (error && error.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ message: "Uploaded file exceeds the allowed size limit" });
  }

  if (error && error.code === "LIMIT_FILE_COUNT") {
    return res.status(400).json({ message: "You exceeded the allowed number of uploaded files" });
  }

  if (error && error.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ message: "Duplicate value already exists" });
  }

  if (error && error.code === "ER_NO_REFERENCED_ROW_2") {
    return res.status(400).json({ message: "Invalid reference id in request" });
  }

  if (error && error.message && error.message.includes("CV must be")) {
    return res.status(400).json({ message: error.message });
  }

  if (error && error.message && error.message.includes("Contract attachments must be")) {
    return res.status(400).json({ message: error.message });
  }

  if (error && error.message && error.message.includes("Chat attachments must be")) {
    return res.status(400).json({ message: error.message });
  }

  return res.status(500).json({
    message: "Internal server error",
    details: process.env.NODE_ENV === "development" ? error.message : undefined,
  });
}

module.exports = {
  notFound,
  errorHandler,
};
