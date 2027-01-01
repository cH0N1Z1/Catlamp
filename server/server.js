#!/usr/bin/env node
/**
 * 灯下小屋 · 像素自习室 — zero-dependency server.
 *
 * - static files from ../public and ../art
 * - in-memory rooms, chat, presence (nothing is written to disk)
 * - Server-Sent Events for live room updates, POST for actions
 * - no database: an empty room is deleted together with its chat history
 */
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const ART_DIR = path.join(ROOT, "art");
const finishes = import('../public/finishes.mjs');
const plans = import('../public/room-plan.mjs');
function modelFiles() {
  return fs.readdirSync(path.join(PUBLIC_DIR, 'models'), { withFileTypes: true })
    .filter(f => f.isFile() && /\.glb$/i.test(f.name))
    .map(f => f.name).sort();
}
function cleanTags(input) {
  if (!Array.isArray(input)) return [];
  const tags=[];
  for (const value of input) {
    const tag=cleanText(value, 12).replace(/^#+/, '').trim();
    if (tag && !tags.some(t => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    if (tags.length===5) break;
  }
  return tags;
}
const PORT = Number(process.env.PORT || 5181);
const HOST = process.env.HOST || "127.0.0.1";

const CAPACITY = 12;
const MAX_ROOMS = 80;
const MAX_PLAYERS = 300;
const MAX_CHAT_LEN = 120;
const MAX_NAME_LEN = 12;
const MAX_ROOM_NAME_LEN = 16;
const DISCONNECT_GRACE_MS = 8000;
const PENDING_GRACE_MS = 20000;
const CHAT_INTERVAL_MS = 320;
const PRESENCE_MIN_MS = 60;
const INTERACT_MIN_MS = 120;
const MUSIC_MIN_MS = 500;
const VIDEO_MIN_MS = 500;
const FIREWORK_MIN_MS = 140;
const MAX_MUSIC_URL = 500;
const MAX_VIDEO_ITEMS = 30;
const DATA_DIR = process.env.CATLAMP_DATA || path.join(ROOT, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const SESSIONS_FILE = path.join(DATA_DIR, "sessions.json");
const STATE_FILE = path.join(DATA_DIR, "live-state.json");
const STATE_FRESH_MS = 30 * 60 * 1000;
const RESTORE_GRACE_MS = 30000;
const SNAPSHOT_INTERVAL_MS = 4000;
const GHOST_TTL_MS = 30 * 60 * 1000;
const GHOST_MAX = 400;
const ADMIN_TOKEN = process.env.CATLAMP_ADMIN_TOKEN || "";
let gracefulShutdown = null;

function computeAssetVersion() {
  const hash = crypto.createHash("sha1");
  const walk = (dir, base) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith(".") || entry.name === "music") continue;
      const rel = base ? `${base}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full, rel); continue; }
      if (!entry.isFile()) continue;
      try {
        const st = fs.statSync(full);
        hash.update(`${rel}:${st.size}:${Math.round(st.mtimeMs)}\n`);
      } catch (_) { /* skip unreadable */ }
    }
  };
  walk(PUBLIC_DIR, "");
  return hash.digest("hex").slice(0, 12);
}
// Changes whenever anything under public/ changes on disk at (re)boot.
const ASSET_VERSION = computeAssetVersion();
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const AUTH_WINDOW_MS = 60 * 1000;
const AUTH_MAX_ATTEMPTS = 20;
const USERNAME_RE = /^[A-Za-z0-9_\u4e00-\u9fa5]{2,16}$/;
const POSES = new Set(["walk", "idle", "sit", "loaf", "sleep", "jump"]);
const FIREWORK_KINDS = new Set(["burst", "ring", "double", "willow", "heart", "paw", "digits"]);

const THEMES = {
  rain: { label: "薄荷听雨" },
  lamp: { label: "奶油夜灯" },
  stars: { label: "雾蓝星夜" },
  morning: { label: "蜜桃清晨" },
  shelf: { label: "燕麦小屋" },
};
const THEME_IDS = Object.keys(THEMES);

const AVATARS = { cat: { label: "青柠猫" } };

/**
 * 五个主题共用同一套自绘房间布局（360x230 画布像素坐标），只是配色与窗景不同。
 * `kind: "box"` 标记可以钻进/盖上盖子的纸箱。
 */
const SPOTS = [
  { id: "bed", label: "床上", x: 98, y: 140, pose: "loaf", facing: 1 },
  { id: "bed_side", label: "床边", x: 134, y: 158, pose: "loaf", facing: -1 },
  { id: "rug_back", label: "地毯·后", x: 194, y: 150, pose: "loaf", facing: 1 },
  { id: "rug_left", label: "地毯·左", x: 160, y: 160, pose: "loaf", facing: 1 },
  { id: "rug_mid", label: "地毯·中", x: 194, y: 163, pose: "stand", facing: 1 },
  { id: "rug_front", label: "地毯·前", x: 180, y: 174, pose: "loaf", facing: 1 },
  { id: "desk", label: "书桌前", x: 226, y: 160, pose: "stand", facing: -1 },
  { id: "chair", label: "小圆凳上", x: 214, y: 146, pose: "loaf", facing: -1 },
  { id: "floor_left", label: "地板·左", x: 118, y: 177, pose: "stand", facing: 1 },
  { id: "floor_right", label: "地板·右", x: 260, y: 177, pose: "stand", facing: -1 },
  { id: "right_corner", label: "盆栽旁", x: 290, y: 172, pose: "stand", facing: -1 },
  { id: "box", label: "纸箱里", x: 142, y: 187, pose: "loaf", facing: 1, kind: "box" },
];
const THEME_SPOTS = Object.fromEntries(THEME_IDS.map((theme) => [theme, SPOTS]));
const spotsForTheme = (theme) => THEME_SPOTS[theme] || SPOTS;

const BLESSINGS = [
  "今天也要被温柔包围呀。",
  "慢慢来，一切都会好起来的。",
  "别忘了喝口水，照顾好自己。",
  "你认真生活的样子，在发光呢。",
  "愿你今天的烦恼都变成棉花糖。",
  "累了就歇一会儿，小屋的灯一直亮着。",
  "今天的你，也值得一朵小红花。",
  "你的专注会悄悄开花。",
  "下雨也没关系，这里有灯。",
  "希望今晚有好梦和小小惊喜。",
];

const BAD_PATTERNS = [
  /傻[逼比b]/i, /煞笔/, /沙比/, /操你/, /草泥马/, /去你妈/, /你麻痹/, /他妈的?/, /妈的/, /贱人/, /婊子/,
  /滚蛋/, /去死/, /死全家/, /脑残/, /智障/, /弱智/, /废物/, /人渣/, /变态/,
  /自杀/, /割腕/, /跳楼/, /杀你/, /弄死/, /强奸/, /强暴/, /约炮/, /裸聊/, /卖淫/, /嫖娼/,
  /毒品/, /冰毒/, /海洛因/, /贩毒/, /赌博/, /开赌/, /色情/, /黄片/, /黄网/,
  /\bfuck\w*\b/i, /\bshit\w*\b/i, /\bbitch\w*\b/i, /\basshole\w*\b/i, /\bslut\w*\b/i, /\bnigger\w*\b/i, /\brape\b/i,
];

/** rooms: Map<roomId, Room> */
const rooms = new Map();
/** ghosts: Map<`${roomId}:${pid}`, { token, player, room, until }> — lets a returning
 *  visitor reclaim the same room, seat and cat spot for GHOST_TTL_MS after leaving. */
const ghosts = new Map();
let nextMessageId = 1;
let nextTrackId = 1;

/* ------------------------------------------------------------------ */
/*  accounts (users.json + sessions.json under the data directory)     */
/* ------------------------------------------------------------------ */

let users = [];
let sessions = {};
let nextUserId = 1;
const authHits = new Map(); // ip -> { count, resetAt }

function loadAuthData() {
  try {
    const raw = JSON.parse(fs.readFileSync(USERS_FILE, "utf8"));
    if (Array.isArray(raw.users)) users = raw.users.filter((u) => u && u.id && u.username && u.salt && u.hash);
    if (Number.isFinite(raw.nextUserId)) nextUserId = Math.max(1, raw.nextUserId);
    else if (users.length) nextUserId = Math.max(...users.map((u) => u.id)) + 1;
  } catch (_) { /* first run */ }
  try {
    const raw = JSON.parse(fs.readFileSync(SESSIONS_FILE, "utf8"));
    if (raw && typeof raw === "object" && !Array.isArray(raw)) sessions = raw;
  } catch (_) { /* first run */ }
  const now = Date.now();
  for (const [token, s] of Object.entries(sessions)) {
    if (!s || !s.expiresAt || s.expiresAt <= now) delete sessions[token];
  }
}

function saveUsers() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(USERS_FILE, JSON.stringify({ nextUserId, users }, null, 2));
  } catch (err) { console.error("save users failed:", err.message); }
}

function saveSessions() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessions, null, 2));
  } catch (err) { console.error("save sessions failed:", err.message); }
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function verifyPassword(password, user) {
  try {
    const actual = crypto.scryptSync(password, user.salt, 64);
    const expected = Buffer.from(user.hash, "hex");
    return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
  } catch (_) { return false; }
}

function publicUser(u) {
  return { id: u.id, username: u.username, nickname: u.nickname, createdAt: u.createdAt };
}

function createSession(userId) {
  const token = crypto.randomBytes(24).toString("hex");
  sessions[token] = { userId, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS };
  saveSessions();
  return token;
}

function resolveSession(token) {
  if (typeof token !== "string" || !token) return null;
  const s = sessions[token];
  if (!s) return null;
  if (!s.expiresAt || s.expiresAt <= Date.now()) { delete sessions[token]; return null; }
  return users.find((u) => u.id === s.userId) || null;
}

function bearerToken(req, url) {
  const header = req.headers && req.headers.authorization ? String(req.headers.authorization) : "";
  if (/^Bearer\s+/i.test(header)) return header.replace(/^Bearer\s+/i, "").trim();
  return (url && url.searchParams.get("token")) || "";
}

function allowAuth(req) {
  const ip = (req.socket && req.socket.remoteAddress) || "unknown";
  const now = Date.now();
  const rec = authHits.get(ip);
  if (!rec || rec.resetAt <= now) { authHits.set(ip, { count: 1, resetAt: now + AUTH_WINDOW_MS }); return true; }
  if (rec.count >= AUTH_MAX_ATTEMPTS) return false;
  rec.count += 1;
  return true;
}

function createRoom({ name, theme, custom, createdBy, tags = [], plan = null, decor = null }) {
  const now = Date.now();
  const room = {
    id: crypto.randomBytes(4).toString("hex"),
    name,
    theme,
    tags, plan, decor,
    spots: spotsForTheme(theme),
    capacity: CAPACITY,
    custom: !!custom,
    createdBy: createdBy || null,
    createdAt: now,
    players: new Map(),
    messages: [],
    interactions: {},
    music: null,
    video: null,
  };
  rooms.set(room.id, room);
  return room;
}

function cleanText(input, maxLen, fallback = "") {
  if (typeof input !== "string") return fallback;
  const text = input.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return fallback;
  return Array.from(text).slice(0, maxLen).join("");
}

function randomName(themeLabel) {
  let base = themeLabel;
  const count = [...rooms.values()].filter((r) => r.name === base || r.name.startsWith(base + " · ")).length;
  return count ? `${base} · ${count + 1}` : base;
}

function finiteIn(value, lo, hi) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null;
}

function sanitizePresence(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const x = finiteIn(raw.x, -6, 6);
  const y = finiteIn(raw.y, -2, 7);
  const z = finiteIn(raw.z, -5, 5);
  if (x === null || y === null || z === null) return null;
  return {
    x, y, z,
    facingLeft: !!raw.facingLeft,
    moving: !!raw.moving,
    visible: raw.visible === undefined ? true : !!raw.visible,
    pose: POSES.has(raw.pose) ? raw.pose : "idle",
    frame: Math.max(0, Math.min(3, Math.round(Number(raw.frame) || 0))),
    seat: typeof raw.seat === "string" ? cleanText(raw.seat, 24) : "",
    covered: !!raw.covered,
    rest: !!raw.rest,
    focusLeft: Math.max(0, Math.min(180 * 60000, Math.round(Number(raw.focusLeft) || 0))),
  };
}

function sanitizeInteract(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.kind === "lamp" || raw.kind === "box") {
    const id = cleanText(raw.id, 48);
    if (!id) return null;
    const value = raw.kind === "box" ? finiteIn(raw.value, 0, 1) : (raw.value ? 1 : 0);
    if (value === null) return null;
    return { kind: raw.kind, id, value };
  }
  if (raw.kind === "hop") return { kind: "hop", id: "", value: 0 };
  return null;
}

function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    username: p.username || null,
    avatar: p.avatar,
    spot: p.spot,
    covered: !!p.covered,
    focusing: p.focusing,
    focusSince: p.focusSince,
    joinedAt: p.joinedAt,
    presence: p.presence,
  };
}

/**
 * Room music: only http(s) audio links are accepted. NetEase Cloud Music
 * song pages are rewritten to their public outer-mp3 endpoint (free tracks).
 */
function neteaseSongId(raw) {
  if (!/music\.163\.com/i.test(raw)) return "";
  // Outchain player: iframe embed snippet or the player URL itself (type=2 is a song).
  if (/outchain\/player/i.test(raw)) {
    const id = raw.match(/[?&]id=(\d+)/);
    const type = raw.match(/[?&]type=(\d+)/);
    if (id && (!type || type[1] === "2")) return id[1];
    return "";
  }
  // Song page: /song?id=..., /#/song?id=..., y.music.163.com/m/song?id=...
  if (/\/song(?:[?#/]|$)|#\/song/i.test(raw)) {
    const id = raw.match(/[?&]id=(\d+)/);
    return id ? id[1] : "";
  }
  return "";
}

function normalizeMusicUrl(input) {
  const raw = typeof input === "string" ? input.trim() : "";
  if (!raw || raw.length > MAX_MUSIC_URL) return "";
  const songId = neteaseSongId(raw);
  if (songId) return `https://music.163.com/song/media/outer/url?id=${songId}.mp3`;
  if (!/^https?:\/\//i.test(raw)) return "";
  return raw;
}

function musicTitle(input, url) {
  const given = cleanText(input, 80);
  if (given) return given;
  if (/music\.163\.com\/song\/media\/outer/i.test(url)) return "网易云音乐";
  try {
    const name = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() || "");
    const title = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_+-]+/g, " ").trim();
    if (title) return title.slice(0, 80);
  } catch (_) { /* noop */ }
  return "未命名曲目";
}

function musicPosition(music, now = Date.now()) {
  if (!music) return 0;
  const pos = music.playing ? music.position + (now - music.startedAt) / 1000 : music.position;
  return Math.max(0, Math.round(pos * 1000) / 1000);
}

function currentTrack(music) {
  return music && music.index >= 0 ? music.list[music.index] || null : null;
}

function publicMusic(music, now = Date.now()) {
  if (!music) return null;
  const track = currentTrack(music);
  return {
    list: music.list.map((t) => ({ id: t.id, url: t.url, title: t.title, by: t.by })),
    index: music.index,
    current: track ? { id: track.id, url: track.url, title: track.title, by: track.by } : null,
    playing: music.playing,
    repeat: music.repeat === "one" ? "one" : "all",
    position: musicPosition(music, now),
  };
}

/**
 * Room TV: Bilibili videos only. Accepts a video URL (bilibili.com/video/BV...),
 * an embed snippet, a bare BV/av id, or a b23.tv short link (resolved here).
 * Title and duration are filled from Bilibili's public view API when reachable.
 */
function bilibiliIds(raw) {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || text.length > MAX_MUSIC_URL) return null;
  const bv = text.match(/BV[0-9A-Za-z]{10}/);
  let aid = "";
  if (!bv) {
    const av = text.match(/(?:^|[^0-9A-Za-z])av(\d{1,12})\b/i) || text.match(/[?&]aid=(\d{1,12})\b/);
    if (av) aid = av[1];
  }
  if (!bv && !aid) return null;
  const p = text.match(/[?&]p=(\d{1,3})\b/);
  const page = p ? Math.max(1, Math.min(1000, Number(p[1]))) : 1;
  return { bvid: bv ? bv[0] : "", aid, page };
}

