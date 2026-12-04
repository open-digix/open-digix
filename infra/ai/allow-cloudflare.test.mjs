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

import { test } from "node:test";
import { strict as assert } from "node:assert";
import { connect, createServer } from "node:net";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isApprovedConnect, isPublicIPv4, startProxy } from "./allow-cloudflare.mjs";

test("rejects all other hosts, methods and private DNS", async () => {
  assert.equal(isApprovedConnect("api.cloudflare.com:443"), true);
  for (const target of ["example.com:443", "api.cloudflare.com:80", "api.cloudflare.com:443@localhost:443", "API.CLOUDFLARE.COM:443"])
    assert.equal(isApprovedConnect(target), false);
  for (const ip of ["127.0.0.1", "10.0.0.1", "172.20.0.1", "192.168.1.1", "169.254.0.1", "192.0.2.1", "198.51.100.1", "203.0.113.1", "::1"])
    assert.equal(isPublicIPv4(ip), false);
  assert.equal(isPublicIPv4("104.16.0.1"), true);
  const server = startProxy({ port: 0, resolve: async () => ({ address: "127.0.0.1" }) });
  try {
    await new Promise((resolve) => server.once("listening", resolve));
    async function status(request) {
      return new Promise((resolve, reject) => {
        const client = connect(server.address().port, "127.0.0.1");
        client.once("connect", () => client.write(request));
        client.once("data", (data) => { resolve(data.toString().split("\r\n")[0]); client.destroy(); });
        client.once("error", reject);
      });
    }
    assert.equal(await status("GET http://api.cloudflare.com/ HTTP/1.1\r\nHost: api.cloudflare.com\r\n\r\n"), "HTTP/1.1 403 Forbidden");
    assert.equal(await status("CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\n\r\n"), "HTTP/1.1 403 Forbidden");
    assert.equal(await status("CONNECT api.cloudflare.com:443 HTTP/1.1\r\nHost: api.cloudflare.com:443\r\n\r\n"), "HTTP/1.1 502 Bad Gateway");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Node 24 fetch uses the egress proxy environment", async () => {
  const server = startProxy({ port: 0 });
  try {
    await new Promise((resolve) => server.once("listening", resolve));
    let requested = false;
    server.on("connect", (request) => {
      if (request.url === "example.com:443") requested = true;
    });
    const proxy = `http://127.0.0.1:${server.address().port}`;
    await promisify(execFile)(process.execPath, [
      "-e",
      "fetch('https://example.com').then(() => process.exit(1), () => process.exit(0))",
    ], {
      timeout: 10000,
      env: { ...process.env, NODE_USE_ENV_PROXY: "1", HTTPS_PROXY: proxy, HTTP_PROXY: proxy, NO_PROXY: "" },
    });
    assert.equal(requested, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("skips a TCP-reachable address when its TLS probe fails", async () => {
  const upstream = createServer((socket) => socket.on("data", (data) => socket.write(data)));
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const inspected = [];
  const proxy = startProxy({
    port: 0,
    resolve: async () => [{ address: "104.16.0.1" }, { address: "104.16.0.2" }],
    probe: async (address) => {
      inspected.push(address);
      return address === "104.16.0.2";
    },
    dial: () => connect(upstream.address().port, "127.0.0.1"),
  });
  try {
    await new Promise((resolve) => proxy.once("listening", resolve));
    const status = await new Promise((resolve, reject) => {
      const client = connect(proxy.address().port, "127.0.0.1");
      client.once("connect", () =>
        client.write("CONNECT api.cloudflare.com:443 HTTP/1.1\r\nHost: api.cloudflare.com:443\r\n\r\n"),
      );
      client.once("data", (data) => {
        resolve(data.toString().split("\r\n")[0]);
        client.destroy();
      });
      client.once("error", reject);
    });
    assert.equal(status, "HTTP/1.1 200 Connection Established");
    assert.deepEqual(inspected, ["104.16.0.1", "104.16.0.2"]);
  } finally {
    await new Promise((resolve) => proxy.close(resolve));
    await new Promise((resolve) => upstream.close(resolve));
  }
});
