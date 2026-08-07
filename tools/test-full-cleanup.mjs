import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { passwordStrengthScore } from '../assets/js/services/account-validation.js';
import { DEALER_PLAN_LIMITS, DEALER_PLAN_NAMES, isValidCompanyCui, normalizeCompanyCui } from '../assets/js/services/dealer-plans.js';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const assert = (condition, message) => { if (!condition) failures.push(message); };

assert(passwordStrengthScore('abc') === 0, 'Parola slabă trebuie evaluată cu 0');
assert(passwordStrengthScore('Abcdef1!') === 4, 'Parola completă trebuie evaluată cu 4');
assert(normalizeCompanyCui(' ro-12.34 ') === 'RO1234', 'CUI trebuie normalizat canonic');
assert(isValidCompanyCui('RO123456') && !isValidCompanyCui('RO1A'), 'Validarea CUI trebuie să fie strictă');
assert(DEALER_PLAN_LIMITS.Start.launchPrice === 149, 'Configurația planului Start trebuie păstrată');
assert(DEALER_PLAN_NAMES.Business === 'RoCarvio Signature', 'Numele planului Business trebuie păstrat');

const htmlFiles = require('node:fs').readdirSync(root).filter((name) => name.endsWith('.html'));
for (const htmlName of htmlFiles) {
  const html = readFileSync(join(root, htmlName), 'utf8');
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]);
  assert(new Set(ids).size === ids.length, `${htmlName}: ID-uri duplicate`);
  for (const match of html.matchAll(/(?:src|href)=["']([^"'#?]+)(?:[?#][^"']*)?["']/g)) {
    const target = match[1];
    if (!target.startsWith('assets/')) continue;
    assert(existsSync(join(root, target)), `${htmlName}: resursă lipsă ${target}`);
  }
}

const jsFiles = [];
const walk = (dir) => {
  for (const entry of require('node:fs').readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (['.js', '.mjs'].includes(extname(entry.name))) jsFiles.push(path);
  }
};
walk(join(root, 'assets', 'js'));
for (const path of jsFiles) {
  const source = readFileSync(path, 'utf8');
  for (const match of source.matchAll(/(?:from\s+|import\s*\()["'](\.[^"']+)["']/g)) {
    const raw = match[1].split('?')[0];
    let target = resolve(dirname(path), raw);
    if (!extname(target)) {
      if (existsSync(`${target}.js`)) target = `${target}.js`;
      else if (existsSync(`${target}.mjs`)) target = `${target}.mjs`;
    }
    assert(existsSync(target), `${path.replace(root, '')}: import lipsă ${raw}`);
  }
}

const account = readFileSync(join(root, 'assets/js/pages/account.js'), 'utf8');
const auth = readFileSync(join(root, 'assets/js/firebase/auth.js'), 'utf8');
const seller = readFileSync(join(root, 'assets/js/pages/profil-vanzator.js'), 'utf8');
assert(!account.includes('const dealerPlanLimits = {'), 'account.js nu trebuie să redefinească planurile dealer');
assert(!account.includes('const passwordScore ='), 'account.js nu trebuie să redefinească validarea parolei');
assert(!auth.includes('const normalizeCompanyCui ='), 'firebase/auth.js nu trebuie să redefinească validarea CUI');
assert(!seller.includes('const dealerPlanNames ='), 'profil-vanzator.js nu trebuie să redefinească numele planurilor');

const cssDir = join(root, 'assets', 'css');
for (const rel of JSON.parse(readFileSync(join(cssDir, 'bundle.manifest.json'), 'utf8'))) {
  const path = join(cssDir, rel);
  assert(existsSync(path), `Modul CSS lipsă: ${rel}`);
  const css = readFileSync(path, 'utf8');
  let depth = 0;
  let quote = '';
  let comment = false;
  for (let index = 0; index < css.length; index += 1) {
    const char = css[index];
    const next = css[index + 1];
    if (comment) {
      if (char === '*' && next === '/') { comment = false; index += 1; }
      continue;
    }
    if (!quote && char === '/' && next === '*') { comment = true; index += 1; continue; }
    if (quote) {
      if (char === '\\') { index += 1; continue; }
      if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '{') depth += 1;
    if (char === '}') depth -= 1;
    if (depth < 0) break;
  }
  assert(depth === 0 && !quote && !comment, `CSS invalid structural: ${rel}`);
}

const rules = readFileSync(join(root, 'firestore.rules'), 'utf8');
assert(rules.includes('match /listingCards/{listingId}'), 'Regulile listingCards trebuie păstrate');

const dataSync = readFileSync(join(root, 'assets/js/firebase/data-sync.js'), 'utf8');
const bootstrap = readFileSync(join(root, 'assets/js/firebase/bootstrap.js'), 'utf8');
const messagesPage = readFileSync(join(root, 'assets/js/pages/mesaje.js'), 'utf8');
const listingPage = readFileSync(join(root, 'assets/js/pages/anunt-local.js'), 'utf8');
const sellerPage = readFileSync(join(root, 'assets/js/pages/profil-vanzator.js'), 'utf8');
assert(rules.includes('function isMessageParticipant(data)') && rules.includes("request.auth.uid in data.get('participantUids', [])"), 'Messages must be authorized with participant UIDs');
assert(rules.includes('messageHasOnlyCanonicalFields') && rules.includes("hasOnly(['firebaseUpdatedAt'])"), 'Messages must have a strict schema and immutable content');
assert(rules.includes('blockIdIncludesCurrentUser(blockId)') && rules.includes("'blockerUid', 'blockedUid', 'active', 'createdAt', 'updatedAt'"), 'Blocks must be private and minimal');
assert(dataSync.includes('where("participantUids", "array-contains", currentUser.uid)') && dataSync.includes('const messagePayload = (message) =>'), 'Message sync must use UID queries and canonical payloads');
assert(bootstrap.includes('collection(firebaseDb, "messages"), where("participantUids", "array-contains", user.uid)'), 'Bootstrap must use the same UID message query as the rules');
assert(messagesPage.includes('participantUids: [currentUid, otherUid]') && !messagesPage.includes('blockerEmail:'), 'Messages page must not write contact data into blocks');
assert(listingPage.includes('participantUids: [currentUid, sellerUid]') && listingPage.includes('Starea de blocare nu a putut fi verificată.'), 'Listing contact must stop when the block state cannot be checked');
assert(rules.includes('match /reviewCards/{reviewId}') && rules.includes('reviewHasOnlyCanonicalFields') && !rules.includes('match /reviews/{reviewId} {\n      allow read: if true;'), 'Reviews must separate private source data from public cards');
assert(dataSync.includes('collection(firebaseDb, "reviewCards")') && dataSync.includes('where("sellerUid", "==", sellerUid)'), 'Public reviews must load only minimal cards by seller UID');
assert(listingPage.includes('sellerUid,') && sellerPage.includes('review.sellerUid === sellerUid'), 'Review producers and renderers must use seller UIDs');

if (failures.length) {
  console.error(failures.map((item) => `FAIL: ${item}`).join('\n'));
  process.exit(1);
}
console.log(`Curățare completă: ${htmlFiles.length} HTML, ${jsFiles.length} module JS și configurațiile canonice au trecut auditul.`);
