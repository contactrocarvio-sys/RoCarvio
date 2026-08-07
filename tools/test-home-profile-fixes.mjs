import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const index = read('index.html');
const bridge = read('assets/js/firebase/bridge.js');
const account = read('assets/js/pages/account.js');
const cont = read('cont.html');
const accountCss = read('assets/css/pages/14-cont.css');
const brandingCss = read('assets/css/components/dealer-branding.css');

assert(!index.includes('.home-page.home-loading .dealer-public-section{visibility:hidden'), 'Dealer plans are still coupled to listings loading.');
assert(bridge.includes('listingCards indisponibil; folosim listings'), 'Missing listingCards error fallback.');
assert(bridge.includes('finishPublicListings(await loadLegacyPublicListings())'), 'Legacy listings fallback is not wired.');
assert(account.includes('lockPageForModal("profile-editor")'), 'Profile editor does not use canonical page lock.');
assert(account.includes('unlockPageForModal("profile-editor")'), 'Profile editor does not restore page scroll.');
assert(account.includes('event.key === "Escape" && !profileEditor.hidden'), 'Profile editor Escape close is missing.');
assert(accountCss.includes('height:min(760px,calc(var(--app-height-safe) - 40px))'), 'Profile editor has no definite grid height.');
assert(accountCss.includes('.profile-editor-close{position:absolute;right:15px;top:14px;z-index:4;pointer-events:auto;'), 'Profile close button is not above the scroll area.');
assert(/<div class="dealer-branding-editor-scroll">[\s\S]*?<\/div>\s*<div class="dealer-branding-editor-actions">/.test(cont), 'Dealer editor actions are not outside the scroll region.');
assert(brandingCss.includes('grid-template-rows: minmax(0,1fr) auto;'), 'Dealer editor has no fixed action row.');
assert(!brandingCss.includes('position:sticky;'), 'Old sticky action patch still exists.');

const classList = () => {
  const values = new Set();
  return { add: (...items) => items.forEach((item) => values.add(item)), remove: (...items) => items.forEach((item) => values.delete(item)), contains: (item) => values.has(item) };
};
const style = {
  position: '', top: '', left: '', right: '', width: '',
};
style.removeProperty = (name) => { style[name] = ''; };
globalThis.document = { documentElement: { classList: classList() }, body: { classList: classList(), style } };
let restoredY = null;
globalThis.window = { scrollY: 412, pageYOffset: 412, scrollTo: (_x, y) => { restoredY = y; } };
const lockModule = await import(`${pathToFileURL(path.join(root, 'assets/js/core/modal-scroll-lock.js')).href}?test=${Date.now()}`);
lockModule.lockPageForModal('profile-editor');
assert.equal(style.position, 'fixed');
assert.equal(style.top, '-412px');
assert(document.documentElement.classList.contains('modal-page-locked'));
lockModule.unlockPageForModal('profile-editor');
assert.equal(style.position, '');
assert.equal(restoredY, 412);
assert(!document.documentElement.classList.contains('modal-page-locked'));

console.log('Home/Firestore fallback și editor foto: toate verificările au trecut.');
