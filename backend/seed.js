const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');

const DB_FILE = process.env.DATABASE_FILE || './data/db.sqlite';
const dbDir = path.dirname(DB_FILE);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new sqlite3.Database(DB_FILE);

db.serialize(() => {
  db.run("CREATE TABLE IF NOT EXISTS tenants (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, name TEXT, plan TEXT DEFAULT 'free')");
  db.run("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, password TEXT, role TEXT, tenant_slug TEXT)");
  db.run("CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_slug TEXT, title TEXT, content TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");

  // tenants
  db.run("INSERT OR IGNORE INTO tenants (slug, name, plan) VALUES (?, ?, ?)", ['acme', 'Acme Corporation', 'free']);
  db.run("INSERT OR IGNORE INTO tenants (slug, name, plan) VALUES (?, ?, ?)", ['globex', 'Globex Corporation', 'free']);

  // users (password is 'password' as required)
  db.run("INSERT OR IGNORE INTO users (email, password, role, tenant_slug) VALUES (?, ?, ?, ?)", ['admin@acme.test', 'password', 'Admin', 'acme']);
  db.run("INSERT OR IGNORE INTO users (email, password, role, tenant_slug) VALUES (?, ?, ?, ?)", ['user@acme.test', 'password', 'Member', 'acme']);
  db.run("INSERT OR IGNORE INTO users (email, password, role, tenant_slug) VALUES (?, ?, ?, ?)", ['admin@globex.test', 'password', 'Admin', 'globex']);
  db.run("INSERT OR IGNORE INTO users (email, password, role, tenant_slug) VALUES (?, ?, ?, ?)", ['user@globex.test', 'password', 'Member', 'globex']);

  // seed notes (one each)
  db.run("INSERT INTO notes (tenant_slug, title, content) VALUES (?, ?, ?)", ['acme', 'Welcome to Acme', 'This is a sample note for Acme']);
  db.run("INSERT INTO notes (tenant_slug, title, content) VALUES (?, ?, ?)", ['globex', 'Welcome to Globex', 'This is a sample note for Globex']);

  console.log('Seed complete.');
  db.close();
});
