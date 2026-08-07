import { collection, getDocs } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseDb } from "../firebase/config.js";
if (!document.querySelector('link[data-dealer-verification-style]')) {
  const link = document.createElement("link"); link.rel = "stylesheet"; link.href = "assets/css/components/dealer-verification.css?v=20260801-3"; link.dataset.dealerVerificationStyle = ""; document.head.appendChild(link);
}
const normalize = (value) => String(value || "").trim().toLowerCase();
const planNames = { Start: "RoCarvio Essential", Pro: "RoCarvio Performance", Business: "RoCarvio Signature" };
try {
  const [snapshot, brandingSnapshot] = await Promise.all([
    getDocs(collection(firebaseDb, "users")),
    getDocs(collection(firebaseDb, "dealerBranding"))
  ]);
  const brandingByUid = new Map(brandingSnapshot.docs.map((record) => [record.id, record.data()]));
  const dealers = new Map(snapshot.docs.map((record) => { const profile = { ...record.data(), ...(brandingByUid.get(record.id) || {}) }; return [normalize(profile.email), profile]; }));
  const decorate = () => {
    document.querySelectorAll("[data-dealer-email]").forEach((element) => {
      const profile = dealers.get(normalize(element.dataset.dealerEmail));
      const existing = element.querySelector(":scope > .rocarvio-verified-icon");
      if (profile?.accountType !== "dealer" || profile.dealerVerified !== true) { existing?.remove(); return; }
      if (existing) return;
      const badge = document.createElement("span"); badge.className = "rocarvio-verified-icon"; badge.setAttribute("role", "img"); badge.setAttribute("aria-label", "Dealer verificat"); badge.title = "Dealer verificat de RoCarvio"; element.appendChild(badge);
    });
    document.querySelectorAll("[data-dealer-package-for]").forEach((element) => {
      const profile = dealers.get(normalize(element.dataset.dealerPackageFor));
      if (profile?.accountType !== "dealer") { element.hidden = true; return; }
      const plan = ["Start", "Pro", "Business"].includes(profile.dealerPlan) ? profile.dealerPlan : "Start";
      const label = `Plan dealer · ${planNames[plan]}`;
      if (element.textContent !== label) element.textContent = label;
      element.hidden = false;
    });
    document.querySelectorAll("[data-dealer-logo-for]").forEach((element) => {
      const profile = dealers.get(normalize(element.dataset.dealerLogoFor));
      const url = profile?.accountType === "dealer" ? String(profile.dealerLogoUrl || "") : "";
      if (!url) return;
      if (element.dataset.dealerLogoApplied !== url) {
        element.style.backgroundImage = `url(${JSON.stringify(url)})`;
        element.dataset.dealerLogoApplied = url;
      }
      if (element.textContent) element.textContent = "";
      element.classList.add("has-dealer-logo");
    });
    document.querySelectorAll("[data-dealer-cover-for]").forEach((element) => {
      const profile = dealers.get(normalize(element.dataset.dealerCoverFor));
      const url = profile?.accountType === "dealer" ? String(profile.dealerCoverUrl || "") : "";
      element.hidden = !url;
      if (!url) return;
      if (element.dataset.dealerCoverApplied !== url) {
        element.style.backgroundImage = `linear-gradient(180deg,rgba(0,0,0,.04),rgba(0,0,0,.40)),url(${JSON.stringify(url)})`;
        element.dataset.dealerCoverApplied = url;
      }
    });
  };
  decorate(); new MutationObserver(decorate).observe(document.body, { childList: true, subtree: true });
} catch (error) { console.error("RoCarvio dealer verification:", error); }
