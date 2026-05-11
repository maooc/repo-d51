const express = require('express');
const shortid = require('shortid');
const initSqlJs = require('sql.js');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

let db;

async function initDb() {
  const SQL = await initSqlJs();
  const dbPath = path.join(__dirname, 'shorturl.db');
  
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }
  
  db.run(`CREATE TABLE IF NOT EXISTS urls (
    id TEXT PRIMARY KEY,
    original_url TEXT NOT NULL,
    clicks INTEGER DEFAULT 0,
    expires_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);
  
  saveDb();
}

function saveDb() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(path.join(__dirname, 'shorturl.db'), buffer);
}

app.post('/api/shorten', (req, res) => {
  const { url, customCode, expiresIn } = req.body;
  const code = customCode || shortid.generate();
  const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;
  
  try {
    db.run('INSERT INTO urls (id, original_url, expires_at) VALUES (?, ?, ?)', 
      [code, url, expiresAt]);
    saveDb();
    res.json({ short_url: `/${code}`, code });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/:code', (req, res) => {
  const { code } = req.params;
  const stmt = db.prepare('SELECT original_url, expires_at FROM urls WHERE id = ?');
  stmt.bind([code]);
  
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    
    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      return res.status(410).json({ error: 'URL expired' });
    }
    
    db.run('UPDATE urls SET clicks = clicks + 1 WHERE id = ?', [code]);
    saveDb();
    
    res.redirect(row.original_url);
  } else {
    stmt.free();
    res.status(404).json({ error: 'URL not found' });
  }
});

app.get('/api/stats/:code', (req, res) => {
  const { code } = req.params;
  const stmt = db.prepare('SELECT * FROM urls WHERE id = ?');
  stmt.bind([code]);
  
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    res.json(row);
  } else {
    stmt.free();
    res.status(404).json({ error: 'URL not found' });
  }
});

app.get('/', (req, res) => {
  res.json({ message: 'URL Shortener Service' });
});

const PORT = process.env.PORT || 3000;

initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`URL Shortener running on port ${PORT}`);
  });
}).catch(err => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
