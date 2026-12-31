/* 灯下小屋 · 服务端流程测试（零依赖） */
"use strict";

const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

const PORT = 5199;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let child = null;
const openStreams = [];

function must(cond, message) {
  if (!cond) throw new Error(message);
}

async function waitServer() {
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/healthz`);
      if (res.ok) return;
    } catch (_) { /* not ready yet */ }
    await sleep(80);
  }
  throw new Error("server did not start in time");
}

async function post(route, body) {
  const res = await fetch(BASE + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data = {};
  try { data = await res.json(); } catch (_) { /* noop */ }
  return { status: res.status, data };
}

async function getJson(route) {
  const res = await fetch(BASE + route, { cache: "no-store" });
  let data = {};
  try { data = await res.json(); } catch (_) { /* noop */ }
  return { status: res.status, data };
}

async function enter(mode, extra) {
  const res = await post("/api/enter", {
    mode,
    avatar: "cat",
    name: "测试小猫",
    cid: "test-" + Math.random().toString(36).slice(2),
    ...extra,
  });
  must(res.status === 200 && res.data.ok, `enter ${mode} failed: ${res.status} ${JSON.stringify(res.data)}`);
  return res.data;
}

async function act(sess, type, extra) {
  return post("/api/act", {
    roomId: sess.roomId,
    pid: sess.pid,
    token: sess.token,
    type,
    ...extra,
  });
}

/**
 * Open an SSE stream; exposes events + waitFor(predicate, label, timeoutMs).
 */
async function connect(sess, label) {
  const ctrl = new AbortController();
  const events = [];
  let buffer = "";
  const res = await fetch(
    `${BASE}/api/stream?room=${encodeURIComponent(sess.roomId)}&pid=${encodeURIComponent(sess.pid)}&token=${encodeURIComponent(sess.token)}`,
    { headers: { Accept: "text/event-stream" }, signal: ctrl.signal }
  );
  must(res.status === 200, `SSE ${label} status ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (;;) {
          const cut = buffer.indexOf("\n\n");
          if (cut < 0) break;
          const raw = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          let event = "message";
          let data = "";
          for (const line of raw.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          if (!data) continue;
          let parsed;
          try { parsed = JSON.parse(data); } catch (_) { continue; }
          events.push({ event, data: parsed });
        }
      }
    } catch (_) { /* aborted at cleanup */ }
  })();

  const stream = {
    label,
    events,
    abort: () => {
      try { ctrl.abort(); } catch (_) { /* noop */ }
    },
    waitFor: async (predicate, what, timeoutMs = 5000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const idx = events.findIndex(predicate);
        if (idx >= 0) return events.splice(idx, 1)[0];
        await sleep(25);
      }
      throw new Error(`SSE timeout (${label}) waiting for ${what}; got ${JSON.stringify(events)}`);
    },
    clear: () => { events.length = 0; },
  };
  openStreams.push(stream);
  const first = await stream.waitFor((e) => e.event === "state", "state");
  stream.state = first.data;
  return stream;
}

