/*
 * Copyright 2026 DigiX Lab
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

"use client";

import type React from "react";
import Link from "next/link";
import PageIcon from "../common/PageIcon";
import type { NavSectionConfig } from "../../lib/workspace/nav-sections";

interface NavSectionProps {
  section: NavSectionConfig;
  onClose?: () => void;
  handleTipEnter: (
    label: string,
  ) => (e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>) => void;
  onHideTip?: () => void;
}

export default function NavSection({
  section,
  onClose,
  handleTipEnter,
  onHideTip,
}: NavSectionProps) {
  return (
    <>
      <Link
        href={section.parentHref}
        className={`nav-link ${section.parentActive ? "active" : ""} ${section.hasActiveChild ? "has-active-child" : ""}`}
        aria-current={section.parentActive ? "page" : undefined}
        data-tip={section.parentLabel}
        onClick={onClose}
        onMouseEnter={handleTipEnter(section.parentLabel)}
        onMouseLeave={onHideTip}
        onFocus={handleTipEnter(section.parentLabel)}
        onBlur={onHideTip}
      >
        <PageIcon name={section.parentIcon} />
        <span className="lbl">{section.parentLabel}</span>
      </Link>
      {section.children.length > 0 && (
        <div
          className={section.listClassName}
          aria-label={section.childrenAriaLabel}
        >
          {section.children.map((child) => (
            <Link
              key={child.id}
              href={child.href}
              className={`nav-link ${child.active ? "active" : ""}`}
              aria-current={child.active ? "page" : undefined}
              data-tip={child.label}
              onClick={onClose}
              onMouseEnter={handleTipEnter(child.label)}
              onMouseLeave={onHideTip}
              onFocus={handleTipEnter(child.label)}
              onBlur={onHideTip}
            >
              <PageIcon name={child.icon} />
              <span className="lbl">{child.label}</span>
            </Link>
          ))}
        </div>
      )}
      {section.extraLinks.map((extra) => (
        <Link
          key={extra.id}
          href={extra.href}
          className={`nav-link ${extra.active ? "active" : ""}`}
          aria-current={extra.active ? "page" : undefined}
          data-tip={extra.label}
          onClick={onClose}
          onMouseEnter={handleTipEnter(extra.label)}
          onMouseLeave={onHideTip}
          onFocus={handleTipEnter(extra.label)}
          onBlur={onHideTip}
        >
          <PageIcon name={extra.icon} />
          <span className="lbl">{extra.label}</span>
        </Link>
      ))}
    </>
  );
}
