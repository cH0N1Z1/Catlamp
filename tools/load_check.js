/* 并发压测：模拟 N 个玩家(分房、SSE、presence 100ms 上报、聊天)，
 * 测量聊天/presence 广播延迟、连接稳定性与服务器 CPU/内存。
 * 注意：server 硬上限 MAX_PLAYERS=300 / MAX_ROOMS=80。
 * 用法：node tools/load_check.js [maxPlayers]
 */
"use strict";
const { spawn, execSync } = require("node:child_process");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5192;
const HOST = "127.0.0.1";
const BASE = `http://${HOST}:${PORT}`;
const ROOM_SIZE = 8;
const STEPS = [10, 50, 100, 200, 300, 310];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const percent = (arr, p) => {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const keepAlive = new http.Agent({ keepAlive: true, maxSockets: 600 });

function post(urlPath, body) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const payload = JSON.stringify(body);
    const req = http.request(`${BASE}${urlPath}`, {
      method: "POST", agent: keepAlive,
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) },
    }, (res) => {
      let buf = "";
      res.on("data", (d) => { buf += d; });
      res.on("end", () => {
        let j = null;
        try { j = JSON.parse(buf); } catch {}
        resolve({ ok: res.statusCode === 200, status: res.statusCode, json: j, ms: performance.now() - t0 });
      });
    });
    req.on("error", reject);
    req.end(payload);
  });
}

function openStream(params, onEvent) {
  return new Promise((resolve, reject) => {
    const req = http.request(`${BASE}/api/stream?` + new URLSearchParams(params), { agent: new http.Agent({ keepAlive: false }) }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error("stream " + res.statusCode)); }
      let buf = "";
      res.on("data", (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
          const em = chunk.match(/event: (.*)/);
          const dm = chunk.match(/data: (.*)/);
          if (!em) continue;
          let data = null;
          try { data = dm ? JSON.parse(dm[1]) : null; } catch { data = null; }
          onEvent(em[1].trim(), data);
        }
      });
      res.on("end", () => onEvent("__closed", null));
      res.on("error", () => onEvent("__closed", null));
      resolve(res);
    });
    req.on("error", reject);
    req.end();
  });
}

class Client {
  constructor(i) {
    this.i = i; this.name = "压测员u" + i; this.alive = false; this.closed = false;
    this.chatLat = []; this.presLat = []; this.presPost = [];
    this.lastChatSentAt = 0; this.watchSentAt = 0; this.watchPid = null;
  }
  async enter(roomId) {
    const body = roomId ? { mode: "room", roomId, name: this.name, avatar: "cat" } : { mode: "create", theme: "rain", roomName: "压力房" + this.i, name: this.name, avatar: "cat" };
    const r = await post("/api/enter", body);
    if (!r.ok) throw new Error("enter " + r.status + " " + (r.json?.message || ""));
    this.pid = r.json.pid; this.token = r.json.token; this.roomId = r.json.roomId;
    return r.json.roomId;
  }
  async connect() {
    openStream({ room: this.roomId, pid: this.pid, token: this.token }, (type, data) => {
      if (type === "__closed") { this.alive = false; this.closed = true; return; }
      if (type === "chat" && data && data.pid !== this.pid && data.ts) {
        // 同机压测：服务器事件时间戳与本地时钟一致
        this.chatLat.push(Date.now() - data.ts);
      }
      if (type === "presence" && data?.pid === this.watchPid && data.ts) {
        this.presLat.push(Date.now() - data.ts);
      }
    }).then(() => { this.alive = true; }).catch((e) => { this.alive = false; this.closed = true; this.err = e.message; });
  }
  async act(type, data = {}) { return post("/api/act", { roomId: this.roomId, pid: this.pid, token: this.token, type, ...data }); }
  startPresence() {
    let flip = false;
    this.presTimer = setInterval(async () => {
      if (this.closed) { clearInterval(this.presTimer); return; }
      flip = !flip;
      const r = await this.act("presence", { presence: { x: flip ? 1.5 : 1.6, y: 0.032, z: 2 + (this.i % 5), facingLeft: flip, moving: flip, visible: true, pose: flip ? "walk" : "idle", frame: 0, seat: "", covered: false, rest: true, focusLeft: 0 } }).catch((e) => { if (!this.presErrs) this.presErrs = 0; if (this.presErrs < 3) { this.presErrs++; console.log("presence err", this.i, e.message, e.code); } return null; });
      if (r) this.presPost.push(r.ms);
    }, 100);
  }
}

