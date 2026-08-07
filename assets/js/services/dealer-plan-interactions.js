(() => {
  const planDetails = {
    Start: {
      name: "RoCarvio Essential",
      title: "Prezență profesională pentru parc",
      subtitle: "Potrivit pentru dealerii care vor un profil credibil și un număr echilibrat de promovări.",
      price: "149 lei",
      audience: "Dealeri la început, parcuri cu stoc mic sau firme care vor să își construiască o imagine profesională online.",
      features: ["Publicare gratuită și nelimitată", "5 promovări de câte 30 de zile", "Profil public cu logo și fotografie de copertă", "Date comerciale, anunțuri și recenzii într-un singur profil", "Statistici de bază pentru anunțuri", "Suport standard, cu țintă de răspuns în 48 de ore"],
      limit: "Nu include CRM-ul pentru organizarea clienților și nici exportul CSV."
    },
    Pro: {
      name: "RoCarvio Performance",
      title: "Clienți și vânzări mai bine organizate",
      subtitle: "Un client potențial este o persoană care a întrebat despre o mașină sau dorește o vizionare, dar nu a cumpărat încă.",
      price: "299 lei",
      audience: "Parcuri în creștere care vor mai multă promovare și un proces clar de la primul mesaj până la vânzare.",
      features: ["Publicare gratuită și nelimitată", "Profil public cu logo și fotografie de copertă", "15 promovări de câte 30 de zile", "CRM pentru clienți potențiali", "Importarea solicitărilor din mesajele RoCarvio", "Etape: Nou, Contactat, Vizionare, Vândut și Pierdut", "Notițe pentru fiecare client și indicatori pentru profil, telefon și mesaje", "Suport prioritar, cu țintă de răspuns în 24 de ore"],
      limit: "Include CRM complet pentru lucru în site, dar exportul listei în CSV este disponibil în Signature."
    },
    Business: {
      name: "RoCarvio Signature",
      title: "Control pentru stoc și volum ridicat",
      subtitle: "Planul complet pentru dealerii care folosesc intens promovarea și gestionează un număr mare de clienți.",
      price: "499 lei",
      audience: "Parcuri cu stoc extins și volum mare de solicitări, care au nevoie să păstreze și să prelucreze datele clienților.",
      features: ["Publicare gratuită și nelimitată", "Profil public cu logo și fotografie de copertă", "30 de promovări de câte 30 de zile", "CRM complet pentru clienți potențiali", "Importarea solicitărilor din mesajele RoCarvio", "Etape, notițe și urmărirea rezultatelor", "Export CSV cu nume, contact, mașină, etapă și notițe", "Fișier compatibil cu Excel și Google Sheets", "Suport cu prioritate maximă, cu țintă de răspuns în 4 ore"],
      limit: "Este alegerea potrivită când ai nevoie de cel mai mare volum de promovare și de exportul datelor din CRM."
    }
  };
  const cards = [...document.querySelectorAll("[data-dealer-plan], [data-public-dealer-plan], [data-plan-card]")];
  if (!cards.length) return;
  const getPlan = (card) => card.dataset.dealerPlan || card.dataset.publicDealerPlan || card.dataset.planCard;
  const getSelectControl = (card) => card.querySelector("button:not([data-plan-details]), a[href]");
  const modal = document.createElement("div");
  modal.className = "dealer-plan-modal";
  modal.hidden = true;
  modal.innerHTML = `<section class="dealer-plan-modal-card" role="dialog" aria-modal="true" aria-labelledby="dealerPlanModalTitle"><button class="dealer-plan-modal-close" type="button" aria-label="Închide">×</button><span class="dealer-plan-modal-eyebrow"></span><h2 id="dealerPlanModalTitle"></h2><p class="dealer-plan-modal-subtitle"></p><div class="dealer-plan-modal-price"><strong></strong><span>/ 30 zile · preț de lansare</span></div><div class="dealer-plan-modal-section"><h3>Pentru cine este recomandat</h3><p data-plan-audience></p></div><div class="dealer-plan-modal-glossary" aria-label="Explicație CRM și CSV"><article><strong>CRM</strong><p>Agenda digitală în care dealerul organizează clienții interesați, mașina dorită, etapele și notițele.</p></article><article><strong>CSV</strong><p>Fișier tip tabel cu lista clienților, care se deschide în Excel sau Google Sheets. Exportul este disponibil în Signature.</p></article></div><div class="dealer-plan-modal-section"><h3 data-plan-features-title></h3><ul data-plan-features></ul></div><p class="dealer-plan-modal-note"></p><div class="dealer-plan-modal-actions"><button class="dealer-plan-modal-dismiss" type="button">Închide</button><button class="dealer-plan-modal-select" type="button"></button></div></section>`;
  document.body.appendChild(modal);
  let activeCard = null;
  const closeModal = () => {
    modal.hidden = true;
    document.body.classList.remove("dealer-plan-modal-open");
    activeCard?.querySelector("[data-plan-details]")?.focus();
    activeCard = null;
  };
  const openModal = (card) => {
    const plan = getPlan(card);
    const details = planDetails[plan];
    if (!details) return;
    activeCard = card;
    modal.querySelector(".dealer-plan-modal-eyebrow").textContent = details.name;
    modal.querySelector("h2").textContent = details.title;
    modal.querySelector(".dealer-plan-modal-subtitle").textContent = details.subtitle;
    modal.querySelector(".dealer-plan-modal-price strong").textContent = details.price;
    modal.querySelector("[data-plan-audience]").textContent = details.audience;
    modal.querySelector("[data-plan-features-title]").textContent = `Ce primești în planul ${details.name.replace("RoCarvio ", "")}?`;
    modal.querySelector("[data-plan-features]").innerHTML = details.features.map((feature) => `<li>${feature}</li>`).join("");
    modal.querySelector(".dealer-plan-modal-note").textContent = `${details.limit} Publicarea anunțurilor rămâne gratuită și nelimitată, iar bifa de dealer verificat se acordă separat.`;
    modal.querySelector(".dealer-plan-modal-select").textContent = `Selectează ${details.name.replace("RoCarvio ", "")}`;
    modal.hidden = false;
    document.body.classList.add("dealer-plan-modal-open");
    modal.querySelector(".dealer-plan-modal-close").focus();
  };
  cards.forEach((card) => {
    const plan = getPlan(card);
    const selectControl = getSelectControl(card);
    if (!planDetails[plan] || !selectControl) return;
    card.tabIndex = 0;
    card.setAttribute("aria-label", `${planDetails[plan].name}. Apasă pentru selectare sau folosește butonul Vezi detalii.`);
    const detailsButton = document.createElement("button");
    detailsButton.type = "button";
    detailsButton.className = "dealer-plan-details-button";
    detailsButton.dataset.planDetails = plan;
    detailsButton.textContent = "Vezi detalii";
    selectControl.insertAdjacentElement("beforebegin", detailsButton);
    detailsButton.addEventListener("click", (event) => { event.stopPropagation(); openModal(card); });
    card.addEventListener("click", (event) => {
      if (event.target.closest("button, a, input, select, textarea, label")) return;
      selectControl.click();
    });
    card.addEventListener("keydown", (event) => {
      if (event.target !== card || !["Enter", " "].includes(event.key)) return;
      event.preventDefault();
      selectControl.click();
    });
  });
  modal.querySelector(".dealer-plan-modal-close").addEventListener("click", closeModal);
  modal.querySelector(".dealer-plan-modal-dismiss").addEventListener("click", closeModal);
  modal.querySelector(".dealer-plan-modal-select").addEventListener("click", () => {
    const selectControl = activeCard ? getSelectControl(activeCard) : null;
    closeModal();
    selectControl?.click();
  });
  modal.addEventListener("click", (event) => { if (event.target === modal) closeModal(); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !modal.hidden) closeModal(); });
})();
