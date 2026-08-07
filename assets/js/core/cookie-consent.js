(() => {
    const STORAGE_KEY = "rocarvioCookieConsent";

    const readConsent = () => {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        } catch {
            return null;
        }
    };

    const saveConsent = (analytics, marketing) => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            essential: true,
            preferences: true,
            analytics,
            marketing,
            updatedAt: new Date().toISOString(),
        }));
    };

    const banner = document.createElement("section");
    banner.className = "cookie-banner";
    banner.setAttribute("aria-label", "Preferințe cookie");
    banner.innerHTML = `
        <div class="cookie-banner-copy">
            <strong>Preferințele tale contează</strong>
            <p>RoCarvio folosește stocare locală pentru funcțiile site-ului. Analiza și marketingul nu sunt active în prezent.</p>
            <a href="cookie.html">Citește Politica Cookie</a>
        </div>
        <div class="cookie-banner-actions">
            <button type="button" data-cookie-reject>Respinge opționale</button>
            <button type="button" data-cookie-customize>Personalizează</button>
            <button type="button" class="primary" data-cookie-accept>Acceptă toate</button>
        </div>
    `;

    const modal = document.createElement("div");
    modal.className = "cookie-modal";
    modal.hidden = true;
    modal.innerHTML = `
        <section class="cookie-modal-card" role="dialog" aria-modal="true" aria-labelledby="cookieModalTitle">
            <button type="button" class="cookie-modal-close" aria-label="Închide">×</button>
            <span>SETĂRI COOKIE</span>
            <h2 id="cookieModalTitle">Alege ce permiți</h2>
            <p>Poți modifica această alegere oricând din Politica Cookie.</p>
            <label for="cookieEssential"><span><b>Esențiale</b><small>Necesare funcționării serviciilor solicitate.</small></span><input id="cookieEssential" name="cookieEssential" type="checkbox" checked disabled></label>
            <label for="cookieAnalytics"><span><b>Analiză</b><small>Nu este activă momentan.</small></span><input id="cookieAnalytics" name="cookieAnalytics" type="checkbox"></label>
            <label for="cookieMarketing"><span><b>Marketing</b><small>Nu este activ momentan.</small></span><input id="cookieMarketing" name="cookieMarketing" type="checkbox"></label>
            <button type="button" class="cookie-save">Salvează preferințele</button>
        </section>
    `;

    document.body.append(banner, modal);

    const openSettings = () => {
        const consent = readConsent();
        document.getElementById("cookieAnalytics").checked = Boolean(consent?.analytics);
        document.getElementById("cookieMarketing").checked = Boolean(consent?.marketing);
        modal.hidden = false;
        document.body.classList.add("cookie-modal-open");
    };

    const closeSettings = () => {
        modal.hidden = true;
        document.body.classList.remove("cookie-modal-open");
    };

    const finish = (analytics, marketing) => {
        saveConsent(analytics, marketing);
        banner.hidden = true;
        closeSettings();
    };

    banner.querySelector("[data-cookie-accept]").addEventListener("click", () => finish(true, true));
    banner.querySelector("[data-cookie-reject]").addEventListener("click", () => finish(false, false));
    banner.querySelector("[data-cookie-customize]").addEventListener("click", openSettings);
    modal.querySelector(".cookie-modal-close").addEventListener("click", closeSettings);
    modal.querySelector(".cookie-save").addEventListener("click", () => {
        finish(
            document.getElementById("cookieAnalytics").checked,
            document.getElementById("cookieMarketing").checked
        );
    });
    modal.addEventListener("click", (event) => {
        if (event.target === modal) closeSettings();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !modal.hidden) closeSettings();
    });
    document.querySelectorAll("[data-cookie-settings]").forEach((button) => {
        button.addEventListener("click", openSettings);
    });

    banner.hidden = Boolean(readConsent());
})();
