// Autobrazing Leakage Board — API (runs on Render, data in MongoDB Atlas)
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { MongoClient, ObjectId, GridFSBucket } from 'mongodb';

const E = process.env;
const PORT = E.PORT || 10000;
const FRONT = (E.FRONTEND_URL || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
const MONGO = E.MONGO_URI || E.MONGODB_URI;   // same name as your Fire Safety / Fire QR apps
if (!MONGO || !E.JWT_SECRET) { console.error('Set MONGO_URI and JWT_SECRET in Render → Environment'); process.exit(1); }

/* ---------- database ---------- */
const client = new MongoClient(MONGO);
await client.connect();
// Always its own database, whatever name is in the URI — so the Fire Safety URI can be pasted as-is
const db = client.db(E.DB_NAME || 'leakage_board');
console.log('MongoDB connected → database', db.databaseName);
const C = { users: db.collection('users'), shops: db.collection('shops'), types: db.collection('leak_types'), brazers: db.collection('brazers'), days: db.collection('leak_days'), settings: db.collection('settings') };
const bucket = new GridFSBucket(db, { bucketName: 'photos' });
await C.users.createIndex({ email: 1 }, { unique: true });
await C.days.createIndex({ shop: 1, day: 1 }, { unique: true });
await C.brazers.createIndex({ shop: 1, name: 1 });
await C.shops.createIndex({ name: 1 }, { unique: true });
if (!await C.shops.countDocuments()) await C.shops.insertMany([{ name: 'Assembly', sort: 1 }, { name: 'Copper', sort: 2 }, { name: 'HEX', sort: 3 }]);
if (!await C.types.countDocuments()) await C.types.insertMany([{ name: 'Part (Koolking) leakage', shiftwise: false, sort: 1 }, { name: 'Part HEX leakage', shiftwise: false, sort: 2 }, { name: 'Process leakage', shiftwise: true, sort: 3 }]);
await C.settings.updateOne({ key: 'slide_seconds' }, { $setOnInsert: { value: 10 } }, { upsert: true });
await C.settings.updateOne({ key: 'sunday_off' }, { $setOnInsert: { value: true } }, { upsert: true });
await C.settings.updateOne({ key: 'rev' }, { $setOnInsert: { value: 1 } }, { upsert: true });

const out = d => { if (!d) return null; const { _id, hash, ...r } = d; return { id: String(_id), ...r }; };
const oid = s => { try { return new ObjectId(String(s)); } catch { return null; } };
const bump = () => C.settings.updateOne({ key: 'rev' }, { $inc: { value: 1 } });   // the display polls this to know when to refresh
const str = (v, n = 120) => String(v ?? '').trim().slice(0, n);
const int = v => Math.max(0, Math.min(100000, parseInt(v, 10) || 0));
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s);

/* ---------- app ---------- */
const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: FRONT.length ? FRONT : true }));
app.use(express.json({ limit: '1mb' }));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const auth = (req, res, next) => { try { req.user = jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), E.JWT_SECRET); next(); } catch { res.status(401).send('Please sign in again'); } };
const session = u => ({ token: jwt.sign({ id: String(u._id), email: u.email, name: u.name }, E.JWT_SECRET, { expiresIn: '90d' }), user: { email: u.email, name: u.name } });
const frontUrl = () => FRONT[0] || '';

app.get('/', (req, res) => res.send('Leakage Board API is running'));
app.get('/health', (req, res) => res.send('ok'));               // UptimeRobot / cron-job.org ping this
app.get('/api/health', wrap(async (req, res) => { let ok = false; try { await db.command({ ping: 1 }); ok = true; } catch {} res.json({ ok: true, db: ok, database: db.databaseName }); }));