async function run() {
  /* static + health */
  const health = await getJson("/healthz");
  must(health.status === 200 && health.data.ok === true, "healthz failed");
  console.log("PASS healthz");

  const page = await fetch(`${BASE}/`);
  must(page.status === 200, "3D index page status");
  const html = await page.text();
  must(html.includes("灯下小屋") && html.includes("scene.js") && html.includes("id=\"scene\""), "3D index page content");
  const old2d = await fetch(`${BASE}/app.js`);
  must(old2d.status === 404, "old 2D assets should be retired");
  console.log("PASS static 3D page");

  const art = await fetch(`${BASE}/art/animals/cat_user_walk.png`);
  must(art.status === 200 && (art.headers.get("content-type") || "").includes("image/png"), "animal art served");
  must((await fetch(BASE + "/art/animals/dog_stand.png")).status === 404, "retired art is unavailable");
  const retired = await post("/api/enter", { name: "A", avatar: "dog" });
  must(retired.status === 400 && retired.data.error === "BAD_AVATAR", "only green cat can join");
  console.log("PASS green cat only");

  const lobby0 = await getJson("/api/lobby");
  must(lobby0.status === 200 && lobby0.data.online === 0, "initial lobby empty");
  must(Array.isArray(lobby0.data.rooms) && lobby0.data.rooms.length === 0, "initial rooms empty");
  console.log("PASS initial lobby empty");

  /* accounts: register / duplicate / login / me / token identity / logout */
  const badUser = await post("/api/register", { username: "a", password: "secret123" });
  must(badUser.status === 400 && badUser.data.error === "BAD_USERNAME", "short username rejected");
  const shortPw = await post("/api/register", { username: "catlamp_u1", password: "123" });
  must(shortPw.status === 400 && shortPw.data.error === "BAD_PASSWORD", "short password rejected");
  const reg = await post("/api/register", { username: "catlamp_u1", password: "secret123", nickname: "账号小猫" });
  must(reg.status === 200 && reg.data.ok && reg.data.token && reg.data.user.nickname === "账号小猫", "register ok");
  const regDup = await post("/api/register", { username: "CatLamp_U1", password: "secret123" });
  must(regDup.status === 409 && regDup.data.error === "USER_TAKEN", "duplicate username rejected");
  const badLogin = await post("/api/login", { username: "catlamp_u1", password: "wrong-pass" });
  must(badLogin.status === 401 && badLogin.data.error === "BAD_LOGIN", "wrong password rejected");
  const login = await post("/api/login", { username: "catlamp_u1", password: "secret123" });
  must(login.status === 200 && login.data.token, "login ok");
  const me = await getJson("/api/me?token=" + login.data.token);
  must(me.status === 200 && me.data.user.username === "catlamp_u1" && me.data.user.nickname === "账号小猫", "me ok");
  const acct = await enter("create", { name: "乱写的名字", theme: "rain", token: login.data.token, roomName: "账号小屋" });
  const sAcct = await connect(acct, "acct");
  const acctPlayer = sAcct.state.room.players.find((p) => p.id === acct.pid);
  must(acctPlayer.name === "账号小猫" && acctPlayer.username === "catlamp_u1", "account nickname overrides entered name");
  await act(acct, "leave");
  sAcct.abort();
  const logout = await post("/api/logout", { token: login.data.token });
  must(logout.status === 200 && logout.data.ok, "logout ok");
  const meAfter = await getJson("/api/me?token=" + login.data.token);
  must(meAfter.status === 401 && meAfter.data.error === "NO_LOGIN", "token revoked after logout");
  console.log("PASS accounts: register / duplicate / login / me / token room identity / logout");

  const files = await getJson('/api/models');
  must(files.data.files.includes('tea-cart.glb'), 'GLB catalog');
  const denied = await post('/api/enter',{name:'测试',avatar:'cat',mode:'create',plan:[{id:'model:missing.glb',x:0,z:0,ry:0}]});
  must(denied.data.error==='BAD_LAYOUT','unregistered models cannot be published');
  const empty = await post('/api/enter',{name:'测试',avatar:'cat',mode:'random',existingOnly:true});
  must(empty.data.error==='NO_MATCH', 'random browse must not open an unwanted room');
  const plan=[{id:'model:tea-cart.glb',x:2,z:0.25,ry:Math.PI/2}];
  const duplicate=await post('/api/enter',{name:'测试',avatar:'cat',mode:'create',plan:[plan[0],plan[0]]});
  must(duplicate.data.error==='BAD_LAYOUT','duplicate id rejected');
  plan.push({id:'copy:2:model:tea-cart.glb',x:-2,z:0.25,ry:0});
  const host=await enter('create',{decor:{wall:'mint',floor:'sage'},name:'测试房主',theme:'rain',tags:['自习室','读书会','读书会','  ','#睡觉房'],plan});
  const visitor=await enter('random',{name:'测试访客',tag:'读书会',existingOnly:true});
  must(host.roomId===visitor.roomId,'random tag join');
  const participant=await connect(visitor,'visitor');
  must(participant.state.room.decor.wall==='mint' && participant.state.room.decor.floor==='sage','shared finishes');
  must(JSON.stringify(participant.state.room.plan)===JSON.stringify(plan),'shared plan');
  must(participant.state.room.tags.join(',')==='自习室,读书会,睡觉房','custom tags');
  const conflict = await post('/api/enter',{name:'测试',avatar:'cat',mode:'random',tag:'其他'});
  must(conflict.data.error==='NO_MATCH','filter mismatch');
  await act(host,'leave');
  await act(visitor,'leave');
  console.log("PASS model registry, room plan and tag matching");

  /* two players, same (only) room */
  const A = await enter("random", { name: "小A" });
  const sA = await connect(A, "A");
  const B = await enter("random", { name: "小B" });
  must(B.roomId === A.roomId, "random room should reuse existing non-full room");
  must(B.spot !== A.spot, "players should get different spots");
  const sB = await connect(B, "B");

  await sA.waitFor((e) => e.event === "room" && e.data.room.players.length === 2, "A sees B join");
  console.log("PASS join + room broadcast");

  /* chat */
  sA.clear();
  const chatRes = await act(B, "chat", { text: "你好呀" });
  must(chatRes.status === 200 && chatRes.data.ok === true, "chat send");
  const chatEv = await sA.waitFor((e) => e.event === "chat" && e.data.text === "你好呀", "A receives chat");
  must(chatEv.data.name === "小B" && chatEv.data.blessing !== true, "chat attachment fields");
  console.log("PASS chat broadcast");

  /* presence + shared furniture interactions */
  sB.clear();
  const pres = await act(A, "presence", { presence: {
    x: 1.2, y: 0.032, z: -0.5, facingLeft: true, moving: false,
    pose: "sleep", frame: 2, seat: "bed", covered: false,
    rest: false, focusLeft: 60000,
  } });
  must(pres.status === 200 && pres.data.ok === true, "presence send");
  const presEv = await sB.waitFor((e) => e.event === "presence" && e.data.pid === A.pid, "B sees A presence");
  must(presEv.data.presence.pose === "sleep" && Math.abs(presEv.data.presence.x - 1.2) < 0.001, "presence fields");
  const presThrottle = await act(A, "presence", { presence: { x: 2, y: 0, z: 0, pose: "walk" } });
  must(presThrottle.data.throttled === true, "presence rate limited");
  await sleep(80);
  const badPres = await act(A, "presence", { presence: { x: "oops", y: 0, z: 0 } });
  must(badPres.status === 400 && badPres.data.error === "BAD_PRESENCE", "presence validated");

  sB.clear();
  const interact = await act(A, "interact", { kind: "lamp", id: "deskLamp", value: false });
  must(interact.status === 200 && interact.data.ok === true, "interact send");
  const interactEv = await sB.waitFor((e) => e.event === "interact" && e.data.kind === "lamp", "B sees lamp toggle");
  must(interactEv.data.pid === A.pid && interactEv.data.value === 0, "interact payload");
  console.log("PASS presence + furniture interaction broadcast");

  /* room music */
  sB.clear();
  const badMusic = await act(A, "music", { action: "add", url: "ftp://example.com/x.mp3" });
  must(badMusic.status === 400 && badMusic.data.error === "BAD_MUSIC", "reject non-http music url");
  const emptyPlay = await act(A, "music", { action: "play" });
  must(emptyPlay.status === 400 && emptyPlay.data.error === "EMPTY_LIST", "play with empty playlist rejected");
  const add1 = await act(A, "music", { action: "add", url: "https://example.com/one.mp3", title: "测试曲" });
  must(add1.status === 200 && add1.data.music.list.length === 1 && add1.data.music.current === null, "add joins playlist without autoplay");
  const tooFast = await act(A, "music", { action: "add", url: "https://example.com/two.mp3", title: "第二首" });
  must(tooFast.status === 429 && tooFast.data.error === "TOO_FAST", "music add rate limited");
  await sleep(520);
  const netease = await act(A, "music", { action: "add", url: "https://music.163.com/song?id=12345" });
  must(netease.status === 200 && netease.data.music.list[1].url === "https://music.163.com/song/media/outer/url?id=12345.mp3", "netease song page rewritten to outer mp3");
  must(netease.data.music.list[1].title === "网易云音乐", "netease fallback title");
  await sleep(520);
  const iframeAdd = await act(A, "music", { action: "add", url: '<iframe frameborder="no" border="0" marginwidth="0" marginheight="0" width=330 height=86 src="//music.163.com/outchain/player?type=2&id=1855440525&auto=1&height=66"></iframe>' });
  must(iframeAdd.status === 200 && iframeAdd.data.music.list[2].url === "https://music.163.com/song/media/outer/url?id=1855440525.mp3", "netease iframe embed code rewritten to outer mp3");
  must(iframeAdd.data.music.list[2].title === "网易云音乐", "iframe add fallback title");
  await act(A, "music", { action: "remove", id: iframeAdd.data.id });
  must((await act(A, "music", { action: "play", id: add1.data.id })).data.music.list.length === 2, "iframe track removed after check");
  const playRes = await act(B, "music", { action: "play", id: add1.data.id });
  must(playRes.status === 200 && playRes.data.music.current.title === "测试曲" && playRes.data.music.playing === true, "play starts selected track");
  const playEv = await sA.waitFor((e) => e.event === "music" && e.data.music?.current?.id === add1.data.id && e.data.music.playing === true, "A sees B play");
  must(playEv.data.music.current.by === "小A" && playEv.data.music.list.length === 2, "music payload carries playlist");
  sB.clear();
  const nextRes = await act(A, "music", { action: "next" });
  must(nextRes.status === 200 && nextRes.data.music.current.id === netease.data.id && nextRes.data.music.playing === true, "next moves to the second track");
  await sB.waitFor((e) => e.event === "music" && e.data.music?.current?.id === netease.data.id, "B sees next track");
  await sleep(520);
  const staleNext = await act(B, "music", { action: "next", from: add1.data.id });
  must(staleNext.data.music.current.id === netease.data.id, "stale ended report ignored");
  const add3 = await act(A, "music", { action: "add", url: "https://example.com/three.mp3", title: "第三首" });
  must(add3.status === 200 && add3.data.music.list.length === 3 && add3.data.music.current.id === netease.data.id, "adding keeps current track");
  const removeCurrent = await act(B, "music", { action: "remove", id: netease.data.id });
  must(removeCurrent.status === 200 && removeCurrent.data.music.current.id === add3.data.id && removeCurrent.data.music.playing === true, "removing current track advances");
  const pauseRes = await act(A, "music", { action: "pause" });
  must(pauseRes.status === 200 && pauseRes.data.music.playing === false && pauseRes.data.music.position >= 0, "pause keeps position");
  const resumeForSeek = await act(A, "music", { action: "play" });
  must(resumeForSeek.status === 200 && resumeForSeek.data.music.playing === true, "resume before seek");
  sB.clear();
  const seekRes = await act(B, "music", { action: "seek", position: 42.5 });
  must(seekRes.status === 200 && Math.abs(seekRes.data.music.position - 42.5) < 1.5, "seek moves shared position");
  const seekEv = await sB.waitFor((e) => e.event === "music" && e.data.music?.position >= 42, "seek broadcast");
  must(seekEv.data.music.playing === true, "seek keeps playing");
  const badSeek = await act(A, "music", { action: "seek", position: -5 });
  must(badSeek.status === 400 && badSeek.data.error === "BAD_POSITION", "reject negative seek");
  const repeatOne = await act(A, "music", { action: "repeat", mode: "one" });
  must(repeatOne.status === 200 && repeatOne.data.music.repeat === "one", "repeat one mode set");
  const repeatEv = await sB.waitFor((e) => e.event === "music" && e.data.music?.repeat === "one", "B sees repeat one");
  must(repeatEv.data.music.current?.id === add3.data.id, "repeat keeps current track");
  const repeatAll = await act(B, "music", { action: "repeat", mode: "all" });
  must(repeatAll.status === 200 && repeatAll.data.music.repeat === "all", "repeat back to all");
  console.log("PASS room music seek / repeat");
  sB.clear();
  const clearMusic = await act(A, "music", { action: "clear" });
  must(clearMusic.status === 200 && clearMusic.data.music.list.length === 0 && clearMusic.data.music.current === null, "clear empties playlist");
  await sB.waitFor((e) => e.event === "music" && e.data.music?.list?.length === 0, "B sees cleared playlist");
  console.log("PASS room music playlist: add / rate limit / netease / play / next / stale / remove / pause / clear");

  /* room TV: Bilibili screening list shared by the whole room */
  sB.clear();
  const tv_badVideo = await act(A, "video", { action: "add", url: "https://example.com/not-a-video" });
  must(tv_badVideo.status === 400 && tv_badVideo.data.error === "BAD_VIDEO", "reject non-bilibili video url");
  const addVideo1 = await act(A, "video", {
    action: "add", url: "https://www.bilibili.com/video/BV1xx411c7mD?p=2", title: "测试视频",
  });
  must(addVideo1.status === 200 && addVideo1.data.id && addVideo1.data.video.list.length === 1, "video add ok");
  const v1 = addVideo1.data.video.list[0];
  must(v1.bvid === "BV1xx411c7mD" && v1.page === 2 && v1.title === "测试视频" && v1.by === "小A", "video fields parsed from link");
  const tv_videoEv = await sB.waitFor((e) => e.event === "video" && e.data.video?.list?.length === 1, "B receives video add");
  must(tv_videoEv.data.video.current === null && tv_videoEv.data.video.playing === false, "adding a video does not auto-play");
  const tooFastVideo = await act(A, "video", { action: "add", url: "BV1GJ411x7h7" });
  must(tooFastVideo.status === 429 && tooFastVideo.data.error === "TOO_FAST", "video add rate limited");
  await sleep(520);
  const embed = '<iframe src="//player.bilibili.com/player.html?bvid=BV1GJ411x7h7&page=1&high_quality=1" scrolling="no" border="0"></iframe>';
  const addVideo2 = await act(B, "video", { action: "add", url: embed });
  must(addVideo2.status === 200 && addVideo2.data.video.list.length === 2, "embed snippet accepted");
  must(addVideo2.data.video.list[1].bvid === "BV1GJ411x7h7" && addVideo2.data.video.list[1].title.includes("BV1GJ411x7h7"), "embed bvid + fallback title");
  sB.clear();
  const tv_playVideo = await act(A, "video", { action: "play", id: addVideo1.data.id });
  must(tv_playVideo.status === 200 && tv_playVideo.data.video.playing === true && tv_playVideo.data.video.index === 0 && tv_playVideo.data.video.position >= 0, "video play ok");
  const tv_playVideoEv = await sB.waitFor((e) => e.event === "video" && e.data.video?.playing === true, "B receives video play");
  must(tv_playVideoEv.data.video.current.bvid === "BV1xx411c7mD" && tv_playVideoEv.data.video.current.page === 2, "video play payload");
  await sleep(120);
  sA.clear();
  const tv_pauseVideo = await act(B, "video", { action: "pause" });
  must(tv_pauseVideo.status === 200 && tv_pauseVideo.data.video.playing === false && tv_pauseVideo.data.video.position >= 0.05, "video pause keeps position");
  await sA.waitFor((e) => e.event === "video" && e.data.video?.playing === false, "A receives video pause");
  const tv_seekVideo = await act(A, "video", { action: "seek", position: 30 });
  must(tv_seekVideo.status === 200 && Math.abs(tv_seekVideo.data.video.position - 30) < 0.5 && tv_seekVideo.data.video.playing === false, "video seek ok");
  const tv_badSeekVideo = await act(A, "video", { action: "seek", position: -1 });
  must(tv_badSeekVideo.status === 400 && tv_badSeekVideo.data.error === "BAD_POSITION", "reject negative video seek");
  const tv_resumeVideo = await act(A, "video", { action: "play" });
  must(tv_resumeVideo.status === 200 && tv_resumeVideo.data.video.playing === true && tv_resumeVideo.data.video.position >= 30, "video resume keeps seeked position");
  sB.clear();
  const tv_staleNext = await act(B, "video", { action: "next", from: 999999 });
  must(tv_staleNext.status === 200 && tv_staleNext.data.video.current.id === addVideo1.data.id, "stale video next ignored");
  const tv_nextVideo = await act(B, "video", { action: "next", from: addVideo1.data.id });
  must(tv_nextVideo.status === 200 && tv_nextVideo.data.video.current.id === addVideo2.data.id && tv_nextVideo.data.video.playing === true && tv_nextVideo.data.video.position < 1, "video next advances");
  await sB.waitFor((e) => e.event === "video" && e.data.video?.current?.id === addVideo2.data.id, "B sees video next");
  const tv_prevVideo = await act(A, "video", { action: "prev" });
  must(tv_prevVideo.status === 200 && tv_prevVideo.data.video.current.id === addVideo1.data.id, "video prev goes back");
  const tv_removeVideo = await act(A, "video", { action: "remove", id: addVideo1.data.id });
  must(tv_removeVideo.status === 200 && tv_removeVideo.data.video.list.length === 1 && tv_removeVideo.data.video.current.id === addVideo2.data.id, "removing current video advances");
  const tv_badVideoAction = await act(A, "video", { action: "nope" });
  must(tv_badVideoAction.status === 400 && tv_badVideoAction.data.error === "BAD_ACTION", "reject unknown video action");
  sB.clear();
  const tv_clearVideo = await act(A, "video", { action: "clear" });
  must(tv_clearVideo.status === 200 && tv_clearVideo.data.video.list.length === 0 && tv_clearVideo.data.video.current === null, "video clear ok");
  await sB.waitFor((e) => e.event === "video" && e.data.video?.list?.length === 0, "B sees cleared video list");
  console.log("PASS room TV: add / embed parse / rate limit / play / pause / seek / next / prev / remove / clear");

  /* room fireworks: ephemeral bursts relayed to everyone except the sender */
  sA.clear(); sB.clear();
  const fw = await act(A, "firework", { kind: "paw", seed: 12345, x: 0.25, y: 0.3 });
  must(fw.status === 200 && fw.data.ok === true, "firework accepted");
  const fwEv = await sB.waitFor((e) => e.event === "firework", "B receives firework");
  must(fwEv.data.pid === A.pid && fwEv.data.name === "小A" && fwEv.data.kind === "paw" && fwEv.data.seed === 12345, "firework payload");
  must(Math.abs(fwEv.data.x - 0.25) < 1e-6 && Math.abs(fwEv.data.y - 0.3) < 1e-6, "firework normalized coords");
  const fwFast = await act(A, "firework", { kind: "heart" });
  must(fwFast.status === 200 && fwFast.data.throttled === true, "firework rate throttled");
  await sleep(220);
  sB.clear();
  const fwOdd = await act(A, "firework", { kind: "not-a-kind", x: 9, y: -4, seed: "abc" });
  must(fwOdd.status === 200 && fwOdd.data.ok === true, "firework accepts odd payload");
  const fwEv2 = await sB.waitFor((e) => e.event === "firework", "B receives sanitized firework");
  must(fwEv2.data.kind === "burst" && fwEv2.data.x === 1 && fwEv2.data.y === 0 && Number.isFinite(fwEv2.data.seed), "firework fields sanitized");
  await sleep(80);
  must(!sA.events.some((e) => e.event === "firework"), "sender gets no firework echo");
  console.log("PASS room fireworks: relay to others / throttle / sanitize");

  /* moderation: whole message replaced with a blessing */
  await sleep(360);
  const bad = await act(A, "chat", { text: "傻逼测试" });
  must(bad.status === 200 && bad.data.ok === true, "blessing send ok");
  const blessEv = await sB.waitFor((e) => e.event === "chat" && e.data.blessing === true, "B receives blessing");
  must(!blessEv.data.text.includes("傻逼") && blessEv.data.text.length > 0, "blessing must replace original");
  console.log("PASS moderation blessing: " + blessEv.data.text);

  /* move */
  sA.clear();
  const room = sB.state.room;
  const taken = new Set([A.spot, B.spot]);
  const free = room ? room.spots.find((s) => !taken.has(s.id)) : null;
  must(free, "room snapshot should include spots");
  const moveRes = await act(B, "move", { spot: free.id });
  must(moveRes.status === 200 && moveRes.data.ok === true, "move ok");
  const moveEv = await sA.waitFor((e) => e.event === "room" && e.data.room.players.find((p) => p.id === B.pid && p.spot === free.id), "A sees B move");
  must(moveEv.data.room.interactions["lamp:deskLamp"] === 0, "room snapshot shares furniture interactions");
  must(moveEv.data.room.players.find((p) => p.id === A.pid)?.presence?.pose === "sleep", "room snapshot shares presence");
  console.log("PASS move broadcast");

  /* move to taken spot rejected */
  const moveTaken = await act(B, "move", { spot: A.spot });
  must(moveTaken.status === 409 && moveTaken.data.ok === false, "moving to taken spot rejected");
  console.log("PASS occupied spot rejected");

  /* focus */
  sA.clear();
  const focusRes = await act(B, "focus", { on: true });
  must(focusRes.status === 200 && focusRes.data.ok === true && focusRes.data.focusing === true, "focus on");
  await sA.waitFor((e) => e.event === "room" && e.data.room.players.find((p) => p.id === B.pid && p.focusing === true && p.focusSince > 0), "A sees B focus");
  console.log("PASS focus broadcast");
  sA.clear();
  await act(B, "focus", { on: true, until: Date.now() + 180 });
  await sA.waitFor((e) => e.event === "room" && e.data.room.players.some((p) =>
    p.id === B.pid && !p.focusing && p.focusSince === 0), "server clears expired focus");
  console.log("PASS focus deadline");

  /* custom room */
  const C = await enter("create", { name: "小C", theme: "stars", roomName: "测试小屋" });
  must(C.roomId !== A.roomId, "custom room should be a new room");
  const sC = await connect(C, "C");
  const lobby1 = await getJson("/api/lobby");
  must(lobby1.data.online === 3 && lobby1.data.roomsCount === 2, "lobby counts after custom room");
  const custom = lobby1.data.rooms.find((r) => r.id === C.roomId);
  must(custom && custom.custom === true && custom.theme === "stars" && custom.name.includes("测试小屋"), "custom room in lobby");
  must(!sC.state.room.interactions["lamp:deskLamp"], "furniture interactions isolated per room");
  console.log("PASS custom room + lobby stats");

  /* cardboard box: enter -> lid closed -> open lid -> leave -> cover rejected */
  const boxSpot = sC.state.room.spots.find((s) => s.kind === "box");
  must(boxSpot && sC.state.room.spots.length === 12, "theme room exposes 12 spots including a box");
  const nonBoxSpot = sC.state.room.spots.find((s) => s.kind !== "box" && s.id !== C.spot);
  must(nonBoxSpot, "a non-box spot exists");
  if (C.spot !== nonBoxSpot.id) await act(C, "move", { spot: nonBoxSpot.id });
  sC.clear();
  const intoBox = await act(C, "move", { spot: boxSpot.id });
  must(intoBox.status === 200 && intoBox.data.covered === true, "moving into box hides the player");
  await sC.waitFor((e) => e.event === "room" && e.data.room.players.find((p) => p.id === C.pid && p.spot === boxSpot.id && p.covered === true), "box state broadcast");
  sC.clear();
  const openLid = await act(C, "cover", { covered: false });
  must(openLid.status === 200 && openLid.data.covered === false, "cover action opens the lid");
  await sC.waitFor((e) => e.event === "room" && e.data.room.players.find((p) => p.id === C.pid && p.covered === false), "open lid broadcast");
  await act(C, "move", { spot: nonBoxSpot.id });
  const badCover = await act(C, "cover", { covered: true });
  must(badCover.status === 400 && badCover.data.error === "NOT_IN_BOX", "cover outside box rejected");
  console.log("PASS cardboard box hide / cover / open");

  /* leave custom room -> empty room deleted (and its chat dropped) */
  await act(C, "chat", { text: "这间小屋的悄悄话" });
  await sleep(360);
  const leaveC = await act(C, "leave");
  must(leaveC.status === 200 && leaveC.data.ok === true, "leave ok");
  const lobby2 = await getJson("/api/lobby");
  must(lobby2.data.online === 2 && lobby2.data.roomsCount === 1, "empty custom room deleted");
  must(!lobby2.data.rooms.some((r) => r.id === C.roomId), "custom room gone from lobby");
  console.log("PASS empty room deleted");

  /* disconnect grace: abort A SSE, rejoin within grace is not needed; ensure B still there after brief wait */
  sA.abort();
  await sleep(150);
  const lobby3 = await getJson("/api/lobby");
  must(lobby3.data.online === 2, "grace period keeps player briefly");
  console.log("PASS disconnect grace");

  sB.abort();
  sC.abort();
  await sleep(100);
}

