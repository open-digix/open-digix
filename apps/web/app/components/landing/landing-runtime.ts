/*
 * Copyright 2026 DigiX Lab
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

export interface LandingRuntimeOptions {
  onLogin?: () => void;
}

export function startLanding(
  root: HTMLElement,
  opts: LandingRuntimeOptions = {},
): () => void {
  const ac = new AbortController();
  const { signal } = ac;
  const observers: IntersectionObserver[] = [];
  const rafs = new Set<number>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const cleanups: Array<() => void> = [];
  let disposed = false;

  const scheduleRaf = (cb: FrameRequestCallback): number => {
    const id = requestAnimationFrame((now) => {
      rafs.delete(id);
      if (!disposed) cb(now);
    });
    rafs.add(id);
    return id;
  };

  const scheduleTimeout = (cb: () => void, ms: number): ReturnType<typeof setTimeout> => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!disposed) cb();
    }, ms);
    timers.add(id);
    return id;
  };

  /* Chữ trong mỗi mục hiện lần lượt: chữ cái lớn, rồi tiêu đề và đoạn văn từng từ, rồi từng ý. */
  root.querySelectorAll<HTMLElement>(".part").forEach((sec) => {
    let d = 0;
    const mark = (el: HTMLElement | null, delay: number) => {
      if (!el) return;
      el.classList.add("rv");
      el.style.setProperty("--d", delay.toFixed(2) + "s");
    };
    mark(sec.querySelector<HTMLElement>(".letter"), d);
    d += 0.18;
    const words = (el: HTMLElement | null, step: number) => {
      if (!el) return;
      const ws = (el.textContent ?? "").trim().split(/\s+/);
      el.textContent = "";
      ws.forEach((w, k) => {
        const sp = document.createElement("span");
        sp.textContent = w;
        mark(sp, d);
        d += step;
        el.append(sp);
        if (k < ws.length - 1) el.append(" ");
      });
    };
    words(sec.querySelector<HTMLElement>("h2"), 0.09);
    d += 0.1;
    words(sec.querySelector<HTMLElement>("p"), 0.03);
    d += 0.12;
    sec.querySelectorAll<HTMLElement>("li").forEach((li) => {
      mark(li, d);
      d += 0.12;
    });
  });

  if (typeof IntersectionObserver !== "undefined") {
    const seen = new IntersectionObserver(
      (es) => es.forEach((e) => e.target.classList.toggle("shown", e.isIntersecting)),
      { threshold: 0.5 },
    );
    observers.push(seen);
    root.querySelectorAll(".part").forEach((sec) => seen.observe(sec));
  }

  const reduce =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Hàng chức năng chạy đều từ phải sang trái trên một mặt cong, không dừng khi rê chuột. */
  root.querySelectorAll<HTMLElement>(".marquee").forEach((mq) => {
    const tiles = [...mq.querySelectorAll<HTMLElement>("li")];
    const TW = 178,
      GAP = 16,
      step = TW + GAP,
      total = tiles.length * step;
    let off = 0,
      last = performance.now(),
      seen = false;
    const sc = tiles.map(() => 1),
      hov = tiles.map(() => false);
    /* Ô dưới con trỏ phóng to; kiểm tra theo vị trí mỗi khung hình vì các ô tự chạy dưới con trỏ đứng yên. */
    let px = -1,
      py = -1;
    mq.addEventListener(
      "pointermove",
      (e) => {
        px = e.clientX;
        py = e.clientY;
      },
      { signal },
    );
    mq.addEventListener(
      "pointerleave",
      () => {
        px = py = -1;
      },
      { signal },
    );
    const pick = () => {
      let hit = -1,
        best = -1e9;
      if (px >= 0) {
        tiles.forEach((li, k) => {
          const r = li.getBoundingClientRect();
          if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
            const z = -Math.abs(r.left + r.width / 2 - px);
            if (z > best) {
              best = z;
              hit = k;
            }
          }
        });
      }
      tiles.forEach((_, k) => {
        hov[k] = k === hit;
      });
    };
    if (typeof IntersectionObserver !== "undefined") {
      const mqObs = new IntersectionObserver(([e]) => {
        seen = e.isIntersecting;
      });
      observers.push(mqObs);
      mqObs.observe(mq);
    }
    const draw = () => {
      const W = mq.clientWidth,
        half = W / 2 || 1;
      pick();
      tiles.forEach((li, k) => {
        let x = (k * step - off) % total;
        if (x < -step) x += total;
        x -= step;
        const u = Math.max(-1.2, Math.min(1.2, (x + TW / 2 - half) / half));
        sc[k] += ((hov[k] ? 1.12 : 1) - sc[k]) * 0.18;
        li.style.transform = `translate3d(${x}px, ${u * u * 26 - (sc[k] - 1) * 60}px, ${-u * u * 140 + (sc[k] - 1) * 300}px) rotateY(${u * -26 * (1 - (sc[k] - 1) * 4)}deg) scale(${sc[k]})`;
        li.style.zIndex = hov[k] ? "2" : "";
        li.style.opacity = String(1 - Math.min(1, Math.abs(u)) * 0.35);
      });
    };
    const run = (now: number) => {
      const dt = Math.min(now - last, 64);
      last = now;
      if (seen && !reduce) {
        off = (off + dt * 0.045) % total;
        draw();
      }
      scheduleRaf(run);
    };
    draw();
    scheduleRaf(run);
    window.addEventListener("resize", draw, { signal });
  });

  const frames = [...root.querySelectorAll<HTMLElement>(".frame")];
  let fi = 0,
    F = frames[0],
    host = F?.querySelector<HTMLElement>(".scene") ?? null;
  const corner = root.querySelector<HTMLButtonElement>("#corner");
  let parts = F ? [...F.querySelectorAll<HTMLElement>(".part")] : [];
  const sectionOf = (i: number) => parts.find((s) => +(s.dataset.piece ?? -1) === i);

  /* Cuộn mượt có gia tốc (ease-in-out), dừng ngay khi người xem tự cuộn. */
  let scrollAnim = 0;
  const stopScroll = () => {
    if (scrollAnim) {
      cancelAnimationFrame(scrollAnim);
      rafs.delete(scrollAnim);
      scrollAnim = 0;
    }
  };
  (["wheel", "touchstart", "keydown"] as const).forEach((ev) =>
    window.addEventListener(ev, stopScroll, { passive: true, signal }),
  );
  function glide(y: number) {
    stopScroll();
    y = Math.max(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));
    if (reduce) {
      window.scrollTo(0, y);
      return;
    }
    const from = window.scrollY,
      dist = y - from,
      dur = Math.min(1500, Math.max(800, Math.abs(dist) * 0.55)),
      t0 = performance.now();
    const ease = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const run = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      window.scrollTo(0, from + dist * ease(k));
      scrollAnim = k < 1 ? scheduleRaf(run) : 0;
    };
    scrollAnim = scheduleRaf(run);
  }
  const goPiece = (i: number) => {
    F?.querySelector(".hint")?.classList.add("gone");
    const s = sectionOf(i);
    if (!s) return;
    glide(s.getBoundingClientRect().top + window.scrollY);
    s.querySelector<HTMLElement>("h2")?.focus?.({ preventScroll: true });
  };
  root.querySelectorAll<HTMLElement>("[data-go]").forEach((b) =>
    b.addEventListener("click", () => goPiece(+(b.dataset.go ?? 0)), { signal }),
  );
  root.querySelectorAll<HTMLElement>("[data-top]").forEach((b) =>
    b.addEventListener(
      "click",
      (e) => {
        e.preventDefault();
        glide(0);
      },
      { signal },
    ),
  );
  corner?.addEventListener("click", () => {
    if (F) glide(F.offsetTop);
  }, { signal });
  root.querySelectorAll<HTMLElement>(".part h2").forEach((h) => {
    h.tabIndex = -1;
  });

  void opts;

  /* Phần đang chiếm giữa màn hình quyết định nhánh nào nằm ở góc. */
  let active = -1,
    nextI = -1;
  /* Khung DX-OS: tầng nằm giữa màn hình thì sáng lên trên sơ đồ. */
  let tierOn = 0;
  const tiersOf = () => (F ? [...F.querySelectorAll<HTMLElement>(".tier")] : []);
  const ORDER = [0, 3, 2, 1];
  const titleOf = (i: number) => sectionOf(i)?.querySelector("h2")?.textContent ?? "";
  const nextWing = root.querySelector<HTMLButtonElement>("#nextWing");
  nextWing?.addEventListener(
    "click",
    () => {
      if (nextI >= 0) goPiece(nextI);
    },
    { signal },
  );
  const readActive = () => {
    const mid = window.innerHeight * 0.5;
    active = -1;
    for (const s of parts) {
      const r = s.getBoundingClientRect();
      if (r.top < mid && r.bottom > mid) active = +(s.dataset.piece ?? -1);
    }
    corner?.classList.toggle("on", active >= 0);
    const k = ORDER.indexOf(active);
    nextI = k >= 0 && k < 3 ? ORDER[k + 1] : -1;
    nextWing?.classList.toggle("on", nextI >= 0);
    if (nextI >= 0) nextWing?.setAttribute("aria-label", "Sang phần " + titleOf(nextI));
    if (active >= 0) {
      corner?.setAttribute(
        "aria-label",
        "Đang xem phần " + titleOf(active) + ". Về đầu khung, ráp lại chữ X",
      );
    }
    tierOn = 0;
    for (const t of tiersOf()) {
      const r = t.getBoundingClientRect();
      const on = r.top < mid && r.bottom > mid;
      t.classList.toggle("on", on);
      if (on) tierOn = +(t.dataset.tier ?? 0);
    }
    const stk = F?.querySelector<HTMLElement>(".tiers-vis .stack");
    if (stk) stk.dataset.active = tierOn ? String(tierOn) : "";
    const mk = F?.querySelector<HTMLElement>(".tiers-vis .mock");
    if (mk) mk.dataset.active = tierOn ? String(tierOn) : mk.dataset.active || "1";
  };
  window.addEventListener("scroll", readActive, { passive: true, signal });
  readActive();

  /* Chuyển khung: khung cũ trượt ra, khung mới trượt vào, chữ X ráp lại từ đầu. */
  let onFrame: (n: number) => void = () => {};
  const warpT = 0;
  function goFrame(n: number) {
    if (frames[n]) glide(frames[n].offsetTop);
  }
  const intro = root.querySelector<HTMLElement>("#intro");
  scheduleRaf(() =>
    scheduleRaf(() => {
      intro?.classList.add("enter");
      root.querySelector(".top")?.classList.add("on");
    }),
  );

  /* Một trang liền: phần mở đầu của mỗi khung hiện chữ khi cuộn tới, và chạy lại khi cuộn ra hẳn rồi quay lại. */
  if (typeof IntersectionObserver !== "undefined") {
    frames.forEach((f) => {
      const heroEl = f.querySelector(".hero");
      if (!heroEl) return;
      const obs = new IntersectionObserver(
        ([e]) => {
          if (e.intersectionRatio >= 0.3) f.classList.add("enter");
          else if (!e.isIntersecting) f.classList.remove("enter");
        },
        { threshold: [0, 0.3] },
      );
      observers.push(obs);
      obs.observe(heroEl);
    });
  }

  /* Khung đang nằm giữa màn hình là khung hiện tại: chữ X vuốt vào lại, nền chạy hiệu ứng tăng tốc ngắn khi sang khung mới. */
  let curF = -1;
  function syncFrame() {
    const mid = window.innerHeight * 0.5;
    let k = -1;
    frames.forEach((f, i) => {
      const r = f.getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) k = i;
    });
    if (k === curF) return;
    curF = k;
    if (k < 0) return;
    fi = k;
    F = frames[k];
    host = F.querySelector<HTMLElement>(".scene");
    parts = [...F.querySelectorAll<HTMLElement>(".part")];
    root
      .querySelectorAll<HTMLElement>(".nav [data-frame]")
      .forEach((a) => a.classList.toggle("on", +(a.dataset.frame ?? -1) === k));
    onFrame(k);
    readActive();
  }
  window.addEventListener("scroll", () => syncFrame(), { passive: true, signal });
  root.querySelectorAll<HTMLElement>("[data-tier-go]").forEach((b) =>
    b.addEventListener(
      "click",
      () => {
        const t = b
          .closest(".frame")
          ?.querySelector<HTMLElement>('.tier[data-tier="' + b.dataset.tierGo + '"]');
        if (t) glide(t.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.12);
      },
      { signal },
    ),
  );
  /* Bấm logo: về màn chào như lúc mới vào trang và chạy lại hiệu ứng chữ. */
  const goHome = () => {
    stopScroll();
    const top = root.querySelector<HTMLElement>(".top");
    intro?.classList.add("reset");
    top?.classList.add("reset");
    intro?.classList.remove("enter");
    top?.classList.remove("on");
    window.scrollTo(0, 0);
    if (intro) void intro.offsetWidth;
    intro?.classList.remove("reset");
    top?.classList.remove("reset");
    scheduleRaf(() =>
      scheduleRaf(() => {
        intro?.classList.add("enter");
        top?.classList.add("on");
      }),
    );
  };
  root.querySelectorAll<HTMLElement>("[data-home]").forEach((a) =>
    a.addEventListener(
      "click",
      (e) => {
        e.preventDefault();
        goHome();
      },
      { signal },
    ),
  );
  const toFrameTop = (n: number) => goFrame(n);
  root
    .querySelector<HTMLElement>("#explore")
    ?.addEventListener("click", () => toFrameTop(0), { signal });
  root.querySelectorAll<HTMLElement>("[data-frame-go]").forEach((b) =>
    b.addEventListener("click", () => toFrameTop(+(b.dataset.frameGo ?? 0)), { signal }),
  );
  root.querySelectorAll<HTMLElement>(".nav [data-frame], .sf-col [data-frame]").forEach((a) =>
    a.addEventListener(
      "click",
      (e) => {
        e.preventDefault();
        toFrameTop(+(a.dataset.frame ?? 0));
      },
      { signal },
    ),
  );

  /* Cuộn tới cuối một phần thì trang đứng lại một nhịp. Lần vuốt/cuộn tiếp theo mới đưa sang phần sau. */
  let holdAt = -1,
    lastIn = 0,
    advancing = false,
    freeFrom = -1,
    holdUp = -1,
    freeUp = -1;
  const endOf = (k: number) => frames[k].offsetTop + frames[k].offsetHeight - window.innerHeight;
  const curEnd = () => {
    const k = curF;
    return k >= 0 && k < frames.length - 1 ? endOf(k) : null;
  };
  function advance() {
    const k = curF;
    if (k < 0 || k >= frames.length - 1) return;
    advancing = true;
    freeFrom = k;
    holdAt = -1;
    glide(frames[k + 1].offsetTop);
    scheduleTimeout(() => {
      advancing = false;
    }, 1600);
  }
  function gate(dy: number, e: Event | null, isNew: boolean) {
    const now = performance.now(),
      gap = now - lastIn;
    lastIn = now;
    if (advancing) {
      if (e && e.cancelable) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }
    if (dy < 0) {
      const k = curF;
      if (k <= 0 || freeUp === k) return;
      const start = frames[k].offsetTop,
        y = window.scrollY;
      if (y <= start + 2) {
        if (holdUp < 0) holdUp = now;
        if (e && e.cancelable) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        if ((isNew || gap > 450) && now - holdUp > 350) {
          advancing = true;
          freeUp = k;
          holdUp = -1;
          glide(k > 0 ? endOf(k - 1) : 0);
          scheduleTimeout(() => {
            advancing = false;
          }, 1600);
        }
        return;
      }
      if (y + dy < start && y > start) {
        if (e && e.cancelable) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        stopScroll();
        window.scrollTo(0, start);
        holdUp = now;
      }
      return;
    }
    const end = curEnd();
    if (end == null || dy <= 0) return;
    if (freeFrom === curF) return;
    const y = window.scrollY;
    if (y >= end - 2) {
      if (holdAt < 0) holdAt = now;
      if (e && e.cancelable) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      if ((isNew || gap > 450) && now - holdAt > 350) advance();
      return;
    }
    if (y + dy > end) {
      if (e && e.cancelable) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      stopScroll();
      window.scrollTo(0, end);
      holdAt = now;
    }
  }
  window.addEventListener(
    "wheel",
    (e) => gate(e.deltaY * (e.deltaMode === 1 ? 16 : 1), e, false),
    { passive: false, capture: true, signal },
  );
  let tY2: number | null = null,
    tNew = false;
  window.addEventListener(
    "touchstart",
    (e) => {
      tY2 = e.touches[0].clientY;
      tNew = true;
    },
    { passive: true, capture: true, signal },
  );
  window.addEventListener(
    "touchmove",
    (e) => {
      if (tY2 == null) return;
      const y = e.touches[0].clientY;
      gate(tY2 - y, e, tNew);
      tNew = false;
      tY2 = y;
    },
    { passive: false, capture: true, signal },
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (["PageDown", "ArrowDown", " "].includes(e.key)) gate(window.innerHeight * 0.8, e, true);
      else if (["PageUp", "ArrowUp"].includes(e.key)) gate(-window.innerHeight * 0.8, e, true);
    },
    { capture: true, signal },
  );
  window.addEventListener(
    "scroll",
    () => {
      const end = curEnd();
      if (freeFrom >= 0 && curF !== freeFrom) freeFrom = -1;
      if (end != null && window.scrollY < end - 60) {
        holdAt = -1;
        if (freeFrom === curF) freeFrom = -1;
      }
      if (freeUp >= 0 && curF !== freeUp) freeUp = -1;
      if (curF >= 0 && window.scrollY > frames[curF].offsetTop + 60) {
        holdUp = -1;
        if (freeUp === curF) freeUp = -1;
      }
    },
    { passive: true, signal },
  );

  syncFrame();

  void (async () => {
    let THREE: typeof import("three") | null = null;
    try {
      THREE = await import("three");
    } catch {
      THREE = null;
    }
    if (disposed) return;

    const bgCanvas = root.querySelector<HTMLCanvasElement>("#bg");
    const fgCanvas = root.querySelector<HTMLCanvasElement>("#fg");
    let bgR: import("three").WebGLRenderer | null = null;
    let fgR: import("three").WebGLRenderer | null = null;

    if (THREE && bgCanvas && fgCanvas) {
      try {
        bgR = new THREE.WebGLRenderer({
          canvas: bgCanvas,
          antialias: false,
          powerPreference: "low-power",
        });
        fgR = new THREE.WebGLRenderer({
          canvas: fgCanvas,
          antialias: true,
          alpha: true,
        });
      } catch {
        bgR?.dispose();
        fgR?.dispose();
        bgR = fgR = null;
      }
    }

    if (disposed) {
      bgR?.dispose();
      fgR?.dispose();
      return;
    }

    if (!fgR || !bgR || !THREE || !fgCanvas) {
      root.querySelectorAll(".scene").forEach((h) => {
        if (!h.querySelector(".fb")) {
          h.insertAdjacentHTML(
            "afterbegin",
            '<svg class="fb" viewBox="0 0 512 512" aria-hidden="true"><path d="M136 120H200L240 200V232H208L136 160Z" fill="#fff"/><path d="M376 120V184L296 240H264V208L336 120Z" fill="#2DD4BF"/><path d="M376 392H312L272 312V280H304L376 352Z" fill="#fff"/><path d="M136 392V328L216 272H248V304L176 392Z" fill="#fff"/></svg>',
          );
        }
      });
      cleanups.push(() => {
        root.querySelectorAll(".scene .fb").forEach((el) => el.remove());
      });
      return;
    }

    /* ---------- Nền: trường hạt dạng gạch ngắn ---------- */
    bgR.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    bgR.setClearColor(0x071b2c, 1);
    const bgScene = new THREE.Scene();
    const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
    const dashGeo = new THREE.PlaneGeometry(1, 1);
    let field: {
      mesh: import("three").InstancedMesh;
      mat: import("three").MeshBasicMaterial;
      n: number;
      home: Float32Array;
      pos: Float32Array;
      vel: Float32Array;
      ph: Float32Array;
      drawn?: boolean;
    } | null = null;
    let W = 0,
      H = 0;

    const buildField = () => {
      if (!THREE) return;
      if (field) {
        bgScene.remove(field.mesh);
        field.mat.dispose();
        field.mesh.dispose();
      }
      const gap = W < 720 ? 30 : 34,
        cols = Math.ceil(W / gap) + 2,
        rows = Math.ceil(H / gap) + 2,
        n = Math.min(cols * rows, 3200);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.InstancedMesh(dashGeo, mat, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      const home = new Float32Array(n * 2),
        pos = new Float32Array(n * 2),
        vel = new Float32Array(n * 2),
        ph = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const cx = i % cols,
          cy = Math.floor(i / cols);
        home[i * 2] = (cx - 1) * gap - W / 2 + (Math.random() - 0.5) * gap * 0.7;
        home[i * 2 + 1] = (cy - 1) * gap - H / 2 + (Math.random() - 0.5) * gap * 0.7;
        pos[i * 2] = home[i * 2];
        pos[i * 2 + 1] = home[i * 2 + 1];
        ph[i] = Math.random() * 6.283;
      }
      bgScene.add(mesh);
      field = { mesh, mat, n, home, pos, vel, ph };
    };

    const ring = { x: 0, y: 0, tx: 0, ty: 0, lastMove: -9 };
    window.addEventListener(
      "pointermove",
      (e) => {
        ring.tx = e.clientX - W / 2;
        ring.ty = H / 2 - e.clientY;
        ring.lastMove = performance.now() / 1000;
      },
      { passive: true, signal },
    );
    document.documentElement.addEventListener(
      "pointerleave",
      () => {
        ring.lastMove = -9;
      },
      { signal },
    );
    let warp = 0;
    const stepField = (t: number, dt: number) => {
      if (!field) return;
      const { mesh, n, home, pos, vel, ph } = field;
      const instColor = mesh.instanceColor;
      if (!instColor) return;
      const m = mesh.instanceMatrix.array as Float32Array;
      const c = instColor.array as Float32Array;
      if (t - ring.lastMove > 2.5) {
        ring.tx = Math.sin(t * 0.23) * W * 0.28;
        ring.ty = Math.sin(t * 0.31 + 1) * H * 0.22;
      }
      const follow = Math.min(1, dt * (t - ring.lastMove > 2.5 ? 1.2 : 4.5));
      ring.x += (ring.tx - ring.x) * follow;
      ring.y += (ring.ty - ring.y) * follow;
      const gain = 1 - 0.7 * Math.min(1, window.scrollY / Math.max(H, 1));
      warp += (warpT - warp) * Math.min(1, dt * 5);
      const R = Math.min(W, H) * 0.17 + Math.sin(t * 1.3) * 14,
        band = R * 0.55,
        K = 38,
        C = 9;
      for (let i = 0; i < n; i++) {
        const hx = home[i * 2],
          hy = home[i * 2 + 1],
          p = ph[i];
        const fx = hx + Math.sin(hy * 0.006 + t * 0.35 + p) * 12,
          fy = hy + Math.cos(hx * 0.005 + t * 0.3 + p) * 12;
        const dx = fx - ring.x,
          dy = fy - ring.y,
          d = Math.hypot(dx, dy) || 1,
          ux = dx / d,
          uy = dy / d;
        const push = Math.max(0, R * 1.15 - d) * 0.9;
        const cr = Math.hypot(fx, fy) || 1,
          rx = fx / cr,
          ry = fy / cr;
        const tx = fx + ux * push + rx * warp * 160,
          ty = fy + uy * push + ry * warp * 160;
        let px = pos[i * 2],
          py = pos[i * 2 + 1],
          vx = vel[i * 2],
          vy = vel[i * 2 + 1];
        vx += ((tx - px) * K - vx * C) * dt;
        vy += ((ty - py) * K - vy * C) * dt;
        px += vx * dt;
        py += vy * dt;
        pos[i * 2] = px;
        pos[i * 2 + 1] = py;
        vel[i * 2] = vx;
        vel[i * 2 + 1] = vy;
        const rd = Math.hypot(px - ring.x, py - ring.y),
          w = Math.exp(-(((rd - R) / band) ** 2));
        const baseA =
          Math.sin(hx * 0.004 + t * 0.2) * 1.4 +
          Math.cos(hy * 0.004 - t * 0.15) * 1.4 +
          p * 0.15;
        const ax0 = ux * w + Math.cos(baseA) * (1 - w),
          ay0 = uy * w + Math.sin(baseA) * (1 - w);
        const ax = ax0 * (1 - warp) + rx * warp,
          ay = ay0 * (1 - warp) + ry * warp,
          al = Math.hypot(ax, ay) || 1;
        const cs = ax / al,
          sn = ay / al,
          len =
            3.2 +
            w * 10 +
            Math.min(Math.hypot(vx, vy) * 0.02, 6) +
            warp * (10 + cr * 0.06),
          th = 1.5 + w * 0.7;
        const o = i * 16;
        m[o] = cs * len;
        m[o + 1] = sn * len;
        m[o + 2] = 0;
        m[o + 3] = 0;
        m[o + 4] = -sn * th;
        m[o + 5] = cs * th;
        m[o + 6] = 0;
        m[o + 7] = 0;
        m[o + 8] = 0;
        m[o + 9] = 0;
        m[o + 10] = 1;
        m[o + 11] = 0;
        m[o + 12] = px;
        m[o + 13] = py;
        m[o + 14] = 0;
        m[o + 15] = 1;
        const hue = 0.5 + 0.5 * Math.sin(Math.atan2(uy, ux) * 2 + t * 0.8),
          tw = 0.75 + 0.25 * Math.sin(t * 2 + p * 3);
        const dim = 0.55 * tw;
        c[i * 3] = 0.1 * dim + w * gain * (0.18 + hue * 0.55);
        c[i * 3 + 1] = 0.28 * dim + w * gain * (0.78 + hue * 0.12);
        c[i * 3 + 2] = 0.36 * dim + w * gain * (0.74 + hue * 0.26);
        if (warp > 0.01) {
          c[i * 3] += warp * 0.2;
          c[i * 3 + 1] += warp * 0.55;
          c[i * 3 + 2] += warp * 0.55;
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      instColor.needsUpdate = true;
    };

    /* ---------- Chữ X: bốn nhánh lò xo ---------- */
    const t0 = performance.now();
    fgR.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    fgR.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene(),
      cam = new THREE.PerspectiveCamera(32, 1, 10, 8000);
    scene.add(new THREE.HemisphereLight(0xe6f6ff, 0x0b2540, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(-260, 420, 620);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x2dd4bf, 1.1);
    rim.position.set(320, -220, 260);
    scene.add(rim);
    const white = new THREE.MeshStandardMaterial({
      color: 0xf2f6fa,
      roughness: 0.36,
      metalness: 0.05,
    });
    const teal = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      roughness: 0.28,
      metalness: 0.1,
      emissive: 0x0d9488,
      emissiveIntensity: 0.18,
    });
    // Bốn nhánh lấy đúng từ icon.svg của DigiX (khung 512×512): 0 H trên-trái, 1 I trên-phải, 2 D dưới-phải, 3 P dưới-trái.
    const PIECES = [
      { accent: false, pts: [[136, 120], [200, 120], [240, 200], [240, 232], [208, 232], [136, 160]] },
      { accent: true, pts: [[376, 120], [376, 184], [296, 240], [264, 240], [264, 208], [336, 120]] },
      { accent: false, pts: [[376, 392], [312, 392], [272, 312], [272, 280], [304, 280], [376, 352]] },
      { accent: false, pts: [[136, 392], [136, 328], [216, 272], [248, 272], [248, 304], [176, 392]] },
    ];
    const SK = 90,
      SC = 11,
      RK = 70,
      RC = 9,
      REST_X = 0.16,
      REST_Y = -0.32;
    const pieces = PIECES.map((p, i) => {
      const xs = p.pts.map((q) => q[0]),
        ys = p.pts.map((q) => q[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2 - 256,
        cy = 256 - (Math.min(...ys) + Math.max(...ys)) / 2;
      const sh = new THREE!.Shape();
      p.pts.forEach(([x, y], j) =>
        j ? sh.lineTo(x - 256 - cx, 256 - y - cy) : sh.moveTo(x - 256 - cx, 256 - y - cy),
      );
      sh.closePath();
      const g = new THREE!.ExtrudeGeometry(sh, {
        depth: 46,
        bevelEnabled: true,
        bevelThickness: 6,
        bevelSize: 5,
        bevelSegments: 3,
      });
      g.translate(0, 0, -23);
      const mesh = new THREE!.Mesh(g, p.accent ? teal : white);
      scene.add(mesh);
      const cv = document.createElement("canvas");
      cv.width = cv.height = 256;
      const tex = new THREE!.CanvasTexture(cv);
      tex.colorSpace = THREE!.SRGBColorSpace;
      tex.anisotropy = 4;
      const labelGeo = new THREE!.PlaneGeometry(64, 64);
      const labelMat = new THREE!.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const label = new THREE!.Mesh(labelGeo, labelMat);
      label.position.z = 30.5;
      mesh.add(label);
      const len = Math.hypot(cx, cy) || 1,
        dir = [cx / len, cy / len],
        far = reduce ? 0 : 520 + i * 60;
      return {
        mesh,
        geo: g,
        label,
        labelGeo,
        labelMat,
        cv,
        tex,
        accent: p.accent,
        i,
        c: [cx, cy],
        dir,
        norm: [cx / 256, -cy / 256],
        pos: [dir[0] * far, dir[1] * far, reduce ? 0 : -380 + i * 90],
        vel: [0, 0, 0],
        rot: reduce ? [0, 0, 0] : [(i - 1.5) * 0.7, (1.5 - i) * 0.9, dir[0] * 1.6],
        spin: [0, 0, 0],
        at: reduce ? 0 : 1e9,
        f: 0,
        fv: 0,
        g: 0,
        gv: 0,
      };
    });
    /* Chữ in trên cánh: khung H-P-D-I dùng H, P, D, I; hai khung sau dùng số trang 1–4. */
    const markOf = (i: number, n: number) =>
      n === 0 ? "HIDP"[i] : String(ORDER.indexOf(i) + 1);
    const drawMarks = (n: number) =>
      pieces.forEach((b) => {
        const c = b.cv.getContext("2d");
        if (!c) return;
        c.clearRect(0, 0, 256, 256);
        c.fillStyle = b.accent ? "#ffffff" : "#112b45";
        c.font = '700 200px "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(markOf(b.i, n), 128, 140);
        b.tex.needsUpdate = true;
      });
    drawMarks(0);
    document.fonts?.ready.then(() => {
      if (!disposed) drawMarks(fi);
    });
    /* Bốn cánh vuốt vào từ bốn góc màn hình rồi khớp lại thành chữ X. */
    const launch = (b: (typeof pieces)[number], now: number) => {
      const far = 1250;
      b.pos = [b.dir[0] * far, b.dir[1] * far, 60];
      b.vel = [0, 0, 0];
      b.rot = [0, 0, b.dir[0] * b.dir[1] * -0.9];
      b.spin = [0, 0, 0];
      b.f = b.fv = b.g = b.gv = 0;
      b.at = now + 0.08 + [0, 0.09, 0.18, 0.27][ORDER.indexOf(b.i)];
    };
    onFrame = (n: number) => {
      drawMarks(n);
      const now = (performance.now() - t0) / 1000;
      for (const b of pieces) {
        b.f = b.fv = b.g = b.gv = 0;
        if (!reduce) launch(b, now);
      }
    };
    if (curF >= 0) onFrame(curF);
    const ptr = { x: 0, y: 0, on: false };
    let hover = -1,
      spread = 0;
    root.querySelectorAll<HTMLElement>(".scene").forEach((h) => {
      h.addEventListener(
        "pointermove",
        (e) => {
          const r = h.getBoundingClientRect();
          ptr.x = ((e.clientX - r.left) / r.width) * 2 - 1;
          ptr.y = ((e.clientY - r.top) / r.height) * 2 - 1;
          ptr.on = true;
        },
        { signal },
      );
      h.addEventListener(
        "pointerleave",
        () => {
          ptr.on = false;
        },
        { signal },
      );
    });
    root.querySelectorAll<HTMLElement>(".wing").forEach((b) => {
      const idx = +(b.dataset.i ?? -1);
      const on = () => {
        hover = idx;
      };
      const off = () => {
        if (hover === idx) hover = -1;
      };
      b.addEventListener("pointerenter", on, { signal });
      b.addEventListener("pointerleave", off, { signal });
      b.addEventListener("focus", on, { signal });
      b.addEventListener("blur", off, { signal });
    });

    const stepPiece = (b: (typeof pieces)[number], dt: number, t: number) => {
      if (t < b.at) return;
      let push = 0;
      if (ptr.on && active < 0) {
        const d = Math.hypot(b.norm[0] - ptr.x, b.norm[1] - ptr.y);
        push = Math.max(0, 1 - d / 0.9) * 40;
      }
      const lift = hover === b.i ? 34 : 0;
      const sp = spread * 620,
        s = push + lift + sp,
        tgt = [b.dir[0] * s, b.dir[1] * s, push * 0.6 + lift * 2.2 - spread * 260];
      for (let a = 0; a < 3; a++) {
        b.vel[a] += (-SK * (b.pos[a] - tgt[a]) - (t - b.at < 1.1 ? 17 : SC) * b.vel[a]) * dt;
        b.pos[a] += b.vel[a] * dt;
        b.spin[a] += (-RK * b.rot[a] - RC * b.spin[a]) * dt;
        b.rot[a] += b.spin[a] * dt;
      }
      const goal = active === b.i ? 1 : 0,
        goalB = nextI === b.i ? 1 : 0;
      if (reduce) {
        b.f = goal;
        b.g = goalB;
        return;
      }
      b.fv += ((goal - b.f) * 55 - b.fv * 9.5) * dt;
      b.f += b.fv * dt;
      b.gv += ((goalB - b.g) * 55 - b.gv * 9.5) * dt;
      b.g += b.gv * dt;
    };

    const v = new THREE.Vector3(),
      vB = new THREE.Vector3(),
      vH = new THREE.Vector3(),
      vC = new THREE.Vector3(),
      qL = new THREE.Quaternion(),
      qP = new THREE.Quaternion(),
      qC = new THREE.Quaternion(),
      eu = new THREE.Euler();
    let tx = REST_X,
      ty = REST_Y;
    const place = (t: number) => {
      if (!THREE) return;
      if (!host) {
        for (const b of pieces) b.mesh.visible = false;
        return;
      }
      const r = host.getBoundingClientRect();
      if (!r.height) return;
      const lx = r.left + r.width / 2 - W / 2,
        ly = H / 2 - (r.top + r.height / 2),
        ls = r.height / 516;
      qL.setFromEuler(eu.set(tx, ty, 0));
      const cSize = W < 720 ? 80 : 104,
        cs = (cSize * 0.62) / 136;
      vC.set(W / 2 - 14 - cSize / 2, H / 2 - 14 - cSize / 2, 0);
      vB.set(W / 2 - 14 - cSize / 2, -H / 2 + 14 + cSize / 2 + Math.sin(t * 2.2) * 4, 0);
      qC.setFromEuler(
        eu.set(
          0.28 + Math.sin(t * 0.8) * 0.08,
          -0.3 + Math.sin(t * 0.9) * 0.2,
          Math.sin(t * 0.7) * 0.06,
        ),
      );
      const nowS = (performance.now() - t0) / 1000;
      for (const b of pieces) {
        b.mesh.visible = reduce || nowS >= b.at;
        v.set(b.c[0] + b.pos[0], b.c[1] + b.pos[1], b.pos[2])
          .multiplyScalar(ls)
          .applyQuaternion(qL)
          .add(new THREE.Vector3(lx, ly, 0));
        qP.copy(qL).multiply(
          new THREE.Quaternion().setFromEuler(eu.set(b.rot[0], b.rot[1], b.rot[2])),
        );
        const f = b.f,
          g = b.g,
          cl = (x: number) => Math.min(Math.max(x, 0), 1),
          fc = cl(f),
          gc = cl(g),
          both = cl(fc + gc);
        const arc =
          Math.max(Math.sin(Math.PI * fc), Math.sin(Math.PI * gc)) *
          (fc > 0 && gc > 0 ? 0.35 : 1);
        vH.copy(v);
        b.mesh.position
          .copy(vH)
          .addScaledVector(vC.clone().sub(vH), f)
          .addScaledVector(vB.clone().sub(vH), g);
        b.mesh.position.y += Math.sin(Math.PI * fc) * 70 * (gc > 0 ? 0.3 : 1);
        b.mesh.position.z += arc * 160;
        qP.slerp(qC, both);
        if (arc > 0) {
          qP.multiply(
            new THREE.Quaternion().setFromEuler(
              eu.set(arc * 0.6, 0, arc * 1.4 * (b.dir[0] < 0 ? -1 : 1)),
            ),
          );
        }
        b.mesh.quaternion.copy(qP);
        b.mesh.scale.setScalar(ls + (cs - ls) * both);
        b.labelMat.opacity = Math.max(0, both * 1.4 - 0.4);
      }
    };

    const resize = () => {
      if (!THREE || !bgR || !fgR) return;
      W = window.innerWidth;
      H = window.innerHeight;
      bgR.setSize(W, H, false);
      fgR.setSize(W, H, false);
      bgCam.left = -W / 2;
      bgCam.right = W / 2;
      bgCam.top = H / 2;
      bgCam.bottom = -H / 2;
      bgCam.updateProjectionMatrix();
      cam.aspect = W / H;
      cam.position.set(0, 0, H / 2 / Math.tan(THREE.MathUtils.degToRad(16)));
      cam.far = cam.position.z * 4;
      cam.updateProjectionMatrix();
      buildField();
    };
    window.addEventListener("resize", resize, { signal });
    resize();

    let last = performance.now();
    const tick = (now: number) => {
      if (disposed || !bgR || !fgR) return;
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const t = reduce ? 0 : (now - t0) / 1000;
      if (!reduce) {
        stepField(t, dt);
        bgR.render(bgScene, bgCam);
      } else if (field && !field.drawn) {
        for (let k = 0; k < 120; k++) stepField(4, 1 / 30);
        field.drawn = true;
        bgR.render(bgScene, bgCam);
      }
      const gx = REST_X + (ptr.on && active < 0 ? ptr.y * 0.32 : 0),
        gy = REST_Y + (ptr.on && active < 0 ? ptr.x * 0.48 : 0);
      tx += (gx - tx) * Math.min(1, dt * 4);
      ty += (gy - ty) * Math.min(1, dt * 4);
      /* Phần H-P-D-I trượt xuống (người xem cuộn lên về màn chào) thì bốn cánh tách ra xa, cuộn xuống lại thì ráp vào. */
      spread = 0;
      if (host && host.closest(".frame") === frames[0] && active < 0 && !reduce) {
        const hr = host.closest(".hero")?.getBoundingClientRect();
        if (hr) spread = Math.min(1, Math.max(0, hr.top / (window.innerHeight * 0.75)));
      }
      fgCanvas.style.opacity =
        spread > 0.35 ? String(Math.max(0, 1 - (spread - 0.35) / 0.5)) : "";
      for (const b of pieces) stepPiece(b, dt, (now - t0) / 1000);
      place(t);
      fgR.render(scene, cam);
      scheduleRaf(tick);
    };
    scheduleRaf(tick);

    cleanups.push(() => {
      if (field) {
        bgScene.remove(field.mesh);
        field.mat.dispose();
        field.mesh.dispose();
        field = null;
      }
      dashGeo.dispose();
      white.dispose();
      teal.dispose();
      for (const b of pieces) {
        b.geo.dispose();
        b.tex.dispose();
        b.labelGeo.dispose();
        b.labelMat.dispose();
      }
      bgR?.dispose();
      fgR?.dispose();
    });
  })();

  return () => {
    disposed = true;
    ac.abort();
    for (const id of rafs) cancelAnimationFrame(id);
    rafs.clear();
    for (const id of timers) clearTimeout(id);
    timers.clear();
    for (const obs of observers) obs.disconnect();
    observers.length = 0;
    for (const fn of cleanups) fn();
    cleanups.length = 0;
  };
}
