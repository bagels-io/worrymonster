import type { Metadata } from "next";
import { RealisticMonster } from "./realistic-monster";

export const metadata: Metadata = {
  title: "Realistic mockup · Worry Monster",
  description: "What the Worry Monster could look like with film-quality fur and light.",
  robots: { index: false },
};

// A mockup for task card 711: the same visit with a realistic monster. Not on the site: docs/DEVELOPMENT.md says how to bring it back.
export default function Unreal() {
  return <RealisticMonster />;
}
