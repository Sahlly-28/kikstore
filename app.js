const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const state = { projects: [], news: [], user: null, tab: 'apps', query: '', page: 'home', selected: null, installPrompt: null, installed: JSON.parse(localStorage.getItem('kik-installed') || '{}') };
const androidApp = !!(window.Android && (typeof window.Android.req === 'function' || typeof window.Android.start === 'function')) || /;\s*wv\)/i.test(navigator.userAgent);

function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2600); }
async function api(url, options = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Не удалось выполнить запрос');
  return data;
}
async function refresh() {
  const [projects, news, me] = await Promise.all([api('/api/projects'), api('/api/news'), api('/api/me')]);
  state.projects = projects; state.news = news; state.user = me.user;
}
function icon(project, size = '') {
  return project.icon ? `<img class="app-icon ${size}" src="${esc(project.icon)}" alt="Иконка ${esc(project.name)}">` : `<div class="app-icon ${size} fallback">${esc((project.name || '?').slice(0, 1).toUpperCase())}</div>`;
}
function when(time) { return new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(time)); }
function setTab(tab) {
  state.tab = tab; state.page = 'home'; state.query = '';
  document.querySelectorAll('.bar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  render();
}
function render() {
  const view = $('#view'); view.classList.remove('view-enter'); void view.offsetWidth; view.classList.add('view-enter');
  if (state.page === 'project') return renderProject();
  if (state.page === 'edit') return renderPublish(state.selected);
  if (state.tab === 'apps') return renderApps();
  if (state.tab === 'news') return renderNews();
  if (state.tab === 'publish') return state.user ? renderPublish() : renderAuthRequired();
  renderProfile();
}
function renderAuthRequired() { $('#view').innerHTML = `<section class="empty-state"><div class="empty-mark">↗</div><h2>Создайте аккаунт автора</h2><p>Войдите, чтобы публиковать проекты и управлять обновлениями.</p><button class="btn" data-action="auth">Войти или зарегистрироваться</button></section>`; }
function renderApps() {
  const q = state.query.toLowerCase().trim();
  const items = state.projects.filter(p => !q || `${p.name} ${p.nick} ${p.desc}`.toLowerCase().includes(q));
  $('#view').innerHTML = `<header class="page-head"><div><p class="eyebrow">КАТАЛОГ</p><h1>Приложения</h1><p class="lead">Находите проекты и следите за новыми версиями.</p></div><span class="count">${state.projects.length} проектов</span></header>
    <label class="search"><span aria-hidden="true">⌕</span><input type="search" id="search" placeholder="Название, автор или описание" value="${esc(state.query)}" aria-label="Поиск проектов"><kbd>⌘ K</kbd></label>
    <div class="project-grid">${items.map(p => `<button class="project-card" data-project="${esc(p.id)}">${icon(p)}<span class="project-info"><span class="project-title">${esc(p.name)}<span class="version">${esc(p.version)}</span></span><span class="byline">от ${esc(p.nick)} · ${p.downloads} установок</span><span class="project-desc">${esc(p.desc || 'Описание пока не добавлено.')}</span><span class="card-link">О проекте <span>↗</span></span></span></button>`).join('') || `<div class="empty-state"><div class="empty-mark">⌕</div><h2>${state.projects.length ? 'Ничего не найдено' : 'Каталог пока пуст'}</h2><p>${state.projects.length ? 'Измените запрос и попробуйте снова.' : 'Станьте первым автором и опубликуйте свой проект.'}</p>${!state.projects.length ? '<button class="btn" data-tab="publish">Опубликовать проект</button>' : ''}</div>`}</div>`;
  $('#search').oninput = e => { state.query = e.target.value; const pos = e.target.selectionStart; renderApps(); $('#search').focus(); $('#search').setSelectionRange(pos, pos); };
}
function renderNews() {
  $('#view').innerHTML = `<header class="page-head"><div><p class="eyebrow">ОБНОВЛЕНИЯ СООБЩЕСТВА</p><h1>Новости</h1><p class="lead">Новые проекты и последние версии в одном месте.</p></div></header><div class="news-list">${state.news.map(p => `<article class="news-item"><div class="news-date">${when(p.updated || p.created)}</div><div class="news-line"></div><div class="news-body"><div class="news-kind">${p.event === 'updated' ? 'ОБНОВЛЕНИЕ' : 'НОВЫЙ ПРОЕКТ'}</div><button class="news-project" data-project="${esc(p.id)}">${icon(p, 'small')}<span><b>${esc(p.name)}</b><small>v${esc(p.version)} · ${esc(p.nick)}</small></span><span class="arrow">↗</span></button><p>${esc(p.desc || 'Автор добавил проект в каталог.')}</p></div></article>`).join('') || '<div class="empty-state"><h2>Пока тихо</h2><p>Когда появятся проекты, они будут здесь.</p></div>'}</div>`;
}
function renderProject() {
  const p = state.projects.find(x => x.id === state.selected) || state.selected;
  if (!p) { state.page = 'home'; render(); return; }
  const installed = state.installed[p.id];
  const needsUpdate = installed && installed !== p.version;
  const owned = state.user && p.ownerId === state.user.id;
  $('#view').innerHTML = `<button class="back-link" data-action="back">← Все проекты</button><section class="detail-hero">${icon(p, 'hero-icon')}<div class="detail-title"><p class="eyebrow">ПРИЛОЖЕНИЕ · ${p.downloads} УСТАНОВОК</p><h1>${esc(p.name)}</h1><p class="lead">от ${esc(p.nick)} <span class="dot">·</span> версия ${esc(p.version)}</p></div>${owned ? '<button class="quiet-btn" data-action="edit">Обновить проект</button>' : ''}</section><div class="detail-layout"><article class="detail-main"><h2>Описание</h2><p class="detail-description">${esc(p.desc || 'Автор пока не добавил описание.')}</p><div class="detail-meta"><div><span>ТЕКУЩАЯ ВЕРСИЯ</span><b>${esc(p.version)}</b></div><div><span>ОБНОВЛЕНО</span><b>${when(p.updated || p.created)}</b></div><div><span>АВТОР</span><b>${esc(p.nick)}</b></div></div></article><aside class="install-panel"><div class="install-status"><span class="status-dot"></span>${installed ? `Установлено · ${esc(installed)}` : 'Готово к установке'}</div><h2>${needsUpdate ? 'Новая версия доступна' : installed ? 'Вы в курсе' : 'Попробуйте проект'}</h2><p>${needsUpdate ? `Обновитесь с ${esc(installed)} до ${esc(p.version)}.` : 'Скачайте APK и установите его на устройство Android.'}</p><a class="btn install-btn" href="/api/projects/${esc(p.id)}/download" data-install="${esc(p.id)}">${needsUpdate ? 'Обновить приложение' : installed ? 'Установить ещё раз' : 'Установить приложение'} <span>↓</span></a><small class="install-note">Android · APK${p.hasApk ? '' : ' · внешний источник'}</small></aside></div>`;
}
function renderPublish(editId = null) {
  const p = editId ? state.projects.find(x => x.id === editId) : null;
  $('#view').innerHTML = `<button class="back-link" data-action="back">← Назад</button><header class="page-head"><div><p class="eyebrow">${p ? 'НОВАЯ ВЕРСИЯ' : 'ДЛЯ АВТОРОВ'}</p><h1>${p ? 'Обновить проект' : 'Опубликовать проект'}</h1><p class="lead">${p ? 'Добавьте описание изменений и загрузите актуальный APK.' : 'Поделитесь приложением с сообществом Kik Store.'}</p></div></header><form id="publish-form" class="form-panel" novalidate><div class="form-grid"><label>Название проекта<input name="name" required maxlength="40" value="${esc(p?.name || '')}" placeholder="Например, Focus Timer"></label><label>Версия<input name="version" required maxlength="16" value="${esc(p?.version || '')}" placeholder="1.0.0"></label><label class="full">Описание<textarea name="desc" maxlength="1000" rows="5" placeholder="Что умеет приложение?">${esc(p?.desc || '')}</textarea></label><label class="full">Иконка <span class="optional">PNG, JPG или WebP</span><input name="icon" type="file" accept="image/png,image/jpeg,image/webp"></label><label class="full">${p ? 'Новый APK (необязательно)' : 'APK-файл'} <span class="optional">до 200 МБ</span><input name="apk" type="file" accept=".apk" ${p ? '' : 'required'}></label><label class="full">Или ссылка на скачивание <span class="optional">https://</span><input name="link" type="url" value="${esc(p?.link || '')}" placeholder="https://example.com/app.apk"></label></div><div class="form-error" id="form-error" role="alert"></div><div class="form-actions"><button type="button" class="quiet-btn" data-action="back">Отмена</button><button class="btn" id="publish-submit" type="submit">${p ? 'Опубликовать обновление' : 'Опубликовать проект'} <span>↗</span></button></div></form>`;
  $('#publish-form').onsubmit = async e => {
    e.preventDefault(); const form = e.currentTarget, btn = $('#publish-submit'), error = $('#form-error');
    const fd = new FormData(form); btn.disabled = true; btn.textContent = 'Публикуем…'; error.textContent = '';
    try {
      const result = await api(p ? `/api/projects/${encodeURIComponent(p.id)}` : '/api/projects', { method: p ? 'PATCH' : 'POST', body: fd });
      await refresh(); state.selected = result.id; state.page = 'project'; state.tab = 'apps'; document.querySelectorAll('.bar button').forEach(b => b.classList.toggle('on', b.dataset.tab === 'apps')); toast(p ? 'Обновление опубликовано' : 'Проект опубликован'); render();
    } catch (err) { error.textContent = err.message; btn.disabled = false; btn.textContent = p ? 'Опубликовать обновление ↗' : 'Опубликовать проект ↗'; }
  };
}
function renderProfile() {
  if (!state.user) { $('#view').innerHTML = `<header class="page-head"><div><p class="eyebrow">ВАШ АККАУНТ</p><h1>Профиль</h1><p class="lead">Войдите, чтобы открыть профиль автора и свои проекты.</p></div></header><section class="empty-state"><div class="empty-mark">◌</div><button class="btn" data-action="auth">Войти или зарегистрироваться</button></section>`; return; }
  const own = state.projects.filter(p => p.ownerId === state.user.id);
  $('#view').innerHTML = `<header class="profile-hero"><div class="avatar">${esc(state.user.nick.slice(0,1).toUpperCase())}</div><div><p class="eyebrow">ПРОФИЛЬ АВТОРА</p><h1>${esc(state.user.nick)}</h1><p class="lead">@${esc(state.user.token)}</p></div><button class="quiet-btn" data-action="settings">Настройки профиля</button></header><section class="profile-about"><h2>О себе</h2><p>${esc(state.user.about || 'Добавьте короткое описание в настройках профиля.')}</p></section><div class="section-head"><div><p class="eyebrow">ВАША БИБЛИОТЕКА</p><h2>Мои проекты</h2></div><button class="text-btn" data-tab="publish">＋ Новый проект</button></div><div class="project-grid">${own.map(p => `<button class="project-card" data-project="${esc(p.id)}">${icon(p)}<span class="project-info"><span class="project-title">${esc(p.name)}<span class="version">${esc(p.version)}</span></span><span class="byline">${p.downloads} установок</span><span class="project-desc">${esc(p.desc || 'Описание пока не добавлено.')}</span><span class="card-link">Открыть проект <span>↗</span></span></span></button>`).join('') || '<div class="empty-state compact"><h2>Здесь появятся ваши проекты</h2><p>Опубликуйте приложение, чтобы делиться им и выпускать обновления.</p><button class="btn" data-tab="publish">Опубликовать проект</button></div>'}</div><button class="logout-btn" data-action="logout">Выйти из аккаунта</button>`;
}
function showAuth(mode = 'login') {
  const overlay = document.createElement('div'); overlay.className = 'modal-backdrop'; overlay.id = 'auth-modal';
  const register = mode === 'register';
  overlay.innerHTML = `<section class="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button class="modal-close" data-action="close-auth" aria-label="Закрыть">×</button><p class="eyebrow">KIK STORE</p><h2 id="auth-title">${register ? 'Создать аккаунт' : 'С возвращением'}</h2><p class="lead">${register ? 'Зарегистрируйтесь и опубликуйте свой первый проект.' : 'Войдите, чтобы управлять проектами и обновлениями.'}</p><form id="auth-form"><label>Логин<input name="token" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_]+" autocomplete="username" placeholder="латиница, цифры и _"></label>${register ? '<label>Никнейм<input name="nick" required minlength="2" maxlength="32" autocomplete="nickname" placeholder="Как вас видят авторы"></label>' : ''}<label>Пароль<input name="password" type="password" required minlength="8" autocomplete="current-password" placeholder="Минимум 8 символов"></label><div class="form-error" id="auth-error" role="alert"></div><button class="btn" type="submit">${register ? 'Зарегистрироваться' : 'Войти'} <span>↗</span></button></form><p class="auth-switch">${register ? 'Уже есть аккаунт?' : 'Впервые здесь?'} <button class="text-btn" data-action="auth-mode" data-mode="${register ? 'login' : 'register'}">${register ? 'Войти' : 'Создать аккаунт'}</button></p></section>`;
  $('#auth-modal')?.remove(); document.body.appendChild(overlay); overlay.querySelector('[name=token]').focus();
  overlay.querySelector('#auth-form').onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.currentTarget), body = Object.fromEntries(fd.entries()); const error = overlay.querySelector('#auth-error'), btn = e.currentTarget.querySelector('button[type=submit]');
    btn.disabled = true; error.textContent = '';
    try { const result = await api(register ? '/api/register' : '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); state.user = result.user; overlay.remove(); toast(register ? 'Добро пожаловать в Kik Store' : 'Вы вошли в аккаунт'); render(); }
    catch (err) { error.textContent = err.message; btn.disabled = false; }
  };
}
function openSettings() {
  const overlay = document.createElement('div'); overlay.className = 'modal-backdrop'; overlay.id = 'settings-modal';
  overlay.innerHTML = `<section class="auth-modal" role="dialog" aria-modal="true"><button class="modal-close" data-action="close-settings" aria-label="Закрыть">×</button><p class="eyebrow">АККАУНТ</p><h2>Настройки профиля</h2><form id="settings-form"><label>Никнейм<input name="nick" maxlength="32" required value="${esc(state.user.nick)}"></label><label>О себе<textarea name="about" maxlength="280" rows="4">${esc(state.user.about)}</textarea></label><div class="form-error" id="settings-error" role="alert"></div><button class="btn">Сохранить изменения</button></form></section>`;
  document.body.appendChild(overlay); overlay.querySelector('#settings-form').onsubmit = async e => { e.preventDefault(); try { const user = await api('/api/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) }); state.user = user.user; overlay.remove(); render(); toast('Профиль обновлён'); } catch (err) { overlay.querySelector('#settings-error').textContent = err.message; } };
}
document.addEventListener('click', async e => {
  const tab = e.target.closest('[data-tab]'); if (tab) { e.preventDefault(); if (tab.dataset.tab === 'publish' && !state.user) showAuth('login'); else setTab(tab.dataset.tab); return; }
  const project = e.target.closest('[data-project]'); if (project) { state.selected = project.dataset.project; state.page = 'project'; render(); return; }
  const install = e.target.closest('[data-install]'); if (install) { const p = state.projects.find(x => x.id === install.dataset.install); if (p) { state.installed[p.id] = p.version; localStorage.setItem('kik-installed', JSON.stringify(state.installed)); } return; }
  const action = e.target.closest('[data-action]')?.dataset.action; if (!action) return;
  if (action === 'auth') return showAuth('login');
  if (action === 'auth-mode') return showAuth(e.target.closest('[data-action]').dataset.mode);
  if (action === 'close-auth') return $('#auth-modal')?.remove();
  if (action === 'close-settings') return $('#settings-modal')?.remove();
  if (action === 'back') { state.page = 'home'; state.selected = null; return render(); }
  if (action === 'edit') { state.page = 'edit'; return render(); }
  if (action === 'settings') return openSettings();
  if (action === 'logout') { await api('/api/logout', { method: 'POST' }); state.user = null; render(); toast('Вы вышли из аккаунта'); }
});
document.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#search')?.focus(); } if (e.key === 'Escape') { $('#auth-modal')?.remove(); $('#settings-modal')?.remove(); } });
window.addEventListener('beforeinstallprompt', e => { if (androidApp || matchMedia('(display-mode: standalone)').matches) return; e.preventDefault(); state.installPrompt = e; showInstallBanner(true); });
window.addEventListener('appinstalled', () => { state.installPrompt = null; $('#install-banner')?.remove(); toast('Приложение добавлено на устройство'); });
function showInstallBanner(ready = false) {
  if (androidApp || matchMedia('(display-mode: standalone)').matches || sessionStorage.getItem('kik-install-dismissed')) return;
  let banner = $('#install-banner'); if (!banner) { banner = document.createElement('aside'); banner.id = 'install-banner'; banner.className = 'install-banner'; document.body.appendChild(banner); }
  banner.innerHTML = `<span class="banner-mark">K</span><span class="banner-copy"><b>Установите Kik Store</b><small>${ready ? 'Каталог будет доступен с главного экрана.' : 'Откройте меню браузера и выберите «Установить приложение».'}</small></span>${ready ? '<button class="banner-action" data-action="install-pwa">Установить</button>' : ''}<button class="banner-close" data-action="dismiss-install" aria-label="Закрыть">×</button>`;
}
document.addEventListener('click', async e => {
  if (e.target.closest('[data-action="install-pwa"]')) { if (state.installPrompt) { state.installPrompt.prompt(); await state.installPrompt.userChoice; state.installPrompt = null; } }
  if (e.target.closest('[data-action="dismiss-install"]')) { sessionStorage.setItem('kik-install-dismissed', '1'); $('#install-banner')?.remove(); }
});
async function start() {
  $('#tip').textContent = 'Откройте проект. Узнайте о нём больше. Установите.';
  try { await refresh(); } catch { toast('Не удалось связаться с сервером'); }
  $('#app').hidden = false; setTab('apps'); $('#splash').classList.add('out'); setTimeout(() => $('#splash')?.remove(), 400);
  if (!androidApp && !matchMedia('(display-mode: standalone)').matches) { if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); showInstallBanner(false); }
}
start();
