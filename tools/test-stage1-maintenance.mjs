import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const feed = read('assets/js/services/local-listings-feed.js');
assert(!feed.includes('finishHomeInitialLoad();\n            dispatchListingsRendered();\n            return;'), 'Feedul emite încă render la semnătură identică.');
assert(feed.includes('renderListings();\n    initialFallbackTimer'), 'Cache-ul feedului nu este randat o singură dată la inițializare.');

const bridge = read('assets/js/firebase/bridge.js');
assert(bridge.includes('const updateListingStatus = async'), 'Lipsește serviciul canonic pentru status.');
assert(bridge.includes('await batch.commit()'), 'Statusul nu se actualizează atomic în Firestore.');
assert(bridge.includes('rocarviolistingremoved'), 'Ștergerea nu notifică serviciile dependente.');
assert(!bridge.includes('syncLocalListingChanges'), 'A rămas sincronizarea defectă localStorage → Firestore.');

const account = read('assets/js/pages/account.js');
assert(account.includes('firebaseApi.updateListingStatus(target.id, statusChanges)'), 'Arhivarea folosește încă fluxul complet saveListing.');
assert(!account.includes('Modificarea a fost salvată pe telefon, dar nu s-a putut sincroniza'), 'A rămas mesajul local-first defect.');
assert(account.includes('account-notification-dismiss'), 'Lipsește ștergerea individuală a notificării.');

const bootstrap = read('assets/js/firebase/bootstrap.js');
assert(bootstrap.includes('collection(firebaseDb, "listings")') && bootstrap.includes('where("ownerUid", "==", user.uid)'), 'Contul nu încarcă documentele complete proprii.');
assert(bootstrap.includes('rocarvioNotificationDismissals'), 'Dismissal-urile nu sunt restaurate din userData.');

const recent = read('assets/js/services/recently-viewed.js');
const favorites = read('assets/js/services/favorites.js');
const alerts = read('assets/js/services/alerts.js');
assert(recent.includes('rocarviolistingremoved'), 'Istoricul recent nu ascultă ștergerea canonică.');
assert(favorites.includes('rocarviolistingremoved'), 'Favoritele nu ascultă ștergerea canonică.');
assert(alerts.includes('liveListingsReady') && alerts.includes('rocarviolistingremoved'), 'Alertele nu folosesc lista live drept sursă autoritară.');

// Test funcțional pentru dismiss notificare.
const storage = new Map();
const localStorage = {
  getItem: (key) => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => storage.set(key, String(value))
};
const listeners = new Map();
const windowObject = {
  addEventListener: (name, handler) => listeners.set(name, handler),
  dispatchEvent: () => true,
  CustomEvent: class { constructor(type, options={}) { this.type=type; this.detail=options.detail; } }
};
const context = vm.createContext({ window: windowObject, localStorage, CustomEvent: windowObject.CustomEvent, console, Date, Set, Map, JSON, String, Number, Array, Object, encodeURIComponent });
storage.set('rocarvioLocalSession', JSON.stringify({ email: 'dealer@test.ro' }));
storage.set('rocarvioLocalListings', JSON.stringify([{ id:'1', ownerEmail:'dealer@test.ro', title:'Test', status:'Activ', createdAt:'2026-08-06T00:00:00Z' }]));
vm.runInContext(read('assets/js/services/notifications.js'), context);
let items = windowObject.RoCarvioNotifications.getAll('dealer@test.ro');
assert.equal(items.length, 1, 'Notificarea de test nu a fost generată.');
assert(windowObject.RoCarvioNotifications.dismiss(items[0].id, 'dealer@test.ro'), 'Dismiss a eșuat.');
items = windowObject.RoCarvioNotifications.getAll('dealer@test.ro');
assert.equal(items.length, 0, 'Notificarea ștearsă reapare.');

const rules = read('firestore.rules');
assert(!rules.includes('cloud functions'), 'Etapa a introdus dependențe Cloud Functions.');
console.log('Etapa 1 mentenanță: toate verificările au trecut.');
