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

// Narrow CONNECT proxy. The internal network has no direct external route.
// Host-level/network firewall and approved-account token scope remain required:
// TLS tunneling does not enforce a URL path on api.cloudflare.com.
import { createServer } from "node:http";
import { connect } from "node:net";
import { lookup } from "node:dns/promises";
import { connect as connectTls } from "node:tls";

const HOST = "api.cloudflare.com";
const PORT = 443;
const LISTEN_PORT = 8080;

// Deny non-public results, including DNS rebinding into internal services.
export function isPublicIPv4(address) {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return false;
  const [a, b] = parts;
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 88 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0)
  );
}

export function isApprovedConnect(target) {
  return target === `${HOST}:${PORT}`;
}

// Some anycast addresses accept TCP but cannot finish TLS from this network.
// Probe with normal certificate verification/SNI before tunneling the client.
async function canHandshake(address) {
  return new Promise((finish) => {
    const socket = connectTls({ host: address, port: PORT, servername: HOST });
    let done = false;
    const complete = (result) => {
      if (done) return;
      done = true;
      socket.destroy();
      finish(result);
    };
    socket.setTimeout(3000);
    socket.once("secureConnect", () => complete(socket.authorized));
    socket.once("error", () => complete(false));
    socket.once("timeout", () => complete(false));
    socket.once("close", () => complete(false));
  });
}

export function startProxy({
  port = LISTEN_PORT,
  resolve = (hostname) => lookup(hostname, { family: 4, all: true }),
  dial = connect,
  probe = canHandshake,
} = {}) {
  const server = createServer((_request, response) => {
    response.writeHead(403).end();
  });
  server.on("connect", async (request, client, head) => {
    if (!isApprovedConnect(request.url) || head.length || client.destroyed) {
      client.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    try {
      const results = await resolve(HOST);
      const addresses = (Array.isArray(results) ? results : [results])
        .map((result) => result.address)
        .filter(isPublicIPv4);
      if (!addresses.length || client.destroyed) throw new Error("Invalid destination");
      // Cloudflare returns multiple anycast IPs; the first can be unreachable.
      for (const address of addresses) {
        if (client.destroyed) return;
        if (!(await probe(address))) continue;
        const upstream = await new Promise((finish) => {
          const socket = dial({ host: address, port: PORT });
          socket.setTimeout(2000);
          socket.once("connect", () => { socket.setTimeout(0); finish(socket); });
          socket.once("error", () => finish(null));
          socket.once("timeout", () => socket.destroy());
          socket.once("close", () => finish(null));
        });
        if (!upstream) continue;
        if (client.destroyed) { upstream.destroy(); return; }
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        client.pipe(upstream);
        upstream.pipe(client);
        upstream.on("error", () => client.destroy());
        client.on("error", () => upstream.destroy());
        client.on("close", () => upstream.destroy());
        return;
      }
      client.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
    } catch {
      client.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
    }
  });
  return server.listen(port, "0.0.0.0");
}

if (process.argv[1] === new URL(import.meta.url).pathname) startProxy();
