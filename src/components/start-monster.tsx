"use client";

import { useEffect } from "react";

/**
 * Starts the scene once the page is ready. src/monster/main.ts draws with Three.js and drives the
 * markup in src/app/page.tsx directly, in the browser only. Importing it is what starts it, so it
 * runs once however often this effect does.
 */
export function StartMonster() {
  useEffect(() => {
    void import("@/monster/main");
  }, []);
  return null;
}
