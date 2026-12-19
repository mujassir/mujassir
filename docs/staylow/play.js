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

  // The game's playfield (AppTheme.PlayfieldTheme). The app is always light.
  const colors = { bg: "#f5f5f0", ink: "#1a1a1c", danger: "199,46,46", text: "#1b1440", track: "#e3dff5", chip: "#ffffff", pause: "#ffffff", pauseEdge: "#d9d4ee", ringText: "#9a6a00" };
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
  let zoneIndex = 0; // map levels: which zone the demo is in
  const zone = () => ZONES[zoneIndex];
  const levelNumber = () => zone().level;
  let clock = 0; // seconds, for moving and blinking bars
  let input = 0;
  let pointerDir = 0;
  let keyDir = 0;

  // A map level mixes in its zone's hurdle, and now and then an older one.
  const pickHurdle = () => {
    if (game !== "level") return null;
    const own = zone().hurdle;
    const known = own ? HURDLE_ORDER.slice(0, HURDLE_ORDER.indexOf(own) + 1) : zoneIndex === 9 ? HURDLE_ORDER : [];
    if (!known.length) return null;
    const roll = Math.random();
    if (own && roll < 0.38) return own;
    if (roll < (own ? 0.5 : 0.45)) return known[Math.floor(Math.random() * known.length)];
    return null;
  };

  let lastHurdle = null;
  const makeBar = (y) => {
    let hurdle = pickHurdle();
    if (hurdle === "bouncy" && lastHurdle === "bouncy") hurdle = null; // never two in a row
    lastHurdle = hurdle;
    const w = rand(110, 190);
    // leave room at each wall for the ball to drop past; side bars hug a wall instead
    let x = rand(2 * R + 8, W - 2 * R - 8 - w);
    if (hurdle === "side") x = Math.random() < 0.5 ? 0 : W - w;
    const rings = [];
    if (Math.random() < 0.75) {
      // a centred row of 1–4 rings floating above the bar
      const n = 1 + Math.floor(Math.random() * 4);
      const start = w / 2 - ((n - 1) * RING_STEP) / 2;
      for (let i = 0; i < n; i++) rings.push({ dx: start + i * RING_STEP, got: false });
    }
    const gem = !rings.length && Math.random() < 0.12 ? { dx: w / 2, got: false } : null;
    const bar = { x, y, w, rings, gem, fall: {}, hurdle, phase: Math.random() * Math.PI * 2, dir: Math.random() < 0.5 ? -1 : 1, dx: 0, solid: true };
    if (hurdle === "moving") {
      bar.amp = Math.max(0, Math.min(64, (W - w - 2 * (2 * R + 8)) / 2));
      bar.baseX = Math.min(Math.max(x, 2 * R + 8 + bar.amp), W - w - 2 * R - 8 - bar.amp);
      bar.x = bar.baseX + bar.amp * Math.sin(bar.phase);
    }
    return bar;
  };
  // The gold finish bar spans the screen, as in the game.
  const makeFinish = (y) => ({ x: 0, y, w: W, rings: [], gem: null, fall: {}, finish: true, dx: 0, solid: true });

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

  // Demo map levels are short; later zones are a little longer and faster.
  const goalFor = (i) => 14 + i * 2;
  // ★★★ takes 60% of the rings on levels 1–5 and more after, as in the app.
  const threeStarShare = (n) => (n <= 5 ? 0.6 : n <= 10 ? 0.65 : 0.7);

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
      goal: game === "level" ? goalFor(zoneIndex) : 0,
      ringsTotal: bars.slice(1).reduce((n, b) => n + b.rings.length, 0),
      ringsGot: 0,
      cleared: 0,
      speed: game === "level" ? Math.min(32 + zoneIndex * 3, 60) : 30,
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
    const what = { level: `map level · ${zone().name}`, arcade: "arcade", versus: "versus" }[game];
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
    zoneIndex = 0;
    caption();
    reset();
  };

  const aiThink = (b, dt) => {
    const ai = b.ai;
    if (!b.on) {
      // just stepped off: keep going until clear of that bar, so the ball doesn't hop back on
      const left = b.left;
      if (left && b.y < left.y + R + 2 && b.x > left.x - R - 4 && b.x < left.x + left.w + R + 4) {
        return b.x > left.x + left.w / 2 ? 1 : -1;
      }
      // steer toward the next bar below so long falls usually land
      // ai.skip > 0 aims a few bars lower, to show off combos
      // the demo steers past bouncy bars, which throw the ball toward the top
      const list = state.bars.filter((bar) => bar !== b.left && !bar.gone && bar.solid && bar.hurdle !== "bouncy" && bar.y > b.y + R - 1);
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
    // wait while the only bars below are still down by the saw
    const safeBelow = state.bars.some((o) => o !== bar && !o.gone && o.hurdle !== "blinking" && o.y > bar.y + 4 && o.y < H - SAW_H - 30);
    if (!safeBelow && b.y > H * 0.2) return 0;
    if (ai.dir === 0) {
      const toLeft = b.x - bar.x;
      const toRight = bar.x + bar.w - b.x;
      ai.dir = toLeft < toRight ? -1 : 1;
      // leave by the end nearer the next bar below, so the drop lands
      const next = state.bars.find((o) => o !== bar && !o.gone && o.hurdle !== "bouncy" && o.hurdle !== "blinking" && o.y > bar.y + 4);
      if (next) ai.dir = next.x + next.w / 2 < b.x ? -1 : 1;
      if (b.x - 40 < 0) ai.dir = 1;
      if (b.x + 40 > W) ai.dir = -1;
      // side bars hug a wall: leave by the open end
      if (bar.x <= 1) ai.dir = 1;
      else if (bar.x + bar.w >= W - 1) ai.dir = -1;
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
    const on = b.on;
    let speed = MOVE;
    if (on && on.hurdle === "sticky") speed *= 0.5; // half speed on sticky bars
    b.x += dir * speed * dt;
    if (on) {
      b.x += on.dx; // ride a moving bar
      if (on.hurdle === "conveyor") b.x += on.dir * 55 * dt;
    }
    b.x = Math.max(R, Math.min(W - R, b.x));

    if (b.on) {
      b.y = b.on.y - R;
      if (!s.bars.includes(b.on) || b.on.gone || !b.on.solid || b.x < b.on.x - 2 || b.x > b.on.x + b.on.w + 2) {
        b.left = b.on; // don't steer back onto the bar just left
        b.on = null;
        b.vy = 0;
        b.fallId += 1;
        b.passed = 0;
        b.fallFromY = b.y;
        // aim a few bars lower now and then to show combos; less often on map levels
        b.ai.skip = Math.random() < (game === "level" ? 0.15 : 0.45) ? 1 + Math.floor(Math.random() * 3) : 0;
      }
    } else {
      const prevBottom = b.y + R;
      b.vy = Math.min(b.vy + GRAV * dt, 720);
      b.y += b.vy * dt;
      const bottom = b.y + R;
      for (const bar of s.bars) {
        const prevRel = prevBottom - (bar.y + rise);
        const rel = bottom - bar.y;
        if (bar.gone || !bar.solid) continue;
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
        // the demo moves on to the next zone either way, so every zone gets shown
        if (game === "level") {
          zoneIndex = (zoneIndex + 1) % ZONES.length;
          caption();
        }
        reset();
      }
      return;
    }

    const you = s.balls[0];
    input = mode === "player" ? (keyDir || pointerDir) : aiThink(you, dt);

    // bars rise; in Versus they speed up over time so someone goes out
    if (game === "versus") s.speed = Math.min(s.speed + dt * 1.2, 80);
    const rise = s.speed * dt;
    clock += dt;
    s.bars.forEach((bar) => {
      bar.y -= rise;
      bar.dx = 0;
      if (bar.hurdle === "moving") {
        const x = bar.baseX + bar.amp * Math.sin(bar.phase + clock * 1.4);
        bar.dx = x - bar.x;
        bar.x = x;
      } else if (bar.hurdle === "blinking") {
        bar.solid = Math.sin(bar.phase + clock * 2.2) > -0.35; // solid only while shown
      } else if (bar.hurdle === "crumbling" && bar.crumble != null) {
        bar.crumble -= dt;
        if (bar.crumble <= 0) bar.gone = true; // breaks a moment after landing
      }
    });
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
    if (bar.hurdle === "crumbling" && bar.crumble == null) {
      bar.crumble = 0.55;
      b.ai.wait = 0; // step off before it breaks
    }
    if (bar.hurdle === "bouncy") {
      // landing throws the ball back up
      b.on = null;
      b.left = bar;
      b.vy = -320;
      b.fallId += 1;
      b.fallFromY = b.y;
    }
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
      const stars = share >= threeStarShare(levelNumber()) ? 3 : share >= 0.5 ? 2 : 1;
      end(`level ${levelNumber()} passed · ${"★".repeat(stars)}${"☆".repeat(3 - stars)}`, true);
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
      ctx.fillText(`LEVEL ${levelNumber()}`, cx, HUD_Y - 13);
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
      const stars = share >= threeStarShare(levelNumber()) ? 3 : share >= 0.5 ? 2 : 1;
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
    const alpha = bar.hurdle === "blinking" && !bar.solid ? 0.18 : 1;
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

  const draw = () => {
    const s = state;
    const c = colors;
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, W, H);
    if (game === "level") drawZoneScene(zone(), zoneIndex + 1);

    // the faint red wash and the red line along the top edge
    ctx.fillStyle = `rgba(${c.danger},0.08)`;
    ctx.fillRect(0, 0, W, WASH);
    ctx.fillStyle = `rgba(${c.danger},0.5)`;
    ctx.fillRect(0, 0, W, TOP);

    // bars, each with a soft shadow just below
    for (const bar of s.bars) {
      if (bar.finish) {
        drawFinish(bar);
        continue;
      }
      if (bar.gone) continue;
      if (bar.hurdle) {
        drawHurdleBar(bar);
      } else {
        ctx.globalAlpha = 0.15;
        ctx.fillStyle = c.ink;
        roundRect(bar.x, bar.y + 2.5, bar.w, BAR_H, BAR_H / 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        roundRect(bar.x, bar.y, bar.w, BAR_H, BAR_H / 2);
        ctx.fill();
      }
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
    if (state.passed) {
      zoneIndex = (zoneIndex + 1) % ZONES.length;
      caption();
    }
    reset();
    start();
  });

  caption();
  reset();
  draw();
  if (allowed) start();
})();
