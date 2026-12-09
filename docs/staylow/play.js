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

  /* ---------------- Hero playfield ---------------- */
  const canvas = document.getElementById("pf-canvas");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const elScore = document.getElementById("pf-score");
  const elRings = document.getElementById("pf-rings");
  const elLevel = document.getElementById("pf-level");
  const elCombo = document.getElementById("pf-combo");
  const elOver = document.getElementById("pf-over");
  const elAgain = document.getElementById("pf-again");
  const elMode = document.getElementById("pf-mode");
  const elOverText = document.getElementById("pf-over-text");

  const W = 360;
  const H = 560;
  const TOP = 64; // red line sits under the HUD
  const GREEN = 120; // green zone height at the bottom
  const SAW = 14; // saw teeth along the bottom edge
  const R = 11;
  const BAR_H = 10;
  const GAP = 74;
  const MOVE = 175;
  const GRAV = 1100;

  let colors = {};
  const readColors = () => {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    colors = {
      bar: v("--bar"),
      lime: v("--lime"),
      gold: v("--gold"),
      violet: v("--violet"),
      red: v("--red"),
      green: v("--green-zone"),
      orange: v("--orange"),
    };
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
  let input = 0;
  let pointerDir = 0;
  let keyDir = 0;

  const makeBar = (y) => {
    const w = rand(96, 150);
    const x = rand(8, W - 8 - w);
    const rings = [];
    if (Math.random() < 0.55) {
      const n = 1 + Math.floor(Math.random() * 3);
      const start = rand(14, Math.max(14, w - n * 18 - 6));
      for (let i = 0; i < n; i++) rings.push({ dx: start + i * 18, got: false });
    }
    const gem = Math.random() < 0.07 ? { dx: rand(16, w - 16), got: false } : null;
    return { x, y, w, rings, gem, fall: -1 };
  };

  const reset = () => {
    const bars = [];
    for (let y = TOP + 120; y < H + GAP * 2; y += GAP) bars.push(makeBar(y));
    const first = bars[1];
    state = {
      bars,
      ball: { x: first.x + first.w / 2, y: first.y - R, vy: 0, on: first, fallId: 0, passed: 0 },
      speed: 30,
      landed: 0,
      score: 0,
      rings: 0,
      level: 1,
      over: false,
      overTimer: 0,
      ai: { wait: 0.6, dir: 1, skip: 0 },
    };
    elOver.hidden = true;
    hud();
  };

  const hud = () => {
    elScore.textContent = state.score.toLocaleString("en-US");
    elRings.textContent = state.rings.toLocaleString("en-US");
    elLevel.textContent = state.level;
  };

  const popCombo = (n) => {
    elCombo.textContent = `${n}×`;
    elCombo.classList.remove("is-on");
    void elCombo.offsetWidth;
    elCombo.classList.add("is-on");
  };

  const setMode = (m) => {
    if (mode === m) return;
    mode = m;
    elMode.textContent = m === "player" ? "you’re playing" : "watching the demo";
    reset();
  };

  const aiThink = (dt) => {
    const b = state.ball;
    const ai = state.ai;
    if (!b.on) {
      // steer toward the next bar below so long falls usually land
      // ai.skip > 0 aims a few bars lower, to show off combos
      const list = state.bars.filter((bar) => bar.y > b.y + R - 1);
      const below = list[Math.min(list.length - 1, Math.max(0, ai.skip - b.passed))];
      if (!below) return 0;
      if (b.x < below.x + 10) return 1;
      if (b.x > below.x + below.w - 10) return -1;
      return 0;
    }
    if (ai.wait > 0) {
      ai.wait -= dt;
      // hurry if close to the top
      if (b.y > H * 0.35) return 0;
    }
    const bar = b.on;
    if (ai.dir === 0) {
      const toLeft = b.x - bar.x;
      const toRight = bar.x + bar.w - b.x;
      ai.dir = toLeft < toRight ? -1 : 1;
      if (b.x - 40 < 0) ai.dir = 1;
      if (b.x + 40 > W) ai.dir = -1;
    }
    return ai.dir;
  };

  const step = (dt) => {
    const s = state;
    const b = s.ball;

    if (s.over) {
      s.overTimer -= dt;
      if (mode === "demo" && s.overTimer <= 0) reset();
      return;
    }

    input = mode === "player" ? (keyDir || pointerDir) : aiThink(dt);

    // bars rise
    const rise = s.speed * dt;
    s.bars.forEach((bar) => (bar.y -= rise));
    while (s.bars.length && s.bars[0].y < TOP - 40) s.bars.shift();
    let lastY = s.bars.length ? s.bars[s.bars.length - 1].y : H;
    while (lastY < H + GAP) {
      lastY += GAP;
      s.bars.push(makeBar(lastY));
    }

    // horizontal
    b.x = Math.max(R, Math.min(W - R, b.x + input * MOVE * dt));

    if (b.on) {
      b.y = b.on.y - R;
      if (!s.bars.includes(b.on) || b.x < b.on.x - 2 || b.x > b.on.x + b.on.w + 2) {
        b.on = null;
        b.vy = 0;
        b.fallId += 1;
        b.passed = 0;
        b.fallFromY = b.y;
        s.ai.skip = Math.random() < 0.45 ? 1 + Math.floor(Math.random() * 3) : 0;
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
            land(bar);
            break;
          } else if (bar.fall !== b.fallId) {
            bar.fall = b.fallId;
            b.passed += 1;
          }
        }
      }
    }

    // pickups
    for (const bar of s.bars) {
      for (const ring of bar.rings) {
        if (!ring.got && Math.hypot(bar.x + ring.dx - b.x, bar.y - 9 - b.y) < R + 7) {
          ring.got = true;
          s.rings += 1;
          s.score += 25;
          hud();
        }
      }
      if (bar.gem && !bar.gem.got && Math.hypot(bar.x + bar.gem.dx - b.x, bar.y - 10 - b.y) < R + 7) {
        bar.gem.got = true;
        hud();
      }
    }

    // the red line at the top, the saw at the bottom
    const hitTop = b.y - R <= TOP + 4;
    const hitSaw = b.y + R >= H - SAW + 2;
    if (hitTop || hitSaw) {
      s.over = true;
      s.overTimer = 1.4;
      if (elOverText) elOverText.textContent = hitTop ? "touched the top" : "hit the saw";
      if (mode === "player") elOver.hidden = false;
    }
  };

  const land = (bar) => {
    const s = state;
    const b = s.ball;
    b.on = bar;
    b.vy = 0;
    b.y = bar.y - R;
    // Landing +100, or +200 in the green zone. Each bar skipped in the drop adds
    // 200, 300, 400, then 500, doubled if the drop started in the lower half.
    const base = bar.y > H - GREEN ? 200 : 100;
    let skip = 0;
    for (let i = 0; i < b.passed; i++) skip += [200, 300, 400][i] || 500;
    if (b.fallFromY > TOP + (H - TOP) / 2) skip *= 2;
    s.score += base + skip;
    s.landed += 1;
    const level = 1 + Math.floor(s.landed / 20);
    if (level !== s.level) {
      s.level = level;
      s.speed = Math.min(30 + (level - 1) * 6, 70);
    }
    if (b.passed >= 2) popCombo(b.passed);
    s.ai.wait = rand(0.15, 0.7);
    s.ai.dir = 0;
    hud();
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

  const mix = (a, b, t) => {
    const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16));
    const pb = b.match(/\w\w/g).map((h) => parseInt(h, 16));
    return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(",")})`;
  };

  const draw = () => {
    const s = state;
    ctx.clearRect(0, 0, W, H);

    // green zone
    ctx.fillStyle = colors.green;
    ctx.fillRect(0, H - GREEN, W, GREEN);

    // red line
    ctx.fillStyle = colors.red;
    roundRect(0, TOP, W, 5, 2.5);
    ctx.fill();

    // saw
    ctx.fillStyle = colors.bar;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 12) {
      ctx.lineTo(x, H - 5);
      ctx.lineTo(x + 6, H - SAW);
    }
    ctx.lineTo(W, H - 5);
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // bars
    for (const bar of s.bars) {
      ctx.fillStyle = colors.bar;
      roundRect(bar.x, bar.y, bar.w, BAR_H, BAR_H / 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = colors.gold;
      for (const ring of bar.rings) {
        if (ring.got) continue;
        ctx.beginPath();
        ctx.arc(bar.x + ring.dx, bar.y - 9, 5.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (bar.gem && !bar.gem.got) {
        const gx = bar.x + bar.gem.dx;
        const gy = bar.y - 11;
        ctx.fillStyle = colors.violet;
        ctx.beginPath();
        ctx.moveTo(gx, gy - 7);
        ctx.lineTo(gx + 6, gy);
        ctx.lineTo(gx, gy + 7);
        ctx.lineTo(gx - 6, gy);
        ctx.closePath();
        ctx.fill();
      }
    }

    // ball: orange, warming to red near the top
    const b = s.ball;
    const heat = Math.max(0, Math.min(1, 1 - (b.y - TOP) / (H * 0.45)));
    const fill = mix("f2911b", "e5383b", heat);
    const g = ctx.createRadialGradient(b.x - 4, b.y - 5, 2, b.x, b.y, R);
    g.addColorStop(0, "rgba(255,255,255,0.85)");
    g.addColorStop(0.25, fill);
    g.addColorStop(1, fill);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(90,40,0,0.45)";
    ctx.stroke();

    // hold zones hint in player mode
    if (mode === "player" && input !== 0) {
      ctx.fillStyle = "rgba(127,212,28,0.12)";
      ctx.fillRect(input < 0 ? 0 : W / 2, TOP + 5, W / 2, H - TOP - 5);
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
    if (t.closest && (t.closest("#reel") || t.closest('[role="tablist"]') || t.matches("input, textarea, select"))) return;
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
    reset();
    start();
  });

  reset();
  draw();
  if (allowed) start();
})();
