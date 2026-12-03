type Habit = { id: string; title: string; detail: string; doneDates: string[] };
type EventItem = { id: string; title: string; date: string; start: string; end: string; color: string; note: string };
type MediaItem = { id: string; kind: 'book' | 'movie'; title: string; creator: string; status: 'planned' | 'done'; review: string; rating: number };
type User = { id: string; username: string };
type Data = { habits: Habit[]; events: EventItem[]; media: MediaItem[] };
type Page = 'today' | 'week' | 'library';
type AmbientSound = { context: AudioContext; source: AudioBufferSourceNode };

const root = document.querySelector<HTMLDivElement>('#app')!;
const state: { user: User | null; data: Data; page: Page; weekDate: Date; libraryKind: 'book' | 'movie'; libraryStatus: 'planned' | 'done'; modal: string | null; theme: 'light' | 'dark'; ambient: AmbientSound | null; timer: number; timerLeft: number; timerRunning: boolean; timerMode: 'focus' | 'break'; toastTimeout: number } = {
  user: null, data: { habits: [], events: [], media: [] }, page: 'today', weekDate: new Date(), libraryKind: 'book', libraryStatus: 'planned', modal: null,
  theme: (localStorage.getItem('weekflow-theme') as 'light' | 'dark') || 'light', ambient: null, timer: 25 * 60, timerLeft: 25 * 60, timerRunning: false, timerMode: 'focus', toastTimeout: 0,
};
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const today = dayKey(new Date());
const escapeHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const localDate = (date: Date) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(date);
const weekday = (date: Date, short = true) => new Intl.DateTimeFormat('ru-RU', { weekday: short ? 'short' : 'long' }).format(date).replace('.', '');
const mondayOf = (date: Date) => { const value = new Date(date); value.setHours(0, 0, 0, 0); value.setDate(value.getDate() - ((value.getDay() + 6) % 7)); return value; };
const weekDays = () => Array.from({ length: 7 }, (_, index) => { const d = mondayOf(state.weekDate); d.setDate(d.getDate() + index); return d; });
const monthTitle = (date: Date) => new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(date);
const timeText = () => `${pad(Math.floor(state.timerLeft / 60))}:${pad(state.timerLeft % 60)}`;

async function api<T = any>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers } });
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Не получилось выполнить действие.');
  return payload as T;
}
function notify(message: string) {
  let toast = document.querySelector<HTMLDivElement>('.toast');
  if (!toast) { toast = document.createElement('div'); toast.className = 'toast'; document.body.append(toast); }
  toast.textContent = message; toast.classList.add('show'); window.clearTimeout(state.toastTimeout); state.toastTimeout = window.setTimeout(() => toast?.classList.remove('show'), 2600);
}
async function refresh() { state.data = await api<Data>('/api/data'); render(); }
function setPage(page: Page) { state.page = page; render(); }
function displayName() { return state.user?.username || 'Друг'; }