async function resolveShortLink(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4500);
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36" },
    });
    return res.url || "";
  } catch (_) {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

/* Direct media links (mp4/webm/ogg/m4v) play through the browser's native
   <video> element: no B站 iframe startup jitter, no per-user login needed,
   and sub-second room sync. The server only stores the URL; media bytes go
   straight from the source CDN to each client. */
const DIRECT_MEDIA_EXT = /\.(mp4|webm|ogg|ogv|m4v|mov)(?:[?#]|$)/i;
function directMediaUrl(raw) {
  let u;
  try { u = new URL(raw); } catch (_) { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!DIRECT_MEDIA_EXT.test(u.pathname)) return null;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local")
    || /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)
    || /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    || /^\[?::1\]?$/.test(host) || /^0+\./.test(host)) return null;
  return u.toString();
}

async function normalizeVideoInput(input) {
  const raw = typeof input === "string" ? input.trim() : "";
  if (!raw || raw.length > MAX_MUSIC_URL) return null;
  const direct = bilibiliIds(raw);
  if (direct) return direct;
  const media = directMediaUrl(raw);
  if (media) return { direct: media };
  const short = raw.match(/https?:\/\/(?:b23\.tv|bili2233\.cn)\/[0-9A-Za-z]+/i);
  if (!short) return null;
  const resolved = await resolveShortLink(short[0]);
  return resolved ? bilibiliIds(resolved) : null;
}

const BILI_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
let biliCookieCache = null;

/* Bilibili risk-controls bare datacenter requests (HTTP 412); anonymous
   buvid cookies from its public fingerprint endpoint make the view API work. */
async function bilibiliCookies(force = false) {
  if (!force && biliCookieCache && Date.now() - biliCookieCache.at < 6 * 3600 * 1000) {
    return biliCookieCache.value;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch("https://api.bilibili.com/x/frontend/finger/spi", {
      signal: ctrl.signal,
      headers: { "User-Agent": BILI_UA, "Accept": "application/json" },
    });
    if (!res.ok) return "";
    const json = await res.json();
    const b3 = json && json.data && json.data.b_3;
    if (!b3) return "";
    const value = `buvid3=${b3}; buvid4=${(json.data.b_4) || ""}`;
    biliCookieCache = { value, at: Date.now() };
    return value;
  } catch (_) {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBilibiliView(query, cookie) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const headers = {
      "User-Agent": BILI_UA,
      "Referer": "https://www.bilibili.com/",
      "Origin": "https://www.bilibili.com",
      "Accept": "application/json, text/plain, */*",
    };
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(`https://api.bilibili.com/x/web-interface/view?${query}`, {
      signal: ctrl.signal, headers,
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json && typeof json === "object" ? json : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBilibiliMeta(ids) {
  if (ids.direct) {
    let title = "";
    try { title = decodeURIComponent(new URL(ids.direct).pathname.split("/").pop() || ""); }
    catch (_) { /* keep generic title */ }
    return { title: cleanText(title.replace(/\.[^.]+$/, ""), 80) || "直链视频", duration: 0 };
  }
  const query = ids.bvid ? `bvid=${encodeURIComponent(ids.bvid)}` : `aid=${encodeURIComponent(ids.aid)}`;
  let json = await fetchBilibiliView(query, await bilibiliCookies());
  // Risk-controlled or expired fingerprint: refresh the anonymous cookie once.
  if (json && (json.code === -412 || json.code === -352)) {
    json = await fetchBilibiliView(query, await bilibiliCookies(true));
  }
  if (!json || json.code !== 0 || !json.data) return null;
  const data = json.data;
  const pages = Array.isArray(data.pages) ? data.pages : [];
  const page = pages.find((p) => Number(p.page) === ids.page);
  const duration = Number.isFinite(page?.duration) ? page.duration : data.duration;
  return {
    title: cleanText(data.title, 80),
    duration: Number.isFinite(duration) ? Math.max(0, Math.min(24 * 3600, Math.round(duration))) : 0,
  };
}

function videoPosition(video, now = Date.now()) {
  if (!video) return 0;
  const pos = video.playing ? video.position + (now - video.startedAt) / 1000 : video.position;
  return Math.max(0, Math.round(pos * 1000) / 1000);
}

function currentVideo(video) {
  return video && video.index >= 0 ? video.list[video.index] || null : null;
}

function publicVideoTrack(t) {
  return {
    id: t.id, bvid: t.bvid || "", aid: t.aid || "", page: t.page || 1,
    direct: t.direct || "",
    title: t.title, duration: t.duration || 0, by: t.by,
  };
}

function publicVideo(video, now = Date.now()) {
  if (!video) return null;
  const track = currentVideo(video);
  return {
    list: video.list.map(publicVideoTrack),
    index: video.index,
    current: track ? publicVideoTrack(track) : null,
    playing: !!video.playing,
    position: videoPosition(video, now),
    serverNow: now,
  };
}

function globalStats() {
  let online = 0;
  for (const room of rooms.values()) online += room.players.size;
  return { online, roomsCount: rooms.size };
}

function lobbySnapshot() {
  const list = [...rooms.values()]
    .map((r) => ({
      id: r.id,
      name: r.name,
      theme: r.theme,
      tags: r.tags,
      themeLabel: THEMES[r.theme].label,
      count: r.players.size,
      capacity: r.capacity,
      custom: r.custom,
      full: r.players.size >= r.capacity,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh"));
  return { ...globalStats(), capacity: CAPACITY, themes: THEMES, rooms: list };
}

function roomSnapshot(room) {
  return {
    id: room.id,
    name: room.name,
    theme: room.theme,
    tags: room.tags, plan: room.plan, decor: room.decor,
    themeLabel: THEMES[room.theme].label,
    capacity: room.capacity,
    custom: room.custom,
    spots: room.spots,
    interactions: room.interactions,
    music: publicMusic(room.music),
    video: publicVideo(room.video),
    players: [...room.players.values()].map(publicPlayer),
  };
}

function sseWrite(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch (_) {
    /* connection already gone */
  }
}

function broadcastRoom(room) {
  const payload = { room: roomSnapshot(room), ...globalStats() };
  for (const p of room.players.values()) {
    if (p.res) sseWrite(p.res, "room", payload);
  }
}

function broadcastChat(room, message) {
  for (const p of room.players.values()) {
    if (p.res) sseWrite(p.res, "chat", message);
  }
}

function broadcastPresence(room, p) {
  const payload = { pid: p.id, presence: p.presence, ts: Date.now() };
  for (const peer of room.players.values()) {
    if (peer.res && peer.id !== p.id) sseWrite(peer.res, "presence", payload);
  }
}

function broadcastInteract(room, message) {
  for (const p of room.players.values()) {
    if (p.res) sseWrite(p.res, "interact", message);
  }
}

function broadcastMusic(room) {
  const payload = { music: publicMusic(room.music) };
  for (const p of room.players.values()) {
    if (p.res) sseWrite(p.res, "music", payload);
  }
}

function broadcastVideo(room) {
  const payload = { video: publicVideo(room.video) };
  for (const p of room.players.values()) {
    if (p.res) sseWrite(p.res, "video", payload);
  }
}

function broadcastPlan(room) {
  const payload = { plan: room.plan || null, decor: room.decor || null };
  for (const p of room.players.values()) {
    if (p.res) sseWrite(p.res, "plan", payload);
  }
}

/* Fireworks are ephemeral: relay the burst to everyone except its sender. */
function broadcastFirework(room, payload, exceptPid) {
  for (const p of room.players.values()) {
    if (p.res && p.id !== exceptPid) sseWrite(p.res, "firework", payload);
  }
}

function deleteRoomIfEmpty(room) {
  if (room.players.size > 0) return false;
  // disband: the chat history of this session is intentionally dropped
  room.messages.length = 0;
  rooms.delete(room.id);
  return true;
}

function rememberGhost(room, player) {
  const key = `${room.id}:${player.id}`;
  ghosts.set(key, {
    until: Date.now() + GHOST_TTL_MS,
    token: player.token,
    player: {
      id: player.id, cid: player.cid || "", name: player.name, avatar: player.avatar,
      spot: player.spot, username: player.username || null, userId: player.userId || null,
      covered: !!player.covered, focusing: !!player.focusing, focusSince: player.focusSince || 0,
      focusUntil: player.focusUntil || 0, joinedAt: player.joinedAt, presence: player.presence || null,
    },
    room: {
      id: room.id, name: room.name, theme: room.theme, tags: room.tags,
      plan: room.plan || null, decor: room.decor || null, custom: !!room.custom,
      createdBy: room.createdBy || null, createdAt: room.createdAt, capacity: room.capacity,
      messages: room.messages.slice(), interactions: { ...room.interactions },
      music: room.music || null, video: room.video || null,
    },
  });
  while (ghosts.size > GHOST_MAX) ghosts.delete(ghosts.keys().next().value);
}

function removePlayer(room, pid, reason = "left") {
  const p = room.players.get(pid);
  if (!p) return false;
  // Keep a short-lived ghost so the owner can silently come back (refresh, update,
  // network drop) into the same seat and cat position. Explicit leave / replacement
  // by another tab should not be resurrected.
  if (reason !== "leave" && reason !== "replaced") rememberGhost(room, p);
  if (p.res) {
    sseWrite(p.res, "bye", { reason: reason === "leave" ? "left" : "kicked" });
    try { p.res.end(); } catch (_) { /* noop */ }
  }
  room.players.delete(pid);
  if (p.focusTimer) clearTimeout(p.focusTimer);
  if (p.pendingTimer) clearTimeout(p.pendingTimer);
  if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
  if (!deleteRoomIfEmpty(room)) broadcastRoom(room);
  return true;
}

function removeByCid(cid) {
  if (!cid) return;
  for (const room of [...rooms.values()]) {
    for (const p of [...room.players.values()]) {
      if (p.cid === cid) removePlayer(room, p.id, "replaced");
    }
  }
}

function pickFreeSpot(room) {
  const used = new Set([...room.players.values()].map((p) => p.spot));
  const free = room.spots.filter((s) => !used.has(s.id));
  return free.length ? free[Math.floor(Math.random() * free.length)].id : null;
}

function sanitizeChat(text) {
  const normalized = cleanText(text, 100000);
  if (!normalized) return { empty: true };
  if (Array.from(normalized).length > MAX_CHAT_LEN) return { tooLong: true };
  const blocked = BAD_PATTERNS.some((re) => re.test(normalized));
  if (blocked) return { text: BLESSINGS[Math.floor(Math.random() * BLESSINGS.length)], filtered: true };
  return { text: normalized, filtered: false };
}

/* ------------------------------------------------------------------ */
/* HTTP handling                                                       */
/* ------------------------------------------------------------------ */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".mjs": "text/javascript; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function fail(res, status, code, message) {
  sendJson(res, status, { ok: false, error: code, message });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 16384) {
        reject(Object.assign(new Error("body too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
        resolve(parsed);
      } catch (_) {
        reject(Object.assign(new Error("bad json"), { status: 400 }));
      }
    });
    req.on("error", (err) => reject(err));
  });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  // The site is 3D-only now: the root serves the 3D room page directly.
  if (rel === "/") rel = "/scene.html";
  let base, target;
  if (rel.startsWith("/art/")) {
    if (rel !== "/art/animals/cat_user_walk.png" && rel !== "/art/animals/cat_user_1x.png") {
      res.writeHead(404);
      return res.end("not found");
    }
    base = ART_DIR;
    target = path.resolve(ART_DIR, "." + rel.slice(4));
  } else {
    base = PUBLIC_DIR;
    target = path.resolve(PUBLIC_DIR, "." + rel);
  }
  if (target !== base && !target.startsWith(base + path.sep)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("forbidden");
  }
  fs.stat(target, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("not found");
    }
    const ext = path.extname(target).toLowerCase();
    const noStore = [".html", ".css", ".js", ".mjs"].includes(ext);
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Content-Length": st.size,
      "Cache-Control": noStore ? "no-store" : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(target).pipe(res);
  });
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  if (req.method === "GET" && pathname === "/api/models") {
    return sendJson(res, 200, { files: modelFiles() });
  }
  if (req.method === "GET" && pathname === "/api/lobby") {
    return sendJson(res, 200, lobbySnapshot());
  }
  if (req.method === "GET" && pathname === "/healthz") {
    return sendJson(res, 200, { ok: true, ...globalStats() });
  }
  if (req.method === "GET" && pathname === "/api/stream") {
    return openStream(req, res, url.searchParams);
  }
  if (req.method === "POST" && pathname === "/api/enter") {
    return handleEnter(req, res);
  }
  if (req.method === "POST" && pathname === "/api/resume") {
    return handleResume(req, res);
  }
  if (req.method === "GET" && pathname === "/api/version") {
    return sendJson(res, 200, { ok: true, version: ASSET_VERSION });
  }
  if (req.method === "POST" && pathname === "/api/act") {
    return handleAction(req, res);
  }
  if (req.method === "POST" && pathname === "/api/register") {
    return handleRegister(req, res);
  }
  if (req.method === "POST" && pathname === "/api/login") {
    return handleLogin(req, res);
  }
  if (req.method === "POST" && pathname === "/api/logout") {
    return handleLogout(req, res, url);
  }
  if (req.method === "GET" && pathname === "/api/me") {
    return handleMe(req, res, url);
  }
  if (req.method === "POST" && pathname === "/api/admin/shutdown") {
    // Graceful stop for deploys/tests: only enabled when an admin token is configured.
    if (!ADMIN_TOKEN || String(req.headers["x-admin-token"] || "") !== ADMIN_TOKEN) {
      return fail(res, 404, "NOT_FOUND", "没有这个接口");
    }
    sendJson(res, 200, { ok: true, shuttingDown: true });
    if (typeof gracefulShutdown === "function") setTimeout(gracefulShutdown, 30);
    return;
  }
  return fail(res, 404, "NOT_FOUND", "没有这个接口");
}

function openStream(req, res, params) {
  const roomId = params.get("room") || "";
  const pid = params.get("pid") || "";
  const token = params.get("token") || "";
  const room = rooms.get(roomId);
  const player = room && room.players.get(pid);
  if (!room || !player || !token || player.token !== token) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    sseWrite(res, "bye", { reason: "invalid" });
    return res.end();
  }
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 1500\n\n");
  if (player.res && player.res !== res) {
    try { player.res.end(); } catch (_) { /* noop */ }
  }
  player.res = res;
  player.connected = true;
  player.graceMs = 0;
  if (player.pendingTimer) { clearTimeout(player.pendingTimer); player.pendingTimer = null; }
  if (player.disconnectTimer) { clearTimeout(player.disconnectTimer); player.disconnectTimer = null; }
  sseWrite(res, "state", {
    room: roomSnapshot(room),
    you: pid,
    messages: room.messages,
    version: ASSET_VERSION,
    ...globalStats(),
  });
  broadcastRoom(room);

  const heartbeat = setInterval(() => {
    try { res.write(": ping\n\n"); } catch (_) { /* noop */ }
  }, 15000);
  req.on("close", () => {
    clearInterval(heartbeat);
    if (player.res !== res) return;
    player.res = null;
    player.connected = false;
    player.lastSeenAt = Date.now();
    if (!room.players.has(pid)) return;
    player.disconnectTimer = setTimeout(() => {
      if (room.players.get(pid) === player && !player.connected) {
        removePlayer(room, pid, "disconnect");
      }
    }, DISCONNECT_GRACE_MS);
  });
}

/* ------------------------------------------------------------------ */
/*  account handlers                                                    */
/* ------------------------------------------------------------------ */

async function handleRegister(req, res) {
  if (!allowAuth(req)) return fail(res, 429, "TOO_FAST", "试得太频繁了，过一会儿再来");
  let body;
  try { body = await readJsonBody(req); } catch (e) { return fail(res, e.status || 400, "BAD_REQUEST", "请求格式不对"); }
  const username = cleanText(body.username, 24);
  if (!USERNAME_RE.test(username)) {
    return fail(res, 400, "BAD_USERNAME", "用户名 2–16 位，只能含字母、数字、下划线或中文");
  }
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 6 || password.length > 64) return fail(res, 400, "BAD_PASSWORD", "密码至少 6 位");
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return fail(res, 409, "USER_TAKEN", "这个用户名已经被注册了");
  }
  const nickname = cleanText(body.nickname, MAX_NAME_LEN) || Array.from(username).slice(0, MAX_NAME_LEN).join("");
  const salt = crypto.randomBytes(16).toString("hex");
  const user = {
    id: nextUserId++, username, nickname, salt,
    hash: hashPassword(password, salt), createdAt: Date.now(),
  };
  users.push(user);
  saveUsers();
  const token = createSession(user.id);
  return sendJson(res, 200, { ok: true, token, user: publicUser(user) });
}

