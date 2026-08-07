import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import { collection, doc, getDoc, getDocs, serverTimestamp, updateDoc, writeBatch } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseAuth, firebaseDb } from "../firebase/config.js";
import { removeListing, updateListingStatus } from "../firebase/bridge.js";
import { confirmSiteAction } from "../core/site-dialog.js";
import { listingExpiry, listingTimestampMillis } from "../services/listing-lifecycle.js";

const state = { listings: [], users: [], requests: [] };
const promotionPlans = {
  7: { name: "Boost", price: 24 },
  15: { name: "Plus", price: 39 },
  30: { name: "Max", price: 59 }
};
let pendingPromotionListingId = null;
const authTimeout = window.setTimeout(() => {
  const loading = document.getElementById("adminLoading");
  if (loading && !loading.hidden) {
    loading.innerHTML = '<p>Verificarea durează prea mult. <button class="table-action" onclick="location.reload()">Reîncearcă</button></p>';
  }
}, 12000);
const $ = (id) => document.getElementById(id);
const clean = (value) => String(value ?? "").replace(/[&<>'"]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
const dateText = (value) => {
  const raw = new Date(listingTimestampMillis(value) ?? 0);
  return Number.isNaN(raw.getTime()) ? "—" : new Intl.DateTimeFormat("ro-RO", { day:"2-digit", month:"short", year:"numeric" }).format(raw);
};
const listingName = (item) => [item.brand || item.marca, item.model].filter(Boolean).join(" ") || item.title || "Anunț fără titlu";
const listingStatus = (item) => item.status || item.stare || "Activ";
const priceText = (item) => item.price || item.pret ? `${Number(item.price || item.pret).toLocaleString("ro-RO")} ${item.currency || "EUR"}` : "—";

const tableCell = (label, content, className = "") => `<td${className ? ` class="${className}"` : ""} data-label="${clean(label)}"><div class="admin-cell-value">${content}</div></td>`;
const showNotice = (message, error = false) => { const el=$("adminNotice"); el.textContent=message; el.className=`admin-notice${error?" error":""}`; el.hidden=false; setTimeout(()=>el.hidden=true,4500); };
const adminSidebar = document.querySelector(".admin-sidebar");
const adminSidebarBackdrop = $("adminSidebarBackdrop");
const setAdminMenuOpen = (open) => {
  adminSidebar.classList.toggle("open", open);
  adminSidebarBackdrop.hidden = !open;
  $("menuButton").setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("admin-menu-open", open);
};

function switchSection(id) {
  document.querySelectorAll(".admin-section").forEach((section)=>section.classList.toggle("active",section.id===id));
  document.querySelectorAll("[data-section]").forEach((button)=>button.classList.toggle("active",button.dataset.section===id));
  const labels={overview:"Privire de ansamblu",listings:"Anunțuri",users:"Utilizatori",requests:"Solicitări"};
  $("sectionTitle").textContent=labels[id]; setAdminMenuOpen(false);
}
document.querySelectorAll("[data-section]").forEach((button)=>button.addEventListener("click",()=>switchSection(button.dataset.section)));
document.querySelectorAll("[data-go]").forEach((button)=>button.addEventListener("click",()=>switchSection(button.dataset.go)));
$("menuButton").addEventListener("click",()=>setAdminMenuOpen(!adminSidebar.classList.contains("open")));
$("adminSidebarClose").addEventListener("click",()=>setAdminMenuOpen(false));
adminSidebarBackdrop.addEventListener("click",()=>setAdminMenuOpen(false));
document.addEventListener("keydown",(event)=>{ if(event.key==="Escape") setAdminMenuOpen(false); });

function promotionInfo(item) {
  const until = listingTimestampMillis(item?.promotedUntil) ?? 0;
  const active = until > Date.now();
  const msLeft = active ? until - Date.now() : 0;
  const daysLeft = active ? Math.max(1, Math.ceil(msLeft / 86400000)) : 0;
  return {
    active,
    until,
    daysLeft,
    plan: item?.promotionPlan || (item?.promotionPlanDays ? `${item.promotionPlanDays} zile` : "Promovare"),
    label: active
      ? `Promovat · ${daysLeft} ${daysLeft === 1 ? "zi rămasă" : "zile rămase"}`
      : "Nepromovat"
  };
}
function promotionCell(item) {
  const info = promotionInfo(item);
  if (!info.active) return '<span class="promo-badge off">Nepromovat</span>';
  return `<span class="promo-badge on">${clean(info.plan)}</span><small class="promo-left">${clean(info.label)}</small><small class="promo-left">până la ${dateText(item.promotedUntil)}</small>`;
}
function renderListings() {
  const term=$("listingSearch").value.trim().toLowerCase();
  const rows=state.listings.filter((x)=>`${listingName(x)} ${x.ownerName||""} ${x.ownerEmail||""}`.toLowerCase().includes(term));
  $("listingsTable").innerHTML=rows.length?rows.map((x)=>`<tr class="admin-record admin-listing-record${promotionInfo(x).active?' is-promoted':""}>${tableCell("Anunț", `<b>${clean(listingName(x))}</b><small>${clean(x.id)}</small>`, "admin-primary-cell")}${tableCell("Proprietar", `${clean(x.ownerName||"—")}<small>${clean(x.ownerEmail||"")}</small>`)}${tableCell("Preț", clean(priceText(x)))}${tableCell("Stare", `<span class="badge ${listingStatus(x)==="Activ"?"active":""}">${clean(listingStatus(x))}</span>`)}${tableCell("Promovare", promotionCell(x), "promo-cell")}${tableCell("Acțiuni", `<button class="table-action promote${promotionInfo(x).active?" active":""}" type="button" aria-expanded="false" data-listing-promote="${clean(x.id)}">${promotionInfo(x).active?"Gestionează promovarea":"Promovează"}</button><button class="table-action" data-listing-status="${clean(x.id)}">${listingStatus(x)==="Arhivat"?"Reactivează":"Arhivează"}</button><button class="table-action danger" data-listing-delete="${clean(x.id)}">Șterge</button>`, "admin-actions-cell")}</tr>`).join(""):`<tr><td class="empty" colspan="6">Nu există anunțuri pentru această căutare.</td></tr>`;
}
function renderUsers() {
  const term=$("userSearch").value.trim().toLowerCase();
  const rows=state.users.filter((x)=>`${x.firstName||""} ${x.lastName||""} ${x.email||""}`.toLowerCase().includes(term));
  $("usersTable").innerHTML=rows.length?rows.map((x)=>`<tr class="admin-record admin-user-record">${tableCell("Utilizator", `<b>${clean(`${x.firstName||""} ${x.lastName||""}`.trim()||"Utilizator")}</b><small>${clean(x.email||"")}</small>`, "admin-primary-cell")}${tableCell("Tip cont", clean(x.accountType||"normal"), "admin-account-type-cell")}${tableCell("Stare", `<span class="badge ${x.deactivated?"blocked":"active"}">${x.deactivated?"Dezactivat":"Activ"}</span>`)}${tableCell("Creat", dateText(x.createdAt))}${tableCell("Acțiuni", `<button class="table-action ${x.deactivated?"":"danger"}" data-user-toggle="${clean(x.id)}">${x.deactivated?"Reactivează":"Dezactivează"}</button>`, "admin-actions-cell")}</tr>`).join(""):`<tr><td class="empty" colspan="5">Nu există utilizatori pentru această căutare.</td></tr>`;
  $("usersTable").querySelectorAll("[data-user-toggle]").forEach((button) => {
    const item = state.users.find((user) => user.id === button.dataset.userToggle);
    const typeCell = button.closest("tr")?.cells[1];
    const typeCellValue = typeCell?.querySelector(".admin-cell-value");
    if (!item || !typeCell || !typeCellValue) return;
    const controls = document.createElement("div");
    controls.className = "dealer-admin-controls";
    const select = document.createElement("select");
    select.className = "user-plan-select";
    select.dataset.userPlan = item.id;
    select.setAttribute("aria-label", `Tip cont pentru ${item.email || "utilizator"}`);
    select.innerHTML = '<option value="normal">Cont simplu</option><option value="dealer">Dealer</option>';
    select.value = item.accountType === "dealer" ? "dealer" : "normal";
    controls.appendChild(select);
    if (item.accountType === "dealer") {
      const packageSelect = document.createElement("select");
      packageSelect.className = "user-plan-select dealer-package-select";
      packageSelect.dataset.dealerPackage = item.id;
      packageSelect.setAttribute("aria-label", `Pachet dealer pentru ${item.email || "utilizator"}`);
      packageSelect.innerHTML = '<option value="Start">RoCarvio Essential</option><option value="Pro">RoCarvio Performance</option><option value="Business">RoCarvio Signature</option>';
      packageSelect.value = ["Start","Pro","Business"].includes(item.dealerPlan) ? item.dealerPlan : "Start";
      controls.appendChild(packageSelect);
      const verificationSelect = document.createElement("select");
      verificationSelect.className = "user-plan-select dealer-verification-select";
      verificationSelect.dataset.dealerVerified = item.id;
      verificationSelect.setAttribute("aria-label", `Verificare dealer pentru ${item.email || "utilizator"}`);
      verificationSelect.innerHTML = '<option value="false">Fără bifă</option><option value="true">Cu bifă</option>';
      verificationSelect.value = item.dealerVerified ? "true" : "false";
      controls.appendChild(verificationSelect);
      const actionCell = button.closest("tr")?.cells[4];
      if (actionCell) {
        const verifiedButton = document.createElement("button");
        verifiedButton.type = "button";
        verifiedButton.className = `table-action dealer-verification-action${item.dealerVerified ? " verified" : ""}`;
        verifiedButton.dataset.dealerVerifiedAction = item.id;
        verifiedButton.textContent = item.dealerVerified ? "Elimină bifa" : "Adaugă bifa";
        actionCell.prepend(verifiedButton, document.createTextNode(" "));
      }
    }
    typeCellValue.replaceChildren(controls);
  });
}
function renderRequests() {
  const filter=$("requestFilter").value; const rows=state.requests.filter((x)=>filter==="all"||x.kind===filter);
  $("requestsList").innerHTML=rows.length?rows.map((x)=>`<article class="request-card ${x.adminRead?"read":""}"><div><span class="badge">${x.kind==="contact"?"Contact":"Feedback"}</span><small>${dateText(x.createdAt)}</small></div><div><b>${clean(x.name||x.ownerName||x.email||x.ownerEmail||"Vizitator")}</b><p>${clean(x.message||"Fără mesaj")}</p><small>${clean(x.email||x.ownerEmail||x.type||"")}</small></div><button class="table-action" data-request-read="${clean(x.kind)}:${clean(x.id)}">${x.adminRead?"Marchează necitit":"Marchează citit"}</button></article>`).join(""):`<p class="empty">Nu există solicitări.</p>`;
}
function renderOverview(){
  $("metricListings").textContent=state.listings.length; $("metricActive").textContent=`${state.listings.filter((x)=>listingStatus(x)==="Activ").length} active`;
  $("metricUsers").textContent=state.users.length; $("metricRequests").textContent=state.requests.filter((x)=>!x.adminRead).length;
  $("metricPromoted").textContent=state.listings.filter((x)=>promotionInfo(x).active).length;
  const recent=[...state.listings].sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,6);
  $("recentListings").innerHTML=recent.length?recent.map((x)=>`<tr class="admin-record admin-recent-record">${tableCell("Anunț", `<b>${clean(listingName(x))}</b>`, "admin-primary-cell")}${tableCell("Proprietar", clean(x.ownerName||x.ownerEmail||"—"))}${tableCell("Stare", `<span class="badge ${listingStatus(x)==="Activ"?"active":""}">${clean(listingStatus(x))}</span>`)}${tableCell("Publicat", dateText(x.createdAt))}</tr>`).join(""):`<tr><td colspan="4" class="empty">Nu există încă anunțuri.</td></tr>`;
}
async function loadData(){
  const [listings,users,contacts,feedback]=await Promise.all(["listings","users","contactRequests","siteFeedback"].map((name)=>getDocs(collection(firebaseDb,name))));
  state.listings=listings.docs.map((x)=>({id:x.id,...x.data()})); state.users=users.docs.map((x)=>({id:x.id,...x.data()}));
  state.requests=[...contacts.docs.map((x)=>({id:x.id,kind:"contact",...x.data()})),...feedback.docs.map((x)=>({id:x.id,kind:"feedback",...x.data()}))].sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0));
  renderOverview(); renderListings(); renderUsers(); renderRequests();
}
$("listingSearch").addEventListener("input",renderListings); $("userSearch").addEventListener("input",renderUsers); $("requestFilter").addEventListener("change",renderRequests);
const promotionModal = $("adminPromotionModal");
const closePromotionModal = () => {
  promotionModal.hidden = true;
  pendingPromotionListingId = null;
  document.body.classList.remove("admin-promotion-open");
};
const openPromotionModal = (listingId) => {
  const listing = state.listings.find((item) => item.id === listingId);
  if (!listing) return;
  const info = promotionInfo(listing);
  const form = $("adminPromotionForm");
  const select = form.querySelector('select[name="adminPromotionPlan"]');
  const submit = form.querySelector('button[type="submit"]');
  const stop = $("stopAdminPromotion");

  pendingPromotionListingId = listingId;
  $("adminPromotionTitle").textContent = info.active ? "Gestionează promovarea" : "Promovează anunțul";
  $("adminPromotionListingName").textContent = listingName(listing);
  $("adminPromotionStatus").textContent = info.active
    ? `Activ: ${info.plan} · ${info.daysLeft} ${info.daysLeft === 1 ? "zi rămasă" : "zile rămase"} (până la ${dateText(listing.promotedUntil)})`
    : "Anunțul nu este promovat momentan.";
  select.value = String([7, 15, 30].includes(Number(listing.promotionPlanDays)) ? Number(listing.promotionPlanDays) : 15);
  submit.textContent = info.active ? "Prelungește promovarea" : "Aplică promovarea";
  stop.hidden = !info.active;
  promotionModal.hidden = false;
  document.body.classList.add("admin-promotion-open");
  window.requestAnimationFrame(() => select.focus());
};
const applyAdminPromotion = async (listing, days, submit) => {
  const plan = promotionPlans[days];
  if (!listing || !plan) return;
  submit.disabled = true;
  try {
    const promotedUntil = Date.now() + days * 24 * 60 * 60 * 1000;
    await updateListingStatus(listing.id, {
      status: "Activ",
      promotedUntil: new Date(promotedUntil).toISOString(),
      expiresAt: new Date(Math.max(listingExpiry(listing), promotedUntil)).toISOString(),
      promotedAt: new Date().toISOString(),
      promotionPlan: plan.name,
      promotionPlanDays: days,
      promotionGrantedBy: firebaseAuth.currentUser?.uid || "admin",
      promotionDemo: false,
    }, { asAdmin: true });
    await loadData();
    showNotice(`Promovarea pentru ${listingName(listing)} a fost activată ${days} zile.`);
  } catch (error) {
    console.error(error);
    showNotice("Promovarea nu a putut fi aplicată.", true);
  } finally {
    submit.disabled = false;
  }
};
const stopAdminPromotion = async (listing, button) => {
  button.disabled = true;
  try {
    await updateListingStatus(listing.id, {
      promotedUntil: null,
      promotedAt: null,
      promotionDemo: false,
      promotionPlan: null,
      promotionPlanDays: null,
      promotionGrantedBy: null
    }, { asAdmin: true });
    await loadData();
    showNotice(`Promovarea pentru ${listingName(listing)} a fost oprită.`);
  } catch (error) {
    console.error(error);
    showNotice("Promovarea nu a putut fi oprită.", true);
  } finally {
    button.disabled = false;
  }
};
$("closeAdminPromotion").addEventListener("click", closePromotionModal);
$("cancelAdminPromotion").addEventListener("click", closePromotionModal);
$("stopAdminPromotion").addEventListener("click", async () => {
  const listing = state.listings.find((item) => item.id === pendingPromotionListingId);
  if (!listing) return;
  const button = $("stopAdminPromotion");
  await stopAdminPromotion(listing, button);
  closePromotionModal();
});
promotionModal.addEventListener("click", (event) => { if (event.target === promotionModal) closePromotionModal(); });
$("adminPromotionForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const days = Number($("adminPromotionForm").querySelector('select[name="adminPromotionPlan"]')?.value);
  const plan = promotionPlans[days];
  const listing = state.listings.find((item) => item.id === pendingPromotionListingId);
  if (!listing || !plan) return;
  const submit = $("adminPromotionForm").querySelector('button[type="submit"]');
  await applyAdminPromotion(listing, days, submit);
  closePromotionModal();
});
$("listingsTable").addEventListener("click", (event) => {
  const button = event.target.closest("[data-listing-promote]");
  if (!button) return;
  event.preventDefault();
  openPromotionModal(button.dataset.listingPromote);
});
$("listingsTable").addEventListener("click",async(event)=>{const statusId=event.target.dataset.listingStatus,deleteId=event.target.dataset.listingDelete;try{if(statusId){const item=state.listings.find((x)=>x.id===statusId);await updateListingStatus(statusId,{status:listingStatus(item)==="Arhivat"?"Activ":"Arhivat"},{asAdmin:true});}if(deleteId&&await confirmSiteAction("Ștergi definitiv acest anunț?",{title:"Ștergi anunțul?",confirmLabel:"Șterge"}))await removeListing(deleteId);await loadData();showNotice("Anunțul a fost actualizat.");}catch(e){console.error(e);showNotice("Acțiunea nu a putut fi finalizată.",true);}});
$("usersTable").addEventListener("click",async(event)=>{const id=event.target.dataset.userToggle;if(!id)return;const item=state.users.find((x)=>x.id===id);try{await updateDoc(doc(firebaseDb,"users",id),{deactivated:!item.deactivated,deactivatedAt:!item.deactivated?serverTimestamp():null,updatedAt:serverTimestamp()});await loadData();showNotice("Starea utilizatorului a fost actualizată.");}catch(e){console.error(e);showNotice("Utilizatorul nu a putut fi actualizat.",true);}});
$("requestsList").addEventListener("click",async(event)=>{const key=event.target.dataset.requestRead;if(!key)return;const [kind,id]=key.split(":");const item=state.requests.find((x)=>x.id===id&&x.kind===kind);try{await updateDoc(doc(firebaseDb,kind==="contact"?"contactRequests":"siteFeedback",id),{adminRead:!item.adminRead,adminReadAt:serverTimestamp()});await loadData();}catch(e){console.error(e);showNotice("Solicitarea nu a putut fi actualizată.",true);}});
$("usersTable").addEventListener("change",async(event)=>{
  const id=event.target.dataset.userPlan || event.target.dataset.dealerPackage || event.target.dataset.dealerVerified;
  if(!id)return;
  const isTypeChange=Boolean(event.target.dataset.userPlan);
  const isPackageChange=Boolean(event.target.dataset.dealerPackage);
  const isVerifiedChange=Boolean(event.target.dataset.dealerVerified);
  const accountType=isTypeChange ? (event.target.value === "dealer" ? "dealer" : "normal") : null;
  const dealerPlan=isPackageChange ? event.target.value : null;
  const dealerVerified=isVerifiedChange ? event.target.value === "true" : null;
  event.target.disabled=true;
  try {
    const changes={updatedAt:serverTimestamp()};
    const batch=writeBatch(firebaseDb);
    const userRef=doc(firebaseDb,"users",id);
    const current=state.users.find((user)=>user.id===id);
    if(isTypeChange){
      changes.accountType=accountType;
      changes.adminChangedAccountTypeAt=serverTimestamp();
      if(accountType==="dealer"){
        changes.dealerPlan=["Start","Pro","Business"].includes(current?.dealerPlan)?current.dealerPlan:"Start";
      }else{
        changes.dealerPlan=null;
        changes.dealerPlanChangedAt=serverTimestamp();
        changes.dealerVerified=false;
        changes.dealerVerifiedAt=null;
      }
    }
    if(isPackageChange){changes.accountType="dealer";changes.dealerPlan=dealerPlan;changes.dealerPlanChangedAt=serverTimestamp();}
    if(isVerifiedChange){changes.dealerVerified=dealerVerified;changes.dealerVerifiedAt=dealerVerified?serverTimestamp():null;}
    batch.update(userRef,changes);
    const nextAccountType=changes.accountType ?? current?.accountType ?? "normal";
    const nextDealerPlan=nextAccountType==="dealer"
      ? (changes.dealerPlan ?? current?.dealerPlan ?? "Start")
      : null;
    const nextDealerVerified=nextAccountType==="dealer"
      ? (changes.dealerVerified ?? current?.dealerVerified ?? false)
      : false;
    batch.set(doc(firebaseDb,"publicProfiles",id),{
      accountType:nextAccountType,
      dealerPlan:nextDealerPlan,
      dealerVerified:nextDealerVerified,
      updatedAt:serverTimestamp()
    },{merge:true});
    if(isTypeChange||isPackageChange){
      const requestRef=doc(firebaseDb,"dealerRequests",id);
      const requestSnapshot=await getDoc(requestRef);
      if(requestSnapshot.exists()){
        batch.update(requestRef,{
          status:"approved",
          reviewedAt:serverTimestamp(),
          reviewedBy:firebaseAuth.currentUser.uid,
          updatedAt:serverTimestamp()
        });
      }
    }
    await batch.commit();
    if(firebaseAuth.currentUser?.uid===id){
      const updateLocal=(key)=>{
        try {
          const value=JSON.parse(localStorage.getItem(key)||"null");
          const updateProfile=(profile)=>{if(profile.uid!==id&&profile.email!==firebaseAuth.currentUser.email)return;if(isTypeChange){profile.accountType=accountType;if(accountType==="normal"){profile.dealerPlan=null;profile.dealerVerified=false;}}if(isPackageChange)profile.dealerPlan=dealerPlan;if(isVerifiedChange)profile.dealerVerified=dealerVerified;};
          if(Array.isArray(value)) value.forEach(updateProfile);
          else if(value) updateProfile(value);
          if(value)localStorage.setItem(key,JSON.stringify(value));
        } catch(error){console.error(error);}
      };
      updateLocal("rocarvioLocalProfiles"); updateLocal("rocarvioLocalProfile");
    }
    await loadData();
    if(isTypeChange)showNotice(accountType==="dealer"?"Contul este acum Dealer cu planul RoCarvio Essential.":"Contul este acum simplu.");
    if(isPackageChange){const names={Start:"RoCarvio Essential",Pro:"RoCarvio Performance",Business:"RoCarvio Signature"};showNotice(`Planul dealer este acum ${names[dealerPlan]}.`);}
    if(isVerifiedChange)showNotice(dealerVerified?"Bifa Dealer verificat a fost acordată.":"Bifa Dealer verificat a fost retrasă.");
  } catch(error) {
    console.error(error); await loadData(); showNotice("Tipul contului nu a putut fi schimbat.",true);
  }
});
$("usersTable").addEventListener("click",async(event)=>{
  const id=event.target.dataset.dealerVerifiedAction;
  if(!id)return;
  const item=state.users.find((user)=>user.id===id);
  if(!item||item.accountType!=="dealer")return;
  const dealerVerified=!item.dealerVerified;
  event.target.disabled=true;
  try {
    const batch=writeBatch(firebaseDb);
    batch.update(doc(firebaseDb,"users",id),{
      dealerVerified,
      dealerVerifiedAt:dealerVerified?serverTimestamp():null,
      updatedAt:serverTimestamp()
    });
    batch.set(doc(firebaseDb,"publicProfiles",id),{
      dealerVerified,
      updatedAt:serverTimestamp()
    },{merge:true});
    await batch.commit();
    if(firebaseAuth.currentUser?.uid===id){
      ["rocarvioLocalProfiles","rocarvioLocalProfile"].forEach((key)=>{
        try {
          const value=JSON.parse(localStorage.getItem(key)||"null");
          const update=(profile)=>{if(profile.uid===id||profile.email===firebaseAuth.currentUser.email)profile.dealerVerified=dealerVerified;};
          if(Array.isArray(value))value.forEach(update);else if(value)update(value);
          if(value)localStorage.setItem(key,JSON.stringify(value));
        } catch(error){console.error(error);}
      });
    }
    await loadData();
    showNotice(dealerVerified?"Bifa albastră a fost acordată.":"Bifa albastră a fost retrasă.");
  } catch(error) {
    console.error(error); await loadData(); showNotice("Bifa nu a putut fi modificată.",true);
  }
});
$("adminSignout").addEventListener("click",async()=>{await signOut(firebaseAuth);location.replace("login.html");});

onAuthStateChanged(firebaseAuth,async(user)=>{
  if(!user){location.replace(`login.html?next=${encodeURIComponent("admin.html")}`);return;}
  const token=await user.getIdTokenResult(); window.clearTimeout(authTimeout); if(token.claims.admin!==true){location.replace("cont.html?acces=refuzat");return;}
  $("adminLoading").hidden=true; $("adminApp").hidden=false;
  $("adminEmail").textContent=user.email||""; $("adminName").textContent=user.displayName||"Administrator"; $("adminInitials").textContent=(user.displayName||"Admin").split(/\s+/).map((x)=>x[0]).join("").slice(0,2).toUpperCase();
  try{await loadData();$("adminLoading").hidden=true;$("adminApp").hidden=false;}catch(e){console.error(e);$("adminLoading").innerHTML="<p>Panoul nu a putut încărca datele. Reîncearcă în câteva momente.</p>";}
});
