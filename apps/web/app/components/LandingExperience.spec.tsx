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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import LandingExperience from "./LandingExperience";

const pushMock = vi.fn();
const replaceMock = vi.fn();
const signInMock = vi.fn();
const stopLandingMock = vi.fn();
const startLandingMock = vi.fn(() => stopLandingMock);

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    replace: replaceMock,
  }),
}));

vi.mock("next-auth/react", () => ({
  signIn: (...args: unknown[]) => signInMock(...args),
}));

vi.mock("@/components/common/EnforceLightMode", () => ({
  default: () => null,
}));

vi.mock("./landing/landing-runtime", () => ({
  startLanding: (root: HTMLElement, opts?: unknown) => {
    void root;
    void opts;
    return startLandingMock();
  },
}));

describe("LandingExperience", () => {
  beforeEach(() => {
    pushMock.mockReset();
    replaceMock.mockReset();
    signInMock.mockReset();
    startLandingMock.mockClear();
    stopLandingMock.mockClear();
  });

  it("renders intro, hpdi, dxos, digix, lienhe, footer only in lienhe, and 20 kit tiles", () => {
    const { container } = render(<LandingExperience />);

    expect(container.querySelector(".dx-landing.js")).toBeInTheDocument();
    expect(container.querySelector("#intro")).toBeInTheDocument();
    expect(container.querySelector("#hpdi")).toBeInTheDocument();
    expect(container.querySelector("#dxos")).toBeInTheDocument();
    expect(container.querySelector("#digix")).toBeInTheDocument();
    expect(container.querySelector("#lienhe")).toBeInTheDocument();

    const footers = container.querySelectorAll("footer.site-foot");
    expect(footers).toHaveLength(1);
    expect(container.querySelector("#lienhe footer.site-foot")).toBeInTheDocument();

    const kitTiles = container.querySelectorAll(".kit li");
    expect(kitTiles).toHaveLength(20);
  });

  it("opens and closes the login dialog via button and Escape", () => {
    render(<LandingExperience />);

    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Đăng nhập tài khoản" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
