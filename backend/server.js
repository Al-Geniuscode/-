require('dotenv').config();
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const app = express();
const PORT = Number(process.env.PORT || 4000);
const isProduction = process.env.NODE_ENV === 'production';
if (isProduction && !process.env.SESSION_SECRET) throw new Error('SESSION_SECRET must be configured in production.');
const origins = (process.env.FRONTEND_ORIGINS || 'http://127.0.0.1:5500,http://localhost:5500').split(',').map(x => x.trim());
const dbPath = path.resolve(process.env.DB_PATH || './data/algenius.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS conversations (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id);
CREATE TABLE IF NOT EXISTS password_resets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
`);

// Create the first administrator from environment variables; never hard-code credentials.
(async () => {
 const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
 const password = process.env.ADMIN_PASSWORD || '';
 if (email && password && password.length >= 12) {
   const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
   if (!existing) {
     const hash = await bcrypt.hash(password, 12);
     db.prepare('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)')
       .run(process.env.ADMIN_NAME || 'Youssef', email, hash, 'admin');
     console.log('Initial admin account created.');
   }
 } else console.warn('Admin not seeded: set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters).');
})();

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin(origin, cb) { if (!origin || origins.includes(origin)) return cb(null, true); return cb(new Error('Origin not allowed')); }, credentials: true }));
app.use(express.json({ limit: '20kb' }));
app.set('trust proxy', 1);
app.use(session({
 name: 'algenius.sid', secret: process.env.SESSION_SECRET || 'development-only-change-this-secret',
 resave: false, saveUninitialized: false,
 store: new SQLiteStore({ db: 'sessions.sqlite', dir: path.dirname(dbPath) }),
 cookie: { httpOnly: true, secure: isProduction, sameSite: isProduction ? 'none' : 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 }
}));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false });
const clean = s => String(s || '').trim();
function requireAuth(req,res,next) { if (!req.session.user) return res.status(401).json({ error: 'يجب تسجيل الدخول أولاً.' }); next(); }
function requireAdmin(req,res,next) { if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).json({ error: 'هذه الصفحة مخصصة للأدمن.' }); next(); }
function safeUser(row) { return { id: row.id, name: row.name, email: row.email, role: row.role }; }

app.get('/api/health', (req,res) => res.json({ status: 'ok', service: 'Al-Genius API' }));
app.post('/api/auth/register', authLimiter, async (req,res) => {
 const name = clean(req.body.name), email = clean(req.body.email).toLowerCase(), password = String(req.body.password || '');
 if (name.length < 2 || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128)
   return res.status(400).json({ error: 'تحقق من الاسم والبريد وكلمة المرور (8 أحرف على الأقل).' });
 if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) return res.status(409).json({ error: 'هذا البريد مسجل بالفعل.' });
 const hash = await bcrypt.hash(password, 12);
 const result = db.prepare('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)').run(name,email,hash);
 res.status(201).json({ message: 'تم إنشاء الحساب.', user: { id: result.lastInsertRowid, name, email, role: 'user' } });
});
app.post('/api/auth/login', authLimiter, async (req,res) => {
 const email = clean(req.body.email).toLowerCase(), password = String(req.body.password || '');
 const row = db.prepare('SELECT * FROM users WHERE email=?').get(email);
 if (!row || !(await bcrypt.compare(password,row.password_hash))) return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
 await new Promise((resolve,reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
 req.session.user = safeUser(row); res.json({ user: req.session.user });
});
app.post('/api/auth/forgot-password', authLimiter, async (req,res) => {
 const email = clean(req.body.email).toLowerCase();
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({error:'اكتب بريدًا إلكترونيًا صحيحًا.'});
 const generic = {message:'إذا كان البريد مسجلًا، فستصلك رسالة تحتوي على رابط إعادة تعيين كلمة المرور.'};
 const user = db.prepare('SELECT id,email,name FROM users WHERE email=?').get(email);
 if (!user) return res.json(generic);
 const {SMTP_HOST,SMTP_PORT,SMTP_USER,SMTP_PASS,SMTP_FROM,FRONTEND_URL} = process.env;
 if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM || !FRONTEND_URL) {
   console.error('Password reset email is not configured. Set SMTP_* and FRONTEND_URL environment variables.');
   return res.status(503).json({error:'خدمة استعادة كلمة المرور غير مفعّلة بعد. يرجى التواصل مع إدارة الموقع.'});
 }
 const token = crypto.randomBytes(32).toString('hex');
 const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
 db.prepare('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0').run(user.id);
 db.prepare('INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES(?,?,?)').run(user.id,tokenHash,Date.now()+30*60*1000);
 const transporter = nodemailer.createTransport({host:SMTP_HOST,port:Number(SMTP_PORT||587),secure:Number(SMTP_PORT)===465,auth:{user:SMTP_USER,pass:SMTP_PASS}});
 const resetUrl = `${FRONTEND_URL.replace(/\/$/,'')}/reset-password.html?token=${token}`;
 await transporter.sendMail({from:SMTP_FROM,to:user.email,subject:'إعادة تعيين كلمة مرور Al-Genius',text:`مرحبًا ${user.name}\n\nلإعادة تعيين كلمة المرور افتح الرابط التالي خلال 30 دقيقة:\n${resetUrl}\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة.`,html:`<div dir="rtl" style="font-family:Arial;line-height:1.8"><h2>إعادة تعيين كلمة المرور</h2><p>مرحبًا ${user.name.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}</p><p>اضغط على الرابط التالي لإعادة تعيين كلمة المرور. الرابط صالح لمدة 30 دقيقة ويستخدم مرة واحدة.</p><p><a href="${resetUrl}">إعادة تعيين كلمة المرور</a></p><p>إذا لم تطلب ذلك، تجاهل هذه الرسالة.</p></div>`});
 res.json(generic);
});
app.post('/api/auth/reset-password', authLimiter, async (req,res) => {
 const token = String(req.body.token||''); const password = String(req.body.password||'');
 if (!/^[a-f0-9]{64}$/.test(token) || password.length<8 || password.length>128) return res.status(400).json({error:'الرابط غير صالح أو كلمة المرور لا تحقق الشروط.'});
 const hashToken = crypto.createHash('sha256').update(token).digest('hex');
 const record = db.prepare('SELECT id,user_id FROM password_resets WHERE token_hash=? AND used=0 AND expires_at>?').get(hashToken,Date.now());
 if (!record) return res.status(400).json({error:'رابط إعادة التعيين غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا.'});
 const passwordHash = await bcrypt.hash(password,12);
 const update = db.transaction(()=>{db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(passwordHash,record.user_id);db.prepare('UPDATE password_resets SET used=1 WHERE user_id=?').run(record.user_id);});
 update(); res.json({message:'تم تغيير كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.'});
});
app.get('/api/auth/me', requireAuth, (req,res) => res.json({ user: req.session.user }));
app.post('/api/auth/logout', requireAuth, (req,res) => req.session.destroy(err => { if (err) return res.status(500).json({error:'تعذر تسجيل الخروج.'}); res.clearCookie('algenius.sid'); res.json({message:'تم تسجيل الخروج.'}); }));

app.post('/api/messages', requireAuth, (req,res) => {
 const body = clean(req.body.message); if (!body || body.length > 3000) return res.status(400).json({error:'الرسالة مطلوبة وبحد أقصى 3000 حرف.'});
 const create = db.transaction(() => {
   let conversation = db.prepare("SELECT id FROM conversations WHERE user_id=? AND status='open' ORDER BY id DESC LIMIT 1").get(req.session.user.id);
   if (!conversation) { const r = db.prepare('INSERT INTO conversations(user_id) VALUES(?)').run(req.session.user.id); conversation = {id:r.lastInsertRowid}; }
   const r = db.prepare('INSERT INTO messages(conversation_id,sender_id,body) VALUES(?,?,?)').run(conversation.id,req.session.user.id,body);
   db.prepare('UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?').run(conversation.id);
   return { id:r.lastInsertRowid, conversation_id:conversation.id };
 });
 res.status(201).json(create());
});
app.get('/api/messages/mine', requireAuth, (req,res) => {
 const rows = db.prepare(`SELECT m.id,m.conversation_id,m.body,m.created_at,u.name AS sender_name
 FROM messages m JOIN users u ON u.id=m.sender_id JOIN conversations c ON c.id=m.conversation_id
 WHERE c.user_id=? ORDER BY m.id DESC LIMIT 100`).all(req.session.user.id);
 res.json({messages:rows});
});
app.get('/api/admin/overview', requireAdmin, (req,res) => {
 const users = db.prepare('SELECT id,name,email,role,created_at FROM users ORDER BY id DESC LIMIT 200').all();
 const messages = db.prepare(`SELECT m.id,m.conversation_id,m.body,m.created_at,u.name AS sender_name
 FROM messages m JOIN users u ON u.id=m.sender_id ORDER BY m.id DESC LIMIT 200`).all();
 res.json({users,messages});
});
app.post('/api/admin/reply', requireAdmin, (req,res) => {
 const conversationId = Number(req.body.conversationId), body = clean(req.body.message);
 if (!Number.isInteger(conversationId) || conversationId < 1 || !body || body.length > 3000) return res.status(400).json({error:'تحقق من رقم المحادثة والرسالة.'});
 if (!db.prepare('SELECT id FROM conversations WHERE id=?').get(conversationId)) return res.status(404).json({error:'المحادثة غير موجودة.'});
 const r = db.prepare('INSERT INTO messages(conversation_id,sender_id,body) VALUES(?,?,?)').run(conversationId,req.session.user.id,body);
 db.prepare('UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?').run(conversationId);
 res.status(201).json({id:r.lastInsertRowid,message:'تم إرسال الرد.'});
});
app.use((err,req,res,next) => { console.error(err.message); res.status(500).json({error:'حدث خطأ في الخادم.'}); });
app.listen(PORT, () => console.log(`Al-Genius API listening on ${PORT}`));
