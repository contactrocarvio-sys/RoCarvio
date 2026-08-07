(() => {
    const SEARCHES_KEY = "rocarvioSavedSearches";
    const PRICE_KEY = "rocarvioPriceAlerts";
    const FAVORITES_KEY = "rocarvioFavoriteCarsByUser";
    const parse = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
    };
    const normalizeEmail = (value = "") => String(value).trim().toLowerCase();
    const currentSession = () => parse("rocarvioLocalSession", null);
    const currentOwner = () =>
        normalizeEmail(currentSession()?.email) || "local-guest";
    const ownerKey = (records, owner = currentOwner()) =>
        Object.keys(records).find((key) => normalizeEmail(key) === owner) || owner;
    const save = (key, value) => {
        const serialized = JSON.stringify(value);
        if (localStorage.getItem(key) === serialized) return false;
        localStorage.setItem(key, serialized);
        return true;
    };
    const priceNumber = (value = "") => Number(String(value).replace(/\D/g, "")) || 0;
    const priceText = (value) => `${Number(value).toLocaleString("ro-RO")} €`;
    const safeText = (value = "") => String(value)
        .replaceAll("&", "&amp;").replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");

    const saveSearchButton = document.getElementById("saveSearch");
    const saveSearchFeedback = document.getElementById("saveSearchFeedback");
    if (saveSearchButton) {
        saveSearchButton.addEventListener("click", () => {
            if (!currentSession()?.email) {
                saveSearchFeedback.hidden = false;
                saveSearchFeedback.className = "save-search-feedback error";
                saveSearchFeedback.innerHTML = 'Autentifică-te pentru a salva căutarea în cont. <a href="login.html">Intră în cont →</a>';
                return;
            }
            const ids = ["marca", "model", "pret", "moneda", "an", "combustibil", "judet"];
            const filters = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)?.value?.trim() || ""]));
            const meaningful = Object.entries(filters).filter(([key, value]) => value && !(key === "moneda" && value === "EUR"));
            saveSearchFeedback.hidden = false;
            if (!meaningful.length) {
                saveSearchFeedback.className = "save-search-feedback error";
                saveSearchFeedback.textContent = "Alege cel puțin un filtru înainte să salvezi căutarea.";
                return;
            }
            const allRecords = parse(SEARCHES_KEY, {});
            const owner = currentOwner();
            const key = ownerKey(allRecords, owner);
            const records = Array.isArray(allRecords[key]) ? allRecords[key] : [];
            const signature = JSON.stringify(filters);
            if (records.some((item) => item.signature === signature)) {
                saveSearchFeedback.className = "save-search-feedback";
                saveSearchFeedback.textContent = "Această căutare este deja salvată.";
                return;
            }
            const parts = [filters.marca, filters.model, filters.an, filters.judet].filter(Boolean);
            records.unshift({
                id: `search-${Date.now()}`, signature, filters,
                label: parts.join(" · ") || `Maximum ${filters.pret} ${filters.moneda}`,
                createdAt: new Date().toISOString()
            });
            if (key !== owner) delete allRecords[key];
            allRecords[owner] = records.slice(0, 10);
            save(SEARCHES_KEY, allRecords);
            saveSearchFeedback.className = "save-search-feedback success";
            saveSearchFeedback.textContent = "Căutarea a fost salvată în Contul meu.";
        });
    }

    const activeListing = (listing) => {
        const status = String(listing?.status || "Activ");
        return listing?.id && ["Activ", "Rezervat"].includes(status);
    };

    const waitForListingsApi = async () => {
        if (window.RoCarvioFirebase?.getListing) return window.RoCarvioFirebase;
        return new Promise((resolve) => {
            const timeout = window.setTimeout(() => resolve(null), 3000);
            window.addEventListener("rocarviofirebasebridge", (event) => {
                window.clearTimeout(timeout);
                resolve(event.detail?.getListing ? event.detail : null);
            }, { once: true });
        });
    };

    const syncPriceAlerts = async () => {
        if (!currentSession()?.email) return;
        const owner = currentOwner();
        const favoritesByUser = parse(FAVORITES_KEY, {});
        const favoritesKey = ownerKey(favoritesByUser, owner);
        const favoriteIds = Array.isArray(favoritesByUser[favoritesKey])
            ? favoritesByUser[favoritesKey].map(String)
            : [];
        const favorites = new Set(favoriteIds);
        const allRecords = parse(PRICE_KEY, {});
        const pricesKey = ownerKey(allRecords, owner);
        const records = Array.isArray(allRecords[pricesKey]) ? allRecords[pricesKey] : [];
        const byId = new Map(records.map((item) => [String(item.carId), item]));
        const knownListings = new Map();
        [
            ...(Array.isArray(window.RoCarvioListings) ? window.RoCarvioListings : []),
            ...parse("rocarvioLocalListings", []),
            ...(window.rocarvioDemoListings || [])
        ].forEach((listing) => {
            if (listing?.id) knownListings.set(String(listing.id), listing);
        });
        document.querySelectorAll(".card[data-id]").forEach((card) => {
            knownListings.set(String(card.dataset.id), {
                id: String(card.dataset.id),
                title: card.dataset.name,
                price: priceNumber(card.dataset.price),
                currency: "EUR",
                status: "Activ"
            });
        });

        const api = await waitForListingsApi();
        const validFavorites = new Set();
        const liveListingsReady = window.RoCarvioListingsReady === true;
        const liveListings = new Map((Array.isArray(window.RoCarvioListings) ? window.RoCarvioListings : [])
            .filter((listing) => listing?.id)
            .map((listing) => [String(listing.id), listing]));
        for (const carId of favoriteIds) {
            let listing = liveListings.get(carId) || null;
            if (!listing && !liveListingsReady) listing = knownListings.get(carId) || null;
            if (!listing && api && !liveListingsReady) {
                try { listing = await api.getListing(carId); }
                catch (error) {
                    console.warn("RoCarvio price alert validation:", error);
                    validFavorites.add(carId);
                    continue;
                }
            }
            if (!activeListing(listing)) {
                byId.delete(carId);
                continue;
            }
            validFavorites.add(carId);
            const rawPrice = Number(listing.price) || 0;
            const currentPrice = listing.currency === "RON" ? Math.round(rawPrice / 5) : rawPrice;
            if (!currentPrice) continue;
            const name = listing.title || `${listing.brand || ""} ${listing.model || ""}`.trim() || "Anunț favorit";
            const existing = byId.get(carId);
            if (existing) {
                existing.currentPrice = currentPrice;
                existing.name = name;
                existing.priceDropped = currentPrice < existing.initialPrice;
            } else {
                byId.set(carId, {
                    carId, name, initialPrice: currentPrice, currentPrice,
                    priceDropped: false, createdAt: new Date().toISOString()
                });
            }
        }

        if (favoritesKey !== owner) delete favoritesByUser[favoritesKey];
        favoritesByUser[owner] = [...validFavorites];
        save(FAVORITES_KEY, favoritesByUser);
        if (pricesKey !== owner) delete allRecords[pricesKey];
        allRecords[owner] = [...byId.values()].filter((item) => validFavorites.has(String(item.carId)));
        save(PRICE_KEY, allRecords);
    };

    const renderAccount = () => {
        const searchesList = document.getElementById("savedSearchesList");
        const pricesList = document.getElementById("priceAlertsList");
        if (!searchesList || !pricesList) return;
        const owner = currentOwner();
        const allSearches = parse(SEARCHES_KEY, {});
        const searchesKey = ownerKey(allSearches, owner);
        const searches = Array.isArray(allSearches[searchesKey])
            ? allSearches[searchesKey]
            : [];
        searchesList.innerHTML = searches.map((item) => {
            const query = new URLSearchParams(Object.entries(item.filters).filter(([, value]) => value));
            return `<div class="account-alert-row"><div><strong>${safeText(item.label)}</strong><span>Alertă pentru anunțuri noi activă</span></div><a href="masini.html?${query}">Vezi</a><button type="button" data-delete-search="${safeText(item.id)}" aria-label="Șterge căutarea">×</button></div>`;
        }).join("");
        document.getElementById("savedSearchesEmpty").hidden = searches.length > 0;

        const allPrices = parse(PRICE_KEY, {});
        const pricesKey = ownerKey(allPrices, owner);
        const prices = Array.isArray(allPrices[pricesKey]) ? allPrices[pricesKey] : [];
        pricesList.innerHTML = prices.map((item) => {
            const status = item.priceDropped
                ? `Preț redus: ${priceText(item.initialPrice)} → ${priceText(item.currentPrice)}`
                : `Urmărim prețul de ${priceText(item.currentPrice)}`;
            return `<div class="account-alert-row${item.priceDropped ? " dropped" : ""}"><div><strong>${safeText(item.name)}</strong><span>${safeText(status)}</span></div><a href="anunt.html?id=${encodeURIComponent(item.carId)}">Vezi</a></div>`;
        }).join("");
        document.getElementById("priceAlertsEmpty").hidden = prices.length > 0;

        searchesList.addEventListener("click", (event) => {
            const button = event.target.closest("[data-delete-search]");
            if (!button) return;
            allSearches[searchesKey] =
                searches.filter((item) => item.id !== button.dataset.deleteSearch);
            save(SEARCHES_KEY, allSearches);
            renderAccount();
        }, { once: true });
    };

    const syncAndRender = async () => {
        await syncPriceAlerts();
        renderAccount();
    };
    syncAndRender();
    window.addEventListener("favoriteschange", syncAndRender);
    window.addEventListener("rocarviolistingremoved", syncAndRender);
    window.addEventListener("rocarviolistingsrendered", syncAndRender);
    window.addEventListener("rocarviolistingsready", syncAndRender);
    window.addEventListener("rocarviofirebasechange", (event) => {
        if (["listings", "userData"].includes(event.detail?.resource) && event.detail?.changed !== false) {
            syncAndRender();
        }
    });
})();
