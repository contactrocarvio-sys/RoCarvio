import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import { doc, getDoc, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseAuth, firebaseDb } from "../firebase/config.js";
import { confirmSiteAction } from "../core/site-dialog.js";

const root = document.getElementById("dealerLeadPipeline");
if (root) {
  const stages = ["Nou", "Contactat", "Vizionare", "Vândut", "Pierdut"];
  let leads = [];
  let currentUser = null;
  let currentEmail = "";
  let enabled = false;
  let saving = false;
  let mobileExpanded = false;
  const mobileToggle = document.getElementById("toggleDealerLeadsMobile");
  const mobileBody = document.getElementById("dealerLeadsMobileBody");
  const mobileCount = document.getElementById("dealerLeadMobileCount");
  const mobileToggleLabel = document.getElementById("dealerLeadMobileToggleLabel");
  const mobileMedia = window.matchMedia("(max-width: 760px)");
  const applyMobileState = () => {
    const collapsed = mobileMedia.matches && !mobileExpanded;
    mobileBody.hidden = collapsed;
    mobileToggle.setAttribute("aria-expanded", String(!collapsed));
    mobileToggleLabel.textContent = collapsed ? "Deschide" : "Închide";
    root.classList.toggle("mobile-open", !collapsed);
  };
  mobileToggle.addEventListener("click", () => {
    mobileExpanded = !mobileExpanded;
    applyMobileState();
    if (mobileExpanded) root.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  mobileMedia.addEventListener?.("change", applyMobileState);
  applyMobileState();
  const normalize = (value) => String(value || "").trim().toLowerCase();
  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; } catch { return fallback; } };
  const esc = (value) => String(value || "").replace(/[&<>'"]/g, (character) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", '"':"&quot;" }[character]));
  const feedback = document.getElementById("dealerLeadFeedback");
  const showFeedback = (message, type = "") => {
    feedback.hidden = !message;
    feedback.textContent = message;
    feedback.className = `dealer-lead-feedback ${type}`.trim();
  };
  const save = async () => {
    if (!currentUser || saving) return;
    saving = true;
    try {
      await setDoc(doc(firebaseDb, "userData", currentUser.uid), { dealerLeads: leads, dealerLeadsUpdatedAt: serverTimestamp() }, { merge: true });
    } finally { saving = false; }
  };
  const contactLink = (contact) => {
    const value = String(contact || "").trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${encodeURIComponent(value)}`;
    const phone = value.replace(/[^\d+]/g, "");
    if (/^\+?\d{7,15}$/.test(phone)) return `tel:${phone}`;
    return "";
  };
  const normalizeFollowUpDate = (value) => {
    const text = String(value || "").trim();
    if (!text) return "";
    let day;
    let month;
    let year;
    let match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) [, year, month, day] = match;
    else {
      match = text.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
      if (!match) return null;
      [, day, month, year] = match;
    }
    const numericDay = Number(day);
    const numericMonth = Number(month);
    const numericYear = Number(year);
    const date = new Date(Date.UTC(numericYear, numericMonth - 1, numericDay));
    if (date.getUTCFullYear() !== numericYear || date.getUTCMonth() !== numericMonth - 1 || date.getUTCDate() !== numericDay) return null;
    return `${String(numericYear).padStart(4, "0")}-${String(numericMonth).padStart(2, "0")}-${String(numericDay).padStart(2, "0")}`;
  };
  const displayFollowUpDate = (value) => {
    const normalized = normalizeFollowUpDate(value);
    if (!normalized) return "";
    const [year, month, day] = normalized.split("-");
    return `${day}.${month}.${year}`;
  };
  const todayIsoDate = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };
  const isPastFollowUpDate = (normalizedDate) => Boolean(normalizedDate && normalizedDate < todayIsoDate());
  const validateFollowUpInput = (input) => {
    const rawValue = input.value.trim();
    const normalizedDate = normalizeFollowUpDate(rawValue);
    if (rawValue && !normalizedDate) {
      return { valid:false, message:"Data nu este validă. Folosește formatul ZZ.LL.AAAA, de exemplu 24.08.2026." };
    }
    if (isPastFollowUpDate(normalizedDate)) {
      return { valid:false, message:"Data următorului contact nu poate fi în trecut." };
    }
    return { valid:true, value:normalizedDate || "" };
  };
  const maskRomanianDate = (input) => {
    const digits = input.value.replace(/\D/g, "").slice(0, 8);
    input.value = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join(".");
  };
  const formatDate = (value) => {
    const normalized = normalizeFollowUpDate(value);
    if (!normalized) return "Niciun contact programat";
    const date = new Date(`${normalized}T12:00:00`);
    return `Contact programat: ${date.toLocaleDateString("ro-RO", { day:"numeric", month:"long", year:"numeric" })}`;
  };
  const render = () => {
    const search = normalize(document.getElementById("dealerLeadSearch").value);
    const visible = leads.filter((lead) => !search || [lead.name, lead.contact, lead.vehicle, lead.source, lead.notes].some((value) => normalize(value).includes(search)));
    document.getElementById("dealerLeadTotal").textContent = `${leads.length} ${leads.length === 1 ? "client" : "clienți"}`;
    document.getElementById("dealerLeadWon").textContent = `${leads.filter((lead) => lead.status === "Vândut").length} vândute`;
    mobileCount.textContent = `${leads.length} ${leads.length === 1 ? "client organizat" : "clienți organizați"}`;
    const board = document.getElementById("dealerLeadsBoard");
    if (search && !visible.length) { board.innerHTML = '<p class="lead-no-results">Nu am găsit niciun client pentru această căutare.</p>'; return; }
    board.innerHTML = stages.map((stage) => {
      const items = visible.filter((lead) => (lead.status || "Nou") === stage);
      const cards = items.map((lead) => {
        const href = contactLink(lead.contact);
        const conversationHref = lead.conversationKey ? `mesaje.html?conversation=${encodeURIComponent(lead.conversationKey)}` : "";
        const fieldPrefix = `dealerLead-${esc(lead.id)}`;
        return `<article class="lead-card" data-lead-id="${esc(lead.id)}"><div class="lead-card-top"><h4>${esc(lead.name)}</h4><span class="lead-card-source">${esc(lead.source || "Adăugat manual")}</span></div><div class="lead-card-meta">${href ? `<a href="${esc(href)}">Contact: ${esc(lead.contact)}</a>` : `<span>Contact: ${esc(lead.contact || "necompletat")}</span>`}<span>Mașină: ${esc(lead.vehicle || "Interes general")}</span></div><select id="${fieldPrefix}-status" name="leadStatus" data-lead-status aria-label="Etapa clientului">${stages.map((option) => `<option ${option === (lead.status || "Nou") ? "selected" : ""}>${option}</option>`).join("")}</select><label class="lead-card-followup" for="${fieldPrefix}-followUp"><b>Data următorului contact</b><small>Telefon, mesaj sau vizionare · ZZ.LL.AAAA</small><input autocomplete="off" id="${fieldPrefix}-followUp" name="leadFollowUp" data-lead-followup data-ro-date inputmode="numeric" maxlength="10" pattern="[0-9]{2}\\.[0-9]{2}\\.[0-9]{4}" placeholder="ZZ.LL.AAAA" title="Introdu data în format ZZ.LL.AAAA" type="text" value="${esc(displayFollowUpDate(lead.followUp))}"><span>${esc(formatDate(lead.followUp))}</span></label><textarea id="${fieldPrefix}-notes" name="leadNotes" data-lead-notes aria-label="Notițe despre client" maxlength="500" placeholder="Notițe despre discuție, finanțare sau vizionare">${esc(lead.notes || "")}</textarea><div class="lead-card-actions">${conversationHref ? `<a href="${esc(conversationHref)}">Deschide mesajele</a>` : href ? `<a href="${esc(href)}">Contactează</a>` : ""}<button class="primary" data-lead-save type="button">Salvează</button><button class="danger" data-lead-delete type="button">Șterge</button></div></article>`;
      }).join("");
      return `<section class="lead-column"><header><span>${stage}</span><b>${items.length}</b></header><div class="lead-column-list">${cards || '<p class="lead-empty">Niciun client în această etapă</p>'}</div></section>`;
    }).join("");
  };
  const populateVehicles = () => {
    const select = document.getElementById("dealerLeadVehicle");
    const selected = select.value;
    const options = new Map([["Interes general", "Interes general"]]);
    read("rocarvioLocalListings", []).filter((listing) => normalize(listing.ownerEmail || listing.email) === currentEmail).forEach((listing) => {
      const label = listing.title || `${listing.brand || ""} ${listing.model || ""}`.trim() || String(listing.id);
      options.set(label, label);
    });
    select.replaceChildren(...[...options.values()].map((value) => { const option = document.createElement("option"); option.value = value; option.textContent = value; return option; }));
    if (options.has(selected)) select.value = selected;
  };
  const importMessageLeads = async (announce = false) => {
    if (!enabled || !currentUser) return 0;
    const messages = read("rocarvioMessages", []).filter((message) => normalize(message.sellerEmail) === currentEmail && normalize(message.buyerEmail || message.senderEmail) !== currentEmail);
    const conversations = new Map();
    messages.forEach((message) => {
      const buyer = normalize(message.buyerEmail || message.senderEmail);
      const carId = String(message.carId || "general");
      if (!buyer) return;
      const key = `${buyer}|${carId}`;
      const existing = conversations.get(key);
      if (!existing || new Date(message.createdAt || 0) > new Date(existing.createdAt || 0)) conversations.set(key, message);
    });
    const known = new Set(leads.map((lead) => lead.sourceKey).filter(Boolean));
    let added = 0;
    conversations.forEach((message) => {
      const buyer = normalize(message.buyerEmail || message.senderEmail);
      const carId = String(message.carId || "general");
      const sourceKey = `message:${buyer}|${carId}`;
      if (known.has(sourceKey) || known.has(`${buyer}|${carId}`)) return;
      known.add(sourceKey);
      leads.unshift({
        id: `lead-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
        sourceKey,
        conversationKey: `${carId}|${buyer}|${currentEmail}`,
        name: message.buyerName || message.senderName || buyer || "Client RoCarvio",
        contact: buyer,
        vehicle: message.carName || message.carTitle || carId || "Interes general",
        source: "Mesaj RoCarvio",
        status: "Nou",
        followUp: "",
        notes: "Preluat automat din mesajele primite pe RoCarvio.",
        createdAt: message.createdAt || new Date().toISOString()
      });
      added += 1;
    });
    if (added) await save();
    render();
    if (announce) showFeedback(added ? `${added} ${added === 1 ? "client nou a fost preluat" : "clienți noi au fost preluați"} din mesaje.` : "Toate mesajele sunt deja organizate în lista de clienți.");
    return added;
  };
  const csvCell = (value) => { let text = String(value || ""); if (/^[=+\-@]/.test(text)) text = `'${text}`; return `"${text.replace(/"/g, '""')}"`; };
  const exportLeads = () => {
    const rows = [["Nume client","Contact","Mașină","Sursă","Etapă","Data următorului contact","Notițe","Creat la"], ...leads.map((lead) => [lead.name, lead.contact, lead.vehicle, lead.source, lead.status || "Nou", displayFollowUpDate(lead.followUp), lead.notes, lead.createdAt])];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type:"text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `rocarvio-clienti-${new Date().toISOString().slice(0,10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  document.getElementById("dealerLeadForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.leadName.value.trim();
    if (!name) return;
    const followUpValidation = validateFollowUpInput(form.elements.leadFollowUp);
    if (!followUpValidation.valid) {
      showFeedback(followUpValidation.message, "error");
      form.elements.leadFollowUp.focus();
      return;
    }
    const followUp = followUpValidation.value;
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    showFeedback("Se salvează clientul…");
    try {
      leads.unshift({ id:`lead-${Date.now()}-${Math.random().toString(36).slice(2,7)}`, name, contact:form.elements.leadContact.value.trim(), vehicle:form.elements.leadVehicle.value, source:form.elements.leadSource.value, followUp, status:"Nou", notes:form.elements.leadNotes.value.trim(), createdAt:new Date().toISOString() });
      await save();
      form.reset();
      render();
      showFeedback("Clientul a fost adăugat în etapa Nou.");
    } catch (error) {
      console.error("RoCarvio lead add:", error);
      leads.shift();
      showFeedback("Clientul nu a putut fi salvat. Verifică internetul și încearcă din nou.", "error");
    } finally { button.disabled = false; }
  });
  document.getElementById("dealerLeadsBoard").addEventListener("change", async (event) => {
    if (!event.target.matches("[data-lead-status]")) return;
    const card = event.target.closest("[data-lead-id]");
    const lead = leads.find((item) => item.id === card?.dataset.leadId);
    if (!lead) return;
    lead.status = event.target.value;
    lead.updatedAt = new Date().toISOString();
    try { await save(); render(); showFeedback(`Clientul a fost mutat în etapa ${lead.status}.`); }
    catch (error) { console.error("RoCarvio lead stage:", error); showFeedback("Etapa nu a putut fi salvată.", "error"); }
  });
  document.getElementById("dealerLeadsBoard").addEventListener("click", async (event) => {
    const card = event.target.closest("[data-lead-id]");
    if (!card) return;
    const lead = leads.find((item) => item.id === card.dataset.leadId);
    if (!lead) return;
    if (event.target.matches("[data-lead-save]")) {
      lead.notes = card.querySelector("[data-lead-notes]").value.trim();
      const followUpInput = card.querySelector("[data-lead-followup]");
      const followUpValidation = validateFollowUpInput(followUpInput);
      if (!followUpValidation.valid) {
        showFeedback(followUpValidation.message, "error");
        followUpInput.focus();
        return;
      }
      lead.followUp = followUpValidation.value;
      lead.updatedAt = new Date().toISOString();
      try { await save(); render(); showFeedback("Notițele și data următorului contact au fost salvate."); }
      catch (error) { console.error("RoCarvio lead save:", error); showFeedback("Modificările nu au putut fi salvate.", "error"); }
    }
    if (event.target.matches("[data-lead-delete]") && await confirmSiteAction(
      "Ștergi acest client din listă?",
      { title: "Ștergi clientul?", confirmLabel: "Șterge" }
    )) {
      const previous = [...leads];
      leads = leads.filter((item) => item.id !== lead.id);
      try { await save(); render(); showFeedback("Clientul a fost eliminat."); }
      catch (error) { leads = previous; render(); console.error("RoCarvio lead delete:", error); showFeedback("Clientul nu a putut fi eliminat.", "error"); }
    }
  });
  document.getElementById("dealerLeadSearch").addEventListener("input", render);
  document.getElementById("dealerLeadForm").addEventListener("input", (event) => { if (event.target.matches("[data-ro-date]")) maskRomanianDate(event.target); });
  document.getElementById("dealerLeadsBoard").addEventListener("input", (event) => { if (event.target.matches("[data-ro-date]")) maskRomanianDate(event.target); });
  document.getElementById("syncDealerMessages").addEventListener("click", () => importMessageLeads(true));
  document.getElementById("openDealerPlansFromLeads").addEventListener("click", () => document.getElementById("toggleDealerPlans")?.click());
  document.getElementById("exportDealerLeads").addEventListener("click", exportLeads);
  const refreshFromMessages = () => { if (enabled) { populateVehicles(); importMessageLeads(false).catch((error) => console.error("RoCarvio lead sync:", error)); } };
  window.addEventListener("rocarviofirebasedataready", refreshFromMessages);
  window.addEventListener("rocarviofirebasechange", (event) => { if (event.detail?.resource === "messages") refreshFromMessages(); });
  onAuthStateChanged(firebaseAuth, async (user) => {
    if (!user) return;
    currentUser = user;
    currentEmail = normalize(user.email);
    let plan = "Start";
    try {
      const profileSnapshot = await getDoc(doc(firebaseDb, "users", user.uid));
      const profile = profileSnapshot.exists() ? profileSnapshot.data() : {};
      if (
        profile.accountType === "dealer" &&
        ["Start", "Pro", "Business"].includes(profile.dealerPlan)
      ) plan = profile.dealerPlan;
    } catch (error) {
      console.error("RoCarvio dealer entitlement:", error);
    }
    enabled = ["Pro", "Business"].includes(plan);
    document.getElementById("dealerLeadsLock").hidden = enabled;
    document.getElementById("dealerLeadsContent").hidden = !enabled;
    document.getElementById("syncDealerMessages").hidden = !enabled;
    document.getElementById("exportDealerLeads").hidden = plan !== "Business";
    mobileCount.textContent = enabled ? "0 clienți organizați" : "Disponibil în planurile Performance și Signature";
    applyMobileState();
    if (!enabled) return;
    try {
      populateVehicles();
      const snapshot = await getDoc(doc(firebaseDb, "userData", user.uid));
      leads = Array.isArray(snapshot.data()?.dealerLeads) ? snapshot.data().dealerLeads : [];
      await importMessageLeads(false);
      render();
    } catch (error) {
      console.error("RoCarvio dealer leads load:", error);
      showFeedback("Lista de clienți nu a putut fi încărcată. Reîncearcă după reîmprospătarea paginii.", "error");
    }
  });
}
