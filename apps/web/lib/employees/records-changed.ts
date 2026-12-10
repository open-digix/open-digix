/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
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