function layout(content: string) {
  const initials = [...displayName()][0]?.toUpperCase() || 'W';
  return `<div class="app-shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark">w</span><span>weekflow<small>мягкий ритм каждый день</small></span></div>
      <p class="nav-label">Моё пространство</p>
      <nav class="nav-list">
        <button class="nav-item ${state.page === 'today' ? 'active' : ''}" data-page="today"><span class="nav-icon">◷</span><span>Мой день</span></button>
        <button class="nav-item ${state.page === 'week' ? 'active' : ''}" data-page="week"><span class="nav-icon">▦</span><span>Моя неделя</span></button>
        <button class="nav-item ${state.page === 'library' ? 'active' : ''}" data-page="library"><span class="nav-icon">▤</span><span>Книги и фильмы</span></button>
      </nav>
      <div class="sidebar-bottom">
        ${state.page === 'week' ? miniCalendar() : ''}
        <div class="profile-card"><div class="avatar">${escapeHtml(initials)}</div><div class="profile-copy"><strong>${escapeHtml(displayName())}</strong><span>твой личный ритм</span></div><button class="icon-button" data-action="logout" title="Выйти">↗</button></div>
      </div>
    </aside>
    <main class="main-area">
      <header class="topbar"><span class="breadcrumb">Твоё пространство <span aria-hidden="true"> / </span> ${state.page === 'today' ? 'Мой день' : state.page === 'week' ? 'Моя неделя' : 'Книги и фильмы'}</span><div class="top-actions"><button class="icon-action" data-action="theme" title="Сменить тему">${state.theme === 'light' ? '☾' : '☀'}</button><div class="user-pill"><div class="avatar">${escapeHtml(initials)}</div></div></div></header>
      ${content}
    </main>
    ${state.modal ? renderModal() : ''}
  </div>`;
}
function miniCalendar() {
  const days = weekDays();
  return `<div class="mini-week"><div class="mini-week-head"><span>${escapeHtml(monthTitle(state.weekDate))}</span><button class="icon-button" data-action="today">↗</button></div><div class="mini-days">${days.map(d => `<span>${weekday(d)}</span>`).join('')}${days.map(d => `<button class="${dayKey(d) === today ? 'today' : ''}" data-action="set-week-date" data-date="${dayKey(d)}">${d.getDate()}</button>`).join('')}</div></div>`;
}
function todayPage() {
  const done = state.data.habits.filter(h => h.doneDates.includes(today)).length;
  const total = state.data.habits.length;
  const percent = total ? Math.round(done / total * 100) : 0;
  const dateLabel = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const upcoming = state.data.events.filter(event => event.date === today).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);
  return `<div class="page-heading"><div><div class="eyebrow">${escapeHtml(dateLabel)}</div><h1>Привет, ${escapeHtml(displayName())} 🌿</h1><p>Пусть сегодня будет достаточно сделать понемногу.</p></div><button class="primary-btn" data-action="open-habit">＋ Новая привычка</button></div>
    <div class="content-grid"><div class="stack"><section class="card"><div class="card-header"><div><h2>Маленькие шаги</h2><p>Регулярность важнее идеального темпа</p></div><button class="text-link" data-page="week">План недели ↗</button></div>
      <div class="stat-row"><div class="stat-tile"><span>На сегодня</span><strong>${done} / ${total}</strong><div class="progress-line"><i style="width:${percent}%"></i></div></div><div class="stat-tile"><span>Выполнено</span><strong>${percent}%</strong><div class="progress-line"><i style="width:${percent}%"></i></div></div><div class="stat-tile"><span>Запланировано</span><strong>${upcoming.length}</strong><div class="progress-line"><i style="width:${upcoming.length ? 72 : 0}%"></i></div></div></div>
      <div class="habit-list">${state.data.habits.length ? state.data.habits.map(habit => `<div class="habit-row ${habit.doneDates.includes(today) ? 'is-done' : ''}"><button class="habit-check" data-action="toggle-habit" data-id="${habit.id}" aria-label="Отметить ${escapeHtml(habit.title)}">${habit.doneDates.includes(today) ? '✓' : ''}</button><div class="habit-copy"><div class="habit-title">${escapeHtml(habit.title)}</div><div class="habit-detail">${escapeHtml(habit.detail || 'Один небольшой шаг за раз')}</div></div><span class="habit-streak">${habit.doneDates.length ? `✦ ${habit.doneDates.length} дней` : 'сегодня'}</span><button class="delete-btn" data-action="delete-habit" data-id="${habit.id}" title="Удалить">×</button></div>`).join('') : `<div class="empty-state"><div class="empty-icon">☘</div>Добавь первую привычку — маленький шаг уже считается.</div>`}</div>
      <form class="form-row" id="habit-form"><input class="field" name="title" placeholder="Например, почитать 10 минут" maxlength="100" required /><input class="field" name="detail" placeholder="Когда или сколько?" maxlength="180" /><button class="primary-btn">Добавить</button></form>
    </section>
    <section class="card"><div class="card-header"><div><h2>Сегодня в расписании</h2><p>${escapeHtml(localDate(new Date()))}</p></div><button class="text-link" data-page="week">Открыть неделю ↗</button></div>${upcoming.length ? upcoming.map(e => `<div class="habit-row"><span class="habit-streak">${escapeHtml(e.start)}</span><div class="habit-copy"><div class="habit-title">${escapeHtml(e.title)}</div><div class="habit-detail">до ${escapeHtml(e.end)}${e.note ? ` · ${escapeHtml(e.note)}` : ''}</div></div></div>`).join('') : `<div class="empty-state">День пока свободен. Можно оставить его таким или добавить событие в календаре.</div>`}</section>
    </div><div class="stack"><section class="card focus-card"><div class="focus-label">${state.timerMode === 'focus' ? 'Время для фокуса' : 'Небольшой перерыв'}</div><div class="focus-timer" id="timer-text">${timeText()}</div><div class="focus-sub">${state.timerMode === 'focus' ? 'одна задача · один спокойный отрезок' : 'вдохни и немного отдохни'}</div><div class="timer-progress"><i id="timer-progress" style="width:${Math.round((1 - state.timerLeft / state.timer) * 100)}%"></i></div><div class="focus-controls"><button data-action="timer-toggle">${state.timerRunning ? 'Пауза' : 'Начать фокус'}</button><button class="timer-reset" data-action="timer-reset">Сбросить</button></div><div class="sound-row"><span id="sound-label">${state.ambient ? 'Мягкий шум дождя включён' : 'Мягкий фоновый звук'}</span><button class="sound-btn" data-action="sound-toggle">${state.ambient ? 'Выключить звук' : '♫ Включить фон'}</button></div></section>
      <section class="card quote-card"><div class="quote-mark">“</div><p>Тебе не нужно успеть всё. Достаточно выбрать одно важное и бережно начать.</p><small>напоминание на сегодня</small></section>
      <section class="card"><div class="card-header"><div><h2>Для вдохновения</h2><p>Твои недавние открытия</p></div><button class="text-link" data-page="library">Библиотека ↗</button></div>${state.data.media.filter(item => item.status === 'done').slice(-2).reverse().map(item => `<div class="habit-row"><span class="nav-icon">${item.kind === 'book' ? '▤' : '▷'}</span><div class="habit-copy"><div class="habit-title">${escapeHtml(item.title)}</div><div class="habit-detail">${item.kind === 'book' ? 'Книга' : 'Фильм'}${item.rating ? ` · ${'★'.repeat(item.rating)}` : ''}</div></div></div>`).join('') || '<div class="empty-state">Здесь появятся прочитанное и просмотренное.</div>'}</section>
    </div></div>`;
}
function weekPage() {
  const days = weekDays();
  const first = days[0], last = days[6];
  const hours = Array.from({ length: 16 }, (_, i) => i + 7);
  const columns = `<div class="week-head"></div>${days.map(date => `<div class="week-head ${dayKey(date) === today ? 'today' : ''}"><span>${weekday(date)}</span><strong>${date.getDate()}</strong></div>`).join('')}`;
  const cells = hours.map(hour => `<div class="time-label">${pad(hour)}:00</div>${days.map(date => {
    const events = state.data.events.filter(event => event.date === dayKey(date) && Number(event.start.slice(0, 2)) === hour);
    return `<div class="day-column" data-action="quick-event" data-date="${dayKey(date)}" data-hour="${hour}">${events.map(event => `<button class="calendar-event ${event.color}" data-action="event-detail" data-id="${event.id}" style="top:${Number(event.start.slice(3)) / 60 * 48}px;height:${Math.max(37, ((Number(event.end.slice(0, 2)) * 60 + Number(event.end.slice(3))) - (Number(event.start.slice(0, 2)) * 60 + Number(event.start.slice(3)))) / 60 * 48 - 5)}px"><b>${escapeHtml(event.title)}</b>${escapeHtml(event.start)}–${escapeHtml(event.end)}</button>`).join('')}</div>`;
  }).join('')}`).join('');
  return `<div class="page-heading"><div><div class="eyebrow">Время для важного</div><h1>Моя неделя</h1><p>Собери неделю вокруг того, что действительно важно.</p></div><button class="primary-btn" data-action="open-event">＋ Новое событие</button></div>
    <section class="card"><div class="week-toolbar"><div class="week-nav"><button class="icon-button" data-action="week-prev">‹</button><h2>${escapeHtml(new Intl.DateTimeFormat('ru-RU', { month: 'long' }).format(first))} ${first.getFullYear()} · ${first.getDate()}–${last.getDate()}</h2><button class="icon-button" data-action="week-next">›</button><button class="ghost-btn" data-action="today">Сегодня</button></div><div class="view-switch"><button class="active">Неделя</button><button data-page="today">День</button></div></div><div class="week-grid-wrap"><div class="week-grid">${columns}${cells}</div></div></section>`;
}
function libraryPage() {
  const entries = state.data.media.filter(item => item.kind === state.libraryKind && item.status === state.libraryStatus);
  const kindName = state.libraryKind === 'book' ? 'книгу' : 'фильм';
  return `<div class="page-heading"><div><div class="eyebrow">Истории, которые остаются</div><h1>Книги и фильмы</h1><p>Сохраняй, что хочешь прочитать и посмотреть, и оставляй заметки для себя.</p></div><button class="primary-btn" data-action="open-media">＋ Добавить ${kindName}</button></div>
    <div class="library-tabs"><button class="library-tab ${state.libraryKind === 'book' ? 'active' : ''}" data-action="media-kind" data-kind="book">▤ Книги</button><button class="library-tab ${state.libraryKind === 'movie' ? 'active' : ''}" data-action="media-kind" data-kind="movie">▷ Фильмы</button></div>
    <div class="library-tabs"><button class="library-tab ${state.libraryStatus === 'planned' ? 'active' : ''}" data-action="media-status" data-status="planned">Хочу ${state.libraryKind === 'book' ? 'прочитать' : 'посмотреть'}</button><button class="library-tab ${state.libraryStatus === 'done' ? 'active' : ''}" data-action="media-status" data-status="done">${state.libraryKind === 'book' ? 'Прочитано' : 'Просмотрено'}</button></div>
    ${entries.length ? `<div class="media-grid">${entries.map(item => `<article class="media-card"><div class="media-top"><div><div class="media-kind">${item.kind === 'book' ? 'Книга' : 'Фильм'}</div><h2 class="media-title">${escapeHtml(item.title)}</h2><div class="media-creator">${escapeHtml(item.creator || (item.kind === 'book' ? 'Автор не указан' : 'Режиссёр не указан'))}</div></div><span class="status-chip">${item.status === 'done' ? 'Завершено' : 'В планах'}</span></div>${item.review ? `<p class="media-review">${escapeHtml(item.review)}</p>` : ''}${item.rating ? `<p class="media-review">${'★'.repeat(item.rating)}${'☆'.repeat(5 - item.rating)}</p>` : ''}<div class="media-actions">${item.status === 'planned' ? `<button data-action="media-done" data-id="${item.id}">Отметить ${item.kind === 'book' ? 'прочитанной' : 'просмотренным'}</button>` : `<button data-action="media-review" data-id="${item.id}">Изменить отзыв</button>`}<button data-action="media-delete" data-id="${item.id}">Удалить</button></div></article>`).join('')}</div>` : `<section class="card"><div class="empty-state"><div class="empty-icon">${state.libraryKind === 'book' ? '▤' : '▷'}</div>Пока список пуст. Добавь ${kindName}, чтобы не потерять её из виду.</div></section>`}`;
}
function renderModal() {
  if (state.modal === 'auth') return `<div class="modal-backdrop"><section class="modal"><div class="brand"><span class="brand-mark">w</span><span>weekflow<small>пространство твоего ритма</small></span></div><h2 id="auth-title">Рада видеть тебя</h2><p>Войди или создай аккаунт, чтобы сохранять свои планы.</p><form class="modal-form" id="auth-form"><label>Имя пользователя<input class="field" name="username" required minlength="3" maxlength="32" autocomplete="username" /></label><label>Пароль<input class="field" name="password" type="password" required minlength="8" autocomplete="current-password" /></label><div class="modal-actions"><button class="primary-btn" id="auth-submit">Войти</button></div></form><p class="auth-switch">Первый раз здесь? <button data-action="auth-mode">Создать аккаунт</button></p><input type="hidden" id="auth-is-register" value="false" /></section></div>`;
  if (state.modal === 'habit') return `<div class="modal-backdrop"><section class="modal"><h2>Новая привычка</h2><p>Выбери небольшой повторяемый шаг.</p><form class="modal-form" id="habit-modal-form"><label>Название<input class="field" name="title" required maxlength="100" placeholder="Например, прогулка после обеда" /></label><label>Небольшая цель<input class="field" name="detail" maxlength="180" placeholder="10 минут, одна глава…" /></label><div class="modal-actions"><button type="button" class="ghost-btn" data-action="close-modal">Отмена</button><button class="primary-btn">Добавить привычку</button></div></form></section></div>`;
  if (state.modal === 'event') return `<div class="modal-backdrop"><section class="modal"><h2>Новое событие</h2><p>Оставь пространство и для отдыха.</p><form class="modal-form" id="event-form"><label>Название<input class="field" name="title" required maxlength="100" placeholder="Что запланировано?" /></label><label>Дата<input class="field" name="date" type="date" required value="${dayKey(state.weekDate)}" /></label><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label>Начало<input class="field" name="start" type="time" required value="09:00" /></label><label>Окончание<input class="field" name="end" type="time" required value="10:00" /></label></div><label>Заметка<textarea class="field" name="note" rows="2" maxlength="300" placeholder="Необязательно"></textarea></label><div class="modal-actions"><button type="button" class="ghost-btn" data-action="close-modal">Отмена</button><button class="primary-btn">Сохранить</button></div></form></section></div>`;
  if (state.modal === 'media') return `<div class="modal-backdrop"><section class="modal"><h2>Добавить ${state.libraryKind === 'book' ? 'книгу' : 'фильм'}</h2><p>Запиши, что хочешь ${state.libraryKind === 'book' ? 'прочитать' : 'посмотреть'}.</p><form class="modal-form" id="media-form"><label>Название<input class="field" name="title" required maxlength="120" placeholder="Название" /></label><label>${state.libraryKind === 'book' ? 'Автор' : 'Режиссёр'}<input class="field" name="creator" maxlength="100" placeholder="Имя" /></label><label>Статус<select class="field" name="status"><option value="planned">Хочу ${state.libraryKind === 'book' ? 'прочитать' : 'посмотреть'}</option><option value="done">Уже ${state.libraryKind === 'book' ? 'прочитано' : 'просмотрено'}</option></select></label><label>Отзыв или заметка<textarea class="field" name="review" rows="3" maxlength="1000" placeholder="Что хочется запомнить?"></textarea></label><label>Оценка<select class="field" name="rating"><option value="0">Пока без оценки</option><option value="5">★★★★★</option><option value="4">★★★★☆</option><option value="3">★★★☆☆</option><option value="2">★★☆☆☆</option><option value="1">★☆☆☆☆</option></select></label><div class="modal-actions"><button type="button" class="ghost-btn" data-action="close-modal">Отмена</button><button class="primary-btn">Сохранить</button></div></form></section></div>`;
  if (state.modal?.startsWith('review:')) { const item = state.data.media.find(value => value.id === state.modal?.split(':')[1]); return item ? `<div class="modal-backdrop"><section class="modal"><h2>Твои впечатления</h2><p>${escapeHtml(item.title)}</p><form class="modal-form" id="review-form" data-id="${item.id}"><label>Отзыв или заметка<textarea class="field" name="review" rows="4" maxlength="1000">${escapeHtml(item.review)}</textarea></label><label>Оценка<select class="field" name="rating">${[0,5,4,3,2,1].map(rating => `<option value="${rating}" ${item.rating === rating ? 'selected' : ''}>${rating ? '★'.repeat(rating) : 'Без оценки'}</option>`).join('')}</select></label><div class="modal-actions"><button type="button" class="ghost-btn" data-action="close-modal">Отмена</button><button class="primary-btn">Сохранить</button></div></form></section></div>` : ''; }
  if (state.modal?.startsWith('event:')) { const event = state.data.events.find(item => item.id === state.modal?.split(':')[1]); return event ? `<div class="modal-backdrop"><section class="modal"><div class="eyebrow">${escapeHtml(localDate(new Date(`${event.date}T12:00:00`)))}</div><h2>${escapeHtml(event.title)}</h2><p>${escapeHtml(event.start)}–${escapeHtml(event.end)}${event.note ? ` · ${escapeHtml(event.note)}` : ''}</p><div class="modal-actions"><button class="ghost-btn" data-action="close-modal">Закрыть</button><button class="ghost-btn" data-action="delete-event" data-id="${event.id}">Удалить событие</button></div></section></div>` : ''; }
  return '';
}
function render() {
  document.body.classList.toggle('dark', state.theme === 'dark');
  const content = state.page === 'today' ? todayPage() : state.page === 'week' ? weekPage() : libraryPage();
  root.innerHTML = layout(content);
  const timer = document.querySelector('#timer-text'); if (timer) timer.textContent = timeText();
  const progress = document.querySelector<HTMLElement>('#timer-progress'); if (progress) progress.style.width = `${Math.round((1 - state.timerLeft / state.timer) * 100)}%`;
}

