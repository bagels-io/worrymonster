import Image from "next/image";
import type { CSSProperties } from "react";
import logo from "@/components/logo-parts.json";
import { asset } from "@/lib/asset";
import { site } from "@/lib/site";

const { width, height, sheet, parts } = logo;
const percent = (n: number) => +(n * 100).toFixed(3) + "%";

// The logo in pieces, so its letters can hop and its stars twinkle: still felt at the back, and every
// other piece laid on top in its place. art/logo.py cuts them out; how they move is in globals.css.
export function Logo() {
  const seen: Record<string, number> = {};
  return (
    <>
      <Image
        src={asset("/img/logo-felt.webp")}
        alt={site.name}
        width={width}
        height={height}
        sizes="(max-width: 700px) 99vw, 690px"
        preload
      />
      {parts.map(({ kind, x, y, w, h, u, v }) => {
        // Which letter or star this is, from the left.
        const i = (seen[kind] = (seen[kind] ?? -1) + 1);
        return (
          <i
            key={kind + i}
            data-piece={kind}
            style={
              {
                "--i": i,
                left: percent(x / width),
                top: percent(y / height),
                width: percent(w / width),
                height: percent(h / height),
                backgroundImage: `url("${asset("/img/logo-parts.webp")}")`,
                backgroundSize: `${percent(sheet[0]! / w)} ${percent(sheet[1]! / h)}`,
                backgroundPosition: `${percent(u / (sheet[0]! - w))} ${percent(v / (sheet[1]! - h))}`,
              } as CSSProperties
            }
          />
        );
      })}
    </>
  );
}
