import type { Request, Response, NextFunction } from 'express';
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');

type Habit = { id: string; title: string; detail: string; doneDates: string[] };
type EventItem = { id: string; title: string; date: string; start: string; end: string; color: string; note: string };
type MediaItem = { id: string; kind: 'book' | 'movie'; title: string; creator: string; status: 'planned' | 'done'; review: string; rating: number };
type Account = { id: string; username: string; passwordHash: string };
type Store = { accounts: Account[]; users: Record<string, { habits: Habit[]; events: EventItem[]; media: MediaItem[] }> };

const app = express();
const port = Number(process.env.PORT || 3000);
const storePath = path.join(__dirname, 'data', 'store.json');
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be configured in production.');
}
const emptyStore = (): Store => ({ accounts: [], users: {} });
let store: Store = emptyStore();
let writeQueue: Promise<void> = Promise.resolve();

async function loadStore() {
  try { store = JSON.parse(await fs.readFile(storePath, 'utf8')) as Store; }
  catch { store = emptyStore(); }
}
async function saveStore() {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(path.dirname(storePath), { recursive: true });
    const temporary = `${storePath}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(store, null, 2));
    await fs.rename(temporary, storePath);
  });
  return writeQueue;
}
function userData(userId: string) {
  store.users[userId] ??= { habits: [], events: [], media: [] };
  return store.users[userId];
}
function requireUser(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) return res.status(401).json({ error: 'Войдите в аккаунт, чтобы продолжить.' });
  next();
}
function id() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
function validDate(value: unknown) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value); }

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  name: 'weekflow.sid',
  secret: process.env.SESSION_SECRET || 'weekflow-development-secret-change-before-deploy',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 1000 * 60 * 60 * 24 * 14 },
}));
app.get('/styles.css', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'styles.css')));

app.get('/', (_req, res) => res.render('index'));
app.get('/client.js', async (_req, res, next) => {
  try {
    const source = await fs.readFile(path.join(__dirname, 'public', 'app.ts'), 'utf8');
    res.type('application/javascript').send(stripTypeScriptTypes(source, { mode: 'strip' }));
  } catch (error) { next(error); }
});

app.get('/api/auth/me', (req, res) => {
  const account = store.accounts.find(item => item.id === req.session.userId);
  res.json({ user: account ? { id: account.id, username: account.username } : null });
});
app.post('/api/auth/register', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  if (username.length < 3 || username.length > 32 || password.length < 8) return res.status(400).json({ error: 'Имя — от 3 символов, пароль — не короче 8.' });
  if (store.accounts.some(account => account.username.toLowerCase() === username.toLowerCase())) return res.status(409).json({ error: 'Такое имя уже занято.' });
  const account = { id: id(), username, passwordHash: await bcrypt.hash(password, 12) };
  store.accounts.push(account);
  userData(account.id);
  await saveStore();
  req.session.userId = account.id;
  res.status(201).json({ user: { id: account.id, username } });
});
app.post('/api/auth/login', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const account = store.accounts.find(item => item.username.toLowerCase() === username.toLowerCase());
  if (!account || !(await bcrypt.compare(password, account.passwordHash))) return res.status(401).json({ error: 'Проверьте имя и пароль.' });
  req.session.userId = account.id;
  res.json({ user: { id: account.id, username: account.username } });
});
app.post('/api/auth/logout', (req, res) => req.session.destroy(() => { res.clearCookie('weekflow.sid'); res.status(204).end(); }));

app.get('/api/data', requireUser, (req, res) => res.json(userData(req.session.userId!)));
app.post('/api/habits', requireUser, async (req, res) => {
  const title = String(req.body.title || '').trim();
  if (!title || title.length > 100) return res.status(400).json({ error: 'Укажите название до 100 символов.' });
  const habit: Habit = { id: id(), title, detail: String(req.body.detail || '').trim().slice(0, 180), doneDates: [] };
  userData(req.session.userId!).habits.push(habit); await saveStore(); res.status(201).json(habit);
});
app.patch('/api/habits/:id/today', requireUser, async (req, res) => {
  const habit = userData(req.session.userId!).habits.find(item => item.id === req.params.id);
  if (!habit) return res.status(404).json({ error: 'Привычка не найдена.' });
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' });
  habit.doneDates = habit.doneDates.includes(today) ? habit.doneDates.filter(date => date !== today) : [...habit.doneDates, today];
  await saveStore(); res.json(habit);
});
app.delete('/api/habits/:id', requireUser, async (req, res) => {
  const data = userData(req.session.userId!); data.habits = data.habits.filter(item => item.id !== req.params.id); await saveStore(); res.status(204).end();
});
app.post('/api/events', requireUser, async (req, res) => {
  const { title, date, start, end } = req.body;
  if (!String(title || '').trim() || !validDate(date) || !/^\d{2}:\d{2}$/.test(start || '') || !/^\d{2}:\d{2}$/.test(end || '') || end <= start) return res.status(400).json({ error: 'Проверьте название, дату и время события.' });
  const event: EventItem = { id: id(), title: String(title).trim().slice(0, 100), date, start, end, color: ['lavender', 'peach', 'mint', 'blue'][Math.floor(Math.random() * 4)], note: String(req.body.note || '').trim().slice(0, 300) };
  userData(req.session.userId!).events.push(event); await saveStore(); res.status(201).json(event);
});
app.delete('/api/events/:id', requireUser, async (req, res) => {
  const data = userData(req.session.userId!); data.events = data.events.filter(item => item.id !== req.params.id); await saveStore(); res.status(204).end();
});
app.post('/api/media', requireUser, async (req, res) => {
  const title = String(req.body.title || '').trim();
  const kind = req.body.kind === 'movie' ? 'movie' : 'book';
  if (!title || title.length > 120) return res.status(400).json({ error: 'Добавьте название до 120 символов.' });
  const item: MediaItem = { id: id(), kind, title, creator: String(req.body.creator || '').trim().slice(0, 100), status: req.body.status === 'done' ? 'done' : 'planned', review: String(req.body.review || '').trim().slice(0, 1000), rating: Math.min(5, Math.max(0, Number(req.body.rating) || 0)) };
  userData(req.session.userId!).media.push(item); await saveStore(); res.status(201).json(item);
});
app.patch('/api/media/:id', requireUser, async (req, res) => {
  const item = userData(req.session.userId!).media.find(value => value.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Запись не найдена.' });
  if (req.body.status === 'planned' || req.body.status === 'done') item.status = req.body.status;
  if (typeof req.body.review === 'string') item.review = req.body.review.slice(0, 1000);
  if (Number.isFinite(Number(req.body.rating))) item.rating = Math.min(5, Math.max(0, Number(req.body.rating)));
  await saveStore(); res.json(item);
});
app.delete('/api/media/:id', requireUser, async (req, res) => {
  const data = userData(req.session.userId!); data.media = data.media.filter(item => item.id !== req.params.id); await saveStore(); res.status(204).end();
});

loadStore().then(() => app.listen(port, () => console.log(`Weekflow is ready at http://localhost:${port}`)));