root.addEventListener('click', async (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action],[data-page]');
  if (!target) return;
  if (target.dataset.page) { setPage(target.dataset.page as Page); return; }
  const action = target.dataset.action, itemId = target.dataset.id;
  try {
    if (action === 'theme') { state.theme = state.theme === 'light' ? 'dark' : 'light'; localStorage.setItem('weekflow-theme', state.theme); render(); }
    if (action === 'open-habit') { state.modal = 'habit'; render(); }
    if (action === 'open-event') { state.modal = 'event'; render(); }
    if (action === 'open-media') { state.modal = 'media'; render(); }
    if (action === 'close-modal') { state.modal = null; render(); }
    if (action === 'auth-mode') { const reg = document.querySelector<HTMLInputElement>('#auth-is-register')!; reg.value = reg.value !== 'true' ? 'true' : 'false'; document.querySelector('#auth-title')!.textContent = reg.value === 'true' ? 'Создать аккаунт' : 'Рада видеть тебя'; document.querySelector('#auth-submit')!.textContent = reg.value === 'true' ? 'Создать аккаунт' : 'Войти'; target.textContent = reg.value === 'true' ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'; }
    if (action === 'toggle-habit' && itemId) { await api(`/api/habits/${itemId}/today`, { method: 'PATCH' }); await refresh(); }
    if (action === 'delete-habit' && itemId) { await api(`/api/habits/${itemId}`, { method: 'DELETE' }); await refresh(); }
    if (action === 'week-prev' || action === 'week-next') { state.weekDate.setDate(state.weekDate.getDate() + (action === 'week-prev' ? -7 : 7)); render(); }
    if (action === 'today') { state.weekDate = new Date(); render(); }
    if (action === 'set-week-date' && target.dataset.date) { state.weekDate = new Date(`${target.dataset.date}T12:00:00`); render(); }
    if (action === 'quick-event' && !target.querySelector('.calendar-event')) { state.weekDate = new Date(`${target.dataset.date}T12:00:00`); state.modal = 'event'; render(); const start = document.querySelector<HTMLInputElement>('[name="start"]'); if (start) start.value = `${pad(Number(target.dataset.hour))}:00`; const end = document.querySelector<HTMLInputElement>('[name="end"]'); if (end) end.value = `${pad(Number(target.dataset.hour) + 1)}:00`; }
    if (action === 'event-detail' && itemId) { state.modal = `event:${itemId}`; render(); }
    if (action === 'delete-event' && itemId) { await api(`/api/events/${itemId}`, { method: 'DELETE' }); state.modal = null; await refresh(); }
    if (action === 'media-kind' && target.dataset.kind) { state.libraryKind = target.dataset.kind as 'book' | 'movie'; render(); }
    if (action === 'media-status' && target.dataset.status) { state.libraryStatus = target.dataset.status as 'planned' | 'done'; render(); }
    if (action === 'media-done' && itemId) { await api(`/api/media/${itemId}`, { method: 'PATCH', body: JSON.stringify({ status: 'done' }) }); await refresh(); }
    if (action === 'media-delete' && itemId) { await api(`/api/media/${itemId}`, { method: 'DELETE' }); await refresh(); }
    if (action === 'media-review' && itemId) { const item = state.data.media.find(value => value.id === itemId); if (item) { state.modal = `review:${itemId}`; render(); } }
    if (action === 'timer-toggle') { state.timerRunning = !state.timerRunning; if (state.timerRunning) { state.timer = window.setInterval(() => { state.timerLeft--; const label = document.querySelector('#timer-text'); if (label) label.textContent = timeText(); const bar = document.querySelector<HTMLElement>('#timer-progress'); if (bar) bar.style.width = `${Math.round((1 - state.timerLeft / state.timer) * 100)}%`; if (state.timerLeft <= 0) { window.clearInterval(state.timer); state.timerRunning = false; state.timerMode = state.timerMode === 'focus' ? 'break' : 'focus'; state.timer = (state.timerMode === 'focus' ? 25 : 5) * 60; state.timerLeft = state.timer; notify(state.timerMode === 'break' ? 'Фокус-сессия завершена. Время немного отдохнуть 🌿' : 'Перерыв завершён. Готова продолжить?'); render(); } }, 1000); } else window.clearInterval(state.timer); render(); }
    if (action === 'timer-reset') { window.clearInterval(state.timer); state.timerRunning = false; state.timer = (state.timerMode === 'focus' ? 25 : 5) * 60; state.timerLeft = state.timer; render(); }
    if (action === 'sound-toggle') toggleSound();
    if (action === 'logout') { await api('/api/auth/logout', { method: 'POST' }); state.user = null; state.modal = 'auth'; render(); }
  } catch (error) { notify(error instanceof Error ? error.message : 'Что-то пошло не так.'); }
});

