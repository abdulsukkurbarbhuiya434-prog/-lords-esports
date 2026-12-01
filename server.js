const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, "lords-esports.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH;
if (!JWT_SECRET || !ADMIN_PASSWORD_HASH) {
  console.error("Missing JWT_SECRET or ADMIN_PASSWORD_HASH. See README.md and .env.example.");
  process.exit(1);
}

db.exec(`
CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player TEXT NOT NULL,
  contact TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS tournaments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  event_date TEXT,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Upcoming',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS leaderboard (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Player',
  points INTEGER NOT NULL DEFAULT 0,
  rank_order INTEGER NOT NULL DEFAULT 100,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

const registerLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });

function cleanString(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function requireAdmin(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role !== "admin") throw new Error("Invalid role");
    req.admin = payload;
    next();
  } catch {
    res.status(401).json({ error: "Admin login required." });
  }
}

app.get("/api/health", (req, res) => res.json({ ok: true, service: "LORD'S ESPORTS API" }));

app.post("/api/register", registerLimiter, (req, res) => {
  const player = cleanString(req.body.player, 30);
  const contact = cleanString(req.body.contact, 80);
  const role = cleanString(req.body.role, 30);
  const allowedRoles = ["Assaulter", "IGL", "Sniper", "Support", "Casual player"];
  if (player.length < 2 || contact.length < 5 || !allowedRoles.includes(role)) {
    return res.status(400).json({ error: "Please provide a valid player name, contact and role." });
  }
  const result = db.prepare("INSERT INTO registrations (player, contact, role) VALUES (?, ?, ?)")
    .run(player, contact, role);
  res.status(201).json({ message: "Registration received.", id: result.lastInsertRowid });
});

app.post("/api/admin/login", loginLimiter, async (req, res) => {
  const username = cleanString(req.body.username, 80);
  const password = typeof req.body.password === "string" ? req.body.password : "";
  if (username !== ADMIN_USERNAME || !(await bcrypt.compare(password, ADMIN_PASSWORD_HASH))) {
    return res.status(401).json({ error: "Incorrect username or password." });
  }
  const token = jwt.sign({ role: "admin", username }, JWT_SECRET, { expiresIn: "8h" });
  res.json({ token, expiresIn: "8h" });
});

app.get("/api/admin/registrations", requireAdmin, (req, res) => {
  const rows = db.prepare("SELECT * FROM registrations ORDER BY created_at DESC").all();
  res.json(rows);
});
app.patch("/api/admin/registrations/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const status = cleanString(req.body.status, 20);
  if (!Number.isInteger(id) || !["Pending", "Approved", "Rejected"].includes(status)) {
    return res.status(400).json({ error: "Invalid registration ID or status." });
  }
  const result = db.prepare("UPDATE registrations SET status=? WHERE id=?").run(status, id);
  if (!result.changes) return res.status(404).json({ error: "Registration not found." });
  res.json({ ok: true });
});
app.delete("/api/admin/registrations/:id", requireAdmin, (req, res) => {
  const result = db.prepare("DELETE FROM registrations WHERE id=?").run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Registration not found." });
  res.json({ ok: true });
});

app.get("/api/tournaments", (req, res) => {
  res.json(db.prepare("SELECT id,title,event_date,details,status FROM tournaments ORDER BY created_at DESC").all());
});
app.post("/api/admin/tournaments", requireAdmin, (req, res) => {
  const title = cleanString(req.body.title, 100);
  const eventDate = cleanString(req.body.event_date, 30);
  const details = cleanString(req.body.details, 1000);
  const status = cleanString(req.body.status || "Upcoming", 20);
  if (title.length < 3 || !["Upcoming", "Live", "Completed", "Cancelled"].includes(status)) {
    return res.status(400).json({ error: "Enter a title and valid status." });
  }
  const result = db.prepare("INSERT INTO tournaments (title,event_date,details,status) VALUES (?,?,?,?)")
    .run(title, eventDate || null, details, status);
  res.status(201).json({ id: result.lastInsertRowid });
});
app.patch("/api/admin/tournaments/:id", requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const title = cleanString(req.body.title, 100);
  const eventDate = cleanString(req.body.event_date, 30);
  const details = cleanString(req.body.details, 1000);
  const status = cleanString(req.body.status, 20);
  if (!Number.isInteger(id) || title.length < 3 || !["Upcoming", "Live", "Completed", "Cancelled"].includes(status)) {
    return res.status(400).json({ error: "Invalid tournament details." });
  }
  const result = db.prepare("UPDATE tournaments SET title=?,event_date=?,details=?,status=? WHERE id=?")
    .run(title, eventDate || null, details, status, id);
  if (!result.changes) return res.status(404).json({ error: "Tournament not found." });
  res.json({ ok: true });
});
app.delete("/api/admin/tournaments/:id", requireAdmin, (req, res) => {
  const result = db.prepare("DELETE FROM tournaments WHERE id=?").run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Tournament not found." });
  res.json({ ok: true });
});

app.get("/api/leaderboard", (req, res) => {
  res.json(db.prepare("SELECT id,player,role,points FROM leaderboard ORDER BY rank_order ASC,points DESC LIMIT 100").all());
});
app.post("/api/admin/leaderboard", requireAdmin, (req, res) => {
  const player = cleanString(req.body.player, 40);
  const role = cleanString(req.body.role || "Player", 30);
  const points = Number(req.body.points || 0);
  const rank = Number(req.body.rank_order || 100);
  if (player.length < 2 || !Number.isInteger(points) || points < 0 || !Number.isInteger(rank) || rank < 1) {
    return res.status(400).json({ error: "Invalid player, points or rank." });
  }
  const result = db.prepare("INSERT INTO leaderboard (player,role,points,rank_order) VALUES (?,?,?,?)")
    .run(player, role, points, rank);
  res.status(201).json({ id: result.lastInsertRowid });
});
app.delete("/api/admin/leaderboard/:id", requireAdmin, (req, res) => {
  const result = db.prepare("DELETE FROM leaderboard WHERE id=?").run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Player not found." });
  res.json({ ok: true });
});

app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`LORD'S ESPORTS running on http://localhost:${PORT}`));
