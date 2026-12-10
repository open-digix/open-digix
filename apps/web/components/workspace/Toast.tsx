/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import { useState } from "react";

export function useToast() {
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((cur) => (cur === message ? null : cur));
    }, 3000);
  };

  const ToastContainer = () => {
    if (!toastMessage) return null;
    return (
      <div className="toast" role="status" aria-live="polite">
        {toastMessage}
      </div>
    );
  };

  return { showToast, ToastContainer };
}
