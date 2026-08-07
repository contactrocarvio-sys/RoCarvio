import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const masiniCss = await readFile("assets/css/pages/10-masini.css", "utf8");
const cssBundle = await readFile("assets/css/style.css", "utf8");
const contHtml = await readFile("cont.html", "utf8");
const leads = await readFile("assets/js/services/dealer-leads.js", "utf8");
const masiniHtml = await readFile("masini.html", "utf8");

const listingBlock = masiniCss.match(/\.listing-page\{[\s\S]*?\}/)?.[0] || "";
const bundledListingBlock = cssBundle.match(/\.listing-page\{[\s\S]*?\}/)?.[0] || "";
assert.ok(listingBlock, "Lipsește regula canonică .listing-page");
assert.doesNotMatch(listingBlock, /min-height\s*:/, "Main-ul Mașini nu trebuie să lase spațiu după footer");
assert.doesNotMatch(bundledListingBlock, /min-height\s*:/, "Bundle-ul păstrează un min-height vechi pe pagina Mașini");
assert.match(masiniHtml, /<footer>[\s\S]*?<\/footer>\s*<\/main>/, "Footerul Mașini trebuie să rămână ultima secțiune din main");

assert.match(contHtml, /id="openAccountSettings"[^>]*>Setările contului<\/button>/);
assert.doesNotMatch(contHtml, /id="openAccountSettings"[^>]*>[\s\S]*?⚙/);

assert.match(leads, /const validateFollowUpInput = \(input\) =>/);
assert.match(leads, /Data următorului contact nu poate fi în trecut\./);
assert.match(leads, /const followUpValidation = validateFollowUpInput\(form\.elements\.leadFollowUp\)/);
assert.match(leads, /const followUpValidation = validateFollowUpInput\(followUpInput\)/);
assert.equal((leads.match(/normalizeFollowUpDate\(rawFollowUp\)/g) || []).length, 0, "Fluxul vechi de validare nu trebuie păstrat în paralel");

const helperStart = leads.indexOf("  const normalizeFollowUpDate =");
const helperEnd = leads.indexOf("  const maskRomanianDate =", helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, "Helper-ele de dată nu au putut fi extrase pentru test");
const helperSource = leads.slice(helperStart, helperEnd);
const { validateFollowUpInput } = Function(`${helperSource}; return { validateFollowUpInput };`)();
const oldDate = validateFollowUpInput({ value:"01.01.2016" });
assert.equal(oldDate.valid, false);
assert.equal(oldDate.message, "Data următorului contact nu poate fi în trecut.");
const invalidDate = validateFollowUpInput({ value:"31.02.2030" });
assert.equal(invalidDate.valid, false);
const futureYear = new Date().getFullYear() + 2;
const futureDate = validateFollowUpInput({ value:`01.01.${futureYear}` });
assert.deepEqual(futureDate, { valid:true, value:`${futureYear}-01-01` });

console.log("Etapa 3 mentenanță: toate verificările au trecut.");
