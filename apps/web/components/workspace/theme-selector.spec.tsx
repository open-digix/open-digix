/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ThemeSelector from "./ThemeSelector";
import { THEME_COOKIE_NAME } from "../../lib/theme";

describe("ThemeSelector", () => {
  beforeEach(() => {
    document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0`;
    document.documentElement.setAttribute("data-theme", "system");
  });

  it("renders radiogroup with light, dark, and system options", () => {
    render(<ThemeSelector />);

    const group = screen.getByRole("radiogroup", { name: /giao diện/i });
    expect(group).toBeInTheDocument();

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);

    expect(screen.getByRole("radio", { name: /sáng/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /tối/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /hệ thống/i })).toBeInTheDocument();
  });

  it("selects theme on click and updates cookie and document data-theme", () => {
    render(<ThemeSelector />);

    const darkRadio = screen.getByRole("radio", { name: /tối/i });
    fireEvent.click(darkRadio);

    expect(darkRadio).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.cookie).toContain(`${THEME_COOKIE_NAME}=dark`);
  });

  it("navigates options via keyboard arrows and selects with space", () => {
    render(<ThemeSelector />);

    const lightRadio = screen.getByRole("radio", { name: /sáng/i });
    const darkRadio = screen.getByRole("radio", { name: /tối/i });

    lightRadio.focus();
    fireEvent.keyDown(lightRadio, { key: "ArrowRight" });

    expect(darkRadio).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

    fireEvent.keyDown(darkRadio, { key: " " });
    expect(darkRadio).toHaveAttribute("aria-checked", "true");
  });
});
