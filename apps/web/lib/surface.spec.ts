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
import {
  buildSurfaceUrl,
  getAppUrl,
  getControlUrl,
  getSurface,
  routeOwner,
} from "./surface";

describe("surface config", () => {
  it("mac dinh DIGIX_SURFACE la all", () => {
    expect(getSurface({} as NodeJS.ProcessEnv)).toBe("all");
    expect(
      getSurface({ DIGIX_SURFACE: "invalid" } as unknown as NodeJS.ProcessEnv),
    ).toBe("all");
  });

  it("doc dung DIGIX_SURFACE control / app / all", () => {
    expect(
      getSurface({ DIGIX_SURFACE: "control" } as unknown as NodeJS.ProcessEnv),
    ).toBe("control");
    expect(
      getSurface({ DIGIX_SURFACE: "APP" } as unknown as NodeJS.ProcessEnv),
    ).toBe("app");
    expect(
      getSurface({ DIGIX_SURFACE: "all" } as unknown as NodeJS.ProcessEnv),
    ).toBe("all");
  });

  it("tra chuoi rong cho getControlUrl/getAppUrl khi DIGIX_SURFACE=all", () => {
    const env = {
      DIGIX_SURFACE: "all",
      WEB_CONTROL_PUBLIC_URL: "http://localhost:3000",
      WEB_APP_PUBLIC_URL: "http://localhost:3002",
    } as unknown as NodeJS.ProcessEnv;
    expect(getControlUrl(env)).toBe("");
    expect(getAppUrl(env)).toBe("");
    expect(buildSurfaceUrl("", "/app/123")).toBe("/app/123");
  });

  it("doc URL cong khai theo bien moi truong khi tach be mat", () => {
    const defaultEnv = {
      DIGIX_SURFACE: "control",
    } as unknown as NodeJS.ProcessEnv;
    expect(getControlUrl(defaultEnv)).toBe("http://localhost:3000");
    expect(getAppUrl(defaultEnv)).toBe("http://localhost:3002");

    const customEnv = {
      DIGIX_SURFACE: "app",
      WEB_CONTROL_PUBLIC_URL: "https://digix.vn/",
      WEB_APP_PUBLIC_URL: "https://app.digix.vn///",
    } as unknown as NodeJS.ProcessEnv;
    expect(getControlUrl(customEnv)).toBe("https://digix.vn");
    expect(getAppUrl(customEnv)).toBe("https://app.digix.vn");
    expect(buildSurfaceUrl(getAppUrl(customEnv), "/app/abc")).toBe(
      "https://app.digix.vn/app/abc",
    );
  });
});

describe("routeOwner", () => {
  it("phan loai dung cac tuyen shared", () => {
    const sharedPaths = [
      "/",
      "/login",
      "/login/error",
      "/status",
      "/dieu-khoan",
      "/api/auth/signin",
      "/_next/static/chunk.js",
      "/favicon.ico",
      "/manifest.webmanifest",
      "/icons/logo.png",
      "/assistant",
      "/assistant?appId=11111111-1111-4111-8111-111111111111",
    ];
    for (const p of sharedPaths) {
      expect(routeOwner(p), `expected ${p} to be shared`).toBe("shared");
    }
  });

  it("phan loai dung cac tuyen app", () => {
    const appPaths = [
      "/app",
      "/app/11111111-1111-4111-8111-111111111111",
      "/app/11111111-1111-4111-8111-111111111111/purchase",
      "/app/11111111-1111-4111-8111-111111111111/tro-ly",
    ];
    for (const p of appPaths) {
      expect(routeOwner(p), `expected ${p} to be app`).toBe("app");
    }
  });

  it("phan loai dung cac tuyen control", () => {
    const controlPaths = [
      "/apps",
      "/builder",
      "/builder/new",
      "/builder/abc",
      "/builder/xem-mau",
      "/settings",
      "/register",
      "/register?type=tenant",
      "/dashboard",
      "/records",
      "/records/123",
      "/reports",
      "/tasks",
      "/tasks/456",
    ];
    for (const p of controlPaths) {
      expect(routeOwner(p), `expected ${p} to be control`).toBe("control");
    }
  });
  it("file tinh trong public luon la shared", () => {
    expect(routeOwner("/brand/digix-wordmark-dark.svg")).toBe("shared");
    expect(routeOwner("/digix-logo.svg")).toBe("shared");
    expect(routeOwner("/app/abc/purchase")).toBe("app");
  });
});
