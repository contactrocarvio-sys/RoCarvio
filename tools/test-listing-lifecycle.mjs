import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const bridge = read('assets/js/firebase/bridge.js');
const account = read('assets/js/pages/account.js');
const bootstrap = read('assets/js/firebase/bootstrap.js');
const admin = read('assets/js/pages/admin.js');
const lifecycleStart = bridge.indexOf('const updateListingStatus = async');
const lifecycleEnd = bridge.indexOf('const getListing = async', lifecycleStart);
const lifecycle = bridge.slice(lifecycleStart, lifecycleEnd);
const rules = read('firestore.rules');
const html = read('cont.html');
const css = read('assets/css/style.css');

const checks = [
  [bridge.includes('ownerUid: user.uid') && bridge.includes('const ownerEmail = current.ownerEmail'), 'status update migrates canonical ownership'],
  [lifecycle.includes('const batch = writeBatch(firebaseDb);') && lifecycle.indexOf('batch.update(listingReference, allowed);') < lifecycle.indexOf('await batch.commit();'), 'canonical listing and listingCards are committed atomically'],
  [bridge.includes('batch.set(cardReference, await listingCardPayload(remoteListing, photos), { merge: true });') && !bridge.includes('listingCardSynced'), 'publishing does not leave an optional stale listingCards index'],
  [rules.includes('function isListingOwner()') && rules.includes("resource.data.get('ownerEmail', '') == request.auth.token.email"), 'rules allow the ownerEmail migration path for legacy documents'],
  [rules.includes("data.get('status', '') in ['Activ', 'Rezervat', 'Arhivat', 'V\\u00e2ndut']"), 'rules validate lifecycle statuses'],
  [account.includes('isListingDueForArchive(listing)') && bridge.includes('isPublicListing(listing)'), 'expired listings are hidden publicly and persisted by owner sync'],
  [account.includes('persistExpiredOwnedListings') && account.includes('exitReason: "expired"'), 'expired owner listings are persisted opportunistically'],
  [html.includes('id="listingSurveyFeedback"') && css.includes('.listing-survey-feedback'), 'existing listing modal contains branded error feedback'],
  [!account.includes('window.alert(') && !account.includes('window.confirm('), 'native listing lifecycle alerts were removed'],
];

const failed = checks.filter(([ok]) => !ok);
if (failed.length) {
  failed.forEach(([, label]) => console.error(`FAIL: ${label}`));
  process.exit(1);
}
checks.forEach(([, label]) => console.log(`PASS: ${label}`));

const lifecycleService = await import(pathToFileURL(
  path.join(root, 'assets/js/services/listing-lifecycle.js')
).href);
const now = Date.UTC(2026, 7, 7, 12, 0, 0);
const expiresAt = now + lifecycleService.LISTING_LIFETIME_MS;
const timestampExpiry = {
  seconds: Math.floor(expiresAt / 1000),
  nanoseconds: (expiresAt % 1000) * 1000000,
  type: 'firestore/timestamp/1.0'
};
const published = {
  id: 'listing-test',
  ownerEmail: 'owner@example.test',
  status: 'Activ',
  createdAt: new Date(now).toISOString(),
  expiresAt: timestampExpiry
};
assert.equal(lifecycleService.listingExpiry(published), expiresAt, 'Timestamp-ul Firestore nu este normalizat.');
assert.equal(lifecycleService.isPublicListing(published, now), true, 'Anunțul publicat nu este public.');
assert.equal(lifecycleService.listingState(published, expiresAt + 1), 'Arhivat', 'Anunțul expirat nu se arhivează la citire.');
assert.equal(
  lifecycleService.listingState({ ...published, status: 'Vândut', soldAt: new Date(now).toISOString() }, now),
  'Vândut',
  'Statusul vândut nu are prioritate.'
);
assert.equal(
  lifecycleService.listingState({
    ...published,
    status: 'Activ',
    createdAt: new Date(expiresAt + 1).toISOString(),
    expiresAt: new Date(expiresAt + lifecycleService.LISTING_LIFETIME_MS).toISOString(),
    soldAt: null,
    archivedAt: null
  }, expiresAt + 1),
  'Activ',
  'Repostarea nu pornește o perioadă nouă de 30 de zile.'
);
assert(bootstrap.includes('where("ownerEmail", "==", user.email)'), 'Documentul legacy ownerEmail nu este încărcat.');
assert(!bridge.includes('Storage.prototype.setItem ='), 'Cache-ul local mai poate rescrie Firestore.');
assert(admin.includes('updateListingStatus') && !admin.includes('updateDoc(doc(firebaseDb, "listings"'), 'Administratorul ocolește fluxul canonic de status.');
assert(bridge.includes('let observedAuthUid = null') && bridge.includes('onAuthStateChanged(firebaseAuth, () =>'), 'Observerul listărilor nu se reinițializează după restaurarea autentificării.');
assert(!bridge.includes('current.ownerUid && current.ownerUid !== user.uid'), 'Un ownerUid vechi blochează migrarea autorizată prin ownerEmail.');
console.log('PASS: publicare → arhivare → vândut → repostare, timestamp Firestore și ownerEmail legacy.');
