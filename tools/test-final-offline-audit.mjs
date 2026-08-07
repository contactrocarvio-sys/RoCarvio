import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const failures=[]; const ok=(v,m)=>{if(!v)failures.push(m)};
const htmls=readdirSync(root).filter(x=>x.endsWith('.html'));
for(const h of htmls){const s=readFileSync(join(root,h),'utf8');for(const field of s.matchAll(/<(input|select|textarea)\b[^>]*>/gi)){ok(/\bid\s*=/i.test(field[0])&&/\bname\s*=/i.test(field[0]),`${h}: camp de formular fara id sau name`)}}
for(const h of htmls){const s=readFileSync(join(root,h),'utf8');ok(/<meta[^>]+name=["']viewport["']/i.test(s),`${h}: viewport lipsă`);const ids=[...s.matchAll(/\bid=["']([^"']+)["']/g)].map(x=>x[1]);ok(ids.length===new Set(ids).size,`${h}: ID duplicat`);for(const m of s.matchAll(/(?:src|href)=["']([^"'#?]+)[^"']*["']/g)){if(m[1].startsWith('assets/'))ok(existsSync(join(root,m[1])),`${h}: resursă lipsă ${m[1]}`)}}
const js=[]; const walk=d=>{for(const e of readdirSync(d,{withFileTypes:true})){const p=join(d,e.name);e.isDirectory()?walk(p):['.js','.mjs'].includes(extname(e.name))&&js.push(p)}};walk(join(root,'assets/js'));for(const p of js){const s=readFileSync(p,'utf8');for(const m of s.matchAll(/(?:from\s+|import\s*\()["'](\.[^"']+)["']/g)){let t=resolve(dirname(p),m[1].split('?')[0]);if(!extname(t)){if(existsSync(t+'.js'))t+='.js';else if(existsSync(t+'.mjs'))t+='.mjs'}ok(existsSync(t),`${p}: import lipsă ${m[1]}`)}}
const css=readFileSync(join(root,'assets/css/style.css'),'utf8');ok(!css.includes('.cards .card-content h3{min-height:60px}\n.cards .card-content > p'), 'Regula tipografică duplicată a rămas în poziția veche');
const rules=readFileSync(join(root,'firestore.rules'),'utf8');const dataSync=readFileSync(join(root,'assets/js/firebase/data-sync.js'),'utf8');const accountPage=readFileSync(join(root,'assets/js/pages/account.js'),'utf8');
const valuationCombobox=readFileSync(join(root,'assets/js/components/valuation-combobox.js'),'utf8');const mobileFilters=readFileSync(join(root,'assets/js/components/mobile-filter-controls.js'),'utf8');const safetyPage=readFileSync(join(root,'siguranta.html'),'utf8');
const cookieConsent=readFileSync(join(root,'assets/js/core/cookie-consent.js'),'utf8');const siteDialog=readFileSync(join(root,'assets/js/core/site-dialog.js'),'utf8');const dealerLeads=readFileSync(join(root,'assets/js/services/dealer-leads.js'),'utf8');
ok(mobileFilters.includes("select.setAttribute('aria-hidden', 'true')")&&mobileFilters.includes("selectLabel?.setAttribute('for', trigger.id)"), 'Selecturile mobile nu pastreaza o eticheta accesibila pe controlul activ');
ok(!dataSync.includes('window.location.reload('), 'Sincronizarea profilului declanseaza un refresh automat');
ok(accountPage.includes('const renderProfileSummary = () =>')&&accountPage.includes('event.detail?.resource === "profile"')&&accountPage.includes('renderProfileSummary();'), 'Actualizarea profilului nu reutilizeaza rendererul canonic al paginii de cont');
ok(cookieConsent.includes('name="cookieAnalytics"')&&cookieConsent.includes('name="cookieMarketing"'), 'Preferintele cookie generate nu au name');
ok(siteDialog.includes('id="siteDialogDetails" name="details"'), 'Modalul canonic nu identifica campul de detalii');
ok(dealerLeads.includes('name="leadStatus"')&&dealerLeads.includes('name="leadFollowUp"')&&dealerLeads.includes('name="leadNotes"'), 'Campurile dinamice ale clientilor dealer nu au identificatori stabili');
ok(rules.includes('function blockIdIncludesCurrentUser(blockId)')&&rules.includes('&& blockIdIncludesCurrentUser(blockId);'), 'Citirea stării de blocare pentru o pereche proprie poate fi refuzată când documentul nu există');
ok(dataSync.includes('const SYNCABLE_USER_STATE_KEYS')&&!dataSync.includes('dealerSubscription')&&!dataSync.includes('pendingDealerPlan'), 'Sincronizarea generală userData mai include câmpuri dealer privilegiate');
ok(valuationCombobox.includes('input.id = inputId')&&valuationCombobox.includes("input.name = `${select.name || select.id}Search`"), 'Câmpurile de căutare din evaluare nu au identificatori stabili');
ok(mobileFilters.includes('searchInput.id = searchInputId')&&mobileFilters.includes('input.id = inputId'), 'Câmpurile de filtrare generate nu au identificatori stabili');
ok(safetyPage.includes('id="safetyVinChecked"')&&safetyPage.includes('name="safetyChecklist"'), 'Checklistul de siguranță conține checkbox-uri fără identificatori');
if(failures.length){console.error(failures.join('\n'));process.exit(1)}console.log(`Audit final offline: ${htmls.length} pagini, ${js.length} module JS, resurse și importuri valide.`)
