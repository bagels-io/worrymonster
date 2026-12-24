import type { Metadata } from "next";
import Home from "../page";

// The page with its new look (src/monster/look.ts), to compare before it replaces the old one.
export const metadata: Metadata = { title: "Worry Monster: new look", robots: { index: false } };

export default function Demo() {
  return (
    <div data-look="real" style={{ display: "contents" }}>
      <Home />
    </div>
  );
}
