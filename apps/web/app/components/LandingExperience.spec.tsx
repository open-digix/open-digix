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

describe("LandingExperience", () => {
  beforeEach(() => {
    pushMock.mockReset();
    replaceMock.mockReset();
    signInMock.mockReset();
  });

  it("renders hero, product, case studies, contact sections, and footer", () => {
    const { container } = render(<LandingExperience />);

    expect(container.querySelector("#home")).toBeInTheDocument();
    expect(container.querySelector("#product")).toBeInTheDocument();
    expect(container.querySelector("#case-studies")).toBeInTheDocument();
    expect(container.querySelector("#contact")).toBeInTheDocument();
    expect(container.querySelector("footer.landing-footer")).toBeInTheDocument();

    expect(screen.getByRole("heading", { level: 1, name: /Một Nền Tảng/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Lắp ghép ứng dụng ERP\/CRM/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Một nền tảng — nhiều ứng dụng vận hành độc lập/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Sẵn sàng cấu hình không gian làm việc/i })).toBeInTheDocument();

    expect(screen.getByText("erp-a-app-v2.5")).toBeInTheDocument();
    expect(screen.getByText("crm-a-app-v2.5")).toBeInTheDocument();
    expect(screen.getByText("hybrid-app-v2.5")).toBeInTheDocument();
  });

  it("navigates to tenant registration from the contact CTA", () => {
    render(<LandingExperience />);

    fireEvent.click(screen.getByRole("button", { name: "Đăng ký doanh nghiệp" }));
    expect(pushMock).toHaveBeenCalledWith("/register?type=tenant");
  });

  it("opens and closes the login dialog", () => {
    render(<LandingExperience />);

    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Đăng nhập tài khoản" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
