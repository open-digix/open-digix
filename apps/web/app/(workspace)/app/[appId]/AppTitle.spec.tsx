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
