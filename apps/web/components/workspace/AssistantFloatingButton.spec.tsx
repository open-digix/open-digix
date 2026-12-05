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

import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AssistantFloatingButton from "./AssistantFloatingButton";

const mockUsePathname = vi.fn();
const mockGetRuntimeMetaAction = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

vi.mock("../../lib/app-config/actions", () => ({
  getRuntimeMetaAction: (...args: unknown[]) => mockGetRuntimeMetaAction(...args),
}));

const APP_ID = "7b7b4d22-941a-4f13-a13e-2a5d28c4fa97";

describe("AssistantFloatingButton", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/purchase`);
    mockGetRuntimeMetaAction.mockResolvedValue({
      app: {
        name: "ERP A Demo",
        roles: [{ id: "buyer", permissions: ["ai.ask"] }],
      },
    });
  });

  it("hien nut logo trong app va mo popup tro ly", async () => {
    render(<AssistantFloatingButton />);

    const button = await screen.findByTestId("assistant-floating-button");
    expect(button).toHaveAttribute("aria-label", "Mở trợ lý AI của ERP A Demo");

    fireEvent.click(button);
    const panel = await screen.findByTestId("assistant-floating-panel");
    expect(within(panel).getAllByText("Trợ lý AI").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Đóng trợ lý AI" }));
    expect(screen.queryByTestId("assistant-floating-panel")).not.toBeInTheDocument();
  });

  it("an nut tren trang tro ly va khi thieu quyen ai.ask", async () => {
    mockUsePathname.mockReturnValue(`/app/${APP_ID}/tro-ly`);
    const { unmount } = render(<AssistantFloatingButton />);
    expect(screen.queryByTestId("assistant-floating-button")).not.toBeInTheDocument();
    unmount();

    mockUsePathname.mockReturnValue(`/app/${APP_ID}/purchase`);
    mockGetRuntimeMetaAction.mockResolvedValue({
      app: {
        name: "ERP A Demo",
        roles: [{ id: "buyer", permissions: ["erp.materials.materials.read"] }],
      },
    });
    render(<AssistantFloatingButton />);

    await waitFor(() => {
      expect(screen.queryByTestId("assistant-floating-button")).not.toBeInTheDocument();
    });
  });

  it("hut nut ve canh gan nhat sau khi keo", async () => {
    render(<AssistantFloatingButton />);

    const button = await screen.findByTestId("assistant-floating-button");
    button.setPointerCapture = vi.fn();

    fireEvent.pointerDown(button, {
      button: 0,
      pointerId: 1,
      clientX: 900,
      clientY: 700,
    });
    fireEvent.pointerMove(button, {
      pointerId: 1,
      clientX: 700,
      clientY: 700,
    });
    fireEvent.pointerUp(button, {
      pointerId: 1,
      clientX: 700,
      clientY: 700,
    });

    await waitFor(() => {
      expect(button).toHaveStyle({ right: "24px" });
      expect(window.localStorage.getItem(`digix_assistant_fab:${APP_ID}`)).toContain(
        '"right":24',
      );
    });
  });
});
