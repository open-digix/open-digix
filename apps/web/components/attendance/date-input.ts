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

/** This form is explicitly in Vietnam time, never the browser's local zone. */
export function attendanceDateInput(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error("Ngày giờ Việt Nam chưa hợp lệ.");
  }
  const date = new Date(`${value}:00+07:00`);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Ngày giờ Việt Nam chưa hợp lệ.");
  }
  return date.toISOString();
}