/* ---------- sign in ---------- */
app.post('/auth/signup', wrap(async (req, res) => {
  if (E.ALLOW_SIGNUP === 'false') return res.status(403).send('Sign up is closed. Ask the admin for an account.');
  const email = str(req.body.email).toLowerCase(), password = String(req.body.password || ''), name = str(req.body.name, 60);
  if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6) return res.status(400).send('Enter a valid email and a password of 6+ characters');
  if (await C.users.findOne({ email })) return res.status(409).send('Account already exists — sign in');
  const u = { email, name, hash: await bcrypt.hash(password, 10), created: new Date() };
  const r = await C.users.insertOne(u); res.json(session({ ...u, _id: r.insertedId }));
}));
app.post('/auth/login', wrap(async (req, res) => {
  const u = await C.users.findOne({ email: str(req.body.email).toLowerCase() });
  if (!u || !await bcrypt.compare(String(req.body.password || ''), u.hash)) return res.status(401).send('Wrong email or password');
  res.json(session(u));
}));
app.post('/auth/forgot', wrap(async (req, res) => {
  const u = await C.users.findOne({ email: str(req.body.email).toLowerCase() });
  if (u && frontUrl()) {
    const token = crypto.randomBytes(24).toString('hex');
    await C.users.updateOne({ _id: u._id }, { $set: { resetHash: crypto.createHash('sha256').update(token).digest('hex'), resetExp: new Date(Date.now() + 3600e3) } });
    const link = `${frontUrl()}/index.html#reset=${token}`;
    await mail([u.email], 'Reset your Leakage Board password', `<p>Tap to set a new password (valid for 1 hour):</p><p><a href="${link}">${link}</a></p>`).catch(e => console.error(e));
  }
  res.json({ ok: true });   // same answer either way, so emails can't be guessed
}));
app.post('/auth/reset', wrap(async (req, res) => {
  const password = String(req.body.password || ''); if (password.length < 6) return res.status(400).send('Password needs 6+ characters');
  const h = crypto.createHash('sha256').update(String(req.body.token || '')).digest('hex');
  const u = await C.users.findOne({ resetHash: h, resetExp: { $gt: new Date() } });
  if (!u) return res.status(400).send('This reset link is invalid or expired');
  await C.users.updateOne({ _id: u._id }, { $set: { hash: await bcrypt.hash(password, 10) }, $unset: { resetHash: 1, resetExp: 1 } });
  res.json(session(u));
}));

