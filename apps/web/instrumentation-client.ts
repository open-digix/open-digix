/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Chạy ở trình duyệt trước khi app hydrate (Next.js instrumentation-client).
 *
 * #200: ở chế độ dev, React 19.2 + Turbopack đôi khi gọi `performance.measure` với mốc kết thúc âm
 * khi Server Component gọi `redirect()` / `notFound()` (lỗi upstream vercel/next.js#86060).
 * Chrome báo "… cannot have a negative time stamp", Firefox báo
 * "Performance.measure: Given attribute end cannot be negative" và hiện overlay lỗi.
 * Chỉ trong development: bỏ qua đúng 2 lỗi này, mọi lỗi khác vẫn ném ra như cũ.
 * Bỏ đoạn này khi Next/React sửa upstream. Bản build production không chạy nhánh này.
 */
const NEGATIVE_TIMESTAMP_PATTERNS = [
  /cannot have a negative time stamp/i,
  /Given attribute end cannot be negative/i,
];

export function isNegativeMeasureError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return NEGATIVE_TIMESTAMP_PATTERNS.some((pattern) => pattern.test(message));
}

export function guardPerformanceMeasure(perf: Performance | undefined): void {
  if (!perf || typeof perf.measure !== "function") return;
  const original = perf.measure.bind(perf);
  perf.measure = ((...args: Parameters<Performance["measure"]>) => {
    try {
      return original(...args);
    } catch (error) {
      if (isNegativeMeasureError(error)) return undefined as unknown as PerformanceMeasure;
      throw error;
    }
  }) as Performance["measure"];
}

if (process.env.NODE_ENV === "development" && typeof window !== "undefined") {
  guardPerformanceMeasure(window.performance);
}
