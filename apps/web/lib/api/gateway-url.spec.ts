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