async function handleLogin(req, res) {
  if (!allowAuth(req)) return fail(res, 429, "TOO_FAST", "试得太频繁了，过一会儿再来");
  let body;
  try { body = await readJsonBody(req); } catch (e) { return fail(res, e.status || 400, "BAD_REQUEST", "请求格式不对"); }
  const username = cleanText(body.username, 24).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const user = users.find((u) => u.username.toLowerCase() === username);
  if (!user || !password || password.length > 64 || !verifyPassword(password, user)) {
    return fail(res, 401, "BAD_LOGIN", "用户名或密码不对");
  }
  const token = createSession(user.id);
  return sendJson(res, 200, { ok: true, token, user: publicUser(user) });
}

function handleMe(req, res, url) {
  const user = resolveSession(bearerToken(req, url));
  if (!user) return fail(res, 401, "NO_LOGIN", "还没有登录");
  return sendJson(res, 200, { ok: true, user: publicUser(user) });
}

async function handleLogout(req, res, url) {
  let token = bearerToken(req, url);
  try {
    const body = await readJsonBody(req);
    if (body && typeof body.token === "string" && body.token) token = body.token;
  } catch (_) { /* empty body is fine */ }
  if (token && sessions[token]) { delete sessions[token]; saveSessions(); }
  return sendJson(res, 200, { ok: true });
}

