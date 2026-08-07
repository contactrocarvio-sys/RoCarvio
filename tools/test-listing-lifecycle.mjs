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
const rules = read('firestore.rules');
const listingOwnerRule = rules.slice(
  rules.indexOf('function isListingOwner()'),
  rules.indexOf('function isListingCardOwner()')
);
const lifecycleStart = bridge.indexOf('const updateListingStatus = async');
const lifecycleEnd = bridge.indexOf('const getListing = async', lifecycleStart);
const lifecycle = bridge.slice(lifecycleStart, lifecycleEnd);

const checks = [
  [
    bridge.includes('existingListing?.ownerUid && existingListing.ownerUid !== user.uid')
      && lifecycle.includes('const ownsByUid = Boolean(current.ownerUid) && current.ownerUid === user.uid;'),
    'listing writes require canonical UID ownership'
  ],
  [
    lifecycle.includes('const batch = writeBatch(firebaseDb);')
      && lifecycle.indexOf('batch.update(listingReference, allowed);') < lifecycle.indexOf('batch.set(detailsReference')
      && lifecycle.indexOf('batch.set(contactsReference') < lifecycle.indexOf('await batch.commit();'),
    'lifecycle updates commit canonical and derived documents atomically'
  ],
  [
    bridge.includes('batch.set(cardReference, await listingCardPayload(remoteListing, photos));')
      && bridge.includes('batch.set(detailsReference, listingDetailsPayload(remoteListing, photos));')
      && bridge.includes('batch.set(contactsReference, listingContactsPayload(remoteListing));'),
    'publishing derives public projections from the canonical listing'
  ],
  [
    bridge.includes('const cardMainPhoto = await createListingThumbnail(photos[0]);')
      && rules.includes("card.get('title', '') == request.resource.data.get('title', '')")
      && rules.includes("card.get('mainPhoto', '') == request.resource.data.get('cardMainPhoto', '')")
      && rules.includes('listingProjectionsWereDeletedAfter(listingId)'),
    'listingCards remains a fully verified derived index'
  ],
  [
    rules.includes('match /listingDetails/{listingId}')
      && rules.includes('match /listingContacts/{listingId}')
      && rules.includes('function listingHasPublicMirrors(listingId)')
      && !listingOwnerRule.includes('ownerEmail'),
    'rules protect private canonical listings and reject email-only ownership'
  ],
  [
    !bootstrap.includes('where("ownerEmail", "==", user.email)')
      && !bridge.includes('current.ownerUid && current.ownerUid !== user.uid'),
    'legacy ownerEmail-only recovery paths are absent'
  ],
  [
    rules.includes('function listingPromotionFieldsAreUnchanged()')
      && rules.includes("match /promotionRequests/{requestId}")
      && account.includes('requestPromotion'),
    'promotion writes are separated from owner listing edits'
  ],
  [
    account.includes('isListingDueForArchive(listing)')
      && bridge.includes('isPublicListing(listing)')
      && admin.includes('updateListingStatus')
      && !admin.includes('updateDoc(doc(firebaseDb, "listings"'),
    'lifecycle transitions use the canonical service'
  ]
];

const failures = checks.filter(([ok]) => !ok);
if (failures.length) {
  failures.forEach(([, label]) => console.error(`FAIL: ${label}`));
  process.exit(1);
}
checks.forEach(([, label]) => console.log(`PASS: ${label}`));

const lifecycleService = await import(pathToFileURL(
  path.join(root, 'assets/js/services/listing-lifecycle.js')
).href);
const now = Date.UTC(2026, 7, 7, 12, 0, 0);
const expiresAt = now + lifecycleService.LISTING_LIFETIME_MS;
const published = {
  id: 'listing-test',
  ownerUid: 'owner-test',
  status: 'Activ',
  createdAt: new Date(now).toISOString(),
  expiresAt: {
    seconds: Math.floor(expiresAt / 1000),
    nanoseconds: (expiresAt % 1000) * 1000000,
    type: 'firestore/timestamp/1.0'
  }
};
assert.equal(lifecycleService.listingExpiry(published), expiresAt, 'Firestore timestamp was not normalized.');
assert.equal(lifecycleService.isPublicListing(published, now), true, 'Active listing should be public.');
assert.equal(lifecycleService.listingState(published, expiresAt + 1), 'Arhivat', 'Expired listing should archive.');
assert.equal(
  lifecycleService.listingState({ ...published, status: 'Vândut', soldAt: new Date(now).toISOString() }, now),
  'Vândut',
  'Sold status must take priority.'
);
assert.equal(
  lifecycleService.listingState({
    ...published,
    createdAt: new Date(expiresAt + 1).toISOString(),
    expiresAt: new Date(expiresAt + lifecycleService.LISTING_LIFETIME_MS).toISOString(),
    soldAt: null,
    archivedAt: null
  }, expiresAt + 1),
  'Activ',
  'Repost should start a new lifetime.'
);
console.log('PASS: publication, archive, sold, repost, timestamp, and strict UID ownership.');