/* ---------- public reads (display screen needs no sign-in) ---------- */
app.get('/api/base', wrap(async (req, res) => {
  const [shops, types, brazers, settings] = await Promise.all([C.shops.find().sort({ sort: 1, name: 1 }).toArray(), C.types.find().sort({ sort: 1, _id: 1 }).toArray(), C.brazers.find().sort({ name: 1 }).toArray(), C.settings.find().toArray()]);
  const set = {}; settings.forEach(s => set[s.key] = s.value);
  res.json({ shops: shops.map(s => s.name), types: types.map(out), brazers: brazers.map(out), set });
}));
app.get('/api/days', wrap(async (req, res) => {
  const { shop, from, to } = req.query; if (!isDay(from) || !isDay(to)) return res.status(400).send('from/to needed');
  res.json((await C.days.find({ shop: str(shop), day: { $gte: from, $lte: to } }).toArray()).map(out));
}));
app.get('/api/day', wrap(async (req, res) => res.json(out(await C.days.findOne({ shop: str(req.query.shop), day: str(req.query.day, 10) })))));
app.get('/api/version', wrap(async (req, res) => res.json({ rev: (await C.settings.findOne({ key: 'rev' }))?.value || 0 })));
app.get('/photo/:id', wrap(async (req, res) => {
  const id = oid(req.params.id); if (!id) return res.sendStatus(404);
  const f = await bucket.find({ _id: id }).next(); if (!f) return res.sendStatus(404);
  res.set({ 'Content-Type': f.contentType || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' });
  bucket.openDownloadStream(id).on('error', () => res.end()).pipe(res);
}));

/* ---------- staff (signed in) ---------- */
app.post('/api/photo', auth, upload.single('file'), wrap(async (req, res) => {
  if (!req.file || !/^image\//.test(req.file.mimetype)) return res.status(400).send('Send an image');
  const id = await new Promise((ok, bad) => { const s = bucket.openUploadStream(str(req.file.originalname, 80) || 'photo.jpg', { contentType: req.file.mimetype, metadata: { by: req.user.email } }); s.on('finish', () => ok(s.id)).on('error', bad); s.end(req.file.buffer); });
  res.json({ url: `${E.PUBLIC_URL || req.protocol + '://' + req.get('host')}/photo/${id}` });
}));

app.get('/api/history', auth, wrap(async (req, res) => res.json((await C.days.find({ shop: str(req.query.shop) }).sort({ day: -1 }).limit(90).toArray()).map(out))));
app.put('/api/day', auth, wrap(async (req, res) => {
  const b = req.body, shop = str(b.shop), day = str(b.day, 10);
  if (!shop || !isDay(day)) return res.status(400).send('Shop and date needed');
  const types = {}; for (const [k, v] of Object.entries(b.types || {})) types[str(k, 40)] = int(v);
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 200).map(i => ({ brazer_id: str(i.brazer_id, 40), type_id: str(i.type_id, 40), count: Math.max(1, int(i.count)), shift: ['Day', 'Night'].includes(i.shift) ? i.shift : '', remark: str(i.remark, 200), photo_url: str(i.photo_url, 300) || null, bphoto_url: str(i.bphoto_url, 300) || null }));
  const row = { shop, day, total: int(b.total), types, p_day: int(b.p_day), p_night: int(b.p_night), night_on: !!b.night_on, items, saved_by: req.user.email, updated_at: new Date() };
  await C.days.updateOne({ shop, day }, { $set: row }, { upsert: true }); await bump();
  const typesList = (await C.types.find().sort({ sort: 1, _id: 1 }).toArray()).map(t => ({ name: t.name, n: types[String(t._id)] || 0 }));
  res.json({ ok: true, mail: await sendLink(row, typesList, req.user.email) });
}));
app.delete('/api/day/:id', auth, wrap(async (req, res) => { await C.days.deleteOne({ _id: oid(req.params.id) }); await bump(); res.json({ ok: true }); }));

app.post('/api/shops', auth, wrap(async (req, res) => { const name = str(req.body.name, 60); if (!name) return res.status(400).send('Name needed'); await C.shops.insertOne({ name, sort: await C.shops.countDocuments() + 1 }); await bump(); res.json({ ok: true }); }));
app.patch('/api/shops', auth, wrap(async (req, res) => {
  const old = str(req.body.old, 60), name = str(req.body.name, 60); if (!name) return res.status(400).send('Name needed');
  await C.shops.updateOne({ name: old }, { $set: { name } }); await C.brazers.updateMany({ shop: old }, { $set: { shop: name } }); await C.days.updateMany({ shop: old }, { $set: { shop: name } }); await bump(); res.json({ ok: true });
}));
app.delete('/api/shops/:name', auth, wrap(async (req, res) => { const s = str(req.params.name, 60); await C.days.deleteMany({ shop: s }); await C.brazers.deleteMany({ shop: s }); await C.shops.deleteOne({ name: s }); await bump(); res.json({ ok: true }); }));

app.post('/api/types', auth, wrap(async (req, res) => { await C.types.insertOne({ name: str(req.body.name, 60), shiftwise: !!req.body.shiftwise, sort: await C.types.countDocuments() + 1 }); await bump(); res.json({ ok: true }); }));
app.patch('/api/types/:id', auth, wrap(async (req, res) => { await C.types.updateOne({ _id: oid(req.params.id) }, { $set: { name: str(req.body.name, 60), shiftwise: !!req.body.shiftwise } }); await bump(); res.json({ ok: true }); }));
app.delete('/api/types/:id', auth, wrap(async (req, res) => { await C.types.deleteOne({ _id: oid(req.params.id) }); await bump(); res.json({ ok: true }); }));

app.post('/api/brazers', auth, wrap(async (req, res) => {
  const b = { shop: str(req.body.shop, 60), name: str(req.body.name, 60), photo_url: str(req.body.photo_url, 300) || null, created: new Date() };
  if (!b.shop || !b.name) return res.status(400).send('Shop and name needed');
  const r = await C.brazers.insertOne(b); await bump(); res.json(out({ ...b, _id: r.insertedId }));
}));
app.patch('/api/brazers/:id', auth, wrap(async (req, res) => {
  const set = {}; if (req.body.name !== undefined) set.name = str(req.body.name, 60); if (req.body.photo_url !== undefined) set.photo_url = str(req.body.photo_url, 300) || null;
  await C.brazers.updateOne({ _id: oid(req.params.id) }, { $set: set }); await bump(); res.json({ ok: true });
}));
app.delete('/api/brazers/:id', auth, wrap(async (req, res) => { await C.brazers.deleteOne({ _id: oid(req.params.id) }); await bump(); res.json({ ok: true }); }));

app.put('/api/settings/:key', auth, wrap(async (req, res) => {
  const k = req.params.key, rules = { slide_seconds: v => Math.max(3, Math.min(120, int(v))), sunday_off: v => !!v };
  if (!rules[k]) return res.status(400).send('Unknown setting');
  await C.settings.updateOne({ key: k }, { $set: { value: rules[k](req.body.value) } }, { upsert: true }); await bump(); res.json({ ok: true });
}));
app.post('/api/test-email', auth, wrap(async (req, res) => res.json({ mail: await sendLink({ shop: str(req.body.shop) || 'Assembly', day: new Date().toISOString().slice(0, 10), total: 0, p_day: 0, p_night: 0, night_on: false }, [], req.user.email, true) })));

/* ---------- email (Resend) ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function mail(to, subject, html) {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${E.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: E.MAIL_FROM, to, subject, html }) });
  if (!r.ok) throw new Error('Resend: ' + (await r.text()).slice(0, 200));
}
async function sendLink(row, types, by, test = false) {
  if (!E.RESEND_API_KEY || !E.MAIL_TO || !E.MAIL_FROM) return 'off';
  const link = `${frontUrl()}/display.html?shop=${encodeURIComponent(row.shop)}`;
  const [y, m, d] = row.day.split('-').map(Number);
  const date = new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const td = 'padding:6px 12px;border-bottom:1px solid #eee';
  const html = `<div style="font-family:Arial,sans-serif;color:#1c1a18;max-width:560px">
    <h2 style="margin:0 0 4px">${test ? 'TEST — ' : ''}Autobrazing leakage — ${esc(row.shop)} shop</h2>
    <p style="margin:0 0 16px;color:#6b645c">${esc(E.PLANT || 'Jhajjar II')} · ${esc(date)}</p>
    <p style="font-size:18px;margin:0 0 12px">Total leakage: <b>${row.total}</b></p>
    <table style="border-collapse:collapse;margin-bottom:12px">${types.map(t => `<tr><td style="${td}">${esc(t.name)}</td><td style="${td};text-align:right"><b>${t.n}</b></td></tr>`).join('')}
      <tr><td style="${td}">Process — day shift</td><td style="${td};text-align:right"><b>${row.p_day}</b></td></tr>
      <tr><td style="${td}">Process — night shift</td><td style="${td};text-align:right"><b>${row.night_on ? row.p_night : 'Off'}</b></td></tr></table>
    <p><a href="${esc(link)}" style="display:inline-block;background:#b8642e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Open the leakage display</a></p>
    <p style="color:#6b645c;font-size:13px">Link: ${esc(link)}<br>Saved by ${esc(by)}</p></div>`;
  try { await mail(E.MAIL_TO.split(',').map(s => s.trim()).filter(Boolean), `${test ? 'TEST — ' : ''}Autobrazing leakage — ${row.shop} — ${row.day} — Total ${row.total}`, html); return 'sent'; }
  catch (e) { console.error(e); return e.message; }
}

app.use((err, req, res, next) => { console.error(err); res.status(err.code === 11000 ? 409 : 500).send(err.code === 11000 ? 'That name already exists' : (err.message || 'Server error')); });
app.listen(PORT, () => console.log('Leakage API on port ' + PORT));
