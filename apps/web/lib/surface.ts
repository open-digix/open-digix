/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export type Surface = "control" | "app" | "all";

export type RouteOwner = "control" | "app" | "shared";

export interface SurfaceConfig {
  surface: Surface;
  controlUrl: string;
  appUrl: string;
}

const DEFAULT_CONTROL_URL = "http://localhost:3000";
const DEFAULT_APP_URL = "http://localhost:3002";

const STATIC_PATH_PREFIXES = ["/_next/", "/icons/", "/images/", "/brand/"];
// File tĩnh trong public/ (vd. /digix-logo.svg): luôn dùng chung, không chuyển bề mặt.
const STATIC_FILE_PATTERN = /\/[^/]+\.[a-z0-9]+$/i;
const STATIC_EXACT_PATHS = new Set([
  "/favicon.ico",
  "/manifest.webmanifest",
  "/apple-icon.png",
  "/icon.svg",
  "/robots.txt",
  "/sitemap.xml",
]);

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * Đọc bề mặt đang chạy từ biến môi trường DIGIX_SURFACE.
 * Nhận "control" | "app" | "all"; mặc định "all" để giữ hành vi cũ cho CI và test.
 */
export function getSurface(env: NodeJS.ProcessEnv = process.env): Surface {
  const raw = env.DIGIX_SURFACE?.trim().toLowerCase();
  if (raw === "control" || raw === "app" || raw === "all") {
    return raw;
  }
  return "all";
}

/**
 * URL công khai của web cha (quản lý).
 * Khi DIGIX_SURFACE=all trả chuỗi rỗng để giữ link tương đối.
 */
export function getControlUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (getSurface(env) === "all") {
    return "";
  }
  const raw = env.WEB_CONTROL_PUBLIC_URL?.trim();
  return trimTrailingSlash(raw || DEFAULT_CONTROL_URL);
}

/**
 * URL công khai của web con (ứng dụng).
 * Khi DIGIX_SURFACE=all trả chuỗi rỗng để giữ link tương đối.
 */
export function getAppUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (getSurface(env) === "all") {
    return "";
  }
  const raw = env.WEB_APP_PUBLIC_URL?.trim();
  return trimTrailingSlash(raw || DEFAULT_APP_URL);
}

export function getSurfaceConfig(
  env: NodeJS.ProcessEnv = process.env,
): SurfaceConfig {
  return {
    surface: getSurface(env),
    controlUrl: getControlUrl(env),
    appUrl: getAppUrl(env),
  };
}

export function buildSurfaceUrl(baseUrl: string, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (!baseUrl) {
    return normalizedPath;
  }
  return `${trimTrailingSlash(baseUrl)}${normalizedPath}`;
}

/**
 * Xác định tuyến thuộc bề mặt nào:
 * - shared: /, /login*, /status*, /dieu-khoan*, /api/auth/*, /_next/*, file tĩnh, /assistant (xử lý redirect riêng)
 * - app: /app và /app/*
 * - control: phần còn lại (/apps, /builder*, /settings, /register*, /dashboard, /records*, /reports, /tasks*)
 */
export function routeOwner(pathname: string): RouteOwner {
  const clean = (pathname || "/").split("?")[0]?.split("#")[0] || "/";
  const path = clean.startsWith("/") ? clean : `/${clean}`;

  if (path === "/") {
    return "shared";
  }

  if (STATIC_EXACT_PATHS.has(path)) {
    return "shared";
  }

  if (
    STATIC_PATH_PREFIXES.some((prefix) => path.startsWith(prefix)) ||
    STATIC_FILE_PATTERN.test(path)
  ) {
    return "shared";
  }

  if (
    path === "/api/auth" ||
    path.startsWith("/api/auth/") ||
    path === "/login" ||
    path.startsWith("/login/") ||
    path === "/status" ||
    path.startsWith("/status/") ||
    path === "/dieu-khoan" ||
    path.startsWith("/dieu-khoan/") ||
    path === "/assistant" ||
    path.startsWith("/assistant/")
  ) {
    return "shared";
  }

  if (path === "/app" || path.startsWith("/app/")) {
    return "app";
  }

  return "control";
}
