/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { render, waitFor } from "@testing-library/react";
import AppTitle from "./AppTitle";

describe("app tab title", () => {
  it("replaces the generic title when the app name arrives", () => {
    document.title = "Ứng dụng · DigiX";
    const view = render(<AppTitle name="Nhân sự" />);
    expect(document.title).toBe("Nhân sự · DigiX");

    view.rerender(<AppTitle name="ERP" />);
    expect(document.title).toBe("ERP · DigiX");
  });

  it("does not overwrite a known app name with a failed lookup", () => {
    document.title = "Nhân sự · DigiX";
    render(<AppTitle name="Ứng dụng" />);
    expect(document.title).toBe("Nhân sự · DigiX");
  });

  it("keeps the app name when static metadata arrives after hydration", async () => {
    document.title = "Ứng dụng · DigiX";
    render(<AppTitle name="Nhân sự" />);
    expect(document.title).toBe("Nhân sự · DigiX");

    document.title = "Ứng dụng · DigiX";
    await waitFor(() => expect(document.title).toBe("Nhân sự · DigiX"));
  });

  it("stops controlling the title after leaving the app", async () => {
    const view = render(<AppTitle name="Nhân sự" />);
    view.unmount();

    document.title = "Ứng dụng · DigiX";
    await Promise.resolve();
    expect(document.title).toBe("Ứng dụng · DigiX");
  });
});
