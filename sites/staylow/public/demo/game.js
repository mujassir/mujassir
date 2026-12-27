/* Stay Low, playable in the browser. The rules, numbers and drawing follow the app
   (GameScene, LevelMap, Course, MatchRules and the *Style files, version 1.5.4), so a run here
   feels like one on the phone. Three games: a match against computer players, Arcade, and map levels.
   Markup: <div data-stay-low></div>; data-stay-low="page" fills the window. */
(() => {
  "use strict";

  const root = document.querySelector("[data-stay-low]");
  if (!root) return;
  const PAGE = root.dataset.stayLow === "page";
  const BASE = new URL(".", document.currentScript.src).href;
  const STORE = "https://apps.apple.com/us/app/stay-low-2d/id6841689693";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const touch = window.matchMedia("(pointer: coarse)").matches;

  /* ---------------- Page parts ---------------- */
  root.innerHTML = `
    <div class="game${PAGE ? " is-full" : ""}">
      <div class="game__modes" role="group" aria-label="Game">
        <button type="button" data-game="match" aria-pressed="true"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="8" cy="9" r="5" fill="#ff8c1f"/><circle cx="17" cy="11" r="4.5" fill="#ff4da8"/><path d="M2.5 19.5h19" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>with friends</button>
        <button type="button" data-game="arcade" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 16V9" stroke="#9aa0bd" stroke-width="2.6" stroke-linecap="round"/><circle cx="12" cy="6.5" r="4.5" fill="#f0424b"/><path d="M5.5 14.5h13l2 6.5h-17z" fill="currentColor"/></svg>arcade</button>
        <button type="button" data-game="level" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 21V4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M7 4l12 4.5L7 13z" fill="#7fd41c"/><path d="M3 21h18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>levels</button>
      </div>
      <div class="game__stage">
        <canvas class="game__canvas" tabindex="0" role="img" aria-label="Stay Low. A ball drops down through rising bars, collecting gold rings, between the red line at the top and the saw at the bottom. Left and right arrow keys move, space fires Burst, X is two times speed, P pauses."></canvas>
        <button type="button" class="game__play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg><span>play it now</span></button>
        <div class="game__tools">
          <button type="button" class="game__tool" data-tool="sound" aria-pressed="false" aria-label="Sound"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="on" d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM15 9a4 4 0 0 1 0 6m2.3-8.5a8 8 0 0 1 0 11"/><path class="off" d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5m0-5-5 5"/></svg><span class="on">sound on</span><span class="off">sound off</span></button>
          <button type="button" class="game__tool" data-tool="full" aria-label="Full screen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
          <button type="button" class="game__tool" data-tool="close" aria-label="Close the game"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg><span>close</span></button>
        </div>
        <div class="game__panel" role="group" aria-live="polite" hidden></div>
      </div>
      <div class="game__info">
        <p class="game__cap"></p>
        <p class="game__keys"><span><kbd>←</kbd><kbd>→</kbd> move</span><span><kbd>space</kbd> Burst</span><span><kbd>P</kbd> pause</span></p>
      </div>
    </div>`;
  const shell = root.firstElementChild;
  const $ = (q) => shell.querySelector(q);
  const stage = $(".game__stage");
  const canvas = $("canvas");
  const ctx = canvas.getContext("2d");
  const panel = $(".game__panel");
  const playButton = $(".game__play");
  const cap = $(".game__cap");
  const modeButtons = Array.from(shell.querySelectorAll("[data-game]"));

  /* ---------------- The app's numbers (points on a 390-wide phone) ---------------- */
  const W = 390;
  let H = 720;
  const TOP = 8; // the ball's top edge above this is out
  const WASH = 36;
  const SAW_H = 28;
  const BLADE = 46;
  const BLADE_STEP = 30;
  const BASE_H = 14;
  const R = 12.1;
  const BAR_H = 12;
  const GAP = 78;
  const MARGIN = 20;
  const RING = 16;
  const RING_HOVER = 26;
  const RING_STEP = 20;
  const MOVE = 260;
  const GRAVITY = 1600;
  const MAX_FALL = 780;
  const SKIPS = [200, 300, 400, 500];
  const CAPACITY = [50, 100, 150]; // rings to fill Burst, 1st, 2nd, then every time
  const BARS_PER_LEVEL = 20;
  const MAGNET_TIME = 10;
  const SLOW_TIME = 10;
  const ATTACK_TIME = 3;
  const ATTACK_WARNING = 1.5;
  const ATTACKS = { speed: "Speed spike", cold: "Cold bars", saw: "Saw creep" };
  const HUD_Y = 40;
  const MIN_X = R + 4;
  const MAX_X = W - R - 4;
  const BURST_AT = () => ({ x: 40, y: H - 150 });
  const SPEED_AT = () => ({ x: 40, y: H - 85 });

  const YOU = "#ff8c1f";
  // Balls of the other players, as in the app. The names are made up.
  const RIVALS = [
    { name: "Maya", color: "#ff4da8", skill: 0.95, slip: 5 },
    { name: "Zain", color: "#296bfa", skill: 0.7, slip: 10 },
    { name: "Leo", color: "#9442eb", skill: 0.45, slip: 22 },
  ];
  const TALK = {
    start: ["ready? stay low!", "loser buys lunch", "ok ok, focus"],
    combo: ["did you see that drop?!", "threeee bars!", "too easy"],
    yours: ["how did you do that?!", "ok, nice drop", "stop showing off"],
    high: ["too high, too high!", "nope nope nope", "I need a bar!"],
    youHigh: ["get down, get down!", "careful up there"],
    out: ["nooo, the saw!", "ugh, I was winning", "again. right now."],
    attack: ["this one's for you", "enjoy!"],
    burst: ["hey, who sent that?!", "not cool!"],
    idle: ["who's still in?", "wait for me", "these bars, honestly"],
  };

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const saved = {
    get: (k) => { try { return window.localStorage.getItem(`staylow.${k}`); } catch { return null; } },
    set: (k, v) => { try { window.localStorage.setItem(`staylow.${k}`, v); } catch { /* private window */ } },
  };

  /* ---------------- The course: bar N is always the same for a seed (Course.swift) ---------------- */
  const M64 = (1n << 64n) - 1n;
  const rolls = (seed, index) => {
    let s = (seed ^ ((BigInt(index) * 0xd6e8feb86659fd93n) & M64)) & M64;
    const unit = () => {
      s = (s + 0x9e3779b97f4a7c15n) & M64;
      let z = s;
      z = ((z ^ (z >> 30n)) * 0xbf58476d1ce5e9b9n) & M64;
      z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & M64;
      return Number((z ^ (z >> 31n)) >> 11n) / 2 ** 53;
    };
    const names = ["width", "x", "gap", "rings", "gem", "magnet", "slowdown", "hurdle", "side"];
    return Object.fromEntries(names.map((n) => [n, unit()]));
  };
  const newSeed = () => BigInt(Math.floor(Math.random() * 2 ** 53));

  const EDGE = "#212130"; // the dark outline on coloured bars and the finish bar
  // Map zones (LevelMap.zones and ZoneLook): the sky, scenery and ground drawn behind a map level,
  // and the hurdle each zone brings in. The demo plays one level from each zone in turn.
  const c3 = (r, g, b) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
  const ZONES = [
    { name: "Sky", level: 4, hurdle: null, top: c3(0.45, 0.78, 1), bottom: c3(0.68, 0.9, 1), ground: c3(0.42, 0.8, 0.35),
      decor: [["cloud", "#ffffff"], ["cloud", "#ffffff"], ["sun", c3(1, 0.85, 0.2)], ["bird", c3(0.4, 0.58, 0.85)]] },
    { name: "Edges", level: 24, hurdle: "side", top: c3(0.55, 0.62, 0.86), bottom: c3(0.72, 0.76, 0.92), ground: c3(0.42, 0.45, 0.62),
      decor: [["mountain", c3(0.4, 0.43, 0.6)], ["flag", c3(1, 0.4, 0.35)], ["cloud", "#ffffff"]] },
    { name: "Frost", level: 35, hurdle: "icy", top: c3(0.62, 0.88, 1), bottom: c3(0.86, 0.96, 1), ground: c3(0.92, 0.97, 1),
      decor: [["snowflake", c3(0.3, 0.62, 0.9)], ["mountain", c3(0.45, 0.64, 0.84)], ["snowflake", c3(0.2, 0.5, 0.85)]] },
    { name: "Spring", level: 46, hurdle: "bouncy", top: c3(1, 0.72, 0.86), bottom: c3(0.82, 0.95, 0.62), ground: c3(0.45, 0.78, 0.3),
      decor: [["flower", c3(1, 0.35, 0.6)], ["leaf", c3(0.3, 0.7, 0.25)], ["flower", c3(1, 0.8, 0.2)], ["ladybug", c3(0.9, 0.2, 0.2)]] },
    { name: "Drift", level: 57, hurdle: "moving", top: c3(1, 0.8, 0.5), bottom: c3(1, 0.9, 0.68), ground: c3(0.92, 0.66, 0.35),
      decor: [["wind", "#ffffff"], ["sun", c3(1, 0.6, 0.15)], ["tornado", c3(0.85, 0.6, 0.35)]] },
    { name: "Crumble", level: 63, hurdle: "crumbling", top: c3(0.86, 0.68, 0.52), bottom: c3(0.94, 0.82, 0.68), ground: c3(0.6, 0.42, 0.28),
      decor: [["columns", c3(0.6, 0.45, 0.32)], ["mountain", c3(0.66, 0.48, 0.34)], ["hammer", c3(0.5, 0.36, 0.26)]] },
    { name: "Mud", level: 74, hurdle: "sticky", top: c3(0.62, 0.72, 0.4), bottom: c3(0.76, 0.82, 0.52), ground: c3(0.42, 0.36, 0.2),
      decor: [["drop", c3(0.45, 0.38, 0.22)], ["tree", c3(0.3, 0.48, 0.2)], ["bubbles", c3(0.85, 0.9, 0.6)]] },
    { name: "Flicker", level: 83, hurdle: "blinking", top: c3(0.28, 0.2, 0.52), bottom: c3(0.48, 0.34, 0.72), ground: c3(0.2, 0.14, 0.38),
      decor: [["sparkle", c3(1, 0.95, 0.6)], ["moon", c3(1, 0.9, 0.5)], ["bolt", c3(0.75, 0.6, 1)]] },
    { name: "Current", level: 92, hurdle: "conveyor", top: c3(0.18, 0.62, 0.72), bottom: c3(0.1, 0.42, 0.58), ground: c3(0.05, 0.3, 0.45),
      decor: [["fish", c3(1, 0.65, 0.3)], ["waves", c3(0.6, 0.9, 1)], ["bubbles", c3(0.75, 0.95, 1)], ["fish", c3(1, 0.9, 0.4)]] },
    { name: "Boss Rush", level: 101, hurdle: null, top: c3(0.32, 0.08, 0.12), bottom: c3(0.6, 0.16, 0.14), ground: c3(0.2, 0.05, 0.08),
      decor: [["crown", c3(1, 0.82, 0.2)], ["flame", c3(1, 0.5, 0.15)], ["bolt", c3(1, 0.9, 0.4)], ["flame", c3(1, 0.35, 0.2)]] },
  ];
  // Hurdle bar colours (GameScene.hurdleColor), in the order the zones bring them in.
  const HURDLE_ORDER = ["side", "icy", "bouncy", "moving", "crumbling", "sticky", "blinking", "conveyor"];
  const HURDLE_FILL = {
    side: c3(0.55, 0.62, 0.82), icy: c3(0.5, 0.82, 1), bouncy: c3(1, 0.42, 0.74), moving: c3(1, 0.6, 0.2),
    crumbling: c3(0.7, 0.5, 0.32), sticky: c3(0.5, 0.56, 0.16), blinking: c3(0.72, 0.52, 1), conveyor: c3(0.2, 0.8, 0.7),
  };

  /* ---------------- Map levels (LevelMap.swift) ---------------- */
  const LEVELS = [1, 27, 38, 48, 58, 68, 78, 88, 98, 101]; // one from each zone
  ZONES.forEach((z, i) => (z.level = LEVELS[i]));
  const isBoss = (n) => n > 100 || (n >= 25 && n % 5 === 0);
  const regularGoal = (n) => (n <= 5 ? 15 + Math.floor(((n - 1) * 5) / 4) : n <= 20 ? 20 + Math.floor(((n - 6) * 15) / 14) : 30 + Math.floor(((n - 21) * 20) / 79));
  const levelInfo = (n) => {
    if (n === 101) {
      // Boss Rush opens with the first boss again: 20% faster and 30% longer.
      const b = levelInfo(25);
      const base = Math.round(regularGoal(24) * 1.5);
      return { ...b, number: 101, goal: Math.round(Math.round(base * 1.3) * 1.5), start: b.start * 1.2, ramp: b.ramp * 1.2, max: b.max * 1.2 };
    }
    const boss = isBoss(n);
    const d = (n - 1) / 99;
    let start = 70 + (n - 1) * 1.4;
    let ramp = 1.8 + d * 0.8;
    let max = Math.min(400, start + 110 + d * 60);
    if (boss) { start += 10; ramp *= 1.3; max = Math.min(400, max + 30); }
    const base = boss ? Math.round(regularGoal(n - 1) * 1.5) : regularGoal(n);
    const mix = {};
    if (n > 20) {
      const zone = 2 + Math.floor((n - 21) / 10);
      const current = HURDLE_ORDER[zone - 2];
      const older = HURDLE_ORDER.slice(0, zone - 2);
      const place = (n - 21) % 10;
      if (place <= 3) older.forEach((h) => (mix[h] = 0.06));
      else if (place === 4) { mix[current] = 0.35; older.forEach((h) => (mix[h] = 0.05)); }
      else { mix[current] = 0.2 + (place - 5) * 0.1; older.forEach((h) => (mix[h] = 0.06)); }
      const total = Object.values(mix).reduce((a, b) => a + b, 0);
      if (total > 0.85) Object.keys(mix).forEach((k) => (mix[k] *= 0.85 / total));
    }
    return {
      number: n, boss, start, ramp, max, mix,
      goal: n >= 6 ? Math.round(base * 1.5) : base,
      minW: 110 - d * 35, maxW: 200 - d * 60,
      magnets: n >= 6, gems: n >= 21,
      seed: (0x5eed0000n + BigInt(n) * 0x9e3779b9n) & M64,
    };
  };
  const threeStarShare = (n) => (n <= 5 ? 0.6 : n <= 10 ? 0.65 : n <= 20 ? 0.7 : 0.75);
  const pickHurdle = (mix, roll) => {
    let edge = 0;
    for (const h of HURDLE_ORDER) {
      if (!mix[h]) continue;
      edge += mix[h];
      if (roll < edge) return h;
    }
    return null;
  };

  /* ---------------- State ---------------- */
  let game = "match"; // "match" | "arcade" | "level"
  let phase = "watch"; // "watch" | "count" | "play" | "pause" | "falling" | "done"
  let player = false; // someone is playing (else the page plays by itself)
  let zoneIndex = 0;
  let clock = 0;
  let countdown = 0;
  let runs = 0;
  let bank = { rings: 500, gems: 10 }; // what a new player starts with
  let slideMode = saved.get("slide") === "1";
  let micOn = true;
  const best = { arcade: Number(saved.get("best")) || 0 };
  const input = { keys: 0, holds: new Map(), slideTarget: null, slideReverse: 0, slideId: null };
  let s = null; // the run
  let popups = [];
  let bits = []; // pieces, rays, waves, flying rings
  let bubble = null; // someone talking
  let talkWait = 0;
  let shake = 0;
  let flash = 0;
  let flashColor = "#1a1a1c";
  let fallTime = 0;

  const zone = () => ZONES[zoneIndex];
  const you = () => s.balls[0];
  const bit = (b) => 1 << b.i;
  const low = (b) => b.y > H * 0.5;
  const level = () => 1 + Math.floor(s.cleared / BARS_PER_LEVEL);
  const capacity = (b) => CAPACITY[Math.min(b.bursts, 2)];
  const sawTop = (b) => H - SAW_H - b.saw;
  const doubled = () => game === "arcade" && s.double !== "off" && you().y > H * 0.25;

  /* ---- bars ---- */
  const ringCount = (w, roll) => {
    if (roll < 0.1) return 0;
    if (roll < 0.32) return 1;
    if (roll < 0.6) return 2;
    if (roll < 0.82) return 3;
    return w >= 120 ? 4 : 3;
  };
  const giftSlot = (w, rings) => {
    if (!rings.length) return w / 2;
    const m = Math.max(12, w * 0.14);
    const left = rings[0].dx - m;
    const right = w - m - rings[rings.length - 1].dx;
    return left >= right ? m : w - m;
  };
  const addBar = (o) => {
    const r = o.rolls || { rings: 1, gem: 1, magnet: 1, slowdown: 1, side: 0.5 };
    const n = o.rings ?? ringCount(o.w, r.rings);
    let rings = [];
    for (let i = 0; i < n; i++) rings.push({ dx: clamp(o.w / 2 + (i - (n - 1) / 2) * RING_STEP, 8, o.w - 8), got: 0 });
    const bar = { x: o.x, y: o.y, w: o.w, rings, scored: o.scored ? 15 : 0, hidden: o.hidden || 0, hurdle: o.hurdle || null, finish: !!o.finish, solid: true, dx: 0, seed: Math.random() * 10, phase: r.side * 2 * Math.PI, dir: r.side < 0.5 ? -1 : 1, crumble: null };
    if (!o.scored && !o.finish && o.rolls) {
      const lv = s.level;
      const has = (k) => s.bars.some((b) => b[k] && !b.hidden);
      const magnets = lv ? lv.magnets : level() >= 5;
      const slows = !lv && level() >= 10;
      if (magnets && s.magnet <= 0 && !has("magnet") && r.magnet < 0.1) bar.magnet = { dx: giftSlot(o.w, rings) };
      else if (slows && s.slow <= 0 && s.slowWait <= 0 && !has("slow") && r.slowdown < 0.1) { bar.slow = { dx: giftSlot(o.w, rings) }; s.slowWait = 30; }
      else if ((!lv || lv.gems) && !has("gem") && r.gem < 0.05) bar.gem = { dx: giftSlot(o.w, rings) };
      const gift = bar.magnet || bar.gem;
      if (gift) rings = bar.rings = rings.filter((q) => Math.abs(q.dx - gift.dx) >= 22);
    }
    bar.sweep = rings.length >= 3;
    if (bar.hurdle === "moving") {
      bar.amp = clamp((W - bar.w - 2 * MARGIN) / 2, 0, 64);
      bar.baseX = clamp(bar.x, MARGIN + bar.amp, W - bar.w - MARGIN - bar.amp);
      bar.x = bar.baseX + bar.amp * Math.sin(bar.phase);
    }
    if (s.level) s.appeared += rings.length;
    s.bars.push(bar);
    return bar;
  };
  const makeBar = (y, minW, maxW) => {
    const index = s.index++;
    const r = rolls(s.seed, index);
    s.gapRoll = r.gap;
    const hurdle = s.level ? pickHurdle(s.level.mix, r.hurdle) : null;
    if (hurdle === "side") {
      const w = lerp(W * 0.52, W * 0.66, r.width);
      return addBar({ x: r.side < 0.5 ? 0 : W - w, y, w, rolls: r, hurdle });
    }
    const w = lerp(minW, maxW, r.width);
    return addBar({ x: lerp(MARGIN, Math.max(MARGIN + 1, W - w - MARGIN), r.x), y, w, rolls: r, hurdle });
  };
  const ensureBars = () => {
    while (s.nextY < H + 200) {
      if (s.level) {
        if (s.finish) break;
        if (s.index >= s.level.goal) {
          s.finish = true;
          addBar({ x: 0, y: s.nextY, w: W, rings: 0, finish: true });
          s.nextY += GAP;
          break;
        }
        makeBar(s.nextY, s.level.minW, s.level.maxW);
      } else {
        const d = game === "match" ? clamp((s.index - 10) / 93, 0, 1) : Math.min(1, s.time / 60);
        makeBar(s.nextY, 110 - d * 25, 200 - d * 40);
      }
      s.nextY += GAP + lerp(-6, 10, s.gapRoll);
    }
    s.bars = s.bars.filter((b) => b.y > -80);
  };

  /* ---- balls ---- */
  const makeBall = (i, x, bar) => ({
    i, x, y: bar.y - R, vx: 0, vy: 0, on: bar, left: null, startLow: false,
    score: 0, rings: 0, streak: 0, pending: 0, charge: 0, bursts: 0, out: false, saw: 0, sawLeft: 0,
    name: i ? RIVALS[i - 1].name : "You", color: i ? RIVALS[i - 1].color : YOU, skill: i ? RIVALS[i - 1].skill : 1, slip: i ? RIVALS[i - 1].slip : 0,
    brain: { wait: 0.35 + Math.random() * 0.5, side: 0, think: 0, skip: 0, lost: false },
  });

  const reset = () => {
    layout();
    popups = [];
    bits = [];
    bubble = null;
    talkWait = 1.2;
    shake = flash = 0;
    clock = 0;
    s = {
      level: game === "level" ? levelInfo(zone().level) : null,
      bars: [], balls: [], index: 0, gapRoll: 0.5, finish: false, time: 0, cleared: 0, appeared: 0, skippedRings: 0,
      magnet: 0, slow: 0, slowWait: 0, double: "off", resumes: 0, helped: false, gems: 0, spike: 0, warning: null, warningLeft: 0,
      wave: 9, rise: 70, room: "gear-works", gentle: false, nextY: 0, sweeps: 0,
    };
    s.seed = s.level ? s.level.seed : newSeed();
    if (game === "match") s.room = ROOMS[Number(s.seed % BigInt(ROOMS.length))];
    s.gentle = game === "arcade" && (!player || runs <= 3); // the first runs are easier, as in the app
    const startY = Math.min(H - 110, H * 0.75);
    const first = addBar({ x: W / 2 - 100, y: startY, w: 200, scored: true, rings: 0 });
    const d = s.level;
    for (let i = 1; i <= 10; i++) makeBar(startY + i * GAP, d ? d.minW : 100, d ? d.maxW : 190);
    s.nextY = startY + 11 * GAP;
    s.balls.push(makeBall(0, W / 2, first));
    if (game === "match") RIVALS.forEach((_, i) => s.balls.push(makeBall(i + 1, W / 2 + [-34, 34, -66][i], first)));
    clearInput();
  };

  /* ---- popups, talk ---- */
  const pop = (text, size, fill, x, y, stroke = "#ffffff") => popups.push({ text, size, fill, stroke, x, y, t: 0 });
  const say = (b, kind, force) => {
    if (game !== "match" || !micOn || b.out && kind !== "out" || (!force && talkWait > 0)) return;
    const text = pickOne(TALK[kind]);
    if (bubble && bubble.text === text) return;
    bubble = { b, text, t: 0 };
    talkWait = 2.6 + Math.random() * 1.6;
    sound.duck();
  };
  const talker = () => pickOne(s.balls.slice(1).filter((b) => !b.out)) || null;

  /* ---- landing and scoring (commitSafeLanding, addSkipScore) ---- */
  const addScore = (b, n) => (b.score += b.i === 0 && doubled() ? n * 2 : n);
  const barDone = (b, bar) => {
    bar.scored |= bit(b);
    if (b.i !== 0) { b.bars = (b.bars || 0) + 1; return; }
    const before = level();
    s.cleared += 1;
    if (!s.level && level() > before && (level() - 1) % 2 === 0) {
      // every second level brings a magnet, on the lowest bar
      const last = s.bars.reduce((a, c) => (c.y > a.y ? c : a));
      s.bars.forEach((c) => (c.magnet = null));
      last.magnet = { dx: giftSlot(last.w, last.rings) };
      last.rings = last.rings.filter((q) => Math.abs(q.dx - last.magnet.dx) >= 22);
    }
  };
  const skip = (b, bar) => {
    if (b.i === 0 && s.level) {
      bar.skipped = true;
      s.skippedRings += bar.rings.filter((q) => !(q.got & 1)).length;
    }
    barDone(b, bar);
    const base = SKIPS[Math.min(b.streak, 3)] * (b.startLow ? 2 : 1);
    b.streak += 1;
    b.pending += b.i === 0 && doubled() ? base * 2 : base;
  };
  const landed = (b, bar) => {
    b.brain.side = 0;
    b.brain.think = 0;
    b.brain.skip = Math.random() < 0.3 ? 1 + Math.floor(Math.random() * 2) : 0;
    b.brain.wait = 0.08 + Math.random() * (0.5 - b.skill * 0.25);
    b.brain.lost = false;
    // the computer players slip up more as it gets faster; Leo first, Maya last
    if (b.i && Math.random() < (0.008 + s.time * 0.001) * b.slip) b.brain.lost = true;
    else if (b.i && Math.random() < 0.04) b.brain.wait += 0.4 + Math.random() * 0.6;
    if (bar.finish) {
      b.score += b.pending;
      b.pending = 0;
      if (b.i === 0) finishLevel();
      return;
    }
    b.score += b.pending;
    b.pending = 0;
    if (b.streak > 1) {
      if (b.i === 0) {
        pop(`${b.streak}x Combo`, 22 + Math.min(b.streak, 6), b.startLow ? "#2e9e52" : INK, b.x, bar.y - RING_HOVER);
        const t = talker();
        if (t && b.streak > 2) say(t, "yours");
      } else say(b, "combo");
    }
    b.streak = 0;
    if (!(bar.scored & bit(b))) {
      barDone(b, bar);
      addScore(b, low(b) ? 200 : 100);
    }
  };
  const leaveBar = (b) => {
    b.startLow = low(b);
    b.left = b.on;
    b.on = null;
    b.vy = 40;
  };
  const collect = (b) => {
    const reach = (R + RING / 2 + 4) ** 2;
    for (const bar of s.bars) {
      if (bar.hidden & bit(b)) continue;
      if (Math.abs(bar.y - RING_HOVER - b.y) > 60) continue;
      const ry = bar.y - RING_HOVER;
      let took = false;
      for (const ring of bar.rings) {
        if (ring.got & bit(b)) continue;
        const dx = b.x - bar.x - ring.dx;
        if (dx * dx + (b.y - ry) ** 2 > reach) continue;
        ring.got |= bit(b);
        took = true;
        addScore(b, 25);
        gotRing(b, bar);
        if (b.i === 0) bits.push({ kind: "ring", x: bar.x + ring.dx, y: ry, t: 0, life: 0.14 });
      }
      if (took && bar.sweep && bar.rings.every((q) => q.got & bit(b))) {
        addScore(b, 100);
        if (b.i === 0) s.sweeps += 1;
      }
      if (b.i !== 0) continue;
      const near = (gift, y, r) => gift && (b.x - bar.x - gift.dx) ** 2 + (b.y - y) ** 2 <= r * r;
      if (near(bar.magnet, ry, R + 15)) { bar.magnet = null; s.magnet = MAGNET_TIME; sound.play("pickup"); }
      if (near(bar.gem, ry, R + 15)) { bar.gem = null; s.gems += 1; bank.gems += 1; sound.play("pickup"); }
      if (bar.slow && (b.on === bar || near(bar.slow, bar.y - (bar.rings.length ? 48 : 18), R + 44))) { bar.slow = null; s.slow = SLOW_TIME; sound.play("pickup"); }
    }
  };
  const gotRing = (b, bar) => {
    b.rings += 1;
    if (b.charge < capacity(b)) b.charge += 1;
    if (b.i !== 0) return;
    if (player) bank.rings += 1;
    if (bar.skipped) s.skippedRings = Math.max(0, s.skippedRings - 1);
    sound.play("pickup");
  };
  const pullRings = () => {
    const b = you();
    for (const bar of s.bars) {
      if (bar.hidden & 1 || bar.y <= 0 || bar.y + BAR_H >= b.y - R) continue;
      let i = 0;
      for (const ring of bar.rings) {
        if (ring.got & 1) continue;
        ring.got |= 1;
        gotRing(b, bar);
        bits.push({ kind: "pull", x: bar.x + ring.dx, y: bar.y - RING_HOVER, t: -0.045 * i++, life: 0.38 });
      }
    }
  };

  /* ---- Burst and attacks ---- */
  const shatter = (bar, from, delay, colors) => {
    if (reduceMotion) return;
    const n = Math.max(3, Math.floor(bar.w / 24));
    const w = bar.w / n;
    for (let i = 0; i < n; i++) {
      const x = bar.x + w * (i + 0.5);
      const y = bar.y + BAR_H / 2;
      const len = Math.max(1, Math.hypot(x - from.x, y - from.y));
      const push = 70 + Math.random() * 90;
      bits.push({ kind: "piece", x, y, w, color: colors[i % colors.length], dx: ((x - from.x) / len) * push + (Math.random() * 80 - 40), dy: ((y - from.y) / len) * push + (Math.random() * 80 - 40), spin: Math.random() * 10 - 5, t: -delay, life: 0.45 + Math.random() * 0.25 });
    }
  };
  const wave = (x, y, color, width, delay = 0) => { if (!reduceMotion) bits.push({ kind: "wave", x, y, color, width, t: -delay, life: 0.6 }); };
  const rays = (x, y, colors) => {
    if (reduceMotion) return;
    for (let i = 0; i < 18; i++) bits.push({ kind: "ray", x, y, a: (i / 18) * Math.PI * 2, reach: 130 + Math.random() * 100, color: colors[i % colors.length], t: 0, life: 0.45 });
  };
  const burst = (b) => {
    if (phase !== "play" && phase !== "watch") return;
    if (b.out || game === "level" || b.charge < capacity(b)) return;
    b.charge = 0;
    b.bursts += 1;
    b.pending = b.streak = 0;
    const mine = s.bars.filter((bar) => !(bar.hidden & bit(b)));
    const seatY = H - 52;
    if (b.i === 0) {
      const points = mine.length * 200 * (doubled() ? 2 : 1);
      b.score += points;
      for (const bar of mine) {
        if (bar.y < H + 20) shatter(bar, b, Math.hypot(bar.x + bar.w / 2 - b.x, bar.y - b.y) / 1500, ["#ffd62e", "#ff9f1a", "#fff3b0"]);
        if (bar.y < seatY + GAP - 10) { bar.hidden |= 1; bar.scored |= 1; }
      }
      wave(b.x, b.y, "#ffd62e", 16);
      wave(b.x, b.y, "#ff8c1f", 8, 0.09);
      rays(b.x, b.y, ["#ffd62e", "#ff8c1f", "#ffffff"]);
      popups.push({ text: "BURST!", size: 50, fill: "#ffd62e", stroke: "#8c3d00", x: W / 2, y: H * 0.42, t: 0, big: true });
      popups.push({ text: `+${fmt(points)}`, size: 26, fill: INK, stroke: "#ffffff", x: W / 2, y: H * 0.42 + 44, t: 0, big: true });
      shake = reduceMotion ? 0 : 16;
      flash = 1;
      flashColor = "#ffd62e";
      sound.play("burst");
      const x = clamp(b.x - 80, MARGIN, W - MARGIN - 160);
      const seat = addBar({ x, y: seatY, w: 160, hidden: 14, rings: 4 });
      b.on = seat;
      b.x = clamp(b.x, x, x + 160);
      b.y = seatY - R;
      b.vx = b.vy = 0;
      clearInput();
      landed(b, seat);
    } else {
      b.score += 1600;
      const safe = mine.filter((bar) => bar.y < sawTop(b) - 20 && bar.y > H * 0.6);
      const to = safe[safe.length - 1];
      if (to) { b.on = to; b.x = to.x + to.w / 2; b.y = to.y - R; b.vy = 0; landed(b, to); }
    }
    if (game === "match") attack(b);
  };
  const attack = (from) => {
    const rivals = s.balls.filter((b) => b !== from && !b.out);
    if (!rivals.length) return;
    const to = rivals.reduce((a, c) => (c.score > a.score ? c : a));
    const kind = pickOne(Object.keys(ATTACKS));
    if (from.i === 0) {
      setTimeout(() => phase !== "watch" && pop(`${ATTACKS[kind]} → ${to.name}!`, 20, "#2e9e52", W / 2, H * 0.62), 500);
      setTimeout(() => s && !to.out && say(to, "burst", true), 1500);
    } else say(from, "attack", true);
    if (to.i === 0) {
      s.warning = kind;
      s.warningFrom = from;
      s.warningLeft = ATTACK_WARNING;
    } else if (kind === "saw") to.sawLeft = ATTACK_TIME;
    else to.brain.wait += kind === "speed" ? 0.9 : 0.2;
  };
  const updateAttacks = (dt) => {
    if (s.warning) {
      s.warningLeft -= dt;
      if (s.warningLeft <= 0) {
        const kind = s.warning;
        s.warning = null;
        if (kind === "speed") s.spike = ATTACK_TIME;
        if (kind === "saw") you().sawLeft = ATTACK_TIME;
        if (kind === "cold") s.bars.filter((b) => b.y > you().y && !(b.hidden & 1) && b.rings.some((q) => !(q.got & 1))).sort((a, b) => a.y - b.y).slice(0, 3).forEach((b) => b.rings.forEach((q) => (q.got |= 1)));
      }
    }
    s.spike = Math.max(0, s.spike - dt);
    if (s.level?.boss) {
      s.wave -= dt;
      if (s.wave <= 0) {
        s.wave = 9;
        you().sawLeft = ATTACK_TIME;
        pop("Saw rising!", 20, "#c72e2e", W / 2, H * 0.7);
      }
    }
    for (const b of s.balls) {
      b.sawLeft = Math.max(0, b.sawLeft - dt);
      const target = b.sawLeft > 0 ? 70 : 0;
      b.saw = target > b.saw ? Math.min(target, b.saw + 140 * dt) : Math.max(target, b.saw - 140 * dt);
    }
  };

  /* ---- the computer's thumbs ---- */
  const seen = (b) => (bar) => !(bar.hidden & bit(b)) && !bar.gone && bar.solid;
  const fallTimeTo = (d, vy) => (-(vy + s.rise) + Math.sqrt((vy + s.rise) ** 2 + 2 * GRAVITY * Math.max(0, d))) / GRAVITY;
  const reachable = (b, bar, x, y, vy, walk) => {
    const t = fallTimeTo(bar.y - y - s.rise * 0, vy);
    const reach = MOVE * t * 0.86;
    if (x + reach < bar.x + 5 || x - reach > bar.x + bar.w - 5) return false;
    return bar.y - s.rise * (walk + t) < sawTop(b) - (walk ? 16 : 2);
  };
  const think = (b, dt) => {
    const br = b.brain;
    if (b.on) {
      const bar = b.on;
      if (bar.finish) return 0;
      const urgent = b.y < Math.max(H * (0.2 + 0.18 * b.skill), s.rise * 2.4) || bar.crumble != null;
      br.wait -= dt;
      if (!urgent && br.wait > 0) return 0;
      if (!urgent && b.y > H * 0.42 && bar.hurdle !== "icy") {
        const ring = bar.rings.filter((q) => !(q.got & bit(b))).sort((p, q) => Math.abs(bar.x + p.dx - b.x) - Math.abs(bar.x + q.dx - b.x))[0];
        if (ring) return Math.sign(bar.x + ring.dx - b.x) || 0;
      }
      if (!urgent && b.y > H * (0.68 - 0.06 * b.skill)) return 0; // plenty of room yet: let the next bars come up
      br.think -= dt;
      if (br.think <= 0 || !br.side) {
        br.think = b.i ? 0.6 : 0.2;
        let bestCost = Infinity;
        let side = 0;
        const below = s.bars.filter((c) => c !== bar && c.y > bar.y + 6 && seen(b)(c)).sort((p, q) => p.y - q.y).slice(0, 5);
        for (const d of [-1, 1]) {
          const edge = d < 0 ? bar.x - 2 : bar.x + bar.w + 2;
          if (edge < MIN_X || edge > MAX_X) continue;
          const walk = Math.abs(edge - b.x) / (bar.hurdle === "sticky" ? MOVE / 2 : MOVE);
          below.forEach((c, i) => {
            if (!reachable(b, c, edge, bar.y, 40, walk)) return;
            const cost = walk * 1.2 + (b.y > H * 0.5 ? i : Math.max(0, i - br.skip)) * 0.5 + (c.hurdle === "bouncy" ? 1.2 : 0) + (c.hurdle === "blinking" ? 0.6 : 0) - c.rings.length * 0.08 + Math.random() * 0.5 * (b.i ? 1 : 0.2) - (d === br.side ? 0.7 : 0);
            if (cost < bestCost) { bestCost = cost; side = d; }
          });
          if (bestCost === Infinity && b.y < Math.max(H * 0.2, s.rise * 1.6)) {
            // nothing within reach and the top is close: go for the nearer way down
            const next = below[0];
            const far = next ? Math.max(0, next.x - edge, edge - next.x - next.w) : 0;
            const cost = far + walk * 60 - (d === br.side ? 60 : 0);
            if (!side || cost < br.far) { side = d; br.far = cost; }
          }
        }
        br.side = side;
      }
      return br.side;
    }
    if (br.lost && b.vy > 200) return 0;
    // clear of the bar it just left first, or it would step straight back on
if (b.left && b.vy >= 0 && b.y + R < b.left.y + 14 && b.x > b.left.x - 24 && b.x < b.left.x + b.left.w + 24) {
      const right = b.x > b.left.x + b.left.w / 2;
      const clear = right ? b.x - b.left.x - b.left.w : b.left.x - b.x;
      return clear > 5 ? 0 : right ? 1 : -1;
    }
    // over a bouncy bar: get past its nearer open end
    const under = s.bars.find((c) => c.hurdle === "bouncy" && seen(b)(c) && c.y > b.y + R - 2 && c.y < b.y + 110 && b.x > c.x - 14 && b.x < c.x + c.w + 14);
    if (under) {
      const toLeft = under.x - 5 < MIN_X ? 999 : b.x - under.x;
      const toRight = under.x + under.w + 5 > MAX_X ? 999 : under.x + under.w - b.x;
      if (Math.min(toLeft, toRight) < -5) return 0;
      return toLeft < toRight ? -1 : 1;
    }
    const below = s.bars.filter((c) => c !== b.left && c.y > b.y + R - 4 && seen(b)(c)).sort((p, q) => p.y - q.y);
    const can = below.filter((c) => reachable(b, c, b.x, b.y + R, b.vy, 0));
    const want = can[b.startLow ? 0 : Math.min(can.length - 1, Math.max(0, br.skip - b.streak))] || below[0];
    if (!want) return 0;
    const calm = (list) => list.find((c) => c.hurdle !== "bouncy");
    return steer(b, want.hurdle === "bouncy" ? calm(can) || calm(below) || want : want);
  };
  const steer = (b, bar) => {
    const goal = clamp(bar.x + bar.w * (0.5 + [0, -0.22, 0.22, -0.1][b.i]), b.x - 30, b.x + 30);
    const target = clamp(goal, bar.x + 8, bar.x + bar.w - 8);
    const d = target - b.x;
    return Math.abs(d) < 4 ? 0 : Math.sign(d);
  };

  /* ---- one ball for one frame (updatePlay) ---- */
  const moveBall = (b, dt, rise) => {
    const riding = b.on;
    let speed = MOVE;
    if (riding?.hurdle === "sticky") speed *= 0.5;
    let target;
    let steering = true;
    if (b.i === 0 && player) {
      if (slideMode && input.slideTarget != null) target = clamp((input.slideTarget - b.x) / dt, -speed, speed);
      else {
        const dir = input.keys || holdDir();
        target = dir * speed;
        steering = dir !== 0;
      }
    } else {
      const dir = think(b, dt);
      target = dir * speed;
      steering = dir !== 0;
    }
    if (riding?.hurdle === "icy") {
      if (!steering) b.vx *= Math.max(0, 1 - 0.6 * dt);
      else b.vx += clamp(target - b.vx, -520 * dt, 520 * dt);
    } else b.vx = target;
    b.x += b.vx * dt;
    if (riding) {
      b.x += riding.dx;
      if (b.i === 0 && input.slideTarget != null) input.slideTarget += riding.dx;
      if (riding.hurdle === "conveyor") b.x += riding.dir * 85 * dt;
    }
    if (b.x < MIN_X || b.x > MAX_X) { b.x = clamp(b.x, MIN_X, MAX_X); b.vx = 0; }

    if (riding) {
      b.y = riding.y - R;
      if (riding.gone || !riding.solid || b.x < riding.x - 1 || b.x > riding.x + riding.w + 1) leaveBar(b);
    } else {
      const before = b.y + R;
      b.vy = Math.min(MAX_FALL, b.vy + GRAVITY * dt);
      b.y += b.vy * dt;
      let on = null;
      if (b.vy >= 0) {
        for (const bar of s.bars) {
          if (bar.gone || !bar.solid || bar.hidden & bit(b) || bar.y >= sawTop(b)) continue;
          if (b.x <= bar.x - 2 || b.x >= bar.x + bar.w + 2) continue;
          const bottom = b.y + R;
          if (before <= bar.y + Math.max(4, rise) && bottom >= bar.y && bottom <= bar.y + 24 + rise) { on = bar; break; }
        }
      }
      if (on) {
        b.y = on.y - R;
        b.on = on;
        b.vy = 0;
      }
      for (const bar of s.bars) {
        if (bar === on || bar.scored & bit(b) || bar.hidden & bit(b) || bar.gone) continue;
        if (b.vy >= 0 && before <= bar.y + Math.max(4, rise) && b.y + R > bar.y && (!on || bar.y < on.y)) skip(b, bar);
      }
      if (on) {
        landed(b, on);
        if (on.hurdle === "bouncy") {
          b.on = null;
          b.left = null;
          b.vy = -470;
          b.startLow = low(b);
        } else if (on.hurdle === "crumbling" && on.crumble == null) on.crumble = 0.6;
      }
    }
    for (const bar of s.bars) {
      if (!(bar.scored & bit(b)) && !(bar.hidden & bit(b)) && !bar.gone && bar.y + BAR_H < b.y - R) skip(b, bar);
    }
    if (b.on) { b.score += b.pending; b.pending = 0; if (b.on !== riding) b.streak = 0; }
    if (phase === "done") return;
    collect(b);

    const hitSaw = b.y + R >= sawTop(b);
    if (hitSaw || b.y - R <= TOP) out(b, hitSaw);
    else if (b.i && b.y < H * 0.2) say(b, "high");
  };

  const out = (b, atBottom) => {
    if (b.i === 0 && game === "arcade" && !player && b.charge >= capacity(b)) return burst(b);
    b.out = true;
    b.pending = b.streak = 0;
    b.on = null;
    b.vy = 0;
    wave(b.x, b.y, "#db2e33", 10);
    if (b.i) {
      say(b, "out", true);
      pop(`${b.name} is out`, 20, INK, W / 2, H * 0.55);
      if (s.balls.slice(1).every((o) => o.out) && !you().out) return finishMatch(1);
      return;
    }
    shake = reduceMotion ? 0 : 12;
    flash = 0.45;
    flashColor = "#c72e2e";
    s.atBottom = atBottom;
    s.magnet = s.slow = 0;
    s.double = "off";
    for (let i = 0; i < (reduceMotion ? 0 : 24); i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 40 + Math.random() * 120;
      bits.push({ kind: "piece", x: b.x, y: b.y, w: 6, color: YOU, dx: Math.cos(a) * v, dy: Math.sin(a) * v, spin: 4, t: 0, life: 0.5 });
    }
    sound.play(atBottom ? "death_bottom" : "death");
    clearInput();
    phase = "falling";
    fallTime = 0;
  };

  /* ---- a frame of play ---- */
  const step = (dt) => {
    s.time += dt;
    clock += dt;
    updateAttacks(dt);
    talkWait -= dt;
    if (talkWait < -2.5 && game === "match") { const t = talker(); if (t) say(t, you().y < H * 0.25 ? "youHigh" : s.time < 6 ? "start" : "idle"); }

    if (s.double === "manual" && you().y <= H * 0.25) s.double = "off";
    let speed = s.level ? Math.min(s.level.max, s.level.start + s.time * s.level.ramp) : Math.min(400, 70 + s.time * 1.8);
    if (s.gentle) speed *= 0.8;
    if (s.slow > 0) speed = Math.max(Math.min(70, speed), speed - 100);
    if (doubled()) speed *= 2;
    if (s.spike > 0) speed *= 1.5;
    s.rise = speed;
    const rise = speed * dt;
    s.nextY -= rise;
    for (const bar of s.bars) {
      bar.y -= rise;
      bar.dx = 0;
      if (bar.hurdle === "moving") {
        const x = bar.baseX + bar.amp * Math.sin(clock * 1.6 + bar.phase);
        bar.dx = x - bar.x;
        bar.x = x;
      } else if (bar.hurdle === "blinking") {
        const beat = (clock + (bar.phase / (2 * Math.PI)) * 2.4) % 2.4;
        bar.solid = beat < 1.6;
        bar.alpha = bar.solid ? 1 : beat > 2.1 ? 0.45 : 0.18;
      } else if (bar.crumble != null && !bar.gone) {
        bar.crumble -= dt;
        if (bar.crumble <= 0) { bar.gone = true; shatter(bar, { x: bar.x + bar.w / 2, y: bar.y - 40 }, 0, [HURDLE_FILL.crumbling]); }
      }
    }
    s.magnet = Math.max(0, s.magnet - dt);
    s.slow = Math.max(0, s.slow - dt);
    s.slowWait = Math.max(0, s.slowWait - dt);
    for (const b of s.balls) {
      if (b.out) { if (b.i && b.y < H + 40) { b.vy += 900 * dt; b.y += b.vy * dt; } continue; }
      moveBall(b, dt, rise);
      if (phase !== "play" && phase !== "watch") return;
      // the computer fires a full Burst when it is in trouble, or soon after it fills
      if ((b.i || !player) && b.charge >= capacity(b) && (b.y < H * 0.25 || Math.random() < dt * 0.25)) burst(b);
    }
    if (s.magnet > 0) pullRings();
    ensureBars();
  };

  /* ---------------- The app's drawings ---------------- */
  const FONT = '-apple-system, "SF Pro Display", system-ui, "Segoe UI", Roboto, sans-serif';
  const setFont = (size, weight = 900, wide = true) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if ("fontStretch" in ctx) ctx.fontStretch = wide ? "expanded" : "normal";
  };

  // Shaded gold ring: dark rim, light-to-deep band, a highlight at the upper left (RingStyle).
  const drawRing = (x, y, d) => {
    const r = d / 2;
    const band = d * 0.25;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.arc(x, y, r - band, 0, Math.PI * 2, true);
    ctx.fillStyle = "#a86605";
    ctx.fill();
    const rim = d * 0.045;
    const g = ctx.createLinearGradient(x - r * 0.6, y - r, x + r * 0.6, y + r);
    g.addColorStop(0, "#fff58f");
    g.addColorStop(0.5, "#ffd62e");
    g.addColorStop(1, "#f29e0a");
    ctx.beginPath();
    ctx.arc(x, y, r - rim, 0, Math.PI * 2);
    ctx.arc(x, y, r - band + rim, 0, Math.PI * 2, true);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r - band / 2, Math.PI * 1.05, Math.PI * 1.45);
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = band * 0.35;
    ctx.lineCap = "round";
    ctx.stroke();
  };

  // Faceted purple gem (GemStyle).
  const drawGem = (x, y, s) => {
    const h = s / 2;
    ctx.beginPath();
    ctx.moveTo(x - h, y - h * 0.35);
    ctx.lineTo(x - h * 0.5, y - h);
    ctx.lineTo(x + h * 0.5, y - h);
    ctx.lineTo(x + h, y - h * 0.35);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    const g = ctx.createLinearGradient(x, y - h, x, y + h);
    g.addColorStop(0, "#de94ff");
    g.addColorStop(0.5, "#b32eff");
    g.addColorStop(1, "#800ddb");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.moveTo(x - h * 0.5, y - h);
    ctx.lineTo(x, y - h * 0.35);
    ctx.lineTo(x - h, y - h * 0.35);
    ctx.closePath();
    ctx.fill();
  };

  // Steel saw blade with 12 hooked teeth (SawStyle).
  const drawBlade = (cx, cy, angle, facing) => {
    const tip = BLADE / 2 - 1;
    const root = tip * 0.74;
    const teeth = 12;
    const step = (Math.PI * 2) / teeth;
    const pt = (a, rr) => [cx + Math.cos(a) * rr * facing, cy + Math.sin(a) * rr];
    ctx.beginPath();
    ctx.moveTo(...pt(angle, root));
    for (let i = 0; i < teeth; i++) {
      const a = angle + i * step;
      const c = pt(a + step * 0.36, tip * 0.94);
      const t = pt(a + step * 0.86, tip);
      ctx.quadraticCurveTo(c[0], c[1], t[0], t[1]);
      ctx.lineTo(...pt(a + step, root));
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, tip);
    g.addColorStop(0.2, "#999999");
    g.addColorStop(0.7, "#ccd1de");
    g.addColorStop(1, "#f2f5fc");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "#212130";
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, tip * 0.52, 0, Math.PI * 2);
    ctx.strokeStyle = "#6b7085";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };

  let sawAngle = 0;
  const drawSaw = () => {
    const count = Math.max(1, Math.round(W / BLADE_STEP));
    const stepX = W / count;
    const cy = H - (SAW_H - BLADE / 2); // blade centres sit low; only their tops show
    for (let i = 0; i <= count; i++) {
      const facing = i % 2 ? -1 : 1;
      drawBlade(i * stepX, cy, sawAngle * facing, facing);
    }
    // red base with warning stripes, gloss and a dark top edge
    const top = H - BASE_H;
    const g = ctx.createLinearGradient(0, top, 0, H);
    g.addColorStop(0, "#ff5c5c");
    g.addColorStop(0.45, "#d6242e");
    g.addColorStop(1, "#8f0f1c");
    ctx.fillStyle = g;
    ctx.fillRect(0, top, W, BASE_H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, W, BASE_H);
    ctx.clip();
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    for (let x = -BASE_H; x < W; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, H);
      ctx.lineTo(x + BASE_H, top);
      ctx.lineTo(x + BASE_H + 10, top);
      ctx.lineTo(x + 10, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(0, top + 1.6, W, 1.6);
    ctx.fillStyle = "#212130";
    ctx.fillRect(0, top, W, 1.6);
  };

  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  /* ---- a map zone's scene behind the play (PlayBackdrop) ---- */
  const drawIcon = (kind, x, y, sz, color) => {
    const u = sz / 24;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(u, u);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const circle = (cx, cy, r) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); };
    const poly = (pts) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.fill(); };
    const line = (pts) => { ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke(); };
    switch (kind) {
      case "cloud": circle(-6, 2, 6); circle(1, -3, 8); circle(8, 3, 5.5); ctx.fillRect(-6, 2, 14, 6); break;
      case "sun": circle(0, 0, 6.5); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; line([[Math.cos(a) * 9, Math.sin(a) * 9], [Math.cos(a) * 12, Math.sin(a) * 12]]); } break;
      case "bird": poly([[-11, -2], [-2, 2], [6, -6], [11, -5], [7, 1], [1, 7], [-5, 5]]); break;
      case "mountain": poly([[-12, 9], [-4, -4], [1, 3], [5, -8], [13, 9]]); break;
      case "flag": line([[-7, 11], [-7, -10]]); poly([[-7, -10], [9, -10], [5, -4], [9, 2], [-7, 2]]); break;
      case "snowflake":
        for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; const cx = Math.cos(a) * 11, cy = Math.sin(a) * 11; line([[-cx, -cy], [cx, cy]]); }
        for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; const px = Math.cos(a) * 7, py = Math.sin(a) * 7; const b1 = a + 0.7, b2 = a - 0.7; line([[px + Math.cos(b1) * 3.5, py + Math.sin(b1) * 3.5], [px, py], [px + Math.cos(b2) * 3.5, py + Math.sin(b2) * 3.5]]); }
        break;
      case "flower": for (let i = 0; i < 5; i++) { const a = (i * 2 * Math.PI) / 5 - Math.PI / 2; circle(Math.cos(a) * 5.5, Math.sin(a) * 5.5 - 3, 4.5); } line([[0, 3], [0, 12]]); break;
      case "leaf": ctx.beginPath(); ctx.moveTo(-10, 8); ctx.quadraticCurveTo(-10, -10, 10, -9); ctx.quadraticCurveTo(10, 8, -10, 8); ctx.fill(); break;
      case "ladybug": circle(0, 2, 9); circle(0, -8, 4); break;
      case "wind": line([[-11, -5], [5, -5]]); ctx.beginPath(); ctx.arc(5, -8, 3, Math.PI / 2, -Math.PI * 0.8, true); ctx.stroke(); line([[-11, 1], [9, 1]]); line([[-8, 7], [3, 7]]); break;
      case "tornado": line([[-11, -9], [11, -9]]); line([[-8, -4], [9, -4]]); line([[-5, 1], [6, 1]]); line([[-3, 6], [4, 6]]); line([[-1, 10], [2, 10]]); break;
      case "columns": poly([[-12, -5], [0, -12], [12, -5]]); for (const cx of [-8, -2, 4]) ctx.fillRect(cx, -3, 3.5, 11); ctx.fillRect(-12, 9, 24, 3); break;
      case "hammer": ctx.fillRect(-2, -4, 4, 16); ctx.fillRect(-9, -10, 16, 7); break;
      case "drop": ctx.beginPath(); ctx.moveTo(0, -12); ctx.bezierCurveTo(4, -5, 9, 0, 9, 4); ctx.arc(0, 4, 9, 0, Math.PI); ctx.bezierCurveTo(-9, 0, -4, -5, 0, -12); ctx.fill(); break;
      case "tree": poly([[0, -12], [10, 4], [-10, 4]]); ctx.fillRect(-2, 4, 4, 8); break;
      case "bubbles": ctx.lineWidth = 2.2; for (const [cx, cy, r] of [[-4, 3, 6], [6, -5, 4], [7, 6, 2.5]]) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); } break;
      case "sparkle": poly([[0, -12], [3, -3], [12, 0], [3, 3], [0, 12], [-3, 3], [-12, 0], [-3, -3]]); break;
      case "moon": ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.arc(5, -3, 8, 0, Math.PI * 2, true); ctx.fill("evenodd"); break;
      case "bolt": poly([[3, -12], [-8, 2], [-1, 2], [-3, 12], [8, -2], [1, -2]]); break;
      case "crown": poly([[-11, 8], [-11, -6], [-5, 0], [0, -9], [5, 0], [11, -6], [11, 8]]); break;
      case "flame": ctx.beginPath(); ctx.moveTo(0, -12); ctx.bezierCurveTo(8, -4, 9, 2, 8, 5); ctx.arc(0, 4, 8, 0, Math.PI); ctx.bezierCurveTo(-9, -1, -4, -5, 0, -12); ctx.fill(); break;
      case "fish": ctx.beginPath(); ctx.ellipse(-2, 0, 9, 6, 0, 0, Math.PI * 2); ctx.fill(); poly([[6, 0], [12, -6], [12, 6]]); break;
      case "waves": for (const wy of [-5, 2, 9]) { ctx.beginPath(); ctx.moveTo(-12, wy); ctx.bezierCurveTo(-8, wy - 4, -4, wy - 4, 0, wy); ctx.bezierCurveTo(4, wy + 4, 8, wy + 4, 12, wy); ctx.stroke(); } break;
    }
    ctx.restore();
  };

  const hillsPath = (top, height, bumps, phase) => {
    ctx.beginPath();
    ctx.moveTo(0, top + height);
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wave = (Math.sin(t * Math.PI * bumps + phase) + 1) / 2;
      ctx.lineTo(W * t, top + height * (0.15 + 0.85 * (1 - wave) * 0.7));
    }
    ctx.lineTo(W, top + height);
    ctx.closePath();
  };

  const drawZoneScene = (z, n) => {
    ctx.globalAlpha = 0.5;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, z.top);
    sky.addColorStop(1, z.bottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // scenery down both edges, away from the middle where most of the play is
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < 8; i++) {
      const [kind, color] = z.decor[(i + n) % z.decor.length];
      const seed = i * 97 + n * 31;
      const left = i % 2 === 0;
      const jitter = (Math.sin(seed) + 1) / 2;
      const x = W * (left ? 0.05 + 0.06 * jitter : 0.89 + 0.06 * jitter);
      const y = H * (0.16 + (0.66 * (i + 0.5)) / 8);
      drawIcon(kind, x, y, 22 + 14 * ((Math.cos(seed * 1.7) + 1) / 2), color);
    }
    // two rows of hills along the bottom
    ctx.fillStyle = z.ground;
    ctx.globalAlpha = 0.28;
    hillsPath(H - 90, 90, 3, n);
    ctx.fill();
    ctx.globalAlpha = 0.4;
    hillsPath(H - 62, 62, 2, n * 2.1);
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  /* ---- the finish: a glossy gold bar with a FINISH plate, flags, and home below ---- */
  const drawCheckFlag = (x, y, size, mirror) => {
    const cell = size / 4.2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(mirror ? -1 : 1, 1);
    ctx.fillStyle = EDGE;
    ctx.fillRect(-1, -size, 2.2, size);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 ? "#ffffff" : EDGE;
        ctx.fillRect(1 + c * cell, -size + r * cell + Math.sin(c * 0.9) * 1.2, cell, cell);
      }
    }
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 1;
    ctx.strokeRect(1, -size, 4 * cell, 3 * cell);
    ctx.restore();
  };

  const drawCrossedFlags = (x, y) => {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(side * 0.45);
      drawCheckFlag(0, 10, 22, side < 0);
      ctx.restore();
    }
  };

  const drawHouse = (x, y, s, fill) => {
    ctx.beginPath();
    ctx.moveTo(x - s, y);
    ctx.lineTo(x, y - s);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x + s * 0.78, y);
    ctx.lineTo(x + s * 0.78, y + s * 0.85);
    ctx.lineTo(x - s * 0.78, y + s * 0.85);
    ctx.lineTo(x - s * 0.78, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  const drawFinish = (bar) => {
    // bar
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    roundRect(bar.x, bar.y + 3, bar.w, BAR_H, BAR_H / 2);
    ctx.fill();
    const g = ctx.createLinearGradient(0, bar.y, 0, bar.y + BAR_H);
    g.addColorStop(0, "#fff19a");
    g.addColorStop(0.45, "#ffd62e");
    g.addColorStop(1, "#e09a00");
    roundRect(bar.x, bar.y, bar.w, BAR_H, BAR_H / 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = EDGE;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    roundRect(bar.x + 8, bar.y + 2, bar.w - 16, 2.5, 1.25);
    ctx.fill();
    // flags on both ends
    drawCheckFlag(bar.x + 22, bar.y, 22, false);
    drawCheckFlag(bar.x + bar.w - 22, bar.y, 22, true);
    // the FINISH plate
    roundRect(W / 2 - 48, bar.y + BAR_H / 2 - 13, 96, 26, 7);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = EDGE;
    ctx.stroke();
    setFont(14);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = EDGE;
    ctx.fillText("FINISH", W / 2, bar.y + BAR_H / 2 + 1);
    // home below the line, between crossed flags
    const hy = bar.y + 78;
    drawHouse(W / 2, hy + 2, 25, "rgba(33,33,48,0.85)");
    drawHouse(W / 2, hy, 21, "#ffd62e");
    ctx.fillStyle = EDGE;
    ctx.fillRect(W / 2 - 4.5, hy + 6, 9, 11);
    drawCrossedFlags(W / 2 - 74, hy + 4);
    drawCrossedFlags(W / 2 + 74, hy + 4);
  };

  // Map-level hurdle bars: their colour with a dark outline, which shows on every zone.
  const drawHurdleBar = (bar) => {
    const alpha = bar.alpha ?? 1;
    ctx.globalAlpha = alpha * 0.25;
    ctx.fillStyle = "#000000";
    roundRect(bar.x, bar.y + 2.5, bar.w, BAR_H, BAR_H / 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    roundRect(bar.x, bar.y, bar.w, BAR_H, BAR_H / 2);
    ctx.fillStyle = HURDLE_FILL[bar.hurdle];
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = EDGE;
    ctx.stroke();
    if (bar.hurdle === "conveyor") {
      setFont(10, 900, false);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(26,26,28,0.75)";
      ctx.fillText(bar.dir < 0 ? "‹ ‹ ‹" : "› › ›", bar.x + bar.w / 2, bar.y + BAR_H / 2 + 0.5);
    } else if (bar.hurdle === "crumbling" && bar.crumble != null) {
      ctx.strokeStyle = "rgba(33,33,48,0.6)";
      ctx.lineWidth = 1.2;
      for (let k = 1; k < 4; k++) line2(bar.x + (bar.w * k) / 4, bar.y + 1, bar.x + (bar.w * k) / 4 + 4, bar.y + BAR_H - 1);
    }
    ctx.globalAlpha = 1;
  };
  const line2 = (x1, y1, x2, y2) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };

  /* ---------------- Drawing the run ---------------- */
  const INK = "#1a1a1c";
  const ROOMS = ["steel-panels", "gear-works", "pipe-room", "factory-hall", "vault"];
  const rooms = {};
  const room = (name) => {
    if (!rooms[name]) { rooms[name] = new Image(); rooms[name].src = `${BASE}${name}.svg`; rooms[name].onload = () => !running && draw(); }
    return rooms[name];
  };
  const hexMix = (hex, other, t) => {
    const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const a = p(hex), b = p(other);
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
  };
  // Dark rim, light-to-deep body, gloss at the upper left (BallStyle).
  const drawBall = (x, y, color, r = R, magnet = false) => {
    ctx.save();
    ctx.translate(x - r, y - r);
    const d = r * 2;
    const disc = (cx, cy, q, fill) => { ctx.beginPath(); ctx.arc(cx, cy, q, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); };
    if (magnet) {
      ctx.beginPath(); ctx.arc(r, r, r, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = "#e62e33"; ctx.fillRect(0, 0, r, d);
      ctx.fillStyle = "#2e6beb"; ctx.fillRect(r, 0, r, d);
      ctx.fillStyle = "#dbdbdb"; ctx.fillRect(r - d * 0.03, 0, d * 0.06, d);
    } else {
      disc(r, r, r, hexMix(color, "#000000", 0.45));
      const g = ctx.createRadialGradient(d * 0.36, d * 0.32, 0, d * 0.45, d * 0.45, d * 0.6);
      g.addColorStop(0, hexMix(color, "#ffffff", 0.5));
      g.addColorStop(0.5, color);
      g.addColorStop(1, hexMix(color, "#000000", 0.28));
      disc(r, r, r * 0.88, g);
    }
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath(); ctx.ellipse(d * 0.39, d * 0.265, d * 0.17, d * 0.115, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath(); ctx.ellipse(d * 0.355, d * 0.25, d * 0.075, d * 0.06, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };
  const drawMagnet = (x, y, size) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 2);
    ctx.scale(size / 24, size / 24);
    const u = (color, w) => { ctx.beginPath(); ctx.moveTo(-6.5, 8); ctx.lineTo(-6.5, -1); ctx.arc(0, -1, 6.5, Math.PI, 0); ctx.lineTo(6.5, 8); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = "butt"; ctx.stroke(); };
    u("#b8bdc7", 5.4);
    u("rgba(122,128,138,0.4)", 1.8);
    ctx.fillStyle = "#e62e33"; ctx.fillRect(-9.2, 4, 5.4, 5.5);
    ctx.fillStyle = "#2e6beb"; ctx.fillRect(3.8, 4, 5.4, 5.5);
    ctx.restore();
  };
  const drawTortoise = (x, y, size) => {
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    const el = (cx, cy, rx, ry, fill, line) => { ctx.beginPath(); ctx.ellipse(cx * size, cy * size, rx * size, ry * size, 0, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); if (line) { ctx.strokeStyle = line; ctx.lineWidth = Math.max(1, size * 0.035); ctx.stroke(); } };
    el(0.5, 0.5, 0.46, 0.46, "#1ad9eb", "#058c9e");
    for (const fx of [0.3, 0.58]) el(fx, 0.67, 0.07, 0.06, "#fffaf0", "#0d2e38");
    el(0.71, 0.42, 0.1, 0.09, "#fffaf0", "#0d2e38");
    el(0.45, 0.48, 0.25, 0.18, "#fffaf0", "#0d2e38");
    el(0.74, 0.4, 0.024, 0.024, "#0d2e38");
    ctx.strokeStyle = "rgba(13,46,56,0.55)";
    ctx.beginPath(); ctx.moveTo(0.45 * size, 0.35 * size); ctx.lineTo(0.45 * size, 0.61 * size); ctx.moveTo(0.28 * size, 0.48 * size); ctx.lineTo(0.62 * size, 0.48 * size); ctx.stroke();
    ctx.restore();
  };

  let hits = [];
  const key = (x, y, w, h, radius, face, edge, depth) => {
    ctx.fillStyle = edge; roundRect(x, y + depth, w, h, radius); ctx.fill();
    ctx.fillStyle = face; roundRect(x, y, w, h, radius); ctx.fill();
  };
  const label = (text, size, x, y, fill, stroke, align = "center") => {
    setFont(size);
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = size * 0.2; ctx.lineJoin = "round"; ctx.strokeText(text, x, y); }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };
  const drawMic = (x, y, off, color) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 2; ctx.lineCap = "round";
    roundRect(-3, -9, 6, 11, 3); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -1, 6.2, 0.1, Math.PI - 0.1); ctx.moveTo(0, 5.5); ctx.lineTo(0, 8.5); ctx.moveTo(-3.5, 8.5); ctx.lineTo(3.5, 8.5); ctx.stroke();
    if (off) { ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(8, 8); ctx.stroke(); }
    ctx.restore();
  };
  // Little sound bars that move while someone talks.
  const drawVoice = (x, y, color) => {
    ctx.fillStyle = color;
    for (let i = 0; i < 4; i++) {
      const h = reduceMotion ? 7 : 3 + 7 * Math.abs(Math.sin(performance.now() / 110 + i * 1.3));
      roundRect(x + i * 4, y - h / 2, 2.6, h, 1.3);
      ctx.fill();
    }
  };

  const drawHud = () => {
    const TEXT = "#1b1440";
    const y = HUD_Y;
    const b = you();
    if (game === "match") {
      key(12, y - 20, 40, 38, 13, "#fff", "#c6bfe6", 3);
      drawMic(32, y - 1, !micOn, micOn ? TEXT : "#645c8c");
      hits.push({ x: 8, y: y - 24, w: 48, h: 48, run: () => { micOn = !micOn; if (!micOn) bubble = null; } });
    } else {
      key(12, y - 20, 40, 38, 13, "#fff", "#c6bfe6", 3);
      ctx.fillStyle = TEXT;
      roundRect(24.5, y - 9, 5, 16, 2.5); ctx.fill();
      roundRect(34.5, y - 9, 5, 16, 2.5); ctx.fill();
      hits.push({ x: 8, y: y - 24, w: 48, h: 48, run: pause });
    }
    drawGem(68, y, 13);
    setFont(15, 800, false);
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#8a1fd6";
    ctx.fillText(fmt(bank.gems), 79, y + 1);
    const rx = 79 + ctx.measureText(fmt(bank.gems)).width + 16;
    drawRing(rx, y, 14);
    ctx.fillStyle = "#946000";
    ctx.fillText(fmt(b.rings), rx + 11, y + 1);
    if (game !== "level") label(fmt(b.score), 20, W - 14, y + 1, TEXT, null, "right");

    if (game === "level") {
      const done = Math.min(s.cleared, s.level.goal);
      const cx = W - 92;
      label(`LEVEL ${s.level.number}`, 14, cx, y - 12, TEXT);
      ctx.fillStyle = "#dfdaf3"; roundRect(cx - 60, y, 78, 7, 3.5); ctx.fill();
      if (done) { ctx.fillStyle = "#7be01e"; roundRect(cx - 60, y, Math.max(7, (78 * done) / s.level.goal), 7, 3.5); ctx.fill(); }
      setFont(11, 800, false); ctx.textAlign = "left"; ctx.fillStyle = TEXT; ctx.fillText(`${done}/${s.level.goal}`, cx + 24, y + 4);
      const st = stars();
      ctx.fillStyle = "rgba(255,255,255,0.85)"; roundRect(cx - 56, y + 15, 112, 20, 10); ctx.fill();
      drawRing(cx - 43, y + 25, 11);
      setFont(11, 800, false); ctx.fillStyle = TEXT;
      ctx.fillText(`${Math.floor(share() * 100)}%`, cx - 33, y + 25.5);
      ctx.fillText("★".repeat(st) + "☆".repeat(3 - st), cx + 6, y + 25.5);
    }

    if (game === "match") {
      const column = (list, x) => {
        ctx.fillStyle = "rgba(255,255,255,0.62)"; roundRect(x, y + 28, 136, 42, 12); ctx.fill();
        list.forEach((o, i) => {
          const ry = y + 40 + i * 18;
          ctx.globalAlpha = o.out ? 0.45 : 1;
          drawBall(x + 14, ry, o.color, 5.5);
          setFont(12, 600, false); ctx.textAlign = "left"; ctx.fillStyle = TEXT;
          ctx.fillText(o.name, x + 24, ry + 0.5);
          if (bubble && bubble.b === o) drawVoice(x + 28 + ctx.measureText(o.name).width, ry, "#3b8206");
          setFont(13, 800, false); ctx.textAlign = "right"; ctx.fillStyle = o.i ? TEXT : "#3b8206";
          ctx.fillText(o.out ? "out" : fmt(o.score), x + 128, ry + 0.5);
          ctx.globalAlpha = 1;
        });
      };
      column(s.balls.slice(0, 2), 10);
      column(s.balls.slice(2), W - 146);
    }

    let ty = game === "match" ? y + 92 : y + 46;
    for (const [left, total, draw1] of [[s.magnet, MAGNET_TIME, drawMagnet], [s.slow, SLOW_TIME, drawTortoise]]) {
      if (left <= 0) continue;
      ctx.beginPath(); ctx.arc(32, ty, 17, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.fill();
      ctx.beginPath(); ctx.arc(32, ty, 17, -Math.PI / 2, -Math.PI / 2 + (left / total) * Math.PI * 2); ctx.strokeStyle = "#1ab3d9"; ctx.lineWidth = 3; ctx.stroke();
      draw1(32, ty, 20);
      ty += 42;
    }
    if (game === "level") return;

    // Burst: gold rises as rings come in, and it pulses when full
    const p = BURST_AT();
    const cap1 = capacity(b);
    const full = b.charge >= cap1;
    if (full && !reduceMotion) {
      const u = (performance.now() / 800) % 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, 26 * (1 + 0.5 * u), 0, Math.PI * 2); ctx.strokeStyle = `rgba(255,158,20,${0.9 * (1 - u)})`; ctx.lineWidth = 4; ctx.stroke();
    }
    const disc = (c, cy, fill) => { ctx.beginPath(); ctx.arc(c.x, cy, 26, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); };
    disc(p, p.y + 4, full ? "#b35700" : "#c6bfe6");
    disc(p, p.y, "#ffffff");
    ctx.save(); ctx.clip();
    const gold = ctx.createLinearGradient(0, p.y - 26, 0, p.y + 26);
    gold.addColorStop(0, "#ffe65c"); gold.addColorStop(1, "#ff8f0f");
    ctx.fillStyle = gold;
    const part = Math.min(1, b.charge / cap1);
    ctx.fillRect(p.x - 26, p.y + 26 - 52 * part, 52, 52 * part);
    ctx.restore();
    ctx.beginPath(); ctx.arc(p.x, p.y, 24.8, 0, Math.PI * 2); ctx.strokeStyle = full ? "rgba(255,255,255,0.85)" : "#c6bfe6"; ctx.lineWidth = 2.5; ctx.stroke();
    const z = full && !reduceMotion ? 1.08 + 0.13 * Math.sin(performance.now() / 127) : 1;
    ctx.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 - Math.PI / 2;
      const q = (i % 2 ? 8 : 13) * z;
      ctx.lineTo(p.x + Math.cos(a) * q, p.y + Math.sin(a) * q);
    }
    ctx.closePath();
    ctx.fillStyle = full ? "#fff" : `rgba(27,20,64,${0.3 + 0.35 * part})`;
    ctx.fill();
    hits.push({ x: p.x - 32, y: p.y - 32, w: 64, h: 64, run: () => burst(you()) });

    if (game !== "arcade") return;
    const q = SPEED_AT();
    const on = s.double;
    disc(q, q.y + 4, on === "off" ? "#c6bfe6" : on === "auto" ? "#05428f" : "#458d08");
    disc(q, q.y, on === "off" ? "#fff" : on === "auto" ? "#0f75db" : "#7be01e");
    ctx.beginPath(); ctx.arc(q.x, q.y, 24.8, 0, Math.PI * 2); ctx.strokeStyle = on === "off" ? "#c6bfe6" : "rgba(255,255,255,0.75)"; ctx.stroke();
    const ink = on === "off" ? "#443b70" : on === "auto" ? "#fff" : "#10220a";
    ctx.fillStyle = ink;
    for (const dx of [-9, 0]) { ctx.beginPath(); ctx.moveTo(q.x + dx, q.y - 14); ctx.lineTo(q.x + dx + 9, q.y - 9); ctx.lineTo(q.x + dx, q.y - 4); ctx.closePath(); ctx.fill(); }
    label("2×", 16, q.x, q.y + 8, ink);
    if (on !== "off") {
      ctx.fillStyle = on === "auto" ? "#05428f" : "#458d08"; roundRect(q.x - 19, q.y + 20, 38, 16, 8); ctx.fill();
      setFont(10, 900, false); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.fillText(on === "auto" ? "AUTO" : "ON", q.x, q.y + 28.5);
    }
    hits.push({ x: q.x - 32, y: q.y - 30, w: 64, h: 66, run: tapDouble });
  };
  let lastDouble = 0;
  const tapDouble = () => {
    const now = performance.now();
    const twice = now - lastDouble < 320;
    lastDouble = now;
    if (twice) s.double = "auto";
    else if (s.double === "off") { if (you().y > H * 0.25) s.double = "manual"; }
    else s.double = "off";
  };

  const drawBits = () => {
    const b = you();
    for (const p of bits) {
      if (p.t < 0 && p.kind !== "pull" && p.kind !== "piece") continue;
      const t = clamp(p.t / p.life, 0, 1);
      const ease = 1 - (1 - t) ** 2;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      if (p.kind === "wave") {
        ctx.beginPath(); ctx.arc(p.x, p.y, 10 + ease * (H - 10), 0, Math.PI * 2);
        ctx.strokeStyle = p.color; ctx.globalAlpha = 0.9 * (1 - t); ctx.lineWidth = p.width * (0.4 + ease * 3); ctx.stroke();
      } else if (p.kind === "ray") {
        ctx.translate(p.x + Math.cos(p.a) * p.reach * ease, p.y + Math.sin(p.a) * p.reach * ease); ctx.rotate(p.a);
        ctx.fillStyle = p.color; roundRect(-15 * (1 - 0.8 * t), -2.5, 30 * (1 - 0.8 * t), 5, 2.5); ctx.fill();
      } else if (p.kind === "piece") {
        ctx.translate(p.x + p.dx * ease, p.y + p.dy * ease); ctx.rotate(p.spin * t); ctx.scale(1 - 0.8 * t, 1 - 0.8 * t);
        ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -BAR_H / 2, p.w, BAR_H);
      } else if (p.kind === "pull") {
        const e = t ** 3;
        ctx.globalAlpha = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
        drawRing(lerp(p.x, b.x, e), lerp(p.y, b.y, e), RING * (1 - 0.65 * e));
      } else drawRing(p.x, p.y, RING * (1 + 0.55 * t));
      ctx.restore();
    }
  };
  const drawPopups = () => {
    for (const p of popups) {
      const t = p.t;
      const size = t < 0.1 ? lerp(0.45, 1.28, t / 0.1) : t < 0.2 ? lerp(1.28, 1, (t - 0.1) / 0.1) : 1;
      const u = clamp((t - 0.2) / 0.75, 0, 1);
      ctx.save();
      ctx.globalAlpha = Math.min(1, t / 0.08) * (1 - clamp((t - (p.big ? 0.9 : 0.5)) / 0.35, 0, 1));
      setFont(p.size);
      const half = ctx.measureText(p.text).width * 0.6;
      const lo = p.big ? 0 : half + 64;
      ctx.translate(p.big ? p.x : clamp(p.x, lo, Math.max(lo, W - half - 8)), p.y - 22 - (p.big ? 0 : 58 * (1 - (1 - u) ** 2)));
      ctx.scale(size, size);
      label(p.text, p.size, 0, 0, p.fill, p.stroke);
      ctx.restore();
    }
  };
  // What a friend says. In the app you hear them; here it is written.
  const drawBubble = () => {
    if (!bubble) return;
    const { b, text } = bubble;
    setFont(13, 700, false);
    const w = ctx.measureText(text).width + 44;
    const x = clamp(b.x - w / 2, 8, W - w - 8);
    const y = clamp(b.y - 56, HUD_Y + 78, H - 110);
    ctx.save();
    ctx.globalAlpha = Math.min(1, bubble.t / 0.12, (2.3 - bubble.t) / 0.25);
    ctx.fillStyle = b.color;
    roundRect(x, y, w, 30, 15); ctx.fill();
    if (b.y - y > 40 && b.y < H - 20) { const px = clamp(b.x, x + 16, x + w - 16); ctx.beginPath(); ctx.moveTo(px - 6, y + 29); ctx.lineTo(px + 6, y + 29); ctx.lineTo(px, y + 38); ctx.fill(); }
    drawVoice(x + 11, y + 15, "#fff");
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff"; setFont(13, 700, false);
    ctx.fillText(text, x + 32, y + 15.5);
    ctx.restore();
  };

  const draw = () => {
    hits = [];
    ctx.save();
    ctx.fillStyle = "#f5f5f0";
    ctx.fillRect(0, 0, W, H);
    if (s.level) drawZoneScene(zone(), zoneIndex + 1);
    else {
      const img = room(s.room);
      if (img.complete && img.naturalWidth) { const k = Math.max(W / 152, H / 330); ctx.drawImage(img, (W - 152 * k) / 2, (H - 330 * k) / 2, 152 * k, 330 * k); }
    }
    ctx.fillStyle = "rgba(199,46,46,0.08)"; ctx.fillRect(0, 0, W, WASH);
    ctx.fillStyle = "rgba(199,46,46,0.5)"; ctx.fillRect(0, 0, W, 3);
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
    const t = clock;
    for (const bar of s.bars) {
      if (bar.gone || bar.hidden & 1 || bar.y > H + 30) continue;
      if (bar.finish) { drawFinish(bar); continue; }
      if (bar.hurdle) drawHurdleBar(bar);
      else {
        ctx.fillStyle = "rgba(26,26,28,0.15)"; roundRect(bar.x, bar.y + 2.5, bar.w, BAR_H, BAR_H / 2); ctx.fill();
        ctx.fillStyle = INK; roundRect(bar.x, bar.y, bar.w, BAR_H, BAR_H / 2); ctx.fill();
      }
      const bob = (speed, phase, size) => (reduceMotion ? 0 : Math.sin(t * speed + bar.seed + phase) * size);
      bar.rings.forEach((q, i) => { if (!(q.got & 1)) drawRing(bar.x + q.dx, bar.y - RING_HOVER + bob(4.2, i * 0.7, 3), RING); });
      if (bar.gem) drawGem(bar.x + bar.gem.dx, bar.y - RING_HOVER + bob(3.8, 0.5, 3), 20);
      if (bar.magnet) drawMagnet(bar.x + bar.magnet.dx, bar.y - RING_HOVER + bob(3.6, 1.3, 2.5), 24);
      if (bar.slow) drawTortoise(bar.x + bar.slow.dx, bar.y - (bar.rings.length ? 48 : 18) + bob(3.4, 2.1, 2.5), 30);
    }
    for (let i = s.balls.length - 1; i >= 0; i--) {
      const b = s.balls[i];
      if (b.on && b.on.hidden & 1 && i) continue; // on a bar this screen no longer has
      if (i) ctx.globalAlpha = 0.85;
      drawBall(b.x, b.y, b.color, R, i === 0 && s.magnet > 0);
      ctx.globalAlpha = 1;
    }
    drawBits();
    const raised = you().saw;
    ctx.save();
    ctx.translate(0, -raised);
    drawSaw();
    ctx.restore();
    if (raised > 0) { ctx.fillStyle = "#8f0f1c"; ctx.fillRect(0, H - raised - 0.5, W, raised + 1); }
    ctx.restore();
    if (flash > 0) { ctx.globalAlpha = flash * 0.3; ctx.fillStyle = flashColor; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    if (phase !== "watch" || !playButton.hidden) drawHud();
    drawBubble();
    drawPopups();
    if (s.warning) {
      const blink = reduceMotion || performance.now() % 300 < 200;
      ctx.fillStyle = blink ? "rgba(199,46,46,0.95)" : "rgba(160,30,30,0.9)";
      roundRect(W / 2 - 118, H * 0.3, 236, 34, 17); ctx.fill();
      label(`${s.warningFrom.name}: ${ATTACKS[s.warning]}!`, 14, W / 2, H * 0.3 + 18, "#fff");
    }
    if (phase === "count") label(String(Math.ceil(countdown)), 96, W / 2, H * 0.4, INK, "#fff");
    ctx.restore();
  };

  /* ---------------- Sound: off until asked for ---------------- */
  const sound = (() => {
    let on = false;
    let audio = null;
    let music = null;
    let lastPickup = 0;
    const clips = {};
    const button = $('[data-tool="sound"]');
    const load = async (name) => {
      try {
        const data = await (await fetch(`${BASE}sfx_${name}.m4a`)).arrayBuffer();
        clips[name] = await audio.decodeAudioData(data);
      } catch { /* this browser can't play it: stay silent */ }
    };
    const set = (value) => {
      on = value;
      button.setAttribute("aria-pressed", String(on));
      if (on) {
        if (!audio) {
          const Audio2 = window.AudioContext || window.webkitAudioContext;
          if (Audio2) { audio = new Audio2(); ["pickup", "burst", "death", "death_bottom"].forEach(load); }
          music = new Audio(`${BASE}bgm_menu.m4a`);
          music.loop = true;
          music.volume = 0.22;
        }
        audio?.resume();
      }
      sync();
    };
    const sync = () => {
      if (!music) return;
      if (on && running && player && phase === "play") music.play().catch(() => {});
      else music.pause();
    };
    button.addEventListener("click", () => set(!on));
    return {
      sync,
      toggle: () => set(!on),
      get on() { return on; },
      play: (name) => {
        if (!on || !player || !audio || !clips[name]) return;
        if (name === "pickup") { if (audio.currentTime - lastPickup < 0.05) return; lastPickup = audio.currentTime; }
        const src = audio.createBufferSource();
        src.buffer = clips[name];
        src.connect(audio.destination);
        src.start();
      },
      duck: () => { if (music) { music.volume = 0.08; setTimeout(() => (music.volume = 0.22), 2300); } },
    };
  })();

  /* ---------------- Panels ---------------- */
  const share = () => (s.appeared ? Math.min(1, (you().rings + s.skippedRings * 0.5) / s.appeared) : 1);
  const stars = () => (share() >= threeStarShare(s.level.number) && !s.helped ? 3 : share() >= 0.5 ? 2 : 1);
  const showPanel = (html, actions) => {
    panel.innerHTML = `<div class="game__card">${html}<div class="game__actions">${actions.map((a, i) => (a.href
      ? `<a class="${a.kind || ""}" href="${a.href}" target="_blank" rel="noopener noreferrer">${esc(a.text)}</a>`
      : `<button type="button" class="${a.kind || ""}" data-i="${i}"${a.off ? " disabled" : ""}>${esc(a.text)}</button>`)).join("")}</div></div>`;
    panel.hidden = false;
    panel.querySelectorAll("[data-i]").forEach((el) => el.addEventListener("click", () => actions[el.dataset.i].run()));
    panel.querySelector("button:not([disabled])")?.focus({ preventScroll: true });
  };
  const hidePanel = () => { panel.hidden = true; panel.innerHTML = ""; };
  const android = window.stayLowAndroid; // store.js
  const getApp = android ? { text: android.short, href: android.url, kind: "store" } : { text: "get the full game, free", href: STORE, kind: "store" };
  const row = (a, b) => `<li><span>${esc(a)}</span><b>${esc(b)}</b></li>`;

  const gameOver = () => {
    const b = you();
    const why = s.atBottom ? "the saw got you" : "you touched the top";
    if (game === "match") return finishMatch(1 + s.balls.filter((o) => !o.out).length, why);
    phase = "done";
    if (game === "level") {
      return showPanel(`<p class="game__why">${why}</p><h3>level ${s.level.number}</h3><ul>${row("bars", `${Math.min(s.cleared, s.level.goal)} of ${s.level.goal}`)}${row("rings", `${Math.floor(share() * 100)}%`)}</ul>`, [
        resumeAction(), { text: "try again", run: play }, { text: `next: ${ZONES[(zoneIndex + 1) % ZONES.length].name}`, run: nextZone }, getApp]);
    }
    const record = b.score > best.arcade;
    if (record) { best.arcade = b.score; saved.set("best", b.score); }
    showPanel(`<p class="game__why">${why}</p><h3>${fmt(b.score)}</h3><p class="game__best">${record ? "new best!" : `best ${fmt(best.arcade)}`}</p><ul>${row("time", `${Math.floor(s.time)} s`)}${row("rings", fmt(b.rings))}${row("bars", fmt(s.cleared))}</ul>`, [
      resumeAction(), { text: "play again", run: play }, getApp]);
  };
  const resumeAction = () => {
    const price = 250 * 2 ** s.resumes;
    const has = bank.rings >= price;
    return { text: `resume · ${fmt(price)} rings`, kind: "go", off: !has, run: () => { bank.rings -= price; resume(); } };
  };
  // Same run, on a fresh bar in the lower part of the screen, after 3 seconds.
  const resume = () => {
    s.resumes += 1;
    s.helped = true;
    const b = you();
    const target = H * 0.72;
    const shown = s.bars.filter((bar) => !(bar.hidden & 1) && !bar.gone);
    const finish = shown.find((bar) => bar.finish && bar.y <= target + GAP);
    if (finish) { s.bars = s.bars.filter((bar) => bar !== finish); s.finish = false; }
    let y = target;
    const near = shown.filter((bar) => bar !== finish).sort((p, q) => Math.abs(p.y - target) - Math.abs(q.y - target))[0];
    if (near && Math.abs(near.y - target) <= GAP) { y = near.y; s.bars = s.bars.filter((bar) => bar !== near); }
    s.bars.forEach((bar) => { if (bar.y < y) bar.scored |= 1; });
    const bar = addBar({ x: W / 2 - 100, y, w: 200, scored: true, rings: 0 });
    Object.assign(b, { x: W / 2, y: y - R, vx: 0, vy: 0, on: bar, out: false, pending: 0, streak: 0, saw: 0, sawLeft: 0 });
    s.nextY = Math.max(s.nextY, Math.max(...s.bars.map((c) => c.y)) + GAP);
    ensureBars();
    shake = flash = 0;
    begin(3);
  };
  const finishLevel = () => {
    phase = "done";
    const n = stars();
    wave(you().x, you().y, "#ffd62e", 12);
    rays(you().x, you().y, ["#ffd62e", "#2e9e52", INK]);
    if (!player) { fallTime = 0; phase = "falling"; pop("★".repeat(n), 40, "#ffb800", W / 2, H * 0.45); return; }
    sound.play("burst");
    clearInput();
    const next = ZONES[(zoneIndex + 1) % ZONES.length];
    showPanel(`<p class="game__stars" aria-label="${n} of 3 stars">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></p><h3>level ${s.level.number} passed</h3><ul>${row("rings", `${Math.floor(share() * 100)}%`)}${row("3 stars take", `${Math.round(threeStarShare(s.level.number) * 100)}%`)}</ul>`, [
      { text: `next: ${next.name}, level ${next.level}`, kind: "go", run: nextZone }, { text: "play again", run: play }, getApp]);
  };
  const nextZone = () => { zoneIndex = (zoneIndex + 1) % ZONES.length; play(); };
  const finishMatch = (place, why) => {
    clearInput();
    if (!player) { phase = "falling"; fallTime = 0; return; }
    phase = "done";
    const win = place === 1;
    if (win) { wave(you().x, you().y, "#ffd62e", 12); rays(you().x, you().y, ["#ffd62e", "#2e9e52", INK]); sound.play("burst"); }
    const order = [...s.balls].sort((a, b) => (a.out - b.out) || b.score - a.score);
    const list = order.map((b) => `<li><span><i style="background:${b.color}"></i>${esc(b.name)}</span><b>${b.out ? "out" : "still in"} · ${fmt(b.score)}</b></li>`).join("");
    const gems = win && s.cleared >= 15;
    if (gems) bank.gems += 3;
    showPanel(`<p class="game__why">${win ? "last one standing" : why}</p><h3>${win ? "you win!" : `you came ${["", "1st", "2nd", "3rd", "4th"][place]}`}</h3>${gems ? '<p class="game__best">+3 gems</p>' : ""}<ul>${list}</ul><p class="game__note">These three are computer players. In the app they’re your friends, and you hear them.</p>`, [
      { text: "rematch", kind: "go", run: play }, getApp]);
  };
  function pause() {
    if (phase !== "play" && phase !== "count" || !player) return;
    phase = "pause";
    clearInput();
    sound.sync();
    pausePanel();
  }
  const pausePanel = () => showPanel("<h3>paused</h3>", [
    { text: "keep playing", kind: "go", run: () => { hidePanel(); begin(3); } },
    { text: "start over", run: play },
    { text: `controls: ${slideMode ? "slide one thumb" : "hold a side"}`, run: () => { slideMode = !slideMode; saved.set("slide", slideMode ? "1" : "0"); pausePanel(); } },
    { text: `sound: ${sound.on ? "on" : "off"}`, run: () => { sound.toggle(); pausePanel(); } },
    { text: "leave", run: leave }]);

  /* ---------------- Starting and stopping ---------------- */
  const CAPS = {
    match: ["last one standing, against 3 computer players", "In the app you race friends and hear them. Here, their talk is written."],
    arcade: ["the endless game", "Fill Burst with rings, tap 2× for double points."],
    level: ["one level from each of the 10 zones", "Reach the gold finish bar."],
  };
  const caption = () => {
    const [a, b] = CAPS[game];
    cap.innerHTML = `<b>${game === "level" ? `level ${zone().level} · ${zone().name}` : a}</b> ${b}`;
    modeButtons.forEach((el) => el.setAttribute("aria-pressed", String(el.dataset.game === game)));
  };
  const begin = (seconds) => {
    hidePanel();
    clearInput();
    countdown = seconds;
    phase = seconds ? "count" : "play";
    start();
    sound.sync();
  };
  function play() {
    player = true;
    runs += 1;
    playButton.hidden = true;
    shell.classList.add("is-playing");
    if (touch && !PAGE && !dialog?.open) openFull();
    hidePanel();
    caption();
    reset();
    begin(game === "match" ? 3 : runs === 1 ? 1 : 0);
    canvas.focus({ preventScroll: true });
    if (runs === 1) pop(touch ? "hold left or right" : "← → to move", 22, INK, W / 2, H * 0.3);
  }
  // Back to the page playing by itself.
  const watch = () => {
    player = false;
    phase = "watch";
    playButton.hidden = false;
    shell.classList.remove("is-playing");
    hidePanel();
    caption();
    reset();
    sound.sync();
    if (reduceMotion) { stop(); for (let i = 0; i < 90; i++) step(1 / 60); draw(); } else start();
  };
  const leave = () => { if (dialog?.open) dialog.close(); else watch(); };

  // Full screen is a dialog, so the page behind can't scroll or take focus.
  let dialog = null;
  const openFull = () => {
    if (!window.HTMLDialogElement) return;
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "game-dialog";
      dialog.setAttribute("aria-label", "Stay Low, full screen");
      document.body.append(dialog);
      dialog.addEventListener("cancel", (e) => { if (phase === "play" || phase === "count") { e.preventDefault(); pause(); } });
      dialog.addEventListener("close", () => {
        root.append(shell);
        shell.classList.remove("is-full");
        document.documentElement.classList.remove("game-open");
        watch();
        playButton.focus({ preventScroll: true });
      });
    }
    dialog.append(shell);
    shell.classList.add("is-full");
    document.documentElement.classList.add("game-open");
    dialog.showModal();
  };

  const layout = () => {
    if (shell.classList.contains("is-full")) {
      const box = stage.getBoundingClientRect();
      // as tall as the window allows, never squatter than the smallest phone
      const ratio = clamp(box.height / Math.max(1, box.width), 640 / W, 844 / W);
      H = Math.round(W * ratio);
      const w = Math.min(box.width, box.height / ratio);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${w * ratio}px`;
    } else {
      H = 720;
      canvas.style.width = canvas.style.height = "";
    }
    const shown = canvas.getBoundingClientRect().width || W;
    const scale = Math.min(3, (shown / W) * (window.devicePixelRatio || 1));
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  };

  let running = false;
  let visible = true;
  let last = 0;
  let raf = 0;
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.033);
    last = now;
    if (!reduceMotion && phase !== "pause") sawAngle -= dt * ((Math.PI * 2) / 5);
    if (phase !== "pause") {
      popups.forEach((p) => (p.t += dt));
      popups = popups.filter((p) => p.t < 1.3);
      bits.forEach((p) => (p.t += dt));
      bits = bits.filter((p) => p.t < p.life);
      if (bubble && (bubble.t += dt) > 2.3) bubble = null;
      shake = Math.max(0, shake - dt * 30);
      flash = Math.max(0, flash - dt * 1.5);
    }
    if (phase === "count") {
      countdown -= dt;
      if (countdown <= 0) { phase = "play"; sound.sync(); }
    } else if (phase === "play" || phase === "watch") step(dt);
    else if (phase === "falling") {
      fallTime += dt;
      const b = you();
      if (b.out) { b.vy += 900 * dt; b.y += b.vy * dt; }
      if (fallTime > (player ? 0.9 : 1.6)) {
        if (player) { sound.sync(); gameOver(); }
        else { if (game === "level") zoneIndex = (zoneIndex + 1) % ZONES.length; phase = "watch"; caption(); reset(); }
      }
    }
    draw();
    raf = window.requestAnimationFrame(frame);
  };
  function start() {
    if (running || !visible || document.hidden) return;
    running = true;
    last = performance.now();
    raf = window.requestAnimationFrame(frame);
  }
  const stop = () => {
    running = false;
    window.cancelAnimationFrame(raf);
  };
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (!visible) { pause(); stop(); sound.sync(); }
      else if (player || !reduceMotion) start();
    }).observe(canvas);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { pause(); stop(); sound.sync(); }
    else if (player || !reduceMotion) start();
  });
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    // the field keeps its height during a run, so a phone's toolbar hiding doesn't move the saw
    resizeTimer = setTimeout(() => {
      const before = H;
      const busy = player && phase !== "done";
      layout();
      if (busy && H !== before) {
        H = before;
        const box = stage.getBoundingClientRect();
        const w = Math.min(box.width, (box.height * W) / H);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${(w * H) / W}px`;
        canvas.height = Math.round((canvas.width * H) / W);
        ctx.setTransform(canvas.width / W, 0, 0, canvas.width / W, 0, 0);
      }
      draw();
    }, 120);
  });

  /* ---------------- Controls ---------------- */
  function clearInput() {
    input.keys = 0;
    input.holds.clear();
    input.slideTarget = null;
    input.slideId = null;
    input.slideReverse = 0;
  }
  // Both sides held at once cancel out, as in the app.
  function holdDir() {
    let left = false, right = false;
    input.holds.forEach((d) => (d < 0 ? (left = true) : (right = true)));
    return left === right ? 0 : left ? -1 : 1;
  }
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  canvas.addEventListener("click", () => { if (phase === "watch") play(); });
  canvas.addEventListener("pointerdown", (e) => {
    if (!player || (phase !== "play" && phase !== "count")) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    const p = point(e);
    const hit = hits.find((h) => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h);
    if (hit) { if (phase === "play" || hit.run === pause) hit.run(); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    if (slideMode) {
      input.slideId = e.pointerId;
      input.slideX = p.x;
      input.slideTarget = you().x;
      input.slideReverse = 0;
    } else input.holds.set(e.pointerId, p.x < W / 2 ? -1 : 1);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (input.slideId === e.pointerId) {
      const p = point(e);
      const dx = p.x - input.slideX;
      input.slideX = p.x;
      const lead = input.slideTarget - you().x;
      if (lead * dx < 0) {
        input.slideReverse += Math.abs(dx);
        if (input.slideReverse >= 3) { input.slideTarget = you().x; input.slideReverse = 0; }
      } else input.slideReverse = 0;
      input.slideTarget = clamp(input.slideTarget + dx * 2, MIN_X, MAX_X);
    } else if (input.holds.has(e.pointerId)) input.holds.set(e.pointerId, point(e).x < W / 2 ? -1 : 1);
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((n) => canvas.addEventListener(n, (e) => {
    input.holds.delete(e.pointerId);
    if (input.slideId === e.pointerId) { input.slideId = null; input.slideTarget = null; }
  }));
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  const down = new Set();
  const DIRS = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
  const keyDir = () => { let l = 0, r = 0; down.forEach((k) => (DIRS[k] < 0 ? (l = 1) : (r = 1))); return r - l; };
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !player || !visible) return;
    if (phase !== "play" && phase !== "count") return;
    if (e.target.matches?.("input, textarea, select")) return;
    if (DIRS[e.key]) { e.preventDefault(); down.add(e.key); input.keys = keyDir(); return; }
    if (e.key === "p" || e.key === "P" || (e.key === "Escape" && !dialog?.open)) return pause();
    if (phase !== "play" || e.repeat || e.target.closest?.("button, a")) return;
    if (e.key === " ") { e.preventDefault(); burst(you()); }
    if ((e.key === "x" || e.key === "X") && game === "arcade") tapDouble();
  });
  window.addEventListener("keyup", (e) => { down.delete(e.key); input.keys = keyDir(); });
  window.addEventListener("blur", () => { down.clear(); clearInput(); });

  playButton.addEventListener("click", play);
  $('[data-tool="full"]').addEventListener("click", () => { openFull(); if (player && phase !== "done") { play(); } else if (!player) play(); });
  $('[data-tool="close"]').addEventListener("click", leave);
  modeButtons.forEach((el) => el.addEventListener("click", () => {
    if (game === el.dataset.game) return;
    game = el.dataset.game;
    zoneIndex = 0;
    if (player) play(); else watch();
  }));

  const asked = new URLSearchParams(window.location.search).get("game");
  if (CAPS[asked]) game = asked;
  watch();
})();
