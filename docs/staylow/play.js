/* Stay Low site: hero demo, mission tabs, screenshot reel, scroll reveals. */
(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- Scroll reveals ---------------- */
  const revealEls = document.querySelectorAll(".reveal");
  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealEls.forEach((el) => el.classList.add("is-visible"));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    revealEls.forEach((el) => io.observe(el));
  }

  /* ---------------- Mission tabs ---------------- */
  document.querySelectorAll("[data-tabs]").forEach((root) => {
    const tabs = Array.from(root.querySelectorAll('[role="tab"]'));
    const select = (tab, focus) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      });
      if (focus) tab.focus();
    };
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(tab, false));
      tab.addEventListener("keydown", (e) => {
        let next = null;
        if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
        if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === "Home") next = tabs[0];
        if (e.key === "End") next = tabs[tabs.length - 1];
        if (next) {
          e.preventDefault();
          select(next, true);
        }
      });
    });
  });

  /* ---------------- Screenshot reel ---------------- */
  const reel = document.getElementById("reel");
  if (reel) {
    const shots = Array.from(reel.querySelectorAll(".shot"));
    const prev = document.getElementById("reel-prev");
    const next = document.getElementById("reel-next");
    const count = document.getElementById("reel-count");
    const pad = (n) => String(n).padStart(2, "0");
    const current = () => {
      const left = reel.scrollLeft;
      let best = 0;
      shots.forEach((s, i) => {
        if (Math.abs(s.offsetLeft - reel.offsetLeft - left) < Math.abs(shots[best].offsetLeft - reel.offsetLeft - left)) best = i;
      });
      return best;
    };
    const update = () => {
      const i = current();
      const atEnd = reel.scrollLeft + reel.clientWidth >= reel.scrollWidth - 4;
      count.textContent = `${pad(atEnd ? shots.length : i + 1)} / ${pad(shots.length)}`;
      prev.disabled = reel.scrollLeft <= 4;
      next.disabled = atEnd;
    };
    const go = (d) => {
      const i = Math.max(0, Math.min(shots.length - 1, current() + d));
      reel.scrollTo({ left: shots[i].offsetLeft - reel.offsetLeft, behavior: reduceMotion ? "auto" : "smooth" });
    };
    prev.addEventListener("click", () => go(-1));
    next.addEventListener("click", () => go(1));
    reel.addEventListener("scroll", () => window.requestAnimationFrame(update), { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ---------------- Hero playfield ----------------
     Three modes, like the app: a map level (reach the finish bar, earn stars),
     Arcade (endless) and Versus (you against a rival ball on the same bars). */
  const canvas = document.getElementById("pf-canvas");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const elCombo = document.getElementById("pf-combo");
  const elOver = document.getElementById("pf-over");
  const elAgain = document.getElementById("pf-again");
  const elMode = document.getElementById("pf-mode");
  const elOverText = document.getElementById("pf-over-text");
  const modeButtons = Array.from(document.querySelectorAll("[data-pf-mode]"));

  // Sizes are the game's own, in points (GameScene.Constants, RingStyle, SawStyle).
  const W = 390;
  const H = 720;
  const TOP = 3; // the red line along the top edge
  const WASH = 36; // the faint red wash under it
  const SAW_H = 28; // saw height; touching it ends the run
  const BLADE = 46;
  const BLADE_STEP = 30;
  const BASE_H = 14;
  const R = 12.1;
  const BAR_H = 12;
  const GAP = 78;
  const RING = 16; // ring diameter
  const RING_HOVER = 26; // ring row height above its bar
  const RING_STEP = 20;
  const MOVE = 190;
  const GRAV = 1100;
  const HUD_Y = 62; // centre of the HUD row
  const DEMO_LEVELS = 8; // the demo loops through map levels 1–8

  // The game's light and dark playfields (AppTheme.PlayfieldTheme).
  const PALETTES = {
    light: { bg: "#f5f5f0", ink: "#1a1a1c", danger: "199,46,46", text: "#1b1440", track: "#e3dff5", chip: "#ffffff", pause: "#ffffff", pauseEdge: "#d9d4ee", ringText: "#9a6a00" },
    dark: { bg: "#000000", ink: "#f4f4f0", danger: "180,50,50", text: "#ffffff", track: "#2a2459", chip: "#1d1840", pause: "#221d47", pauseEdge: "#3d3577", ringText: "#ffd62e" },
  };
  let colors = PALETTES.light;
  const readColors = () => {
    const forced = document.documentElement.dataset.theme;
    const dark = forced ? forced === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    colors = dark ? PALETTES.dark : PALETTES.light;
  };
  readColors();
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
    readColors();
    draw();
  });

  const sizeCanvas = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  sizeCanvas();

  const rand = (a, b) => a + Math.random() * (b - a);

  let state;
  let mode = "demo"; // "demo" | "player"
  let game = "arcade"; // "level" | "arcade" | "versus"
  let mapLevel = 1;
  let input = 0;
  let pointerDir = 0;
  let keyDir = 0;

  const makeBar = (y) => {
    const w = rand(110, 190);
    // leave room at each wall for the ball to drop past
    const x = rand(2 * R + 8, W - 2 * R - 8 - w);
    const rings = [];
    if (Math.random() < 0.75) {
      // a centred row of 1–4 rings floating above the bar
      const n = 1 + Math.floor(Math.random() * 4);
      const start = w / 2 - ((n - 1) * RING_STEP) / 2;
      for (let i = 0; i < n; i++) rings.push({ dx: start + i * RING_STEP, got: false });
    }
    const gem = !rings.length && Math.random() < 0.12 ? { dx: w / 2, got: false } : null;
    return { x, y, w, rings, gem, fall: {} };
  };
  // The gold finish bar spans the screen, as in the game.
  const makeFinish = (y) => ({ x: 0, y, w: W, rings: [], gem: null, fall: {}, finish: true });

  const makeBall = (bar, dx, rival) => ({
    x: Math.max(R, Math.min(W - R, bar.x + bar.w / 2 + dx)),
    y: bar.y - R,
    vy: 0,
    on: bar,
    fallId: 0,
    passed: 0,
    fallFromY: bar.y,
    out: false,
    rival,
    ai: { wait: rival ? 0.9 : 0.6, dir: 0, skip: 0 },
  });

  // Map levels get longer and faster, like the app's.
  const goalFor = (n) => 10 + n * 2;
  // ★★★ takes 60% of the rings on levels 1–5 and 65% after, as in the app's early levels.
  const threeStarShare = (n) => (n <= 5 ? 0.6 : 0.65);

  const reset = () => {
    const bars = [];
    for (let y = 200; y < H + GAP * 2; y += GAP) bars.push(makeBar(y));
    const first = bars[1];
    const balls = [makeBall(first, game === "versus" ? 22 : 0, false)];
    if (game === "versus") balls.push(makeBall(first, -22, true));
    state = {
      bars,
      balls,
      made: bars.length,
      goal: game === "level" ? goalFor(mapLevel) : 0,
      ringsTotal: bars.slice(1).reduce((n, b) => n + b.rings.length, 0),
      ringsGot: 0,
      cleared: 0,
      speed: game === "level" ? Math.min(30 + (mapLevel - 1) * 4, 60) : 30,
      landed: 0,
      score: 0,
      rings: 0,
      gems: 0,
      level: 1,
      over: false,
      passed: false,
      overTimer: 0,
    };
    elOver.hidden = true;
    elAgain.textContent = "go again";
    hud();
  };

  const hud = () => {}; // the HUD is drawn on the canvas each frame

  const popCombo = (text) => {
    elCombo.textContent = text;
    elCombo.classList.remove("is-on");
    void elCombo.offsetWidth;
    elCombo.classList.add("is-on");
  };

  const caption = () => {
    const what = { level: "map level", arcade: "arcade", versus: "versus" }[game];
    elMode.textContent = mode === "player" ? `you’re playing · ${what}` : `watching the demo · ${what}`;
  };

  const setMode = (m) => {
    if (mode === m) return;
    mode = m;
    caption();
    reset();
  };

  const setGame = (g) => {
    modeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pfMode === g)));
    if (game === g) return;
    game = g;
    mapLevel = 1;
    caption();
    reset();
  };

  const aiThink = (b, dt) => {
    const ai = b.ai;
    if (!b.on) {
      // steer toward the next bar below so long falls usually land
      // ai.skip > 0 aims a few bars lower, to show off combos
      const list = state.bars.filter((bar) => bar !== b.left && bar.y > b.y + R - 1);
      const below = list[Math.min(list.length - 1, Math.max(0, ai.skip - b.passed))];
      if (!below) return 0;
      if (b.x < below.x + 10) return 1;
      if (b.x > below.x + below.w - 10) return -1;
      return 0;
    }
    if (ai.wait > 0) {
      ai.wait -= dt;
      // hurry if close to the top (the rival is a little braver, so it can lose)
      if (b.y > H * (b.rival ? 0.24 : 0.35)) return 0;
    }
    const bar = b.on;
    if (bar.finish) return 0;
    if (ai.dir === 0) {
      const toLeft = b.x - bar.x;
      const toRight = bar.x + bar.w - b.x;
      ai.dir = toLeft < toRight ? -1 : 1;
      if (b.x - 40 < 0) ai.dir = 1;
      if (b.x + 40 > W) ai.dir = -1;
    }
    return ai.dir;
  };

  const end = (text, passed) => {
    const s = state;
    s.over = true;
    s.passed = passed;
    s.overTimer = passed ? 1.8 : 1.4;
    elOverText.textContent = text;
    elAgain.textContent = passed ? "next level" : "go again";
    if (mode === "player") elOver.hidden = false;
    else if (passed || game === "versus") popCombo(text.split(" · ").pop());
  };

  const moveBall = (b, i, dir, dt, rise) => {
    const s = state;
    b.x = Math.max(R, Math.min(W - R, b.x + dir * MOVE * dt));

    if (b.on) {
      b.y = b.on.y - R;
      if (!s.bars.includes(b.on) || b.x < b.on.x - 2 || b.x > b.on.x + b.on.w + 2) {
        b.left = b.on; // don't steer back onto the bar just left
        b.on = null;
        b.vy = 0;
        b.fallId += 1;
        b.passed = 0;
        b.fallFromY = b.y;
        b.ai.skip = Math.random() < 0.45 ? 1 + Math.floor(Math.random() * 3) : 0;
      }
    } else {
      const prevBottom = b.y + R;
      b.vy = Math.min(b.vy + GRAV * dt, 720);
      b.y += b.vy * dt;
      const bottom = b.y + R;
      for (const bar of s.bars) {
        const prevRel = prevBottom - (bar.y + rise);
        const rel = bottom - bar.y;
        if (prevRel <= 0.5 && rel >= 0) {
          if (b.x >= bar.x - 2 && b.x <= bar.x + bar.w + 2) {
            land(b, bar);
            break;
          } else if (bar.fall[i] !== b.fallId) {
            bar.fall[i] = b.fallId;
            b.passed += 1;
          }
        }
      }
    }

    // pickups: rings go to whoever gets there first
    for (const bar of s.bars) {
      for (const ring of bar.rings) {
        if (!ring.got && Math.hypot(bar.x + ring.dx - b.x, bar.y - RING_HOVER - b.y) < R + RING / 2) {
          ring.got = true;
          if (!b.rival) {
            s.rings += 1;
            s.ringsGot += 1;
            s.score += 25;
            hud();
          }
        }
      }
      if (bar.gem && !bar.gem.got && Math.hypot(bar.x + bar.gem.dx - b.x, bar.y - RING_HOVER - b.y) < R + 9) {
        bar.gem.got = true;
        if (!b.rival) s.gems += 1;
      }
    }

    // the red line at the top, the saw at the bottom
    const hitTop = b.y - R <= TOP;
    const hitSaw = b.y + R >= H - SAW_H + 6;
    if (hitTop || hitSaw) {
      b.out = true;
      b.why = hitTop ? "touched the top" : "hit the saw";
    }
  };

  const step = (dt) => {
    const s = state;

    if (!reduceMotion) sawAngle -= dt * ((Math.PI * 2) / 5);
    if (s.over) {
      s.overTimer -= dt;
      if (mode === "demo" && s.overTimer <= 0) {
        if (s.passed) mapLevel = (mapLevel % DEMO_LEVELS) + 1;
        reset();
      }
      return;
    }

    const you = s.balls[0];
    input = mode === "player" ? (keyDir || pointerDir) : aiThink(you, dt);

    // bars rise; in Versus they speed up over time so someone goes out
    if (game === "versus") s.speed = Math.min(s.speed + dt * 1.2, 80);
    const rise = s.speed * dt;
    s.bars.forEach((bar) => (bar.y -= rise));
    while (s.bars.length && s.bars[0].y < -20) {
      s.bars.shift();
      s.cleared += 1;
      if (game === "level") hud();
    }
    let lastY = s.bars.length ? s.bars[s.bars.length - 1].y : H;
    while (lastY < H + GAP) {
      if (game === "level" && s.made >= s.goal) break; // nothing after the finish bar
      lastY += GAP;
      const bar = game === "level" && s.made + 1 === s.goal ? makeFinish(lastY) : makeBar(lastY);
      s.made += 1;
      s.ringsTotal += bar.rings.length;
      s.bars.push(bar);
    }

    s.balls.forEach((b, i) => {
      if (!b.out && !s.over) moveBall(b, i, b.rival ? aiThink(b, dt) : input, dt, rise);
    });
    if (s.over) return; // passed a level this frame

    if (game === "versus") {
      const rival = s.balls[1];
      if (you.out || rival.out) {
        hud();
        const who = mode === "player" ? ["you win!", "the rival wins"] : ["orange wins", "purple wins"];
        if (you.out && rival.out) end("both out · draw", false);
        else if (rival.out) end(`rival ${rival.why} · ${who[0]}`, false);
        else end(`${you.why} · ${who[1]}`, false);
      }
    } else if (you.out) {
      end(you.why, false);
    }
  };

  const land = (b, bar) => {
    const s = state;
    b.on = bar;
    b.vy = 0;
    b.y = bar.y - R;
    b.ai.wait = b.rival ? rand(0.35, 1.1) : rand(0.15, 0.7);
    b.ai.dir = 0;
    if (b.rival) return;
    // Landing +100. Each bar skipped in the drop adds
    // 200, 300, 400, then 500, doubled if the drop started in the lower half.
    const base = 100;
    let skip = 0;
    for (let i = 0; i < b.passed; i++) skip += [200, 300, 400][i] || 500;
    if (b.fallFromY > H / 2) skip *= 2;
    s.score += base + skip;
    s.landed += 1;
    if (game === "arcade") {
      const level = 1 + Math.floor(s.landed / 20);
      if (level !== s.level) {
        s.level = level;
        s.speed = Math.min(30 + (level - 1) * 6, 70);
      }
    }
    if (b.passed >= 2) popCombo(`${b.passed}×`);
    hud();
    if (bar.finish) {
      // 1 star for passing, 2 for half the rings, 3 for more
      const share = s.ringsTotal ? s.ringsGot / s.ringsTotal : 1;
      const stars = share >= threeStarShare(mapLevel) ? 3 : share >= 0.5 ? 2 : 1;
      end(`level ${mapLevel} passed · ${"★".repeat(stars)}${"☆".repeat(3 - stars)}`, true);
    }
  };

  /* ---- drawing, after the game's own art ---- */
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

  const mix = (a, b, t) => {
    const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16));
    const pb = b.match(/\w\w/g).map((h) => parseInt(h, 16));
    return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(",")})`;
  };

  // Glossy ball: orange for you, pink for the rival (the game's first player colour).
  const drawBall = (b) => {
    const base = b.rival ? "ff4da8" : "f5850f";
    const deep = b.rival ? "b3176a" : "b84d00";
    ctx.globalAlpha = b.out ? 0.3 : 1;
    const g = ctx.createRadialGradient(b.x - R * 0.35, b.y - R * 0.4, R * 0.1, b.x, b.y, R);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.18, mix(base, "ffffff", 0.35));
    g.addColorStop(0.6, `#${base}`);
    g.addColorStop(1, `#${deep}`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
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

  // The in-game HUD: pause, gems and rings on the left, score on the right,
  // and for a map level the level, its bar progress and the star chip in the middle.
  const drawHud = () => {
    const s = state;
    const c = colors;
    // pause button
    roundRect(14, HUD_Y - 19, 40, 40, 11);
    ctx.fillStyle = c.pauseEdge;
    ctx.fill();
    roundRect(14, HUD_Y - 21, 40, 39, 11);
    ctx.fillStyle = c.pause;
    ctx.fill();
    ctx.fillStyle = c.text;
    roundRect(27, HUD_Y - 10, 4.5, 16, 2);
    ctx.fill();
    roundRect(36.5, HUD_Y - 10, 4.5, 16, 2);
    ctx.fill();

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    setFont(15, 800, false);
    drawGem(70, HUD_Y, 13);
    ctx.fillStyle = "#9a2be6";
    const gems = String(33 + s.gems);
    ctx.fillText(gems, 81, HUD_Y + 1);
    const rx = 81 + ctx.measureText(gems).width + 16;
    drawRing(rx, HUD_Y, 14);
    ctx.fillStyle = c.ringText;
    ctx.fillText(s.rings.toLocaleString("en-US"), rx + 11, HUD_Y + 1);

    ctx.textAlign = "right";
    setFont(20);
    ctx.fillStyle = c.text;
    ctx.fillText(s.score.toLocaleString("en-US"), W - 16, HUD_Y + 1);

    ctx.textAlign = "center";
    if (game === "level") {
      const cx = W / 2 + 20;
      setFont(14);
      ctx.fillText(`LEVEL ${mapLevel}`, cx, HUD_Y - 13);
      const done = Math.min(s.cleared, s.goal);
      roundRect(cx - 44, HUD_Y + 1, 60, 7, 3.5);
      ctx.fillStyle = c.track;
      ctx.fill();
      if (done) {
        roundRect(cx - 44, HUD_Y + 1, Math.max(7, (60 * done) / s.goal), 7, 3.5);
        ctx.fillStyle = "#7be01e";
        ctx.fill();
      }
      setFont(10, 800, false);
      ctx.fillStyle = c.text;
      ctx.textAlign = "left";
      ctx.fillText(`${done}/${s.goal}`, cx + 22, HUD_Y + 5);
      // star chip: ring share so far and the stars it's worth
      const share = s.ringsTotal ? s.ringsGot / s.ringsTotal : 0;
      const stars = share >= threeStarShare(mapLevel) ? 3 : share >= 0.5 ? 2 : 1;
      roundRect(cx - 50, HUD_Y + 15, 100, 19, 9.5);
      ctx.fillStyle = c.chip;
      ctx.fill();
      drawRing(cx - 38, HUD_Y + 24.5, 11);
      ctx.fillStyle = c.text;
      setFont(10.5, 800, false);
      ctx.fillText(`${Math.round(share * 100)}%`, cx - 29, HUD_Y + 25);
      ctx.fillText("★".repeat(stars) + "☆".repeat(3 - stars), cx + 6, HUD_Y + 25);
    } else if (game === "versus") {
      const rival = s.balls[1];
      setFont(14);
      ctx.fillText("VS", W / 2 + 10, HUD_Y - 8);
      ctx.beginPath();
      ctx.arc(W / 2 - 12, HUD_Y + 12, 5, 0, Math.PI * 2);
      ctx.fillStyle = rival.out ? "rgba(255,77,168,0.35)" : "#ff4da8";
      ctx.fill();
      setFont(10.5, 800, false);
      ctx.fillStyle = c.text;
      ctx.textAlign = "left";
      ctx.fillText(rival.out ? "rival out" : "rival in", W / 2 - 3, HUD_Y + 12.5);
    }
  };

  const draw = () => {
    const s = state;
    const c = colors;
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, W, H);

    // the faint red wash and the red line along the top edge
    ctx.fillStyle = `rgba(${c.danger},0.08)`;
    ctx.fillRect(0, 0, W, WASH);
    ctx.fillStyle = `rgba(${c.danger},0.5)`;
    ctx.fillRect(0, 0, W, TOP);

    // bars, each with a soft shadow just below
    for (const bar of s.bars) {
      if (bar.finish) {
        roundRect(bar.x, bar.y, bar.w, BAR_H, BAR_H / 2);
        ctx.fillStyle = "#ffd62e";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#b88000";
        ctx.stroke();
        setFont(13);
        ctx.textAlign = "center";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = "#e0a800";
        ctx.fillText("FINISH", W / 2, bar.y - 8);
        continue;
      }
      ctx.globalAlpha = 0.15;
      ctx.fillStyle = c.ink;
      roundRect(bar.x, bar.y + 2.5, bar.w, BAR_H, BAR_H / 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      roundRect(bar.x, bar.y, bar.w, BAR_H, BAR_H / 2);
      ctx.fill();
      for (const ring of bar.rings) {
        if (!ring.got) drawRing(bar.x + ring.dx, bar.y - RING_HOVER, RING);
      }
      if (bar.gem && !bar.gem.got) drawGem(bar.x + bar.gem.dx, bar.y - RING_HOVER, 16);
    }

    // balls, yours on top
    for (let i = s.balls.length - 1; i >= 0; i--) drawBall(s.balls[i]);

    drawSaw();
    drawHud();

    // hold zones hint in player mode
    if (mode === "player" && input !== 0) {
      ctx.fillStyle = "rgba(127,212,28,0.10)";
      ctx.fillRect(input < 0 ? 0 : W / 2, WASH, W / 2, H - WASH - SAW_H);
    }
  };

  /* loop with visibility + offscreen pause */
  let running = false;
  let visible = true;
  let last = 0;
  let raf = 0;
  const frame = (t) => {
    const dt = Math.min(0.033, (t - last) / 1000 || 0);
    last = t;
    step(dt);
    draw();
    raf = window.requestAnimationFrame(frame);
  };
  const start = () => {
    if (running || !visible || document.hidden) return;
    running = true;
    last = performance.now();
    raf = window.requestAnimationFrame(frame);
  };
  const stop = () => {
    running = false;
    window.cancelAnimationFrame(raf);
  };
  let allowed = !reduceMotion; // with reduced motion, only run once someone plays

  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (visible && allowed) start();
      else stop();
    }).observe(canvas);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else if (allowed) start();
  });

  const takeOver = () => {
    allowed = true;
    if (mode !== "player") setMode("player");
    start();
  };

  /* mode switch: map level, arcade, versus */
  modeButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      setGame(btn.dataset.pfMode);
      allowed = true;
      start();
      if (!running) draw();
    })
  );

  /* pointer: hold left or right half */
  const dirFromEvent = (e) => {
    const r = canvas.getBoundingClientRect();
    return e.clientX - r.left < r.width / 2 ? -1 : 1;
  };
  canvas.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    takeOver();
    if (state.over) return;
    canvas.setPointerCapture?.(e.pointerId);
    pointerDir = dirFromEvent(e);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (pointerDir !== 0) pointerDir = dirFromEvent(e);
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((n) =>
    canvas.addEventListener(n, () => (pointerDir = 0))
  );
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  /* keys: only while the playfield is on screen and focus isn't in a control */
  window.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const t = e.target;
    if (t.closest && (t.closest("#reel") || t.closest('[role="tablist"]') || t.closest(".pf-modes") || t.matches("input, textarea, select"))) return;
    if (!visible) return;
    e.preventDefault();
    takeOver();
    keyDir = e.key === "ArrowLeft" ? -1 : 1;
  });
  window.addEventListener("keyup", (e) => {
    if ((e.key === "ArrowLeft" && keyDir === -1) || (e.key === "ArrowRight" && keyDir === 1)) keyDir = 0;
  });
  window.addEventListener("blur", () => {
    keyDir = 0;
    pointerDir = 0;
  });

  elAgain.addEventListener("click", () => {
    if (state.passed) mapLevel += 1;
    reset();
    start();
  });

  caption();
  reset();
  draw();
  if (allowed) start();
})();