async function resumeFlow() {
  /* silent re-entry: after a tab vanishes (update / network drop) the old token can
     reclaim the same room, seat, cat presence, chat history and queue from a ghost. */
  for (const s of openStreams.splice(0)) s.abort();
  await sleep(120);
  const a = await enter("create", { name: "回归甲", theme: "morning", roomName: "回归小屋", tags: ["回归"] });
  const b = await enter("room", { name: "回归乙", roomId: a.roomId });
  const sA = await connect(a, "resume-A");
  const sB = await connect(b, "resume-B");
  await act(a, "presence", { presence: { x: 1.25, y: 0, z: -0.5, facingLeft: true, pose: "sit", seat: "", covered: false, rest: false, focusLeft: 0 } });
  await sleep(100);
  await act(a, "chat", { text: "回来还能看到这句吗" });
  await sB.waitFor((e) => e.event === "chat" && e.data.text === "回来还能看到这句吗", "resume chat");
  const added = await act(a, "music", { action: "add", url: "https://example.com/back.mp3", title: "回位之歌" });
  await act(a, "music", { action: "play", id: added.data.id });
  await sB.waitFor((e) => e.event === "music" && e.data.music?.playing === true, "resume music");

  // explicit leave is final: no ghost, resume must fail
  const leaveB = await act(b, "leave");
  must(leaveB.status === 200, "resume: B leaves");
  const resumeLeft = await post("/api/resume", { roomId: b.roomId, pid: b.pid, token: b.token });
  must(resumeLeft.status === 404 && resumeLeft.data.error === "GONE", "explicit leave cannot be resumed");

  // A's tab disappears; after the disconnect grace the player is removed and the room is disbanded
  sA.abort();
  await sleep(8700);
  const lobbyGone = await getJson("/api/lobby");
  must(!lobbyGone.data.rooms.some((r) => r.id === a.roomId), "abandoned custom room disbanded");

  const badToken = await post("/api/resume", { roomId: a.roomId, pid: a.pid, token: "not-the-token" });
  must(badToken.status === 404, "resume rejects wrong token");
  const back = await post("/api/resume", { roomId: a.roomId, pid: a.pid, token: a.token });
  must(back.status === 200 && back.data.resumed === true, `resume revives room, got ${back.status} ${JSON.stringify(back.data)}`);
  const lobbyBack = await getJson("/api/lobby");
  must(lobbyBack.data.rooms.some((r) => r.id === a.roomId && r.name === "回归小屋"), "revived room visible in lobby again");

  const sA2 = await connect(a, "resume-A2");
  const st = sA2.state;
  const me = st.room.players.find((p) => p.id === a.pid);
  must(me && me.spot === a.spot, "resume keeps seat");
  must(me.presence && me.presence.x === 1.25 && me.presence.z === -0.5, "resume keeps cat presence");
  must(st.messages.some((m) => m.text === "回来还能看到这句吗"), "resume keeps chat history");
  must(st.room.music && st.room.music.current?.title === "回位之歌" && st.room.music.playing === true, "resume keeps queue and playback");
  must(st.room.tags.includes("回归"), "resume keeps custom room tags");
  await act(a, "leave");
  sA2.abort();
  sB.abort();
  console.log("PASS resume reclaims room, seat, presence, chat and music");
}

