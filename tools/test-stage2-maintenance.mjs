import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const cssSource = await readFile('assets/css/pages/10-masini.css', 'utf8');
const cssBundle = await readFile('assets/css/style.css', 'utf8');
const auth = await readFile('assets/js/core/auth-state.js', 'utf8');
const masini = await readFile('masini.html', 'utf8');

assert.doesNotMatch(cssSource.match(/\.listing-page\{[\s\S]*?\}/)?.[0] || '', /min-height\s*:/);
assert.doesNotMatch(cssSource.match(/\.listing-page\{[\s\S]*?\}/)?.[0] || '', /padding-bottom\s*:\s*90px/);
assert.doesNotMatch(cssBundle.match(/\.listing-page\{[\s\S]*?\}/)?.[0] || '', /padding-bottom\s*:\s*90px/);
assert.match(auth, /const photoRecord = photoRecords\[profile\.email\] \|\| null;/);
assert.match(auth, /photoRecord\?\.cropped !== true && settings/);
assert.doesNotMatch(auth, /const settings = photoRecords\[profile\.email\]\?\.settings/);
assert.match(masini, /assets\/css\/style\.css\?v=[a-f0-9]{12}/);
assert.match(masini, /assets\/js\/core\/auth-state\.js\?v=[a-f0-9]{12}/);
console.log('Etapa 2 maintenance tests: OK');
