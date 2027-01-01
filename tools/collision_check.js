/* 全屋碰撞体积检查：逐件核对建模轮廓、旋转 OBB、WASD/点击走路、空中侧面、
   跳跃落地与嵌入恢复，重点复现扶手椅与茶几的穿模场景。 */
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const PORT = 5194;
const CDP_PORT = 9344;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CAT_RADIUS = 0.56;

function findBrowser() {
  for (const p of [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ]) if (fs.existsSync(p)) return p;
  throw new Error("no browser");
}
class CDP {
  constructor(u) { this.wsUrl = u; this.seq = 0; this.pending = new Map(); }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener("open", res, { once: true });
      this.ws.addEventListener("error", () => rej(new Error("ws")), { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.id) {
        const p = this.pending.get(m.id); if (!p) return;
        this.pending.delete(m.id);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}
async function evalJs(cdp, code) {
  const body = /^\s*return\b/.test(code) ? code : "return " + code;
  const r = await cdp.send("Runtime.evaluate", {
    expression: "(() => {const $ = id => document.getElementById(id);" + body + "})()",
    returnByValue: true, awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "page error");
  return r.result.value;
}
async function navigate(cdp, url) {
  await new Promise((resolve) => {
    const mh = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === "Page.loadEventFired") { cdp.ws.removeEventListener("message", mh); resolve(); }
    };
    cdp.ws.addEventListener("message", mh);
    cdp.send("Page.navigate", { url });
    setTimeout(resolve, 15000);
  });
}
async function waitFor(cdp, expr, label, tries = 100) {
  for (let i = 0; i < tries; i++) {
    if (await evalJs(cdp, "return " + expr)) return;
    await sleep(120);
  }
  const state = await evalJs(cdp, "return {cat:__scene.getCatState?.(), perched:__scene.getInteraction?.().perched}").catch(() => null);
  throw new Error("timeout: " + label + " state=" + JSON.stringify(state));
}
async function waitHttp(url, tries = 100) {
  for (let i = 0; i < tries; i++) {
    try { if ((await fetch(url)).ok) return; } catch (_) {}
    await sleep(150);
  }
  throw new Error("timeout http: " + url);
}
async function shot(cdp, name) {
  const r = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(__dirname, "..", "shots", name), Buffer.from(r.data, "base64"));
}
async function key(cdp, type, k, code = k) {
  await evalJs(cdp, `window.dispatchEvent(new KeyboardEvent('${type}', { key: '${k}', code: '${code}', bubbles: true })); return true;`);
}

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-col-data-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "lamp-col-prof-"));
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", CATLAMP_DATA: dataDir }, stdio: "ignore",
  });
  const browser = spawn(findBrowser(), [
    "--headless=new", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync",
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
    "--ignore-gpu-blocklist", "--enable-webgl", "--enable-unsafe-swiftshader",
    `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`,
    "--window-size=1200,800", "about:blank",
  ], { stdio: "ignore" });
  let pass = 0;
  const check = (name, ok, extra = "") => {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
    if (!ok) throw new Error("check failed: " + name);
    pass++;
  };
  let cdp;
  try {
    await waitHttp(`${BASE}/api/version`);
    await waitHttp(`http://127.0.0.1:${CDP_PORT}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    cdp = new CDP(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await navigate(cdp, BASE);
    await waitFor(cdp, "!!window.__scene?.getAnimals()", "scene ready");
    await sleep(600);

    /* 1) 全屋每一件地面家具：中心与四边内缩都在碰撞体积内，外扩后放行 */
    const volumes = {};
    for (const theme of ["rain", "lamp", "stars", "morning", "shelf"]) {
      volumes[theme] = await evalJs(cdp, `(() => {
        __scene.setTheme('${theme}');
        return __scene.getFurniture().obstacles
          .filter(o => !o.id.includes(':part'))
          .map(o => ({...o}));
      })()`);
      await sleep(60);
    }
    const solidTypes = new Set(["bed","desk","stool","cushion","plant","box","bookshelf",
      "armchair","table","telescope","floorLamp","recordPlayer"]);
    let checkedPieces = 0;
    const gaps = [];
    for (const [theme, obs] of Object.entries(volumes)) {
      // Match against layout types from the browser for certainty.
      const layout = await evalJs(cdp, `(() => {
        __scene.setTheme('${theme}');
        return __scene.getFurniture().layout.map(i => ({id:i.id, type:i.type}));
      })()`);
      const typeById = Object.fromEntries(layout.map(i => [i.id, i.type]));
      for (const ob of obs) {
        const type = typeById[ob.id];
        if (!type || !solidTypes.has(type)) continue;
        checkedPieces++;
        const c = Math.cos(ob.ry || 0), s = Math.sin(ob.ry || 0);
        const world = (lx, lz) => ({ x: ob.x + lx * c + lz * s, z: ob.z - lx * s + lz * c });
        const samples = [world(0, 0)];
        if (ob.type === 'box') {
          samples.push(world(ob.hx - 0.08, 0), world(-(ob.hx - 0.08), 0),
            world(0, ob.hz - 0.08), world(0, -(ob.hz - 0.08)));
        } else {
          samples.push(world(ob.r - 0.08, 0), world(-(ob.r - 0.08), 0),
            world(0, ob.r - 0.08), world(0, -(ob.r - 0.08)));
        }
        const states = await evalJs(cdp, `return ${JSON.stringify(samples)}.map(p => __scene.isBlocked(p.x, p.z));`);
        if (states.some(v => !v)) gaps.push(`${theme}/${ob.id}`);
      }
    }
    check("五套主题全部地面家具体积覆盖建模轮廓", gaps.length === 0 && checkedPieces >= 40,
      `pieces=${checkedPieces} gaps=${JSON.stringify(gaps)}`);

    /* 2) 旋转家具使用真实 OBB，而非轴对齐外包（stars 的扶手椅转 0.6rad） */
    await evalJs(cdp, "__scene.setTheme('stars');");
    await sleep(200);
    const obb = await evalJs(cdp, `return (() => {
      const ob = __scene.getFurniture().obstacles.find(o => o.id === 'armchair');
      if (!ob) return null;
      const c = Math.cos(ob.ry), s = Math.sin(ob.ry);
      const aabbHx = ob.hx*Math.abs(c) + ob.hz*Math.abs(s);
      const aabbHz = ob.hx*Math.abs(s) + ob.hz*Math.abs(c);
      const corner = { x: ob.x - aabbHx - 0.05, z: ob.z - aabbHz - 0.05 };
      return {
        ry: ob.ry, aabbHx, aabbHz, corner,
        blocked: __scene.isBlocked(corner.x, corner.z),
        oldAabbWouldBlock: Math.abs(corner.x-ob.x) < aabbHx + 0.56 &&
                           Math.abs(corner.z-ob.z) < aabbHz + 0.56,
      };
    })()`);
    check("旋转扶手椅按真实朝向碰撞（不按 AABB 外包）",
      !!obb && Math.abs(obb.ry) > 0.5 && !obb.blocked && obb.oldAabbWouldBlock, JSON.stringify(obb));

    /* 3) WASD 正面走向扶手椅：被挡在扶手外，不穿进椅子 */
    await evalJs(cdp, "__scene.setTheme('lamp');");
    await sleep(200);
    const chair = await evalJs(cdp, `return (() => {
      const ob = __scene.getFurniture().obstacles.find(o => o.id === 'armchair');
      return {x: ob.x, z: ob.z};
    })()`);
    await evalJs(cdp, `(() => { __scene.setView(0,58,1); __scene.setCatPose(null); __scene.setCatForTest(${chair.x}, ${chair.z + 1.9}); })()`);
    await sleep(100);
    await key(cdp, 'keydown', 'w');
    await sleep(950);
    await key(cdp, 'keyup', 'w');
    await sleep(120);
    const walkChair = await evalJs(cdp, `(() => {
      const s = __scene.getCatState();
      return {x:s.x, z:s.z, y:s.y, blocked:__scene.isBlocked(s.x,s.z), dist:Math.hypot(s.x-(${chair.x}),s.z-(${chair.z}))};
    })()`);
    check("WASD 走向扶手椅被挡住（不穿椅子）",
      !walkChair.blocked && walkChair.z > chair.z + 0.7 && walkChair.dist > 1.0, JSON.stringify(walkChair));

    /* 4) 点击地板穿过茶几：寻路绕开圆形桌面 */
    const table = await evalJs(cdp, `return (() => {
      const ob = __scene.getFurniture().obstacles.find(o => o.id === 'table');
      return {x: ob.x, z: ob.z, r: ob.r};
    })()`);
    const passedThrough = await evalJs(cdp, `(async () => {
      __scene.setCatForTest(${table.x - 2.2}, ${table.z + 1.8});
      await __scene.moveAnimal('cat', ${table.x + 1.0}, ${table.z - 1.4});
      const s = __scene.getCatState();
      return {x:s.x, z:s.z, blocked:__scene.isBlocked(s.x,s.z),
        dist:Math.hypot(s.x-(${table.x}),s.z-(${table.z}))};
    })()`);
    check("点击寻路绕开茶几（不穿桌面）",
      !passedThrough.blocked && passedThrough.dist >= table.r + CAT_RADIUS - 0.04,
      JSON.stringify(passedThrough));

    /* 5) 空中侧面：低于桌面高度不能水平进入茶几，高于桌面才允许飞过 */
    const airSide = await evalJs(cdp, `(() => ({
      low: __scene.isBlocked(${table.x}, ${table.z + 1.0}, 0.9),
      high: __scene.isBlocked(${table.x}, ${table.z + 1.0}, 1.6),
    }))()`);
    check("空中按高度区分桌面侧面与顶部", airSide.low === true && airSide.high === false, JSON.stringify(airSide));

    /* 6) 跳上茶几再走出边缘落地：不嵌进桌腿/桌面内部（用户图 2 场景） */
    await evalJs(cdp, `(() => { __scene.setView(0,58,1); __scene.setCatPose(null); __scene.setCatForTest(${table.x}, ${table.z + 1.55}); })()`);
    await sleep(120);
    await key(cdp, 'keydown', 'w');
    await key(cdp, 'keydown', ' ', 'Space');
    await sleep(500);
    await key(cdp, 'keyup', 'w');
    await waitFor(cdp, "__scene.getInteraction().perched.cat === 'table'", "跳上茶几", 80);
    await key(cdp, 'keydown', 's');
    await waitFor(cdp, "!__scene.getInteraction().perched.cat && !__scene.getInteraction().climbBusy && Math.abs(__scene.getCatState().y - __scene.getCatState().floorY) < 0.05", "从茶几边缘落到地面", 100);
    await key(cdp, 'keyup', 's');
    await sleep(220);
    const tableLand = await evalJs(cdp, `(() => {
      const s = __scene.getCatState();
      return {x:s.x, y:s.y, z:s.z, blocked:__scene.isBlocked(s.x,s.z),
        dist:Math.hypot(s.x-(${table.x}),s.z-(${table.z}))};
    })()`);
    await evalJs(cdp, "__scene.setView(28, 62, 1.9);");
    await sleep(450);
    await shot(cdp, "collision-table.png");
    check("茶几上走下边缘后落地不穿模",
      !tableLand.blocked && tableLand.dist >= table.r + CAT_RADIUS - 0.05, JSON.stringify(tableLand));

    /* 7) 跳上扶手椅再走出边缘落地：不嵌进座椅/扶手（用户图 1 场景） */
    // Start from the chair's true local front centre (ry=-0.3), clear of the armrests.
    const chairFront = await evalJs(cdp, `(() => {
      const g = __scene.getFurnitureItem('armchair');
      const p = g.localToWorld(new (g.position.constructor)(0, 0, 1.5));
      return {x:p.x, z:p.z};
    })()`);
    await evalJs(cdp, `(() => { __scene.setView(0,58,1); __scene.setCatPose(null); __scene.setCatForTest(${chairFront.x}, ${chairFront.z}); })()`);
    await sleep(120);
    await key(cdp, 'keydown', 'w');
    await key(cdp, 'keydown', ' ', 'Space');
    await sleep(560);
    await key(cdp, 'keyup', 'w');
    await waitFor(cdp, "__scene.getInteraction().perched.cat === 'armchair'", "跳上扶手椅", 80);
    await key(cdp, 'keydown', 's');
    await waitFor(cdp, "!__scene.getInteraction().perched.cat && !__scene.getInteraction().climbBusy && Math.abs(__scene.getCatState().y - __scene.getCatState().floorY) < 0.05", "从扶手椅边缘落到地面", 100);
    await key(cdp, 'keyup', 's');
    await sleep(220);
    const chairLand = await evalJs(cdp, `(() => {
      const s = __scene.getCatState();
      const obs = __scene.getObstacles();
      const hit = obs.filter(o => {
        if (s.y >= (o.topY ?? 2.5) - 0.04) return false;
        if (o.type === 'circle') return Math.hypot(s.x-o.x,s.z-o.z) <= o.r + (o.pad ?? 0.56);
        const c=Math.cos(o.ry||0), sn=Math.sin(o.ry||0), dx=s.x-o.x, dz=s.z-o.z;
        return Math.abs(dx*c-dz*sn) <= o.hx+(o.pad ?? 0.56) && Math.abs(dx*sn+dz*c) <= o.hz+(o.pad ?? 0.56);
      }).map(o => o.id);
      return {x:s.x, y:s.y, z:s.z, blocked:__scene.isBlocked(s.x,s.z), hit};
    })()`);
    await evalJs(cdp, "__scene.setView(18, 62, 1.9);");
    await sleep(450);
    await shot(cdp, "collision-armchair.png");
    check("扶手椅上走下边缘后落地不穿模",
      !chairLand.blocked && chairLand.hit.length === 0, JSON.stringify(chairLand));

    /* 8) 嵌入恢复：被强行放进任何实体内部，下一帧自动推出 */
    const recover = [];
    for (const id of ['armchair', 'table', 'bookshelf', 'desk']) {
      const p = await evalJs(cdp, `(() => {
        const ob = __scene.getFurniture().obstacles.find(o => o.id === '${id}');
        __scene.setCatForTest(ob.x, ob.z, 0.032);
        return {x:ob.x, z:ob.z};
      })()`);
      await sleep(180);
      const s = await evalJs(cdp, `(() => {
        const st = __scene.getCatState();
        return {x:st.x, z:st.z, blocked:__scene.isBlocked(st.x,st.z)};
      })()`);
      recover.push({ id, pushed: Math.hypot(s.x - p.x, s.z - p.z), blocked: s.blocked });
    }
    check("嵌入家具后自动推出到实体外",
      recover.every(r => !r.blocked && r.pushed > 0.4), JSON.stringify(recover));

    console.log(`COLLISION CHECK ALL PASS (${pass} checks)`);
  } finally {
    if (cdp?.ws) cdp.ws.close();
    try { browser.kill(); } catch (_) {}
    try { server.kill(); } catch (_) {}
    await sleep(300);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

main().catch((err) => {
  console.error("COLLISION CHECK FAILED:", err && err.stack || err);
  process.exit(1);
});