async function handleEnter(req, res) {
  let body;
  try { body = await readJsonBody(req); } catch (e) { return fail(res, e.status || 400, "BAD_REQUEST", "请求格式不对"); }
  const mode = ["random", "room", "create"].includes(body.mode) ? body.mode : "random";
  const avatar = Object.prototype.hasOwnProperty.call(AVATARS, body.avatar) ? body.avatar : null;
  if (!avatar) return fail(res, 400, "BAD_AVATAR", "这只小动物不在小屋里");
  const account = resolveSession(typeof body.token === "string" ? body.token : "");
  const name = account ? account.nickname : cleanText(body.name, MAX_NAME_LEN);
  if (!name) return fail(res, 400, "BAD_NAME", "先给自己起个小名字吧");
  const cid = typeof body.cid === "string" ? body.cid.slice(0, 64) : "";
  if (body.cid) removeByCid(cid);
  const total = globalStats().online;
  if (total >= MAX_PLAYERS) return fail(res, 503, "TOO_MANY", "小屋挤满了，等一会儿再来吧");

  let room;
  if (mode === "room") {
    room = rooms.get(String(body.roomId || ""));
    if (!room) return fail(res, 404, "ROOM_GONE", "这间小屋已经熄灯啦");
    if (room.players.size >= room.capacity) return fail(res, 409, "FULL", "这间小屋坐满啦，换一间试试");
  } else if (mode === "create") {
    if (rooms.size >= MAX_ROOMS) return fail(res, 503, "TOO_MANY_ROOMS", "小屋开得太多啦，等一间散场再开吧");
    const theme = THEME_IDS.includes(body.theme) ? body.theme : "rain";
    const roomName = cleanText(body.roomName, MAX_ROOM_NAME_LEN) || randomName(THEMES[theme].label);
    let plan = null;
    if (body.plan != null) {
      const { validatePlan } = await plans;
      try { plan = validatePlan(theme, body.plan, modelFiles()); }
      catch (e) { return fail(res, 400, "BAD_LAYOUT", e.message); }
    }
    room = createRoom({ name: roomName, theme, custom: true, createdBy: name, tags: cleanTags(body.tags), plan, decor:(await finishes).finish(body.decor) });
  } else {
    const avoid = typeof body.avoidRoom === "string" ? body.avoidRoom : "";
    const tag = cleanTags([body.tag])[0]?.toLowerCase();
    const candidates = [...rooms.values()].filter(r => r.players.size < r.capacity && r.id !== avoid &&
      (!tag || r.tags.some(t=>t.toLowerCase()===tag)));
    if (!candidates.length && (tag || body.existingOnly)) {
      return fail(res, 404, "NO_MATCH", "还没有符合条件的空位，试试其他标签或自己开一间吧");
    }
    if (candidates.length > 0) {
      // prefer rooms that already have someone in them, but keep it random
      const occupied = candidates.filter((r) => r.players.size > 0);
      const pool = occupied.length ? occupied : candidates;
      room = pool[Math.floor(Math.random() * pool.length)];
    } else {
      if (rooms.size >= MAX_ROOMS) return fail(res, 503, "TOO_MANY_ROOMS", "小屋开得太多啦，等一间散场再开吧");
      const theme = THEME_IDS[Math.floor(Math.random() * THEME_IDS.length)];
      room = createRoom({ name: randomName(THEMES[theme].label), theme, custom: false });
    }
  }
  if (!room) return fail(res, 500, "NO_ROOM", "没有找到空位，再试一次吧");

  const spotId = pickFreeSpot(room);
  if (!spotId) return fail(res, 409, "FULL", "这间小屋坐满啦，换一间试试");
  const spot = room.spots.find((s) => s.id === spotId);
  const pid = crypto.randomBytes(6).toString("hex");
  const token = crypto.randomBytes(18).toString("hex");
  const now = Date.now();
  const player = {
    id: pid, cid, token, name, avatar, spot: spotId,
    username: account ? account.username : null,
    userId: account ? account.id : null,
    covered: !!(spot && spot.kind === "box"),
    focusing: false, focusSince: 0, focusUntil: 0, joinedAt: now,
    lastSeenAt: now, graceMs: 0,
    lastChatAt: 0, connected: false, res: null,
    presence: null, lastPresenceAt: 0, lastInteractAt: 0, lastMusicAt: 0, lastVideoAt: 0, lastFireworkAt: 0,
    pendingTimer: null, disconnectTimer: null,
  };
  room.players.set(pid, player);
  player.pendingTimer = setTimeout(() => {
    if (!player.connected && room.players.get(pid) === player) removePlayer(room, pid, "timeout");
  }, PENDING_GRACE_MS);

  broadcastRoom(room);
  return sendJson(res, 200, { ok: true, pid, token, roomId: room.id, spot: spotId });
}

