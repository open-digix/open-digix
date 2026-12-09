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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startLanding } from "./landing-runtime";

vi.mock("three", () => {
  throw new Error("No WebGL in jsdom");
});

function createLandingDom(): HTMLDivElement {
  const root = document.createElement("div");
  root.className = "dx-landing js";
  root.innerHTML = `
    <canvas id="bg"></canvas>
    <canvas id="fg"></canvas>
    <main>
      <header class="top">
        <a class="logo" href="#" data-home=""></a>
        <nav class="nav"><a href="#hpdi" data-frame="0" class="on">H-P-D-I</a></nav>
        <button class="signin" type="button">Đăng nhập</button>
      </header>
      <section class="intro" id="intro">
        <button id="explore" type="button">Tìm hiểu DigiX</button>
      </section>
      <div class="frame" id="hpdi" data-frame="0">
        <section class="hero"><div class="scene"></div></section>
        <section class="part" data-piece="0"><div class="letter">H</div><h2>Con người</h2><p>Mô tả ngắn</p><ul><li>Ý 1</li></ul></section>
      </div>
      <div class="frame" id="digix" data-frame="2">
        <section class="hero"></section>
        <section class="kit"><div class="marquee"><div class="track"><ul><li><b>Nhân sự</b></li></ul></div></div></section>
      </div>
    </main>
    <button class="corner" id="corner" type="button"></button>
    <button class="corner down" id="nextWing" type="button"></button>
  `;
  document.body.appendChild(root);
  return root;
}

describe("startLanding cleanup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("aborts all listeners, cancels animation frames and timers on cleanup", async () => {
    const root = createLandingDom();
    const addSpy = vi.spyOn(window, "addEventListener");
    const cancelRafSpy = vi.spyOn(window, "cancelAnimationFrame");
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});

    const cleanup = startLanding(root);

    // Every window listener registered by startLanding must receive an AbortSignal
    expect(addSpy).toHaveBeenCalled();
    const signals = addSpy.mock.calls
      .map(([, , opts]) => (typeof opts === "object" && opts ? opts.signal : undefined))
      .filter((s): s is AbortSignal => Boolean(s));
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((s) => !s.aborted)).toBe(true);

    // Run cleanup and flush microtasks (dynamic import("three") rejection)
    cleanup();
    await Promise.resolve();
    await Promise.resolve();

    // All listener AbortSignals are aborted, rAFs cancelled, and no timers remain
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(cancelRafSpy).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);

    // Subsequent events must not invoke scrollTo or schedule timers
    scrollToSpy.mockClear();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown" }));
    window.dispatchEvent(new Event("resize"));
    vi.runOnlyPendingTimers();
    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