async function hotRestart(dataDir) {
  /* hot restart: SIGTERM snapshots live state, the next process restores it so
     reconnecting tabs stay in the same room (chat, music, seats, custom rooms). */
  for (const s of openStreams.splice(0)) s.abort();
  await sleep(120);
  const a = await enter("create", { name: "热更新甲", theme: "rain", roomName: "热更小屋", tags: ["热更新"] });
  const b = await enter("room", { name: "热更新乙", roomId: a.roomId });
  const sA = await connect(a, "hot-A");
  const sB = await connect(b, "hot-B");
  await act(a, "chat", { text: "重启前说的悄悄话" });
  await sB.waitFor((e) => e.event === "chat" && e.data.text === "重启前说的悄悄话", "chat before restart");
  const added = await act(a, "music", { action: "add", url: "https://example.com/hot.mp3", title: "热更新之歌" });
  must(added.status === 200 && added.data.id, "hot: add track");
  await act(a, "music", { action: "play", id: added.data.id });
  await sB.waitFor((e) => e.event === "music" && e.data.music?.playing === true, "music before restart");
  const addedVideo = await act(a, "video", { action: "add", url: "https://www.bilibili.com/video/BV1xx411c7mD", title: "热更新视频" });
  must(addedVideo.status === 200 && addedVideo.data.id, "hot: add video");
  await act(a, "video", { action: "play", id: addedVideo.data.id });
  await sB.waitFor((e) => e.event === "video" && e.data.video?.playing === true, "video before restart");
  await sleep(250);

  sA.abort(); sB.abort();
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const stop = await fetch(BASE + "/api/admin/shutdown", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-admin-token": "hot-test-token" },
    body: "{}",
  });
  must(stop.status === 200, "graceful shutdown endpoint accepted");
  await exited;
  const stateFile = path.join(dataDir, "live-state.json");
  must(fs.existsSync(stateFile), "live state snapshot written on graceful stop");

  spawnServer(dataDir);
  await waitServer();
  must(!fs.existsSync(stateFile), "snapshot consumed on boot");

  const sA2 = await connect(a, "hot-A2");
  const restored = sA2.state;
  must(restored.room.players.length === 2, `restored room has both players, got ${restored.room.players.length}`);
  must(restored.room.players.some((p) => p.id === a.pid && p.name === "热更新甲"), "player identity kept");
  must(restored.room.players.some((p) => p.id === b.pid && p.spot === b.spot), "second player & seat kept");
  must(restored.messages.some((m) => m.text === "重启前说的悄悄话"), "chat history restored");
  must(restored.room.tags.includes("热更新") && restored.room.name === "热更小屋", "custom room info restored");
  must(restored.room.music && restored.room.music.current?.title === "热更新之歌" && restored.room.music.playing === true, "music queue and playing state restored");
  must(restored.room.music.position >= 0.2, "music position keeps counting across restart");
  must(restored.room.music.list.length === 1, "music list restored");
  must(restored.room.video && restored.room.video.current?.title === "热更新视频" && restored.room.video.playing === true, "video list and playing state restored");
  must(restored.room.video.position >= 0.2 && restored.room.video.current.bvid === "BV1xx411c7mD", "video position keeps counting across restart");

  const sB2 = await connect(b, "hot-B2");
  must(sB2.state.room.players.length === 2, "B reconnects into restored room");
  const afterChat = await act(b, "chat", { text: "重启后我还在" });
  must(afterChat.status === 200, "player can act after restart");
  await sA2.waitFor((e) => e.event === "chat" && e.data.text === "重启后我还在", "A sees chat after restart");
  sA2.abort(); sB2.abort();
  console.log("PASS hot restart keeps room, players, chat and music");
}

function spawnServer(dataDir) {
  child = spawn(process.execPath, [path.join(__dirname, "server.js")], {
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1", CATLAMP_DATA: dataDir, CATLAMP_ADMIN_TOKEN: "hot-test-token" },
    // inherit works under the sandbox where piped stdio can be refused with EPERM
    stdio: ["ignore", "inherit", "inherit"],
  });
}

(async () => {
  let failed = false;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "catlamp-test-"));
  try {
    spawnServer(dataDir);
    await waitServer();
    await run();
    await resumeFlow();
    await hotRestart(dataDir);
    console.log("ALL PASS");
  } catch (err) {
    failed = true;
    console.error("FAIL:", err.message);
  } finally {
    for (const s of openStreams) s.abort();
    await sleep(80);
    if (child && !child.killed) child.kill();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) { /* temp dir */ }
    process.exit(failed ? 1 : 0);
  }
})();