/**
 * Silent re-entry: a tab that was refreshed, auto-reloaded after an update, or
 * lost its stream can reclaim its old seat, cat presence and room state with the
 * token it saved locally. Works while the player still sits in the room, and for
 * GHOST_TTL_MS afterwards even if the room was already disbanded when empty.
 */
async function handleResume(req, res) {
  let body;
  try { body = await readJsonBody(req); } catch (e) { return fail(res, e.status || 400, "BAD_REQUEST", "请求格式不对"); }
  const roomId = String(body.roomId || "");
  const pid = String(body.pid || "");
  const token = typeof body.token === "string" ? body.token : "";
  if (!roomId || !pid || !token) return fail(res, 400, "BAD_REQUEST", "缺少身份信息");
  const now = Date.now();
  let room = rooms.get(roomId);
  const existing = room && room.players.get(pid);
  if (existing) {
    if (existing.token !== token) return fail(res, 403, "BAD_TOKEN", "身份对不上");
    return sendJson(res, 200, { ok: true, roomId: room.id, resumed: true });
  }
  const key = `${roomId}:${pid}`;
  const ghost = ghosts.get(key);
  if (!ghost || ghost.until <= now) {
    if (ghost) ghosts.delete(key);
    return fail(res, 404, "GONE", "这间小屋已经熄灯啦，重新选一间吧");
  }
  if (ghost.token !== token) return fail(res, 404, "GONE", "这间小屋已经熄灯啦，重新选一间吧");
  if (!room) {
    if (rooms.size >= MAX_ROOMS) return fail(res, 503, "TOO_MANY_ROOMS", "小屋开得太多啦，等一间散场再开吧");
    room = buildRoomShell(ghost.room, now);
    if (!room) { ghosts.delete(key); return fail(res, 404, "GONE", "这间小屋已经熄灯啦"); }
    rooms.set(room.id, room);
  }
  if (room.players.size >= room.capacity) return fail(res, 409, "FULL", "这间小屋坐满啦，换一间试试");
  const restored = buildRestoredPlayer(room, ghost.player, token);
  if (!restored) {
    if (!room.players.size) rooms.delete(room.id);
    return fail(res, 409, "FULL", "这间小屋坐满啦");
  }
  ghosts.delete(key);
  room.players.set(restored.id, restored);
  broadcastRoom(room);
  return sendJson(res, 200, { ok: true, roomId: room.id, resumed: true });
}