function serverStats(pid) {
  try {
    const out = execSync(`powershell -NoProfile -Command "(Get-Process -Id ${pid} | Select-Object CPU,WorkingSet64 | ConvertTo-Json -Compress)"`, { encoding: "utf8", timeout: 8000 });
    const j = JSON.parse(out.trim());
    const cpu = typeof j.CPU === "number" ? j.CPU : j.CPU?.CPU;
    const ws = typeof j.WorkingSet64 === "number" ? j.WorkingSet64 : j.WorkingSet64?.WorkingSet64;
    return { cpuSec: cpu, wsMB: ws / 1048576 };
  } catch { return { cpuSec: NaN, wsMB: NaN }; }
}

async function main() {
  const maxPlayers = Number(process.argv[2]) || 310;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-load-"));
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], { env: { ...process.env, PORT: String(PORT), HOST, CATLAMP_DATA: dataDir }, stdio: "ignore" });
  const clients = [];
  const roomIds = [];
  try {
    for (let i = 0; i < 150; i++) { try { if ((await post("/api/version", {})).ok) break; } catch {} await sleep(100); }
    console.log(`并发压测开始: 上限 ${maxPlayers} 人, 每房 ${ROOM_SIZE} 人 (服务器硬上限 300)\n`);
    for (const target of STEPS) {
      if (target > maxPlayers) break;
      let enterFails = 0;
      const t0 = performance.now();
      while (clients.length < target) {
        const c = new Client(clients.length);
        try {
          const roomIdx = Math.floor(clients.length / ROOM_SIZE);
          let roomId = roomIds[roomIdx];
          if (!roomId) roomId = await c.enter(null);
          else await c.enter(roomId);
          if (!roomIds[roomIdx]) roomIds[roomIdx] = c.roomId;
          await c.connect();
          c.startPresence();
          clients.push(c);
        } catch (e) {
          enterFails++;
          if (e.message.includes("503") || e.message.includes("挤满")) {
            console.log(`  (${clients.length} 人后达到服务器上限: ${e.message})`);
            break;
          }
          if (enterFails > 8) break;
          await sleep(150);
        }
      }
      await sleep(6000);
      const alive = clients.filter((c) => c.alive && !c.closed);
      const watcher = alive[0];
      alive.forEach((c) => { c.chatLat.length = 0; c.presLat.length = 0; c.watchPid = watcher ? watcher.pid : null; c.presPost.length = 0; });
      let chatSeq = 0;
      const chatTimer = setInterval(async () => {
        const sender = alive[(chatSeq++) % Math.min(alive.length, 40)];
        if (!sender?.alive) return;
        sender.lastChatSentAt = performance.now();
        try { await sender.act("chat", { text: "压测 " + Date.now() % 100000 }); } catch {}
      }, 700);
      const presTimer = setInterval(async () => {
        if (!watcher?.alive) return;
        watcher.watchSentAt = performance.now();
        try { await watcher.act("presence", { presence: { x: Math.random() * 4, y: 0.032, z: Math.random() * 4, facingLeft: true, moving: true, visible: true, pose: "walk", frame: 1, seat: "", covered: false, rest: true, focusLeft: 0 } }); } catch {}
      }, 1500);
      const mark = performance.now();
      const cpu0 = serverStats(server.pid);
      await sleep(8000);
      clearInterval(chatTimer); clearInterval(presTimer);
      const allChat = alive.flatMap((c) => c.chatLat);
      const allPres = alive.filter((c) => c !== watcher).flatMap((c) => c.presLat);
      const presPost = alive.flatMap((c) => c.presPost);
      const cpu1 = serverStats(server.pid);
      const dt = (performance.now() - mark) / 1000;
      const cpuCores = (cpu1.cpuSec - cpu0.cpuSec) / dt;
      const enterTime = ((performance.now() - t0) / 1000).toFixed(1);
      console.log(`=== ${target} 人 (在线 ${alive.length}, 掉线/失败 ${target - alive.length}, 进场耗时 ${enterTime}s) ===`);
      console.log(`  聊天广播延迟   p50=${percent(allChat, 50)?.toFixed(0)}ms  p95=${percent(allChat, 95)?.toFixed(0)}ms  样本=${allChat.length}`);
      console.log(`  位置广播延迟   p50=${percent(allPres, 50)?.toFixed(0)}ms  p95=${percent(allPres, 95)?.toFixed(0)}ms  样本=${allPres.length}`);
      console.log(`  presence POST  p50=${percent(presPost, 50)?.toFixed(0)}ms  p95=${percent(presPost, 95)?.toFixed(0)}ms`);
      console.log(`  服务器: CPU≈${cpuCores.toFixed(2)} 核  内存=${cpu1.wsMB.toFixed(0)}MB\n`);
    }
    const end = serverStats(server.pid);
    console.log(`结束: 服务器内存 ${end.wsMB.toFixed(0)}MB`);
  } finally {
    for (const c of clients) { try { c.ctrl?.abort?.(); } catch {} clearInterval(c.presTimer); }
    keepAlive.destroy();
    server.kill();
    await sleep(500);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
