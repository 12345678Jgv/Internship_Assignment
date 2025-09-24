require('dotenv').config();
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const sqlite3 = require('sqlite3').verbose();
const bodyParser = require('body-parser');
const morgan = require('morgan');
const path = require('path');

const DB_FILE = process.env.DATABASE_FILE || './data/db.sqlite';
const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret';
const PORT = process.env.API_PORT || 4000;

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(morgan('dev'));

// Ensure data dir exists
const dataDir = path.resolve(path.dirname(DB_FILE));
const fs = require('fs');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

// open DB
const db = new sqlite3.Database(DB_FILE);

// Initialize tables if not exist
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS tenants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE,
    name TEXT,
    plan TEXT DEFAULT 'free'
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT,
    password TEXT,
    role TEXT,
    tenant_slug TEXT
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_slug TEXT,
    title TEXT,
    content TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);
});

// Helper: sign JWT
function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

// Middleware: authenticate and attach user
function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'Missing authorization header' });
  const parts = auth.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') return res.status(401).json({ error: 'Invalid authorization format' });
  const token = parts[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload; // contains email, role, tenant_slug, id(optional)
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Health
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Login endpoint - returns JWT
app.post('/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });
  db.get('SELECT * FROM users WHERE email = ? AND password = ?', [email, password], (err, user) => {
    if (err) return res.status(500).json({ error: 'db error' });
    if (!user) return res.status(401).json({ error: 'invalid credentials' });
    const token = signToken({ id: user.id, email: user.email, role: user.role, tenant_slug: user.tenant_slug });
    res.json({ token });
  });
});

// Invite user (Admin only) - creates user under same tenant
app.post('/invite', authMiddleware, (req, res) => {
  const inviter = req.user;
  if (inviter.role !== 'Admin') return res.status(403).json({ error: 'only Admin can invite' });
  const { email, role } = req.body;
  if (!email || !role) return res.status(400).json({ error: 'email and role required' });
  const tenant_slug = inviter.tenant_slug;
  db.run('INSERT INTO users (email, password, role, tenant_slug) VALUES (?, ?, ?, ?)', [email, 'password', role, tenant_slug], function(err) {
    if (err) return res.status(500).json({ error: 'db error or duplicate user' });
    res.json({ id: this.lastID, email, role, tenant_slug });
  });
});

// Upgrade tenant plan (Admin only)
app.post('/tenants/:slug/upgrade', authMiddleware, (req, res) => {
  const requester = req.user;
  const { slug } = req.params;
  if (requester.role !== 'Admin' || requester.tenant_slug !== slug) return res.status(403).json({ error: 'only tenant Admin can upgrade' });
  db.run('UPDATE tenants SET plan = ? WHERE slug = ?', ['pro', slug], function(err) {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json({ tenant: slug, plan: 'pro' });
  });
});

// Helper: get tenant plan
function getTenantPlan(slug) {
  return new Promise((resolve, reject) => {
    db.get('SELECT plan FROM tenants WHERE slug = ?', [slug], (err, row) => {
      if (err) return reject(err);
      resolve(row ? row.plan : 'free');
    });
  });
}

// Notes endpoints - require auth
app.post('/notes', authMiddleware, async (req, res) => {
  const user = req.user;
  const { title, content } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const tenant_slug = user.tenant_slug;

  try {
    const plan = await getTenantPlan(tenant_slug);
    if (plan === 'free') {
      // count notes
      db.get('SELECT COUNT(*) AS c FROM notes WHERE tenant_slug = ?', [tenant_slug], (err, row) => {
        if (err) return res.status(500).json({ error: 'db error' });
        if (row.c >= 3) return res.status(403).json({ error: 'Free plan limit reached. Upgrade to Pro.' });
        db.run('INSERT INTO notes (tenant_slug, title, content) VALUES (?, ?, ?)', [tenant_slug, title, content || ''], function(err) {
          if (err) return res.status(500).json({ error: 'db error' });
          db.get('SELECT * FROM notes WHERE id = ?', [this.lastID], (err2, note) => {
            if (err2) return res.status(500).json({ error: 'db error' });
            res.status(201).json(note);
          });
        });
      });
    } else {
      db.run('INSERT INTO notes (tenant_slug, title, content) VALUES (?, ?, ?)', [tenant_slug, title, content || ''], function(err) {
        if (err) return res.status(500).json({ error: 'db error' });
        db.get('SELECT * FROM notes WHERE id = ?', [this.lastID], (err2, note) => {
          if (err2) return res.status(500).json({ error: 'db error' });
          res.status(201).json(note);
        });
      });
    }
  } catch (err) {
    res.status(500).json({ error: 'db error' });
  }
});

app.get('/notes', authMiddleware, (req, res) => {
  const tenant_slug = req.user.tenant_slug;
  db.all('SELECT * FROM notes WHERE tenant_slug = ? ORDER BY created_at DESC', [tenant_slug], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db error' });
    res.json(rows);
  });
});

app.get('/notes/:id', authMiddleware, (req, res) => {
  const tenant_slug = req.user.tenant_slug;
  const id = req.params.id;
  db.get('SELECT * FROM notes WHERE id = ? AND tenant_slug = ?', [id, tenant_slug], (err, note) => {
    if (err) return res.status(500).json({ error: 'db error' });
    if (!note) return res.status(404).json({ error: 'not found' });
    res.json(note);
  });
});

app.put('/notes/:id', authMiddleware, (req, res) => {
  const tenant_slug = req.user.tenant_slug;
  const id = req.params.id;
  const { title, content } = req.body;
  db.run('UPDATE notes SET title = ?, content = ? WHERE id = ? AND tenant_slug = ?', [title, content, id, tenant_slug], function(err) {
    if (err) return res.status(500).json({ error: 'db error' });
    if (this.changes === 0) return res.status(404).json({ error: 'not found or no permission' });
    db.get('SELECT * FROM notes WHERE id = ?', [id], (err2, note) => {
      if (err2) return res.status(500).json({ error: 'db error' });
      res.json(note);
    });
  });
});

app.delete('/notes/:id', authMiddleware, (req, res) => {
  const tenant_slug = req.user.tenant_slug;
  const id = req.params.id;
  db.run('DELETE FROM notes WHERE id = ? AND tenant_slug = ?', [id, tenant_slug], function(err) {
    if (err) return res.status(500).json({ error: 'db error' });
    if (this.changes === 0) return res.status(404).json({ error: 'not found or no permission' });
    res.json({ success: true });
  });
});

// CORS preflight for dashboards/scripts
app.options('*', cors());

// Start server
app.listen(PORT, () => {
  console.log('API running on port', PORT);
  console.log('Health: GET /health');
});