async function handleAction(req, res) {
  let body;
  try { body = await readJsonBody(req); } catch (e) { return fail(res, e.status || 400, "BAD_REQUEST", "请求格式不对"); }
  const room = rooms.get(String(body.roomId || ""));
  if (!room) return fail(res, 404, "ROOM_GONE", "这间小屋已经熄灯啦");
  const player = room.players.get(String(body.pid || ""));
  const token = typeof body.token === "string" ? body.token : "";
  if (!player || !token || player.token !== token) return fail(res, 403, "BAD_TOKEN", "你的座位好像被人挪走了，重进一下小屋吧");
  const type = body.type;

  if (type === "plan") {
    if (room.createdBy !== player.name) return fail(res, 403, "NOT_HOST", "只有房主能重新布置小屋哦");
    if (body.plan == null) return fail(res, 400, "BAD_LAYOUT", "布置内容为空");
    const { validatePlan } = await plans;
    try { room.plan = validatePlan(room.theme, body.plan, modelFiles()); }
    catch (e) { return fail(res, 400, "BAD_LAYOUT", e.message); }
    room.decor = (await finishes).finish(body.decor);
    broadcastPlan(room);
    broadcastRoom(room);
    return sendJson(res, 200, { ok: true });
  }

  if (type === "chat") {
    const now = Date.now();
    if (now - player.lastChatAt < CHAT_INTERVAL_MS) {
      return fail(res, 429, "TOO_FAST", "慢一点，小屋的墙在听呢");
    }
    const result = sanitizeChat(body.text);
    if (result.empty) return fail(res, 400, "EMPTY", "写点什么再发送吧");
    if (result.tooLong) return fail(res, 400, "TOO_LONG", `一条消息最多 ${MAX_CHAT_LEN} 个字`);
    player.lastChatAt = now;
    const message = {
      id: nextMessageId++,
      pid: player.id,
      name: player.name,
      avatar: player.avatar,
      text: result.text,
      ts: now,
      ...(result.filtered ? { blessing: true } : {}),
    };
    room.messages.push(message);
    if (room.messages.length > 100) room.messages.shift();
    broadcastChat(room, message);
    return sendJson(res, 200, { ok: true, id: message.id });
  }
  if (type === "move") {
    const spotId = String(body.spot || "");
    const spot = room.spots.find((s) => s.id === spotId);
    if (!spot) return fail(res, 400, "BAD_SPOT", "没有这个位置");
    const occupant = [...room.players.values()].find((p) => p.spot === spotId && p.id !== player.id);
    if (occupant) return fail(res, 409, "SPOT_TAKEN", "这个位置已经被占啦");
    const nextCovered = spot.kind === "box";
    if (player.spot !== spotId || player.covered !== nextCovered) {
      player.spot = spotId;
      player.covered = nextCovered;
      broadcastRoom(room);
    }
    return sendJson(res, 200, { ok: true, spot: spotId, covered: player.covered });
  }
  if (type === "cover") {
    if (player.spot !== "box") return fail(res, 400, "NOT_IN_BOX", "先钻进纸箱才能盖盖子哦");
    const next = body.covered === undefined ? !player.covered : !!body.covered;
    if (next !== player.covered) {
      player.covered = next;
      broadcastRoom(room);
    }
    return sendJson(res, 200, { ok: true, covered: player.covered });
  }
  if (type === "focus") {
    const now = Date.now();
    const until = Number.isFinite(body.until) ? Math.min(body.until, now + 180 * 60000) : null;
    const on = !!body.on && (until === null || until > now);
    clearTimeout(player.focusTimer);
    player.focusTimer = null;
    player.focusUntil = 0;
    if (on && until !== null) {
      player.focusUntil = until;
      player.focusTimer = setTimeout(() => {
        player.focusing = false;
        player.focusSince = 0;
        player.focusUntil = 0;
        player.focusTimer = null;
        broadcastRoom(room);
      }, until - now);
    }
    if (on !== player.focusing) {
      player.focusing = on;
      player.focusSince = on ? Date.now() : 0;
      broadcastRoom(room);
    }
    return sendJson(res, 200, { ok: true, focusing: player.focusing, focusSince: player.focusSince });
  }
  if (type === "presence") {
    const now = Date.now();
    const presence = sanitizePresence(body.presence || body);
    if (!presence) return fail(res, 400, "BAD_PRESENCE", "位置信息不对");
    if (now - player.lastPresenceAt < PRESENCE_MIN_MS) {
      return sendJson(res, 200, { ok: true, throttled: true });
    }
    player.lastPresenceAt = now;
    player.presence = presence;
    broadcastPresence(room, player);
    return sendJson(res, 200, { ok: true });
  }
  if (type === "interact") {
    const now = Date.now();
    const data = sanitizeInteract(body);
    if (!data) return fail(res, 400, "BAD_INTERACT", "不支持的互动");
    if (now - player.lastInteractAt < INTERACT_MIN_MS) {
      return sendJson(res, 200, { ok: true, throttled: true });
    }
    player.lastInteractAt = now;
    const key = data.kind === "hop" ? null : `${data.kind}:${data.id}`;
    if (key) room.interactions[key] = data.value;
    broadcastInteract(room, { pid: player.id, name: player.name, ...data });
    return sendJson(res, 200, { ok: true });
  }
  if (type === "music") {
    const now = Date.now();
    const action = String(body.action || "");
    if (!room.music) room.music = { list: [], index: -1, playing: false, position: 0, startedAt: 0, repeat: "all" };
    const m = room.music;

    if (action === "add") {
      if (now - player.lastMusicAt < MUSIC_MIN_MS) {
        return fail(res, 429, "TOO_FAST", "慢一点，刚加过一首");
      }
      const url = normalizeMusicUrl(body.url);
      if (!url) return fail(res, 400, "BAD_MUSIC", "请贴音频直链、网易云歌曲链接或网易云 iframe 播放器代码");
      if (m.list.length >= 30) return fail(res, 400, "LIST_FULL", "播放列表满啦（最多 30 首）");
      player.lastMusicAt = now;
      m.list.push({
        id: nextTrackId++,
        url,
        title: musicTitle(body.title, url),
        by: player.name,
        byPid: player.id,
      });
      broadcastMusic(room);
      return sendJson(res, 200, { ok: true, id: m.list[m.list.length - 1].id, music: publicMusic(m, now) });
    }

    if (action === "play") {
      if (!m.list.length) return fail(res, 400, "EMPTY_LIST", "播放列表还是空的，先加一首歌");
      if (body.id !== undefined) {
        const i = m.list.findIndex((t) => t.id === Number(body.id));
        if (i < 0) return fail(res, 404, "NO_TRACK", "这首歌已经不在列表里了");
        m.index = i;
        m.playing = true;
        m.position = 0;
        m.startedAt = now;
      } else if (m.index < 0) {
        m.index = 0;
        m.playing = true;
        m.position = 0;
        m.startedAt = now;
      } else if (!m.playing) {
        m.playing = true;
        m.startedAt = now;
      } else {
        return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
      }
      broadcastMusic(room);
      return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
    }

    if (action === "pause") {
      if (m.playing) {
        m.position = musicPosition(m, now);
        m.playing = false;
        m.startedAt = 0;
        broadcastMusic(room);
      }
      return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
    }

    if (action === "next" || action === "prev") {
      if (!m.list.length) return fail(res, 400, "EMPTY_LIST", "播放列表还是空的");
      const current = currentTrack(m);
      // Several tabs may report "ended" at once; only the first one moves on.
      if (body.from !== undefined && current && Number(body.from) !== current.id) {
        return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
      }
      const delta = action === "next" ? 1 : -1;
      m.index = m.index < 0
        ? (delta > 0 ? 0 : m.list.length - 1)
        : ((m.index + delta) % m.list.length + m.list.length) % m.list.length;
      m.playing = true;
      m.position = 0;
      m.startedAt = now;
      broadcastMusic(room);
      return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
    }

    if (action === "remove") {
      const i = m.list.findIndex((t) => t.id === Number(body.id));
      if (i < 0) return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
      m.list.splice(i, 1);
      if (!m.list.length) {
        m.index = -1;
        m.playing = false;
        m.position = 0;
        m.startedAt = 0;
      } else if (i < m.index) {
        m.index -= 1;
      } else if (i === m.index) {
        if (m.index >= m.list.length) m.index = 0;
        m.position = 0;
        if (m.playing) m.startedAt = now;
      }
      broadcastMusic(room);
      return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
    }

    if (action === "seek") {
      const track = currentTrack(m);
      if (!track) return fail(res, 404, "NO_TRACK", "现在还没有歌在放");
      const pos = Number(body.position);
      if (!Number.isFinite(pos) || pos < 0) return fail(res, 400, "BAD_POSITION", "进度不对");
      m.position = Math.min(pos, 24 * 3600);
      m.startedAt = now;
      broadcastMusic(room);
      return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
    }

    if (action === "repeat") {
      m.repeat = body.mode === "one" ? "one" : "all";
      broadcastMusic(room);
      return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
    }

    if (action === "clear") {
      m.list = [];
      m.index = -1;
      m.playing = false;
      m.position = 0;
      m.startedAt = 0;
      broadcastMusic(room);
      return sendJson(res, 200, { ok: true, music: publicMusic(m, now) });
    }

    return fail(res, 400, "BAD_ACTION", "不支持的音乐操作");
  }
  if (type === "video") {
    const now = Date.now();
    const action = String(body.action || "");
    if (!room.video) room.video = { list: [], index: -1, playing: false, position: 0, startedAt: 0 };
    const v = room.video;

    if (action === "add") {
      if (now - player.lastVideoAt < VIDEO_MIN_MS) {
        return fail(res, 429, "TOO_FAST", "慢一点，刚加过一个视频");
      }
      if (v.list.length >= MAX_VIDEO_ITEMS) {
        return fail(res, 400, "LIST_FULL", "放映单满啦（最多 30 个视频）");
      }
      const ids = await normalizeVideoInput(body.url);
      if (!ids) return fail(res, 400, "BAD_VIDEO", "请贴 B 站视频链接、b23.tv 短链或 .mp4/.webm 直链");
      player.lastVideoAt = now;
      const meta = await fetchBilibiliMeta(ids);
      if (rooms.get(room.id) !== room) return fail(res, 410, "GONE", "这间小屋已经熄灯啦");
      const title = cleanText(body.title, 80)
        || (meta && meta.title)
        || (ids.bvid ? `B 站视频 ${ids.bvid}` : ids.direct ? "直链视频" : `B 站视频 av${ids.aid}`);
      const track = {
        id: nextTrackId++,
        bvid: ids.bvid || "", aid: ids.aid || "", page: ids.page || 1,
        direct: ids.direct || "",
        title,
        duration: meta ? meta.duration : 0,
        by: player.name,
        byPid: player.id,
      };
      v.list.push(track);
      broadcastVideo(room);
      return sendJson(res, 200, { ok: true, id: track.id, video: publicVideo(v, now) });
    }

    if (action === "play") {
      if (!v.list.length) return fail(res, 400, "EMPTY_LIST", "放映单还是空的，先加一个 B 站视频");
      if (body.id !== undefined) {
        const i = v.list.findIndex((t) => t.id === Number(body.id));
        if (i < 0) return fail(res, 404, "NO_VIDEO", "这个视频已经不在放映单里了");
        v.index = i;
        v.playing = true;
        v.position = 0;
        v.startedAt = now;
      } else if (v.index < 0) {
        v.index = 0;
        v.playing = true;
        v.position = 0;
        v.startedAt = now;
      } else if (!v.playing) {
        v.playing = true;
        v.startedAt = now;
      } else {
        return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
      }
      broadcastVideo(room);
      return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
    }

    if (action === "pause") {
      if (v.playing) {
        v.position = videoPosition(v, now);
        v.playing = false;
        v.startedAt = 0;
        broadcastVideo(room);
      }
      return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
    }

    if (action === "next" || action === "prev") {
      if (!v.list.length) return fail(res, 400, "EMPTY_LIST", "放映单还是空的");
      const current = currentVideo(v);
      // Several tabs can notice the end at once; only the first one moves on.
      if (body.from !== undefined && current && Number(body.from) !== current.id) {
        return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
      }
      const delta = action === "next" ? 1 : -1;
      v.index = v.index < 0
        ? (delta > 0 ? 0 : v.list.length - 1)
        : ((v.index + delta) % v.list.length + v.list.length) % v.list.length;
      v.playing = true;
      v.position = 0;
      v.startedAt = now;
      broadcastVideo(room);
      return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
    }

    if (action === "remove") {
      const i = v.list.findIndex((t) => t.id === Number(body.id));
      if (i < 0) return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
      v.list.splice(i, 1);
      if (!v.list.length) {
        v.index = -1;
        v.playing = false;
        v.position = 0;
        v.startedAt = 0;
      } else if (i < v.index) {
        v.index -= 1;
      } else if (i === v.index) {
        if (v.index >= v.list.length) v.index = 0;
        v.position = 0;
        if (v.playing) v.startedAt = now;
      }
      broadcastVideo(room);
      return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
    }

    if (action === "seek") {
      const track = currentVideo(v);
      if (!track) return fail(res, 404, "NO_VIDEO", "现在还没有视频在放");
      const pos = Number(body.position);
      if (!Number.isFinite(pos) || pos < 0) return fail(res, 400, "BAD_POSITION", "进度不对");
      const max = track.duration > 0 ? track.duration : 24 * 3600;
      v.position = Math.min(pos, max);
      v.startedAt = now;
      broadcastVideo(room);
      return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
    }

    if (action === "clear") {
      v.list = [];
      v.index = -1;
      v.playing = false;
      v.position = 0;
      v.startedAt = 0;
      broadcastVideo(room);
      return sendJson(res, 200, { ok: true, video: publicVideo(v, now) });
    }

    return fail(res, 400, "BAD_ACTION", "不支持的电视操作");
  }
  if (type === "firework") {
    const now = Date.now();
    if (now - player.lastFireworkAt < FIREWORK_MIN_MS) {
      return sendJson(res, 200, { ok: true, throttled: true });
    }
    player.lastFireworkAt = now;
    const kind = FIREWORK_KINDS.has(body.kind) ? body.kind : "burst";
    const rawSeed = Number(body.seed);
    const seed = Number.isFinite(rawSeed) ? (Math.trunc(rawSeed) >>> 0) : ((Math.random() * 0xffffffff) >>> 0);
    const x = finiteIn(body.x, 0, 1);
    const y = finiteIn(body.y, 0, 1);
    broadcastFirework(room, { pid: player.id, name: player.name, kind, seed, x, y }, player.id);
    return sendJson(res, 200, { ok: true });
  }
  if (type === "leave") {
    removePlayer(room, player.id, "leave");
    return sendJson(res, 200, { ok: true, ...globalStats() });
  }
  return fail(res, 400, "BAD_ACTION", "不支持的操作");
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, "http://localhost"); } catch (_) {
    return fail(res, 400, "BAD_URL", "bad url");
  }
  if (url.pathname.startsWith("/api/") || url.pathname === "/healthz") {
    return handleApi(req, res, url).catch((err) => {
      console.error("api error:", err && err.message);
      if (!res.headersSent) fail(res, 500, "INTERNAL", "小屋的电灯闪了一下，再试试");
    });
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("method not allowed");
  }
  try {
    return serveStatic(req, res, url.pathname);
  } catch (_) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("bad path");
  }
});

