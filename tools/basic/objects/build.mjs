// The 사물 그림 of lib/basic-objects.ts as 480px line masks (white on transparent; the renderer colours them).
// usage: node tools/basic/objects/build.mjs — run after a line is added to the list. Icons: lucide (ISC, see LICENSE next to this file).
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { BASIC_OBJECTS } from "../../../lib/basic-objects.ts";

const here = new URL("./", import.meta.url), require = createRequire(import.meta.url), sharp = require("sharp");
const icons = new URL("../../../node_modules/lucide-react/dist/esm/icons/", import.meta.url);
const OWN = {
  diffuser: `<path d="M12 11 8 2.5M12 11 10.4 2M12 11l2.6-9M12 11l5-8"/><rect x="9.8" y="8.6" width="4.4" height="2.6" rx=".4" fill="#000"/><rect x="6" y="11.2" width="12" height="10.8" rx="1.4" fill="#000"/><rect x="8.2" y="14.6" width="7.6" height="4.4"/><circle cx="12" cy="16.8" r=".7" fill="#fff"/>`,
  weave: [0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3].map((c) => (r + c) % 2 ? `<path d="M${2.6 + c * 5} ${2 + r * 5}v5M${5.4 + c * 5} ${2 + r * 5}v5"/>` : `<path d="M${2 + c * 5} ${2.6 + r * 5}h5M${2 + c * 5} ${5.4 + r * 5}h5"/>`)).join(""),
};
const shapes = (key) => {
  const src = readFileSync(new URL(`${key}.js`, icons), "utf8"), alias = src.match(/from '\.\/([\w-]+)\.js'/);
  if (alias) return shapes(alias[1]);
  const list = new Function(`return ${src.slice(src.indexOf("[", src.indexOf("createLucideIcon(")), src.lastIndexOf("]") + 1)}`)();
  return list.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("");
};
for (const name of readdirSync(here)) if (name.endsWith(".png")) rmSync(new URL(name, here));
for (const key of Object.keys(BASIC_OBJECTS)) {
  // drawn white on black and read back as the alpha, so a filled part (the diffuser's bottle) hides the lines behind it
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round"><rect width="24" height="24" fill="#000" stroke="none"/>${OWN[key] ?? shapes(key)}</svg>`;
  await sharp(Buffer.from(svg)).greyscale().png({ compressionLevel: 9, palette: true, colours: 16 }).toFile(fileURLToPath(new URL(`${key}.png`, here)));
}
console.log(Object.keys(BASIC_OBJECTS).length, "objects");
