// Genereaza assets/css/style.css din modulele listate in assets/css/bundle.manifest.json
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cssDir = join(root, "assets", "css");
const manifest = JSON.parse(readFileSync(join(cssDir, "bundle.manifest.json"), "utf8"));

const header =
  "/*! RoCarvio - bundle generat din assets/css/**.\n" +
  "    NU edita acest fisier direct: modifica modulele si ruleaza `node tools/build-css.mjs`. */\n\n";

let out = header;
for (const rel of manifest) {
  const src = readFileSync(join(cssDir, rel), "utf8")
    .replace(/\n+$/, "")
    .replaceAll("../../img/", "../img/")
    .replaceAll("../../fonts/", "../fonts/");
  out += `/* ==== ${rel} ==== */\n${src}\n\n`;
}
writeFileSync(join(cssDir, "style.css"), out.replace(/\n$/, ""));
console.log("style.css: %d bytes din %d module", out.length - 1, manifest.length);
