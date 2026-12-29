function respond(res, status, body) {
  res.status(status).json(body);
}

// The app calls its API from the same origin, so no CORS headers: other sites may not read the answers.
// Kept under its old name for the legacy my-plan handlers; answers are private and never cached.
function setCors(res) {
  res.setHeader("Cache-Control", "no-store");
}

module.exports = { respond, setCors };
