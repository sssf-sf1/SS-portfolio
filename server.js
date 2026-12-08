const express = require('express');
const multer = require('multer');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

// ---------- База данных ----------
const db = new Database('portfolio.db');
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS about (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS slides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    series TEXT NOT NULL,
    image_path TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS captions (
    series TEXT PRIMARY KEY,
    text TEXT NOT NULL
  );
`);

// Начальные данные (если пусто)
const aboutCount = db.prepare('SELECT COUNT(*) as c FROM about').get().c;
if (aboutCount === 0) {
  const insert = db.prepare('INSERT INTO about (key, value) VALUES (?, ?)');
  insert.run('lead', 'мне 20 лет, я из Ижевска. рисую картины-аффирмации, делаю сайты и видео, изучаю китайский и английский языки');
  insert.run('p1', 'Я окончила колледж в 2026 году с отличием — на «4» и «5». Участвовала в конкурсах по веб-разработке, получила дополнительное образование визажиста. В свободное время занимаюсь видеомонтажом: мне нравится записывать видеоролики.');
  insert.run('p2', 'Ещё в школе я больше всего любила английский язык, и мне в целом нравится изучать языки — поэтому я взялась и за китайский. Я легко знакомлюсь с новыми людьми, так что языковая практика и общение для меня не проблема. Мне очень интересна китайская культура, и я хочу не просто выучить язык, а глубже её понять.');
  insert.run('p3', 'С детства занималась художественной гимнастикой, сейчас два раза в неделю хожу на йогу на гамаках. Люблю кататься на велосипеде и коньках, обожаю горные лыжи, а сейчас учусь стоять на сноуборде.');
}

const captionCount = db.prepare('SELECT COUNT(*) as c FROM captions').get().c;
if (captionCount === 0) {
  const insert = db.prepare('INSERT INTO captions (series, text) VALUES (?, ?)');
  insert.run('series-1', 'серия 01 — картины-аффирмации');
  insert.run('series-2', 'серия 02 — сайт «клубника в шоколаде»');
  insert.run('series-3', 'серия 03 — портфолио-сайт');
  insert.run('series-4', 'серия 04 — видеомонтаж и ролики');
}

// ---------- Настройка загрузки фото ----------
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1e9) + ext);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Только изображения'));
  }
});

// ---------- Пароль (простая сессия) ----------
// Смените пароль здесь или через переменную окружения ADMIN_PASSWORD
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'sofia2027';
const sessions = new Map(); // token -> expiry

function createSession() {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + 1000 * 60 * 60 * 24); // 24 часа
  return token;
}

function checkAuth(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.token;
  const expiry = sessions.get(token);
  if (!expiry || expiry < Date.now()) {
    return res.status(401).json({ error: 'Требуется авторизация' });
  }
  next();
}

// ---------- Middleware ----------
app.use(express.json());
app.use(express.static('public'));
app.use('/uploads', express.static(uploadDir));

// ---------- API: авторизация ----------
app.post('/api/login', (req, res) => {
  const { password } = req.body;
  if (password === ADMIN_PASSWORD) {
    res.json({ token: createSession() });
  } else {
    res.status(401).json({ error: 'Неверный пароль' });
  }
});

app.post('/api/logout', (req, res) => {
  const token = req.headers['x-admin-token'];
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

// ---------- API: публичные данные (для сайта) ----------
app.get('/api/data', (req, res) => {
  const aboutRows = db.prepare('SELECT key, value FROM about').all();
  const about = {};
  aboutRows.forEach(r => about[r.key] = r.value);

  const captions = {};
  db.prepare('SELECT series, text FROM captions').all().forEach(r => captions[r.series] = r.text);

  const series = ['series-1', 'series-2', 'series-3', 'series-4'];
  const sliders = {};
  series.forEach(s => {
    const rows = db.prepare('SELECT image_path FROM slides WHERE series = ? ORDER BY sort_order, id').all(s);
    sliders[s] = { caption: captions[s] || '', images: rows.map(r => r.image_path) };
  });

  res.json({ about, sliders });
});

// ---------- API: только для админа ----------
// Обновить текст "Обо мне"
app.put('/api/about/:key', checkAuth, (req, res) => {
  const { value } = req.body;
  db.prepare('INSERT OR REPLACE INTO about (key, value) VALUES (?, ?)').run(req.params.key, value);
  res.json({ ok: true });
});

// Обновить подпись серии
app.put('/api/caption/:series', checkAuth, (req, res) => {
  db.prepare('INSERT OR REPLACE INTO captions (series, text) VALUES (?, ?)').run(req.params.series, req.body.text);
  res.json({ ok: true });
});

// Добавить фото (файл)
app.post('/api/slides/:series', checkAuth, upload.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Нет файла' });
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM slides WHERE series = ?').get(req.params.series).m;
  db.prepare('INSERT INTO slides (series, image_path, sort_order) VALUES (?, ?, ?)')
    .run(req.params.series, '/uploads/' + req.file.filename, maxOrder + 1);
  res.json({ ok: true, path: '/uploads/' + req.file.filename });
});

// Добавить фото (по URL)
app.post('/api/slides/:series/url', checkAuth, (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'Нет URL' });
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) as m FROM slides WHERE series = ?').get(req.params.series).m;
  db.prepare('INSERT INTO slides (series, image_path, sort_order) VALUES (?, ?, ?)')
    .run(req.params.series, url, maxOrder + 1);
  res.json({ ok: true });
});

// Удалить фото по id (или по пути)
app.delete('/api/slides/:id', checkAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM slides WHERE id = ?').get(req.params.id);
  if (row && row.image_path.startsWith('/uploads/')) {
    const filePath = path.join(__dirname, row.image_path);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  db.prepare('DELETE FROM slides WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Сервер: http://localhost:${PORT}`);
  console.log(`Пароль админки: ${ADMIN_PASSWORD}`);
});
// Удаление фото по пути (image_path)
app.delete('/api/slides/by-path/:path', checkAuth, (req, res) => {
  const imagePath = decodeURIComponent(req.params.path);
  const row = db.prepare('SELECT * FROM slides WHERE image_path = ?').get(imagePath);
  if (!row) return res.status(404).json({ error: 'Не найдено' });

  if (row.image_path.startsWith('/uploads/')) {
    const filePath = path.join(__dirname, row.image_path);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }

  db.prepare('DELETE FROM slides WHERE id = ?').run(row.id);
  res.json({ ok: true });
});

