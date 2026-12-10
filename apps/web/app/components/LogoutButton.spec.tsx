/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import LogoutButton from "./LogoutButton";

describe("LogoutButton component", () => {
  it("renders a form with POST method and /api/auth/keycloak-logout action", () => {
    const { container } = render(<LogoutButton />);

    const form = container.querySelector("form");
    expect(form).toBeInTheDocument();
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/api/auth/keycloak-logout");

    const button = screen.getByRole("button", { name: "Đăng xuất" });
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("type", "submit");
  });

  it("applies custom className to the button when provided", () => {
    render(<LogoutButton className="custom-logout-btn" />);

    const button = screen.getByRole("button", { name: "Đăng xuất" });
    expect(button).toHaveClass("custom-logout-btn");
  });
});
