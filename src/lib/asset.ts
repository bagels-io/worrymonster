// A file in public/, at an address that changes when anything in its folder does. Browsers keep these
// files for hours, so at a fixed address his new code would draw with his old art.
const versions: Record<string, string> = JSON.parse(process.env.NEXT_PUBLIC_ASSET_VERSIONS ?? "{}");

export function asset(path: `/${"rig" | "img" | "audio"}/${string}`) {
  return `${path}?v=${versions[path.split("/")[1]!] ?? "dev"}`;
}