// Sweep players who never managed to connect or whose tab vanished.
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, ghost] of ghosts) {
    if (ghost.until <= now) ghosts.delete(key);
  }
  for (const room of [...rooms.values()]) {
    for (const p of [...room.players.values()]) {
      if (!p.connected && !p.pendingTimer && now - p.lastSeenAt > (p.graceMs || DISCONNECT_GRACE_MS)) {
        removePlayer(room, p.id, "timeout");
      }
    }
  }
}, 5000);
sweeper.unref();

// Keep every client's video clock pinned to the server's clock. Without this,
// a single broadcast followed by local Date.now() drift lets viewers slowly
// fall out of sync (especially when their iframe starts seconds later).
const videoClock = setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.video?.playing) continue;
    let connected = false;
    for (const p of room.players.values()) if (p.res) { connected = true; break; }
    if (connected) broadcastVideo(room);
  }
}, 2000);
videoClock.unref();

// Periodic snapshot: survives crashes / hard kills without waiting for SIGTERM.
const snapshotTimer = setInterval(() => {
  if (!rooms.size) return;
  try { saveLiveState(); } catch (_) { /* disk hiccup; next tick retries */ }
}, SNAPSHOT_INTERVAL_MS);
snapshotTimer.unref();

/* ------------------------------------------------------------------ */
/*  live state snapshot: a quick restart keeps everyone in the room    */
/*  The old process writes rooms/players/chat/music to disk on SIGTERM, */
/*  the new process restores them and gives reconnecting tabs a grace.  */
/* ------------------------------------------------------------------ */

