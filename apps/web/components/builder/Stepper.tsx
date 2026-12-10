/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

interface StepperProps {
  currentStep: "create" | "source" | "normalize" | "edit" | "validate";
}

const STEPS = [
  { id: "create", no: "01", label: "Tạo ứng dụng" },
  { id: "source", no: "02", label: "Mô tả nguồn" },
  { id: "normalize", no: "03", label: "Chuẩn hóa" },
  { id: "edit", no: "04", label: "Chỉnh sửa" },
  { id: "validate", no: "05", label: "Kiểm tra" },
] as const;

export default function Stepper({ currentStep }: StepperProps) {
  const currentIndex = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <nav className="flow-stepper" aria-label="Các bước thiết kế quy trình">
      {STEPS.map((s, index) => {
        const isComplete = index < currentIndex;
        const isActive = index === currentIndex;
        const statusClass = isActive
          ? "active"
          : isComplete
            ? "complete"
            : "";

        return (
          <div key={s.id} className={`flow-stage ${statusClass}`}>
            <span className="flow-stage-num">
              {isComplete ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                s.no
              )}
            </span>
            <b className="flow-stage-label">{s.label}</b>
          </div>
        );
      })}
    </nav>
  );
}
