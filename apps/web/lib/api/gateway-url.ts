/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

type GatewayEnvironment = {
  API_INTERNAL_URL?: string;
  [key: string]: string | undefined;
};

/**
 * Server-side Web requests must enter through APISIX.
 * In Compose this is http://gateway:9080; locally it is the host Gateway port.
 */
export function getGatewayInternalUrl(
  env: GatewayEnvironment = process.env,
): string {
  const value = env.API_INTERNAL_URL?.trim() || "http://localhost:3001";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("API_INTERNAL_URL must be a valid Gateway URL");
  }
  if (
    url.hostname === "api" ||
    url.port === "3000" ||
    (url.hostname === "localhost" && url.port === "3000")
  ) {
    throw new Error("API_INTERNAL_URL must point to APISIX Gateway, not API");
  }
  return value;
}
