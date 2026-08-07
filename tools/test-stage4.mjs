import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
    firstListingPhoto,
    firstRealListingPhoto,
    isRealListingPhoto,
    listingPhotoSources,
    LISTING_FALLBACK_PHOTO,
} from "../assets/js/services/listing-media.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const assert = (condition, message) => {
    if (!condition) failures.push(message);
};

const photos = listingPhotoSources({
    mainPhoto: LISTING_FALLBACK_PHOTO,
    photos: [" a.webp ", "a.webp", "b.webp"],
    imageUrl: "c.webp",
});
assert(JSON.stringify(photos) === JSON.stringify(["a.webp", "b.webp", "c.webp"]),
    "listingPhotoSources trebuie să curețe, deduplice și să elimine fallback-ul când există poze reale");
assert(firstListingPhoto({ photos: [] }) === LISTING_FALLBACK_PHOTO,
    "firstListingPhoto trebuie să ofere fallback-ul vizual");
assert(firstRealListingPhoto({ photos: [LISTING_FALLBACK_PHOTO, "real.webp"] }) === "real.webp",
    "firstRealListingPhoto trebuie să prefere fotografia reală");
assert(!isRealListingPhoto(LISTING_FALLBACK_PHOTO) && isRealListingPhoto("real.webp"),
    "isRealListingPhoto trebuie să distingă fallback-ul");

const manifest = JSON.parse(readFileSync(join(root, "assets/css/bundle.manifest.json"), "utf8"));
assert(manifest.at(-2) === "responsive/responsive-core.css", "responsive-core trebuie să fie penultimul modul global");
assert(manifest.at(-1) === "base/uniform.css", "uniform trebuie să fie ultimul modul global");

for (const htmlName of [
    "index.html", "masini.html", "cont.html", "anunt.html", "contact.html",
]) {
    const html = readFileSync(join(root, htmlName), "utf8");
    assert(html.includes("assets/css/style.css"), `${htmlName} trebuie să folosească bundle-ul principal`);
    assert(!html.includes("assets/css/responsive/responsive-core.css"), `${htmlName} nu trebuie să dubleze responsive-core`);
    assert(!html.includes("assets/css/base/uniform.css"), `${htmlName} nu trebuie să dubleze uniform`);
}

for (const path of manifest) {
    assert(existsSync(join(root, "assets/css", path)), `Lipsește modulul CSS ${path}`);
}

if (failures.length) {
    console.error(failures.map((item) => `FAIL: ${item}`).join("\n"));
    process.exit(1);
}
console.log("Etapa 4: toate verificările specifice au trecut.");
