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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mockAuth = vi.fn();
const mockGetToken = vi.fn();

vi.mock("./auth", () => ({
  auth: (...args: unknown[]) => mockAuth(...args),
}));

vi.mock("next-auth/jwt", () => ({
  getToken: (...args: unknown[]) => mockGetToken(...args),
}));

import { proxy } from "./proxy";

function makeRequest(urlStr: string): NextRequest {
  const url = new URL(urlStr);
  return {
    url: urlStr,
    nextUrl: {
      pathname: url.pathname,
      search: url.search,
    },
    headers: new Headers(),
  } as unknown as NextRequest;
}

describe("proxy surface routing", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(undefined);
    mockGetToken.mockResolvedValue(null);
    process.env.WEB_CONTROL_PUBLIC_URL = "http://localhost:3000";
    process.env.WEB_APP_PUBLIC_URL = "http://localhost:3002";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("control + /app/x chuyen huong 307 sang web con va giu query", async () => {
    process.env.DIGIX_SURFACE = "control";
    const res = await proxy(makeRequest("http://localhost:3000/app/abc?tab=1"));

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3002/app/abc?tab=1");
    expect(mockAuth).not.toHaveBeenCalled();
  });

  it("app + /builder va /register chuyen huong 307 sang web cha", async () => {
    process.env.DIGIX_SURFACE = "app";

    const resBuilder = await proxy(makeRequest("http://localhost:3002/builder/new"));
    expect(resBuilder.status).toBe(307);
    expect(resBuilder.headers.get("location")).toBe(
      "http://localhost:3000/builder/new",
    );

    const resRegister = await proxy(
      makeRequest("http://localhost:3002/register?type=tenant"),
    );
    expect(resRegister.status).toBe(307);
    expect(resRegister.headers.get("location")).toBe(
      "http://localhost:3000/register?type=tenant",
    );
    expect(mockAuth).not.toHaveBeenCalled();
  });

  it("app + / khi da dang nhap chuyen ve /apps cua web cha", async () => {
    process.env.DIGIX_SURFACE = "app";
    mockGetToken.mockResolvedValue({ sub: "user-1" });

    const res = await proxy(makeRequest("http://localhost:3002/"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/apps");
  });

  it("all khong chuyen huong cac tuyen control hay app", async () => {
    process.env.DIGIX_SURFACE = "all";

    const resApp = await proxy(makeRequest("http://localhost:3000/app/abc"));
    expect(resApp.status).toBe(200);
    expect(mockAuth).toHaveBeenCalledTimes(1);

    const resBuilder = await proxy(makeRequest("http://localhost:3000/builder"));
    expect(resBuilder.status).toBe(200);
  });

  it("rewrites an id--slug deep link to its UUID route without exposing a different URL", async () => {
    process.env.DIGIX_SURFACE = "all";
    const id = "11111111-1111-4111-8111-111111111111";
    const res = await proxy(makeRequest(`http://localhost:3000/app/${id}--nhan-su/employees?tab=1`));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-rewrite")).toBe(
      `http://localhost:3000/app/${id}/employees?tab=1`,
    );
    expect(mockAuth).toHaveBeenCalledTimes(1);
  });

  it("/api/auth/* khong bi chuyen huong tren ca hai be mat", async () => {
    process.env.DIGIX_SURFACE = "app";
    const res = await proxy(makeRequest("http://localhost:3002/api/auth/session"));
    expect(res.status).toBe(200);
  });
});
