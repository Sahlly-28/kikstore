const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const UPLOADS = path.join(ROOT, 'uploads');
const DATA = path.join(ROOT, 'data');
const PROJECTS_FILE = path.join(DATA, 'projects.json');
const USERS_FILE = path.join(DATA, 'users.json');
const SESSIONS_FILE = path.join(DATA, 'sessions.json');
const PORT = process.env.PORT || 3000;
const MAX_MB = 200;
fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(DATA, { recursive: true });

function read(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function write(file, value) { fs.writeFileSync(file, JSON.stringify(value, null, 2)); }
const readProjects = () => read(PROJECTS_FILE, []);
const writeProjects = (p) => write(PROJECTS_FILE, p);
const readUsers = () => read(USERS_FILE, []);
const clean = (s, n) => String(s || '').trim().slice(0, n);
const safeUser = (u) => ({ id: u.id, token: u.token, nick: u.nick, about: u.about || '', created: u.created });
const publicView = (p) => ({ id: p.id, name: p.name, nick: p.nick, ownerId: p.ownerId || null, version: p.version, desc: p.desc, icon: p.icon, downloads: p.downloads || 0, created: p.created, updated: p.updated || p.created, link: p.link || null, hasApk: !!p.file });
const sessions = () => read(SESSIONS_FILE, {});
const sessionMiddleware = (req, res, next) => {
  const key = req.headers['x-session'] || (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('kik_session='))?.slice(12);
  const id = key && sessions()[key];
  req.user = id ? readUsers().find(u => u.id === id) : null;
  next();
};
const requireUser = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Войдите в аккаунт, чтобы продолжить' });
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); res.set('Referrer-Policy', 'strict-origin-when-cross-origin'); next(); });
app.use(express.json({ limit: '32kb' }));
app.use(sessionMiddleware);
app.use(express.static(path.join(ROOT, 'public')));
app.use('/uploads', (req, res, next) => (req.path.endsWith('.apk') ? res.sendStatus(404) : next()), express.static(UPLOADS));

const IMG_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
const storage = multer.diskStorage({ destination: UPLOADS, filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + (file.fieldname === 'apk' ? '.apk' : IMG_EXT[file.mimetype])) });
const upload = multer({ storage, limits: { fileSize: MAX_MB * 1024 * 1024, files: 2 }, fileFilter: (req, file, cb) => {
  if (file.fieldname === 'apk') return cb(null, path.extname(file.originalname).toLowerCase() === '.apk');
  if (file.fieldname === 'icon') return cb(null, !!IMG_EXT[file.mimetype]);
  cb(null, false);
} });

app.get('/api/me', (req, res) => res.json({ user: req.user ? safeUser(req.user) : null }));
app.post('/api/register', (req, res) => {
  const token = clean(req.body.token, 24).toLowerCase();
  const nick = clean(req.body.nick, 32);
  const password = String(req.body.password || '');
  if (!/^[a-z0-9_]{3,24}$/.test(token) || nick.length < 2 || password.length < 8) return res.status(400).json({ error: 'Укажите ник и логин от 3 символов, пароль — от 8 символов' });
  const users = readUsers();
  if (users.some(u => u.token === token)) return res.status(409).json({ error: 'Этот логин уже занят' });
  const salt = crypto.randomBytes(16).toString('hex');
  const user = { id: crypto.randomBytes(12).toString('hex'), token, nick, about: '', salt, hash: crypto.scryptSync(password, salt, 64).toString('hex'), created: Date.now() };
  users.push(user); write(USERS_FILE, users);
  const sid = crypto.randomBytes(32).toString('hex'), all = sessions(); all[sid] = user.id; write(SESSIONS_FILE, all);
  res.setHeader('Set-Cookie', `kik_session=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`);
  res.status(201).json({ user: safeUser(user) });
});
app.post('/api/login', (req, res) => {
  const token = clean(req.body.token, 24).toLowerCase(), password = String(req.body.password || '');
  const user = readUsers().find(u => u.token === token);
  const hash = user && crypto.scryptSync(password, user.salt, 64).toString('hex');
  if (!user || !hash || !crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex'))) return res.status(401).json({ error: 'Неверный логин или пароль' });
  const sid = crypto.randomBytes(32).toString('hex'), all = sessions(); all[sid] = user.id; write(SESSIONS_FILE, all);
  res.setHeader('Set-Cookie', `kik_session=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`);
  res.json({ user: safeUser(user) });
});
app.post('/api/logout', (req, res) => {
  const sid = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('kik_session='))?.slice(12);
  if (sid) { const all = sessions(); delete all[sid]; write(SESSIONS_FILE, all); }
  res.setHeader('Set-Cookie', 'kik_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'); res.json({ ok: true });
});
app.patch('/api/me', requireUser, (req, res) => {
  const users = readUsers(), user = users.find(u => u.id === req.user.id);
  user.nick = clean(req.body.nick, 32) || user.nick; user.about = clean(req.body.about, 280);
  write(USERS_FILE, users);
  const projects = readProjects(); projects.forEach(p => { if (p.ownerId === user.id) p.nick = user.nick; }); writeProjects(projects);
  res.json({ user: safeUser(user) });
});

