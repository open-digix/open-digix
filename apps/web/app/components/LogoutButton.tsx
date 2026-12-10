/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

interface LogoutButtonProps {
  className?: string;
}

export default function LogoutButton({ className }: LogoutButtonProps) {
  return (
    <form
      method="post"
      action="/api/auth/keycloak-logout"
      style={{ display: "inline", margin: 0, padding: 0 }}
    >
      <button
        type="submit"
        className={className ?? "link button-link"}
      >
        Đăng xuất
      </button>
    </form>
  );
}
