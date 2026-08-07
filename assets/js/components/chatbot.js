(() => {
    const STORAGE_KEY = "rocarvioChatHistory";
    const brands = [
        "Audi", "BMW", "Mercedes-Benz", "Volkswagen", "Dacia", "Ford", "Toyota",
        "Skoda", "Renault", "Peugeot", "Volvo", "Porsche", "Tesla", "Hyundai",
        "Kia", "Seat", "Cupra", "Opel", "Honda", "Nissan",
    ];

    const shell = document.createElement("div");
    shell.className = "rocarvio-chatbot";
    shell.innerHTML = `
        <button class="chatbot-launcher" type="button" aria-label="Deschide asistentul RoCarvio" aria-expanded="false">
            <img src="assets/img/Logo.webp" alt="">
            <span>Ajutor</span>
        </button>
        <section class="chatbot-panel" aria-label="Asistent RoCarvio" hidden>
            <header class="chatbot-header">
                <div class="chatbot-brand">
                    <img src="assets/img/Logo.webp" alt="Logo RoCarvio">
                    <div><strong><span>Ro</span>Carvio</strong><small>Asistent local · online</small></div>
                </div>
                <button class="chatbot-close" type="button" aria-label="Închide asistentul">×</button>
            </header>
            <div class="chatbot-messages" aria-live="polite"></div>
            <div class="chatbot-quick-actions">
                <button type="button" data-question="Vreau să caut o mașină">Caut o mașină</button>
                <button type="button" data-question="Cum public un anunț?">Public un anunț</button>
                <button type="button" data-question="Cum funcționează mesajele?">Mesaje</button>
                <button type="button" data-question="Cum promovez un anunț?">Promovare</button>
                <button type="button" data-question="Ce funcții are RoCarvio?">Ce pot face?</button>
            </div>
            <form class="chatbot-form">
                <label for="chatbotMessage" style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0">Mesaj pentru asistent</label>
                <input id="chatbotMessage" name="message" type="text" maxlength="250" placeholder="Scrie întrebarea ta..." aria-label="Mesaj pentru asistent" autocomplete="off" required>
                <button type="submit" aria-label="Trimite mesajul">➤</button>
            </form>
            <p class="chatbot-disclaimer">Pentru siguranța ta, nu introduce parole sau date bancare.</p>
        </section>
    `;
    document.body.appendChild(shell);

    const launcher = shell.querySelector(".chatbot-launcher");
    const panel = shell.querySelector(".chatbot-panel");
    const close = shell.querySelector(".chatbot-close");
    const messages = shell.querySelector(".chatbot-messages");
    const form = shell.querySelector(".chatbot-form");
    const input = form.querySelector("input");

    const readHistory = () => {
        try {
            const history = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "[]");
            return Array.isArray(history) ? history.slice(-20) : [];
        } catch {
            return [];
        }
    };
    const saveHistory = (items) =>
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(-20)));

    let history = readHistory();

    const addMessage = (role, text, link = null, store = true) => {
        const bubble = document.createElement("div");
        bubble.className = `chatbot-message ${role}`;
        const paragraph = document.createElement("p");
        paragraph.textContent = text;
        bubble.appendChild(paragraph);
        if (link) {
            const action = document.createElement("a");
            action.href = link.href;
            action.textContent = link.label;
            bubble.appendChild(action);
        }
        messages.appendChild(bubble);
        messages.scrollTop = messages.scrollHeight;
        if (store) {
            history.push({ role, text, link });
            saveHistory(history);
        }
    };

    const normalize = (text) => text
        .toLocaleLowerCase("ro")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

    const result = (text, href, label) => ({
        text,
        link: href ? { href, label } : null,
    });

    const answerFor = (question) => {
        const text = normalize(question);
        const matchedBrand = brands.find((brand) => text.includes(normalize(brand)));

        if (matchedBrand && /(caut|vreau|masin|anunt|gas)/.test(text)) {
            return result(
                `Îți arăt anunțurile ${matchedBrand} disponibile. Pe pagina Mașini poți completa și modelul, anul, județul, prețul și moneda.`,
                `masini.html?marca=${encodeURIComponent(matchedBrand)}`,
                `Vezi ${matchedBrand} →`
            );
        }
        if (/(ce functii|ce pot face|cum functioneaza site|ajutor general)/.test(text)) {
            return result(
                "Pe RoCarvio poți căuta și compara mașini, publica gratuit anunțuri, salva căutări și favorite, urmări scăderi de preț, cere o evaluare, discuta în aplicație și consulta profilul vânzătorului.",
                "masini.html",
                "Explorează mașinile →"
            );
        }
        if (/(public|vand|vanz|adaug.*anunt|poste)/.test(text)) {
            return result(
                "Publicarea este gratuită. Intră în cont, completează datele mașinii, încarcă fotografiile și apasă „Verifică și publică anunțul”. VIN-ul este opțional. Anunțul rămâne activ 30 de zile.",
                "adauga.html",
                "Publică un anunț →"
            );
        }
        if (/(dotar|echipament|s-line|pachet m|stage|tuning|modificar)/.test(text)) {
            return result(
                "În formularul de publicare alegi dotările generale și echipările specifice mărcii. Poți declara separat modificările și tuningul, inclusiv Stage 1, 2 sau 3 și detalii suplimentare.",
                "adauga.html",
                "Completează anunțul →"
            );
        }
        if (/(promov|premium|boost|business|abonament)/.test(text)) {
            return result(
                "Publicarea anunțurilor este gratuită și nelimitată. Pentru vizibilitate suplimentară există promovări individuale, iar dealerii pot alege Essential cu 5 promovări, Performance cu 15 promovări și CRM sau Signature cu 30 de promovări și export CRM.",
                "cont.html#anunturile-mele",
                "Vezi promovarea →"
            );
        }
        if (/(dealer|parc auto|firma|companie)/.test(text)) {
            return result(
                "Contul dealer este destinat parcurilor auto, firmelor și activității profesionale, cu denumire și CUI obligatorii. Essential oferă profil cu logo și copertă plus 5 promovări, Performance adaugă CRM și 15 promovări, iar Signature include 30 de promovări și exportul clienților din CRM.",
                "index.html#dealerHomeTitle",
                "Vezi planurile dealer →"
            );
        }
        if (/(expir|30.*zil|repost|prelung|inactiv|arhiv)/.test(text)) {
            return result(
                "Un anunț este activ 30 de zile. După expirare devine inactiv și îl poți reposta pentru încă 30 de zile. Îl poți și arhiva sau marca drept vândut din cont.",
                "cont.html#anunturile-mele",
                "Anunțurile mele →"
            );
        }
        if (/(mesaj|convers|contact.*vanz|scriu.*vanz|blochez|raportez)/.test(text)) {
            return result(
                "Din pagina mașinii apeși „Trimite mesaj”, iar discuția apare în „Mesajele mele”. Enter trimite mesajul, iar Shift + Enter adaugă un rând nou. Conversațiile pot fi raportate, iar utilizatorii pot fi blocați.",
                "mesaje.html",
                "Deschide mesajele →"
            );
        }
        if (/(recenzi|rating|evaluare vanzator|cumparator)/.test(text)) {
            return result(
                "Profilul vânzătorului afișează fotografia, anunțurile și recenziile. Pentru a limita recenziile false, evaluarea cumpărătorului devine disponibilă după marcarea mașinii ca vândută.",
                "profil-vanzator.html",
                "Vezi profilul vânzătorului →"
            );
        }
        if (/(evalu.*masin|cat valoreaza|valoare|pret estimat)/.test(text)) {
            return result(
                "Completează marca, modelul, anul, kilometrajul, combustibilul și starea mașinii în pagina de evaluare pentru a primi o estimare orientativă.",
                "evaluare.html",
                "Evaluează mașina →"
            );
        }
        if (/(salv.*caut|alert|scader.*pret|notific)/.test(text)) {
            return result(
                "După ce alegi filtrele pe pagina Mașini, poți salva căutarea. În cont găsești căutările salvate și alertele pentru scăderea prețului mașinilor urmărite.",
                "cont.html",
                "Vezi alertele →"
            );
        }
        if (/(favorit|inimioar)/.test(text)) {
            return result(
                "Apasă inimioara de pe un card sau din pagina anunțului. Mașina va fi păstrată în lista Favorite, disponibilă din bara de sus.",
                "masini.html?favorite=1",
                "Deschide favoritele →"
            );
        }
        if (/(recent|istoric|vizualizat)/.test(text)) {
            return result(
                "Mașinile deschise recent apar în secțiunea „Mașini vizualizate recent”. Istoricul este păstrat local și poate fi șters oricând.",
                "cont.html",
                "Vezi istoricul →"
            );
        }
        if (/(compar|diferent.*masin)/.test(text)) {
            return result(
                "Poți adăuga mașini la comparație și analiza într-un singur loc prețul și caracteristicile importante.",
                "compara.html",
                "Compară mașinile →"
            );
        }
        if (/(distrib|share|trimite.*anunt)/.test(text)) {
            return result(
                "În pagina anunțului folosește opțiunea de distribuire pentru a trimite mașina altcuiva sau pentru a copia legătura.",
                "masini.html",
                "Alege un anunț →"
            );
        }
        if (/(parol.*uit|reset.*parol|recuper)/.test(text)) {
            return result(
                "Folosește formularul „Am uitat parola”, introdu adresa contului și urmează pașii pentru alegerea unei parole noi.",
                "resetare-parola.html",
                "Resetează parola →"
            );
        }
        if (/(schimb.*parol|sterge.*cont|setar.*cont|fotograf.*profil)/.test(text)) {
            return result(
                "În „Contul meu” poți schimba sau șterge fotografia de profil, ajusta încadrarea ei, modifica parola și gestiona sau șterge contul.",
                "cont.html",
                "Setările contului →"
            );
        }
        if (/(login|autentif|cree.*cont|inregistr)/.test(text)) {
            return result(
                "Din pagina de autentificare poți intra într-un cont existent sau crea un cont normal ori de dealer. Momentan, conturile sunt păstrate local în acest browser.",
                "login.html",
                "Autentificare și cont nou →"
            );
        }
        if (/(sigur|fraud|teapa|avans|phishing|vin|raport.*problem)/.test(text)) {
            return result(
                "Nu trimite bani în avans, verifică identitatea, actele și mașina într-un service ales de tine. Nu comunica parole sau date bancare și raportează mesajele suspecte.",
                "siguranta.html",
                "Centrul de siguranță →"
            );
        }
        if (/(termen|gdpr|confidential|cookie|date personal)/.test(text)) {
            return result(
                "În subsolul site-ului găsești Termenii și condițiile, Politica de confidențialitate și Politica privind modulele cookie.",
                "termeni.html",
                "Termeni și condiții →"
            );
        }
        if (/(contact|suport|echipa|problema)/.test(text)) {
            return result(
                "Poți trimite echipei RoCarvio un mesaj din pagina Contact. Pentru situații suspecte, consultă mai întâi Centrul de siguranță.",
                "contact.html",
                "Contactează RoCarvio →"
            );
        }
        if (/(salut|buna|hello|hei|servus)/.test(text)) {
            return result(
                "Salut! Sunt asistentul RoCarvio. Te pot ajuta cu găsirea unei mașini, publicarea și promovarea anunțurilor, contul tău, mesajele, alertele sau siguranța."
            );
        }
        return result(
            "Nu am încă un răspuns exact. Întreabă-mă despre căutarea unei mașini, publicarea unui anunț, mesaje, promovare, conturi, dealeri, alerte, evaluare sau siguranță.",
            "contact.html",
            "Contactează RoCarvio →"
        );
    };

    if (history.length) {
        history.forEach((item) => addMessage(item.role, item.text, item.link, false));
    } else {
        addMessage(
            "bot",
            "Salut! Sunt asistentul RoCarvio. Te ajut cu mașinile, anunțurile, contul, mesajele și siguranța. Cu ce începem?",
            null,
            true
        );
    }

    const openPanel = () => {
        panel.hidden = false;
        launcher.setAttribute("aria-expanded", "true");
        shell.classList.add("open");
        document.body.classList.add("chatbot-is-open");
        window.setTimeout(() => input.focus(), 50);
    };
    const closePanel = () => {
        panel.hidden = true;
        launcher.setAttribute("aria-expanded", "false");
        shell.classList.remove("open");
        document.body.classList.remove("chatbot-is-open");
    };
    const ask = (question) => {
        addMessage("user", question);
        const answer = answerFor(question);
        window.setTimeout(() => addMessage("bot", answer.text, answer.link), 180);
    };

    launcher.addEventListener("click", () => panel.hidden ? openPanel() : closePanel());
    close.addEventListener("click", closePanel);
    shell.querySelectorAll("[data-question]").forEach((button) => {
        button.addEventListener("click", () => ask(button.dataset.question));
    });
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const question = input.value.trim();
        if (!question) return;
        input.value = "";
        ask(question);
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !panel.hidden) closePanel();
    });
})();