app.get('/api/projects', (req, res) => res.json(readProjects().sort((a, b) => (b.updated || b.created) - (a.updated || a.created)).map(publicView)));
app.get('/api/projects/:id', (req, res) => { const p = readProjects().find(x => x.id === req.params.id); if (!p) return res.sendStatus(404); res.json(publicView(p)); });
app.post('/api/projects', requireUser, upload.fields([{ name: 'icon', maxCount: 1 }, { name: 'apk', maxCount: 1 }]), (req, res) => {
  const files = req.files || {}, apk = files.apk?.[0], icon = files.icon?.[0], b = req.body;
  const cleanup = () => [apk, icon].forEach(f => f && fs.unlink(f.path, () => {}));
  const name = clean(b.name, 40), version = clean(b.version, 16), desc = clean(b.desc, 1000), link = clean(b.link, 300);
  if (!name || !version) { cleanup(); return res.status(400).json({ error: 'Укажите название и версию проекта' }); }
  if (!apk && !/^https?:\/\//i.test(link)) { cleanup(); return res.status(400).json({ error: 'Загрузите APK или укажите ссылку, начинающуюся с http:// или https://' }); }
  const project = { id: crypto.randomBytes(8).toString('hex'), ownerId: req.user.id, name, nick: req.user.nick, version, desc, icon: icon ? '/uploads/' + icon.filename : null, file: apk ? apk.filename : null, link: apk ? null : link, downloads: 0, created: Date.now(), updated: Date.now() };
  const db = readProjects(); db.push(project); writeProjects(db); res.status(201).json(publicView(project));
});
app.patch('/api/projects/:id', requireUser, upload.fields([{ name: 'icon', maxCount: 1 }, { name: 'apk', maxCount: 1 }]), (req, res) => {
  const db = readProjects(), p = db.find(x => x.id === req.params.id);
  const files = req.files || {}, apk = files.apk?.[0], icon = files.icon?.[0], cleanup = () => [apk, icon].forEach(f => f && fs.unlink(f.path, () => {}));
  if (!p) { cleanup(); return res.sendStatus(404); }
  if (p.ownerId !== req.user.id) { cleanup(); return res.sendStatus(403); }
  const b = req.body, version = clean(b.version, 16);
  if (!version) { cleanup(); return res.status(400).json({ error: 'Укажите новую версию' }); }
  p.version = version; p.desc = clean(b.desc, 1000); p.name = clean(b.name, 40) || p.name; p.updated = Math.max(Date.now(), p.created + 1);
  if (icon) { if (p.icon?.startsWith('/uploads/')) fs.rm(path.join(UPLOADS, path.basename(p.icon)), () => {}); p.icon = '/uploads/' + icon.filename; }
  if (apk) { if (p.file) fs.rm(path.join(UPLOADS, path.basename(p.file)), () => {}); p.file = apk.filename; p.link = null; }
  else if (/^https?:\/\//i.test(clean(b.link, 300))) { p.link = clean(b.link, 300); p.file = null; }
  writeProjects(db); res.json(publicView(p));
});
app.get('/api/projects/:id/download', (req, res) => {
  const db = readProjects(), p = db.find(x => x.id === req.params.id); if (!p) return res.sendStatus(404);
  p.downloads = (p.downloads || 0) + 1; writeProjects(db);
  if (p.file) return res.download(path.join(UPLOADS, path.basename(p.file)), (p.name + '-' + p.version).replace(/[^\w.-]+/g, '_') + '.apk');
  if (p.link) return res.redirect(p.link);
  res.status(404).send('Файл проекта недоступен');
});
app.get('/api/news', (req, res) => res.json(readProjects().sort((a, b) => (b.updated || b.created) - (a.updated || a.created)).slice(0, 30).map(p => ({ ...publicView(p), event: p.updated > p.created ? 'updated' : 'published' }))));
app.use((err, req, res, next) => { const msg = err.code === 'LIMIT_FILE_SIZE' ? `Файл больше ${MAX_MB} МБ` : 'Не удалось принять файл'; res.status(400).json({ error: msg }); });
app.listen(PORT, () => console.log('Kik Store: http://localhost:' + PORT));
