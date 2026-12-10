/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from "vitest";
import { getGatewayInternalUrl } from "./gateway-url";

describe("getGatewayInternalUrl", () => {
  it("uses the Compose Gateway address", () => {
    expect(
      getGatewayInternalUrl({ API_INTERNAL_URL: "http://gateway:9080" }),
    ).toBe("http://gateway:9080");
  });

  it("uses the host Gateway port for local Web development", () => {
    expect(getGatewayInternalUrl({})).toBe("http://localhost:3001");
  });

  it("ignores a blank Gateway value", () => {
    expect(getGatewayInternalUrl({ API_INTERNAL_URL: "  " })).toBe(
      "http://localhost:3001",
    );
  });

  it("rejects a direct API container URL", () => {
    expect(() =>
      getGatewayInternalUrl({ API_INTERNAL_URL: "http://api:3000" }),
    ).toThrow("must point to APISIX Gateway");
  });
});
