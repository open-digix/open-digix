/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";

export const instant = false;

type Health = { status: string; database: string };

async function getHealth(): Promise<Health | null> {
  try {
    const response = await fetch(
      `${process.env.API_INTERNAL_URL ?? "http://localhost:3001"}/health`,
      { cache: "no-store" },
    );
    if (!response.ok) return null;
    return (await response.json()) as Health;
  } catch {
    return null;
  }
}

async function HealthStatus() {
  await connection();
  const health = await getHealth();

  return (
    <p role="status">
      {health?.status === "ok" && health.database === "ok"
        ? "API và cơ sở dữ liệu: đã kết nối"
        : "API hoặc cơ sở dữ liệu: chưa sẵn sàng"}
    </p>
  );
}

export default async function Home() {
  await connection();
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 p-8">
      <h1 className="text-4xl font-semibold">DigiX</h1>
      <p>Kiểm tra kết nối hệ thống: Web → API → PostgreSQL</p>
      <Suspense fallback={<p role="status">Đang kiểm tra API và cơ sở dữ liệu…</p>}>
        <HealthStatus />
      </Suspense>
    </main>
  );
}
