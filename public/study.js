import { createLobby } from './lobby.js';

const el = id => document.getElementById(id);
const timerKey = 'lamp.timer.v1';
const recordsKey = 'lamp.completed.v1';
const idle = (minutes, rest = false) => ({ minutes, rest, left: minutes * 60000, end: 0 });
const day = ms => new Date(ms).toDateString();

function read(area, key, fallback) {
  try { return JSON.parse(window[area].getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function save(area, key, data) {
  try { window[area].setItem(key, JSON.stringify(data)); }
  catch { el('storage-note').textContent = '浏览器存储不可用，刷新后可能丢失记录。'; }
}

export function setupStudy({ themes, getTheme, joinTheme, hint, onRoom, onChat, onPresence, onInteract, onMusic, onVideo, onFirework, onPlan, onSelf }) {
  let timer = read('sessionStorage', timerKey, idle(25));
  let records = read('localStorage', recordsKey, []);
  let today = day(Date.now());
  let focusMinutes = read('localStorage', 'lamp.minutes', 25);
  const lobby = createLobby({ themes, getTheme, joinTheme, hint, onRoom, onChat, onPresence, onInteract, onMusic, onVideo, onFirework, onPlan, onSelf,
    focusEnd: () => timer.rest ? 0 : timer.end,
  });

  const PANELS = [['study', 'clock'], ['social', 'people'], ['music', null], ['video', null]];
  function openSheet(id) {
    for (const [name, button] of PANELS) {
      const open = name === id;
      el(name).hidden = !open;
      if (button) el(button).setAttribute('aria-expanded', String(open));
    }
    if (id === 'social') lobby.open();
  }
  for (const [name, button] of [['study', 'clock'], ['social', 'people']]) {
    el(button).onclick = () => openSheet(el(name).hidden ? name : null);
    el(name).querySelector('.close').onclick = () => openSheet(null);
  }
  el('music').querySelector('.close').onclick = () => openSheet(null);
  el('video').querySelector('.close').onclick = () => openSheet(null);
  window.addEventListener('keydown', e => { if (e.key === 'Escape') openSheet(null); });
  el('scene').addEventListener('pointerdown', () => openSheet(null));

  /* Pixel play / pause glyphs for the icon-only start button. */
  const pixelSvg = (rows) => {
    let rects = '';
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '#') rects += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
      }
    });
    return `<svg viewBox="0 0 ${rows[0].length} ${rows.length}" width="20" height="20" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true">${rects}</svg>`;
  };
  const ICON_PLAY = pixelSvg([
    "............",
    "..##........",
    "..####......",
    "..######....",
    "..########..",
    "..########..",
    "..########..",
    "..######....",
    "..####......",
    "..##........",
    "............",
    "............",
  ]);
  const ICON_PAUSE = pixelSvg([
    "............",
    "..###..###..",
    "..###..###..",
    "..###..###..",
    "..###..###..",
    "..###..###..",
    "..###..###..",
    "..###..###..",
    "..###..###..",
    "..###..###..",
    "............",
    "............",
  ]);

  function renderRecords() {
    const list = records.filter(r => day(r.end) === today);
    const minutes = list.reduce((sum, r) => sum + r.minutes, 0);
    el('total').textContent = list.length + ' 轮 · ' + minutes + ' 分钟';
    el('summary').textContent = '✦ ' + minutes;
    el('summary').title = '今日专注 ' + minutes + ' 分钟';
    el('log').replaceChildren(...list.map(r => {
      const row = document.createElement('div');
      row.className = 'row';
      const time = document.createElement('time');
      time.textContent = new Date(r.end).toTimeString().slice(0, 5) + ' 完成';
      row.append(time, '专注 ' + r.minutes + ' 分钟');
      return row;
    }));
  }
  function complete() {
    if (!timer.rest) {
      const { end, minutes } = timer;
      records = read('localStorage', recordsKey, records);
      if (!records.some(r => r.end === end)) records.unshift({ end, minutes });
      records = records.filter(r => day(r.end) === today);
      save('localStorage', recordsKey, records);
      renderRecords();
      hint('完成 ' + minutes + ' 分钟专注，起来活动一下吧！', 6500);
      timer = idle(5, true);
    } else {
      hint('休息结束，可以开始下一轮了', 5500);
      timer = idle(focusMinutes);
    }
    update();
  }

  function tick() {
    const now = Date.now();
    if (today !== day(now)) {
      today = day(now);
      renderRecords();
    }
    if (timer.end && timer.end <= now) return complete();
    const seconds = Math.ceil((timer.end ? timer.end - now : timer.left) / 1000);
    const text = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
    if (el('remaining').textContent !== text) el('remaining').textContent = text;
    const title = (timer.end ? text + (timer.rest ? ' 休息' : ' 专注') + ' · ' : '') + getTheme().name + ' · 3D 像素小屋';
    if (document.title !== title) document.title = title;
  }

  function update() {
    const mode = timer.rest ? '休息' : '专注';
    const paused = !timer.end && timer.left < timer.minutes * 60000;
    const start = el('start');
    start.dataset.state = timer.end ? 'running' : (paused ? 'paused' : 'idle');
    start.dataset.rest = timer.rest ? '1' : '0';
    start.innerHTML = timer.end ? ICON_PAUSE : ICON_PLAY;
    const startLabel = (timer.end ? '暂停' : (paused ? '继续' : '开始')) + mode;
    start.setAttribute('aria-label', startLabel);
    start.title = startLabel;
    el('phase').textContent = mode + ' ' + timer.minutes + ' 分钟' + (timer.end ? ' · 进行中' : paused ? ' · 已暂停' : '');
    el('reset').disabled = !timer.end && !paused;
    for (const button of document.querySelectorAll('[data-min]')) {
      button.setAttribute('aria-pressed', String(timer.minutes === +button.dataset.min && timer.rest === button.hasAttribute('data-break')));
    }
    for (const control of document.querySelectorAll('[data-min], #custom input, #custom button')) {
      control.disabled = !!timer.end || paused;
    }
    el('minutes').value = focusMinutes;
    save('sessionStorage', timerKey, timer);
    tick();
    lobby.syncFocus();
  }

  function select(minutes, rest) {
    if (!rest) {
      focusMinutes = minutes;
      save('localStorage', 'lamp.minutes', minutes);
    }
    timer = idle(minutes, rest);
    update();
  }
  for (const button of document.querySelectorAll('[data-min]')) {
    button.onclick = () => select(+button.dataset.min, button.hasAttribute('data-break'));
  }
  el('custom').onsubmit = e => { e.preventDefault(); select(el('minutes').valueAsNumber, false); };
  el('reset').onclick = () => { timer = idle(timer.minutes, timer.rest); update(); };
  el('start').onclick = () => {
    const now = Date.now();
    if (timer.end) {
      if (timer.end <= now) return tick();
      timer.left = timer.end - now;
      timer.end = 0;
    } else {
      timer.end = now + timer.left;
      openSheet(null);
    }
    update();
  };
  window.addEventListener('storage', e => {
    if (e.key === recordsKey) {
      records = read('localStorage', recordsKey, []);
      renderRecords();
    }
  });
  document.addEventListener('visibilitychange', tick);
  renderRecords();
  update();
  setInterval(tick, 500);
  return {
    reportPresence: lobby.reportPresence,
    reportInteract: lobby.reportInteract,
    actMusic: lobby.actMusic,
    actVideo: lobby.actVideo,
    actFirework: lobby.actFirework,
    actPlan: lobby.actPlan,
    openSheet,
    focusInfo: () => ({
      rest: !!timer.rest,
      focusLeft: timer.rest ? 0 : Math.max(0, timer.end - Date.now()),
    }),
  };
}
