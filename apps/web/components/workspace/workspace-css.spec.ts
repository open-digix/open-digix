/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("workspace.css isolation and tokenization", () => {
  const cssPath = path.resolve(__dirname, "../../app/(workspace)/workspace.css");
  const content = fs.readFileSync(cssPath, "utf-8");

  it("should define .ws-root token block with base variables", () => {
    expect(content).toContain(".ws-root {");
    expect(content).toContain("--teal: var(--ws-accent);");
    expect(content).toContain("--white: var(--ws-bg-surface);");
  });

  it("should have zero hex and zero rgb() colors outside the .ws-root token block", () => {
    const tokenStart = content.indexOf(".ws-root {");
    expect(tokenStart).toBeGreaterThan(-1);

    // Find the end of the first .ws-root { ... } block
    let depth = 0;
    let tokenEnd = -1;
    for (let i = tokenStart; i < content.length; i++) {
      if (content[i] === "{") depth++;
      else if (content[i] === "}") {
        depth--;
        if (depth === 0) {
          tokenEnd = i;
          break;
        }
      }
    }
    expect(tokenEnd).toBeGreaterThan(tokenStart);

    const outsideTokens = content.slice(tokenEnd + 1);

    // Check for hardcoded hex colors
    const hexMatches = outsideTokens.match(/#[0-9a-fA-F]{3,8}/g) || [];
    expect(hexMatches).toEqual([]);

    // Check for hardcoded rgb/rgba colors
    const rgbMatches = outsideTokens.match(/rgba?\([^)]+\)/g) || [];
    expect(rgbMatches).toEqual([]);
  });

  it("should ensure selectors are scoped under .ws-root", () => {
    expect(content).toContain(".ws-root .sidebar {");
    expect(content).toContain(".ws-root .topbar {");
    expect(content).toContain(".ws-root .page {");
    expect(content).not.toMatch(/\n\.sidebar\s*\{/);
    expect(content).not.toMatch(/\n\.topbar\s*\{/);
    expect(content).not.toMatch(/\n\.page\s*\{/);
  });

  it("separates subtle hover from the sliding selected icon and respects reduced motion", () => {
    expect(content).toContain("var(--ws-nav-hover)");
    expect(content).toMatch(/\.ws-root \.nav-link\.active \{[^}]*background: transparent;[^}]*font-weight: 500;/);
    expect(content).toMatch(/\.ws-root \.nav-active-indicator \{[^}]*transition: transform 180ms ease-out;/);
    expect(content).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\.ws-root \.nav-active-indicator \{[^}]*transition: none;/);
  });

  it("marks an attendance parent without giving it the selected icon box", () => {
    expect(content).toMatch(/\.ws-root \.nav-link\.has-active-child \{[^}]*color: white;/);
    expect(content).toMatch(/\.ws-root \.nav-link\.has-active-child svg \{[^}]*color: var\(--ws-accent\);/);
    expect(content).toMatch(/\.ws-root:not\(\.pinned\):not\(\.peek\) \.nav-link\.has-active-child svg \{[^}]*color: white;/);
  });
});
