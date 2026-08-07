import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('cont.html');
const account = read('assets/js/pages/account.js');
const css = read('assets/css/pages/14-cont.css');
const lifecycle = await import(pathToFileURL(
  path.join(root, 'assets/js/services/listing-lifecycle.js')
).href);

assert(html.includes('data-listings-view="active"'), 'Lipsește tabul anunțurilor active.');
assert(html.includes('data-listings-view="archived"'), 'Lipsește tabul anunțurilor arhivate.');
assert.equal((html.match(/id="accountListings"/g) || []).length, 1, 'Grila anunțurilor a fost duplicată.');
assert(account.includes('const archivedListings = ownListings.filter'), 'Lista arhivată nu este derivată din sursa canonică.');
assert(account.includes('const listings = listingsView === "archived"'), 'Randarea nu folosește filtrul comun.');
assert(account.includes('firebaseApi.updateListingStatus(target.id'), 'Reactivarea nu folosește serviciul Firestore existent.');
assert(account.includes('listingsView = "active";\n                    renderListings();'), 'Cardul reactivat nu revine în lista activă.');
assert(account.includes('listingState(listing)'), 'Statusurile arhivate nu folosesc sursa canonică.');
assert(!account.includes('renderArchivedListings'), 'A fost introdusă o randare paralelă pentru arhivate.');
assert(css.includes('.account-listings-tabs'), 'Lipsesc stilurile modulului existent Cont.');
assert.equal(lifecycle.listingState({ status: 'Arhivat', createdAt: new Date().toISOString() }), 'Arhivat');
assert.equal(lifecycle.listingState({ status: 'archived', createdAt: new Date().toISOString() }), 'Arhivat');
assert.equal(lifecycle.listingState({ status: 'arhivat', createdAt: new Date().toISOString() }), 'Arhivat');
assert.equal(lifecycle.listingState({ status: 'Șters', createdAt: new Date().toISOString() }), 'Șters');
assert.equal(lifecycle.listingState({ status: 'Rezervat', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86400000).toISOString() }), 'Rezervat');
console.log('Cont — active/arhivate: toate verificările au trecut.');
