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

const EVENT_NAME = "digix:employee-records-changed";

export interface EmployeeRecordsChanged {
  appId: string;
  created?: number;
}

export function notifyEmployeeRecordsChanged(detail: EmployeeRecordsChanged): void {
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail }));
}

export function subscribeEmployeeRecordsChanged(callback: (detail: EmployeeRecordsChanged) => void): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<EmployeeRecordsChanged>).detail;
    if (detail && typeof detail.appId === "string" &&
      (detail.created === undefined || typeof detail.created === "number")) callback(detail);
  };
  window.addEventListener(EVENT_NAME, listener);
  return () => window.removeEventListener(EVENT_NAME, listener);
}
