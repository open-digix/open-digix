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

"use client";

import React, { useState } from "react";
import { createPeriodAction } from "../../lib/payroll/actions";
import {
  generateUuid,
  maskPeriodCode,
  periodFromCode,
} from "../../lib/payroll/format";

interface PayrollCreatePeriodFormProps {
  appId: string;
  onCreated: (periodId: string, code: string) => Promise<void>;
  onNotice?: (notice: { kind: "success" | "error" | "conflict"; text: string }) => void;
}

export default function PayrollCreatePeriodForm({
  appId,
  onCreated,
  onNotice,
}: PayrollCreatePeriodFormProps) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const handleCodeChange = (raw: string) => {
    const next = maskPeriodCode(raw);
    const twoDigitMonth = /^\d{4}-(\d{2})$/.exec(next);
    if (twoDigitMonth) {
      const monthNum = Number(twoDigitMonth[1]);
      if (monthNum < 1 || monthNum > 12) {
        setCodeError("Tháng phải từ 01 đến 12.");
        return;
      }
    }
    setCode(next);
    setCodeError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setFormError(null);
    if (!periodFromCode(code)) {
      setCodeError(
        "Mã kỳ phải theo dạng NĂM-THÁNG (tháng từ 01 đến 12), ví dụ 2026-11.",
      );
      return;
    }
    setIsCreating(true);
    try {
      const res = await createPeriodAction(
        appId,
        {
          code: code.trim(),
          name: name.trim(),
          startDate: startDate.trim(),
          endDate: endDate.trim(),
        },
        generateUuid(),
      );
      if (!res.ok) {
        setFormError(res.message);
        onNotice?.({
          kind: res.code === "VERSION_CONFLICT" ? "conflict" : "error",
          text: res.message,
        });
        return;
      }
      setCode("");
      setName("");
      setStartDate("");
      setEndDate("");
      onNotice?.({ kind: "success", text: `Đã tạo kỳ lương ${res.data.code}.` });
      await onCreated(res.data.id, res.data.code);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
        alignItems: "end",
        gap: 12,
        padding: 14,
        borderRadius: 8,
        border: "1px solid var(--ws-border)",
        marginBottom: 16,
      }}
      data-testid="form-create-period"
    >
      <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
        <span>Mã kỳ *</span>
        <input
          className="input"
          type="text"
          required
          placeholder="2026-12"
          inputMode="numeric"
          maxLength={7}
          value={code}
          onChange={(e) => handleCodeChange(e.target.value)}
          data-testid="input-period-code"
        />
      </label>
      <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
        <span>Tên kỳ *</span>
        <input
          className="input"
          type="text"
          required
          placeholder="Ví dụ: Kỳ lương tháng 12/2026"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
        <span>Từ ngày *</span>
        <input
          className="input"
          type="date"
          required
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </label>
      <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
        <span>Đến ngày *</span>
        <input
          className="input"
          type="date"
          required
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
        />
      </label>
      <div style={{ display: "flex", alignItems: "end", gap: 8 }}>
        <button
          type="submit"
          className="button primary"
          disabled={isCreating}
        >
          {isCreating ? "Đang tạo..." : "Tạo kỳ lương"}
        </button>
      </div>
      {(codeError || formError) && (
        <div
          role="alert"
          style={{
            gridColumn: "1 / -1",
            color: "var(--ws-danger)",
            fontSize: 12,
          }}
        >
          {codeError || formError}
        </div>
      )}
    </form>
  );
}
