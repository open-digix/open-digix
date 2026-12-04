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
        ? "API and database: connected"
        : "API or database: unavailable"}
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
      <p>Environment smoke test: Web → API → PostgreSQL</p>
      <Suspense fallback={<p role="status">Checking API and database…</p>}>
        <HealthStatus />
      </Suspense>
    </main>
  );
}