// Полный сброс к исходным данным
app.post('/api/reset', checkAuth, (req, res) => {
  db.exec('DELETE FROM slides');
  db.exec('DELETE FROM captions');
  db.exec('DELETE FROM about');

  const aboutInsert = db.prepare('INSERT INTO about (key, value) VALUES (?, ?)');
  aboutInsert.run('lead', 'мне 20 лет, я из Ижевска. рисую картины-аффирмации, делаю сайты и видео, изучаю китайский и английский языки');
  aboutInsert.run('p1', 'Я окончила колледж в 2026 году с отличием — на «4» и «5». Участвовала в конкурсах по веб-разработке, получила дополнительное образование визажиста. В свободное время занимаюсь видеомонтажом: мне нравится записывать видеоролики.');
  aboutInsert.run('p2', 'Ещё в школе я больше всего любила английский язык, и мне в целом нравится изучать языки — поэтому я взялась и за китайский. Я легко знакомлюсь с новыми людьми, так что языковая практика и общение для меня не проблема. Мне очень интересна китайская культура, и я хочу не просто выучить язык, а глубже её понять.');
  aboutInsert.run('p3', 'С детства занималась художественной гимнастикой, сейчас два раза в неделю хожу на йогу на гамаках. Люблю кататься на велосипеде и коньках, обожаю горные лыжи, а сейчас учусь стоять на сноуборде.');

  const capInsert = db.prepare('INSERT INTO captions (series, text) VALUES (?, ?)');
  capInsert.run('series-1', 'серия 01 — картины-аффирмации');
  capInsert.run('series-2', 'серия 02 — сайт «клубника в шоколаде»');
  capInsert.run('series-3', 'серия 03 — портфолио-сайт');
  capInsert.run('series-4', 'серия 04 — видеомонтаж и ролики');

  res.json({ ok: true });
});