function saveLiveState() {
  const snapshot = {
    savedAt: Date.now(),
    nextMessageId,
    nextTrackId,
    rooms: [...rooms.values()].map((room) => ({
      id: room.id, name: room.name, theme: room.theme, tags: room.tags,
      plan: room.plan || null, decor: room.decor || null,
      custom: !!room.custom, createdBy: room.createdBy || null,
      createdAt: room.createdAt, capacity: room.capacity,
      messages: room.messages,
      interactions: room.interactions || {},
      music: room.music || null,
      video: room.video || null,
      players: [...room.players.values()].map((p) => ({
        id: p.id, cid: p.cid || "", token: p.token, name: p.name, avatar: p.avatar,
        spot: p.spot, username: p.username || null, userId: p.userId || null,
        covered: !!p.covered, focusing: !!p.focusing, focusSince: p.focusSince || 0,
        focusUntil: p.focusUntil || 0, joinedAt: p.joinedAt, presence: p.presence || null,
      })),
    })),
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(snapshot));
  fs.renameSync(tmp, STATE_FILE);
}

function buildRoomShell(meta, fallbackNow = Date.now()) {
  if (!meta || !meta.id || !THEME_IDS.includes(meta.theme)) return null;
  return {
    id: String(meta.id),
    name: cleanText(meta.name, MAX_ROOM_NAME_LEN) || randomName(THEMES[meta.theme].label),
    theme: meta.theme,
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    plan: meta.plan || null,
    decor: meta.decor || null,
    spots: spotsForTheme(meta.theme),
    capacity: Number.isFinite(meta.capacity) ? meta.capacity : CAPACITY,
    custom: !!meta.custom,
    createdBy: meta.createdBy || null,
    createdAt: meta.createdAt || fallbackNow,
    players: new Map(),
    messages: Array.isArray(meta.messages) ? meta.messages : [],
    interactions: meta.interactions && typeof meta.interactions === "object" ? meta.interactions : {},
    music: meta.music && Array.isArray(meta.music.list) ? meta.music : null,
    video: meta.video && Array.isArray(meta.video.list) ? meta.video : null,
  };
}

/** Rebuild a player from a snapshot/ghost record; re-arms the focus deadline. */
function buildRestoredPlayer(room, saved, token) {
  const now = Date.now();
  const spotValid = room.spots.some((s) => s.id === saved.spot);
  const spotTaken = [...room.players.values()].some((p) => p.spot === saved.spot);
  const spotId = spotValid && !spotTaken ? saved.spot : pickFreeSpot(room);
  const spot = room.spots.find((s) => s.id === spotId);
  if (!spot) return null;
  const player = {
    id: String(saved.id), cid: String(saved.cid || ""), token: String(token),
    name: String(saved.name),
    avatar: Object.prototype.hasOwnProperty.call(AVATARS, saved.avatar) ? saved.avatar : "cat",
    spot: spotId, username: saved.username || null, userId: saved.userId || null,
    covered: !!(spot.kind === "box"),
    focusing: !!saved.focusing, focusSince: saved.focusSince || 0, focusUntil: 0,
    joinedAt: saved.joinedAt || now, lastSeenAt: now, graceMs: RESTORE_GRACE_MS,
    lastChatAt: 0, connected: false, res: null,
    presence: saved.presence || null, lastPresenceAt: 0, lastInteractAt: 0, lastMusicAt: 0, lastVideoAt: 0,
    pendingTimer: null, disconnectTimer: null, focusTimer: null,
  };
  if (player.focusing) {
    const until = Number(saved.focusUntil) || 0;
    if (until > now) {
      player.focusUntil = until;
      player.focusTimer = setTimeout(() => {
        player.focusing = false;
        player.focusSince = 0;
        player.focusUntil = 0;
        player.focusTimer = null;
        broadcastRoom(room);
      }, until - now);
    } else {
      player.focusing = false;
      player.focusSince = 0;
    }
  }
  return player;
}

function restoreLiveState() {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
  } catch (_) {
    return false;
  }
  try { fs.unlinkSync(STATE_FILE); } catch (_) { /* noop */ }
  if (!raw || !Array.isArray(raw.rooms)) return false;
  if (!Number.isFinite(raw.savedAt) || Date.now() - raw.savedAt > STATE_FRESH_MS) return false;
  const now = Date.now();
  for (const item of raw.rooms) {
    if (!item || !item.id || rooms.has(item.id)) continue;
    const room = buildRoomShell(item, now);
    if (!room) continue;
    for (const saved of Array.isArray(item.players) ? item.players : []) {
      if (!saved || !saved.id || !saved.token || !saved.name) continue;
      const player = buildRestoredPlayer(room, saved, saved.token);
      if (player) room.players.set(player.id, player);
    }
    if (room.players.size) rooms.set(room.id, room);
  }
  if (Number.isFinite(raw.nextMessageId)) nextMessageId = Math.max(nextMessageId, raw.nextMessageId);
  if (Number.isFinite(raw.nextTrackId)) nextTrackId = Math.max(nextTrackId, raw.nextTrackId);
  for (const room of rooms.values()) {
    for (const m of room.messages) if (m && Number.isFinite(m.id)) nextMessageId = Math.max(nextMessageId, m.id + 1);
    if (room.music) for (const t of room.music.list) if (t && Number.isFinite(t.id)) nextTrackId = Math.max(nextTrackId, t.id + 1);
  }
  return rooms.size > 0;
}

function start() {
  server.listen(PORT, HOST, () => {
    console.log(`灯下小屋 ready: http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
  });
}

loadAuthData();

if (require.main === module) {
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    try { saveLiveState(); } catch (err) { console.error("save live state failed:", err.message); }
    for (const room of rooms.values()) {
      for (const p of room.players.values()) {
        if (p.res) { try { p.res.end(); } catch (_) { /* noop */ } }
      }
    }
    server.close(() => process.exit(0));
    if (typeof server.closeAllConnections === "function") {
      setTimeout(() => { try { server.closeAllConnections(); } catch (_) { /* noop */ } }, 120).unref();
    }
    setTimeout(() => process.exit(0), 600).unref();
  };
  gracefulShutdown = shutdown;
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  restoreLiveState();
  start();
}

module.exports = { server, start, rooms, SPOTS, THEME_SPOTS, THEMES, AVATARS };
