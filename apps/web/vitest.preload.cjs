/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const zlib = require("node:zlib");

// jsdom 31 loads undici 8 before Vitest setupFiles run. Older supported
// local Node 22 versions do not expose this optional zlib API yet.
if (typeof zlib.createZstdDecompress !== "function") {
  zlib.createZstdDecompress = () => {
    throw new Error("zstd decompression is unavailable in this Node runtime");
  };
}