root.addEventListener('submit', async (event) => {
  const form = event.target as HTMLFormElement;
  event.preventDefault();
  const values = Object.fromEntries(new FormData(form).entries());
  try {
    if (form.id === 'auth-form') {
      const register = document.querySelector<HTMLInputElement>('#auth-is-register')?.value === 'true';
      const result = await api<{ user: User }>(`/api/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(values) });
      state.user = result.user; state.modal = null; await refresh();
    }
    if (form.id === 'habit-form' || form.id === 'habit-modal-form') { await api('/api/habits', { method: 'POST', body: JSON.stringify(values) }); state.modal = null; await refresh(); notify('Привычка добавлена.'); }
    if (form.id === 'event-form') { await api('/api/events', { method: 'POST', body: JSON.stringify(values) }); state.modal = null; await refresh(); notify('Событие добавлено в неделю.'); }
    if (form.id === 'media-form') { await api('/api/media', { method: 'POST', body: JSON.stringify({ ...values, kind: state.libraryKind, rating: Number(values.rating) }) }); state.modal = null; state.libraryStatus = values.status === 'done' ? 'done' : 'planned'; await refresh(); notify('Запись добавлена в список.'); }
    if (form.id === 'review-form') { const id = form.dataset.id; await api(`/api/media/${id}`, { method: 'PATCH', body: JSON.stringify(values) }); state.modal = null; await refresh(); }
  } catch (error) { notify(error instanceof Error ? error.message : 'Не удалось сохранить.'); }
});

function toggleSound() {
  if (state.ambient) {
    state.ambient.source.stop();
    void state.ambient.context.close();
    state.ambient = null;
    render();
    return;
  }
  try {
    if (!window.AudioContext) throw new Error('В этом браузере нет поддержки фонового звука.');
    const context = new AudioContext();
    const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
    const samples = buffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < samples.length; i++) {
      brown = (brown + 0.025 * (Math.random() * 2 - 1)) / 1.025;
      samples[i] = brown * 3.5;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const highPass = context.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 110;
    const lowPass = context.createBiquadFilter();
    lowPass.type = 'lowpass';
    lowPass.frequency.value = 720;
    const volume = context.createGain();
    volume.gain.value = 0.16;
    source.connect(highPass).connect(lowPass).connect(volume).connect(context.destination);
    source.start();
    state.ambient = { context, source };
    void context.resume();
    render();
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Не удалось включить фоновый звук.');
  }
}

async function start() {
  try {
    const { user } = await api<{ user: User | null }>('/api/auth/me'); state.user = user;
    if (user) await refresh(); else { state.modal = 'auth'; render(); }
  } catch { root.innerHTML = `<div class="boot-screen"><span class="brand-mark">w</span><p>Не получилось связаться с приложением. Обнови страницу чуть позже.</p></div>`; }
}
start();
