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

import { useEffect } from "react";

export default function AppTitle({ name }: { name: string }) {
  useEffect(() => {
    if (name === "Ứng dụng") return;

    const title = `${name} · DigiX`;
    const keepAppTitle = () => {
      if (document.title !== title) document.title = title;
    };

    keepAppTitle();
    // Next may apply the static fallback metadata after this effect runs.
    const observer = new MutationObserver(keepAppTitle);
    observer.observe(document.head, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, [name]);

  return null;
}
