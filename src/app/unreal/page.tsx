import type { Metadata } from "next";
import { RealisticMonster } from "@/components/realistic-monster";

export const metadata: Metadata = {
  title: "Realistic mockup · Worry Monster",
  description: "What the Worry Monster could look like with film-quality fur and light.",
  robots: { index: false },
};

// A mockup for task card 711: the same visit with a realistic monster. His pictures come from art/unreal/.
export default function Unreal() {
  return <RealisticMonster />;
}
