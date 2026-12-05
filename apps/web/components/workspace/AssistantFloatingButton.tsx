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

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { getRuntimeMetaAction } from "../../lib/app-config/actions";
import { hasSystemPermission } from "../../lib/app-runtime/permissions";
import type { PublishedAppV25 } from "../../lib/app-runtime/types";
import AssistantView from "../assistant/AssistantView";

const FAB_SIZE = 58;
const VIEWPORT_GAP = 24;
const DEFAULT_POSITION = { right: 24, bottom: 24 };

interface FabPosition {
  right: number;
  bottom: number;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  startRight: number;
  startBottom: number;
  moved: boolean;
}

function clampPosition(position: FabPosition): FabPosition {
  if (typeof window === "undefined") return position;
  return {
    right: Math.max(
      VIEWPORT_GAP,
      Math.min(position.right, window.innerWidth - FAB_SIZE - VIEWPORT_GAP),
    ),
    bottom: Math.max(
      VIEWPORT_GAP,
      Math.min(position.bottom, window.innerHeight - FAB_SIZE - VIEWPORT_GAP),
    ),
  };
}

function snapToNearestEdge(position: FabPosition): FabPosition {
  if (typeof window === "undefined") return position;

  const clamped = clampPosition(position);
  const leftDistance = window.innerWidth - FAB_SIZE - clamped.right;
  const rightDistance = clamped.right;

  return {
    ...clamped,
    right:
      rightDistance <= leftDistance
        ? VIEWPORT_GAP
        : window.innerWidth - FAB_SIZE - VIEWPORT_GAP,
  };
}

function getAppId(pathname: string): string | null {
  const match = pathname.match(/^\/app\/([^/]+)/);
  return match?.[1] || null;
}

function isAssistantRoute(pathname: string, appId: string): boolean {
  return (
    pathname === `/app/${appId}/tro-ly` ||
    pathname.startsWith(`/app/${appId}/tro-ly/`)
  );
}

function storageKey(appId: string): string {
  return `digix_assistant_fab:${appId}`;
}

export default function AssistantFloatingButton() {
  const pathname = usePathname();
  const appId = getAppId(pathname);
  const [position, setPosition] = useState<FabPosition>(DEFAULT_POSITION);
  const [canAskAi, setCanAskAi] = useState(false);
  const [runtimeApp, setRuntimeApp] = useState<PublishedAppV25 | null>(null);
  const [loadedAppId, setLoadedAppId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const positionRef = useRef<FabPosition>(DEFAULT_POSITION);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (!appId) {
      return;
    }

    let mounted = true;
    getRuntimeMetaAction(appId)
      .then((result) => {
        if (!mounted) return;
        const app = result.app;
        if (!app) {
          setRuntimeApp(null);
          setCanAskAi(false);
          setLoadedAppId(appId);
          return;
        }
        setRuntimeApp(app);
        setCanAskAi(
          !Array.isArray(app.roles) ||
            app.roles.length === 0 ||
            app.roles.some((role) =>
              hasSystemPermission(role, "ai.ask"),
            ),
        );
        setLoadedAppId(appId);
      })
      .catch(() => {
        if (mounted) {
          setRuntimeApp(null);
          setCanAskAi(false);
          setLoadedAppId(appId);
        }
      });

    return () => {
      mounted = false;
    };
  }, [appId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!appId) return;
    let nextPosition = DEFAULT_POSITION;
    try {
      const saved = localStorage.getItem(storageKey(appId));
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<FabPosition>;
        if (
          Number.isFinite(parsed.right) &&
          Number.isFinite(parsed.bottom)
        ) {
          nextPosition = {
            right: Number(parsed.right),
            bottom: Number(parsed.bottom),
          };
        }
      }
    } catch {
      // Ignore invalid or unavailable local storage.
    }
    const clampedPosition = clampPosition(nextPosition);
    positionRef.current = clampedPosition;
    const frameId = window.requestAnimationFrame(() => {
      setPosition(clampedPosition);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [appId]);

  useEffect(() => {
    const handleResize = () => {
      const clampedPosition = clampPosition(positionRef.current);
      positionRef.current = clampedPosition;
      setPosition(clampedPosition);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  if (
    !appId ||
    loadedAppId !== appId ||
    !canAskAi ||
    isAssistantRoute(pathname, appId)
  )
    return null;

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startRight: position.right,
      startBottom: position.bottom,
      moved: false,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4) {
      drag.moved = true;
      suppressClickRef.current = true;
    }
    if (!drag.moved) return;

    const nextPosition = clampPosition({
      right: drag.startRight - deltaX,
      bottom: drag.startBottom - deltaY,
    });
    positionRef.current = nextPosition;
    setPosition(nextPosition);
    event.preventDefault();
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    if (drag.moved) {
      const snappedPosition = snapToNearestEdge(positionRef.current);
      positionRef.current = snappedPosition;
      setPosition(snappedPosition);
      try {
        localStorage.setItem(storageKey(appId), JSON.stringify(snappedPosition));
      } catch {
        // Ignore unavailable local storage.
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
  };

  const handleClick = () => {
    if (suppressClickRef.current) return;
    setIsOpen((current) => !current);
  };

  const appOption = runtimeApp
    ? [{ id: runtimeApp.appId, name: runtimeApp.name, version: runtimeApp.version }]
    : [];

  return (
    <>
      {isOpen && runtimeApp && (
        <div
          className="assistant-floating-panel"
          data-testid="assistant-floating-panel"
          role="dialog"
          aria-label={`Trợ lý AI của ${runtimeApp.name}`}
        >
          <div className="assistant-floating-panel-toolbar">
            <div className="assistant-floating-panel-title">
              <Image
                src="/brand/digix-icon.svg"
                width={24}
                height={24}
                alt=""
                aria-hidden="true"
              />
              <span>Trợ lý AI</span>
            </div>
            <button
              type="button"
              className="assistant-floating-panel-close"
              aria-label="Đóng trợ lý AI"
              onClick={() => setIsOpen(false)}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <AssistantView
            initialApps={appOption}
            lockedAppId={appId}
          />
        </div>
      )}

      <button
        type="button"
        className={`assistant-floating-button ${isOpen ? "is-open" : ""} ${isDragging ? "is-dragging" : ""}`}
        data-testid="assistant-floating-button"
        aria-label={`Mở trợ lý AI${runtimeApp?.name ? ` của ${runtimeApp.name}` : ""}`}
        aria-expanded={isOpen}
        aria-grabbed={isDragging}
        title="Mở trợ lý AI"
        style={{ right: position.right, bottom: position.bottom }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={handleClick}
      >
        <Image
          src="/brand/digix-icon.svg"
          width={38}
          height={38}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      </button>
    </>
  );
}
