(() => {
    const FAVORITES_KEY = "rocarvioFavoriteCarsByUser";
    const RETURN_STATE_KEY = "rocarvioListingReturnState";
    const RETURN_STATE_MAX_AGE = 30 * 60 * 1000;

    if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration = "manual";
    }

    // Aceeași paginare pe toate dispozitivele: 20 de anunțuri pe pagină.
    const PAGE_SIZE = 20;
    const getPageSize = () => PAGE_SIZE;

    const parse = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
    };
    const normalizedEmail = (value = "") => String(value).trim().toLowerCase();
    const currentOwner = () =>
        normalizedEmail(parse("rocarvioLocalSession", null)?.email) || "local-guest";
    const EUR_TO_RON = 5;
    const cardsContainer = document.querySelector(".listing-cards");
    const resultsCount = document.querySelector(".results-count strong");
    const pagination = document.querySelector(".pagination");
    const applyButton = document.getElementById("applyFilters");
    const resetButton = document.getElementById("resetFilters");
    const favoritesOnlyButton = document.getElementById("favoritesOnly");
    const sortSelect = document.getElementById("sortare");
    const advancedPanel = document.getElementById("advancedFilters");
    const advancedToggle = document.getElementById("toggleAdvancedFilters");

    if (!cardsContainer || !resultsCount || !pagination) return;

    let showFavoritesOnly = false;
    let currentPage = 1;
    let activePageSize = getPageSize();
    let pendingReturnState = null;
    let returnRestoreTimer = 0;
    let returnRestoreQueued = false;

    const currentPageAddress = () => `${window.location.pathname}${window.location.search}`;

    const navigationIsBackForward = () => {
        try {
            return window.performance
                ?.getEntriesByType?.("navigation")
                ?.[0]?.type === "back_forward";
        } catch {
            return false;
        }
    };

    const readReturnState = () => {
        try {
            const state = JSON.parse(sessionStorage.getItem(RETURN_STATE_KEY) || "null");
            if (!state || !state.listingId || !state.source) return null;
            if (Date.now() - Number(state.savedAt || 0) > RETURN_STATE_MAX_AGE) {
                sessionStorage.removeItem(RETURN_STATE_KEY);
                return null;
            }
            return state;
        } catch {
            return null;
        }
    };

    const prepareReturnState = (force = false) => {
        const state = readReturnState();
        if (!state || state.source !== currentPageAddress()) return false;
        if (!force && !navigationIsBackForward()) return false;
        pendingReturnState = state;
        return true;
    };

    const rememberListingPosition = (event) => {
        if (event.defaultPrevented || event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

        const target = event.target instanceof Element ? event.target : null;
        if (!target || target.closest(".favorite, .compare-btn")) return;

        const card = target.closest(".listing-cards > .card");
        if (!card) return;

        const detailLink = target.closest('a[href*="anunt.html?id="]');
        const clickedImage = target.matches("img") && target.parentElement === card;
        if (!detailLink && !clickedImage) return;

        let listingId = card.dataset.id || "";
        if (!listingId && detailLink) {
            try {
                listingId = new URL(detailLink.href, window.location.href).searchParams.get("id") || "";
            } catch {}
        }
        if (!listingId) return;

        try {
            sessionStorage.setItem(RETURN_STATE_KEY, JSON.stringify({
                listingId: String(listingId),
                source: currentPageAddress(),
                cardViewportTop: card.getBoundingClientRect().top,
                savedAt: Date.now()
            }));
        } catch {}
    };

    document.addEventListener("click", rememberListingPosition, true);

    const fields = {
        marca: document.getElementById("marca"),
        model: document.getElementById("model"),
        pret: document.getElementById("pret"),
        moneda: document.getElementById("moneda"),
        an: document.getElementById("an"),
        combustibil: document.getElementById("combustibil"),
        judet: document.getElementById("judet"),
        pretMin: document.getElementById("advancedPriceMin"),
        anDeLa: document.getElementById("advancedYearMin"),
        anPanaLa: document.getElementById("advancedYearMax"),
        kmMax: document.getElementById("advancedKmMax"),
        putereMin: document.getElementById("advancedPowerMin"),
        caroserie: document.getElementById("advancedBody"),
        transmisie: document.getElementById("advancedTransmission"),
        culoare: document.getElementById("advancedColor"),
        vanzator: document.getElementById("advancedSellerType"),
    };

    const noResults = document.querySelector(".listing-results > .no-results") || document.createElement("p");
    noResults.className = "no-results";
    noResults.textContent = "Nu am găsit mașini care să corespundă filtrelor alese.";
    if (!noResults.isConnected) cardsContainer.insertAdjacentElement("afterend", noResults);

    const getCards = () => [...cardsContainer.querySelectorAll(":scope > .card")];
    const normalize = (value = "") =>
        value
            .toLocaleLowerCase("ro")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim();

    const numberFromText = (value = "") =>
        Number(String(value).replace(/\D/g, "")) || 0;

    const readFavorites = () => {
        try {
            const favoritesByUser = parse(FAVORITES_KEY, {});
            const owner = currentOwner();
            const matchingKey = Object.keys(favoritesByUser)
                .find((key) => normalizedEmail(key) === owner);
            const favorites = favoritesByUser[matchingKey || owner];
            return new Set(Array.isArray(favorites) ? favorites.map(String) : []);
        } catch {
            return new Set();
        }
    };

    const listingForCard = (card) => {
        const liveListings = Array.isArray(window.RoCarvioListings)
            ? window.RoCarvioListings
            : parse("rocarvioLocalListings", []);
        const listings = [
            ...liveListings,
            ...(window.rocarvioDemoListings || [])
        ];
        return listings.find((listing) => String(listing.id) === String(card.dataset.id)) || {};
    };

    const cardValues = (card) => {
        const listing = listingForCard(card);
        const profiles = parse("rocarvioLocalProfiles", []);
        const sellerProfile = profiles.find((profile) =>
            normalize(profile.email) === normalize(listing.ownerEmail || listing.email));
        return {
            name: normalize(card.dataset.name),
            price: numberFromText(card.dataset.price),
            year: Number(card.dataset.year),
            fuel: normalize(card.dataset.fuel),
            location: normalize(card.dataset.location),
            km: numberFromText(card.dataset.km),
            power: Number(listing.power) || numberFromText(card.dataset.power),
            body: normalize(listing.body || card.dataset.body),
            transmission: normalize(listing.transmission || card.dataset.transmission),
            color: normalize(listing.color || card.dataset.color),
            sellerType: sellerProfile?.accountType === "dealer" ? "dealer" : "normal",
            created: new Date(card.dataset.created || 0).getTime() || 0,
            promoted: card.dataset.promoted === "1",
        };
    };

    const currentFilters = () => {
        const enteredPrice = numberFromText(fields.pret.value);

        return {
            marca: normalize(fields.marca.value),
            model: normalize(fields.model.value),
            pret: fields.moneda.value === "RON" ? enteredPrice / EUR_TO_RON : enteredPrice,
            an: Number(fields.an.value) || 0,
            combustibil: normalize(fields.combustibil.value),
            judet: normalize(fields.judet.value),
            pretMin: fields.moneda.value === "RON"
                ? numberFromText(fields.pretMin.value) / EUR_TO_RON
                : numberFromText(fields.pretMin.value),
            anDeLa: Number(fields.anDeLa.value) || 0,
            anPanaLa: Number(fields.anPanaLa.value) || 0,
            kmMax: numberFromText(fields.kmMax.value),
            putereMin: numberFromText(fields.putereMin.value),
            caroserie: normalize(fields.caroserie.value),
            transmisie: normalize(fields.transmisie.value),
            culoare: normalize(fields.culoare.value),
            vanzator: fields.vanzator.value,
        };
    };

    const updateAddress = () => {
        const params = new URLSearchParams();

        Object.entries(fields).forEach(([name, field]) => {
            if (field.value.trim()) params.set(name, field.value.trim());
        });
        if (showFavoritesOnly) params.set("favorites", "1");
        if (currentPage > 1) params.set("page", String(currentPage));

        const query = params.toString();
        history.replaceState(null, "", `masini.html${query ? `?${query}` : ""}`);
    };

    const assignStableOrder = () => {
        getCards().forEach((card, index) => {
            if (!card.dataset.defaultListingOrder) {
                card.dataset.defaultListingOrder = String(index);
            }
        });
    };

    const sortMatchedCards = () => {
        assignStableOrder();
        const mode = sortSelect.value;
        const cards = getCards();
        const matchedCards = cards.filter((card) => card.dataset.filterMatch === "1");
        const unmatchedCards = cards.filter((card) => card.dataset.filterMatch !== "1");

        matchedCards.sort((first, second) => {
            const a = cardValues(first);
            const b = cardValues(second);

            if (a.promoted !== b.promoted) return a.promoted ? -1 : 1;
            if (mode === "price-asc") return a.price - b.price;
            if (mode === "price-desc") return b.price - a.price;
            if (mode === "newest") return b.created - a.created;
            if (mode === "km-asc") return a.km - b.km;
            return Number(first.dataset.defaultListingOrder) - Number(second.dataset.defaultListingOrder);
        });

        [...matchedCards, ...unmatchedCards].forEach((card) => cardsContainer.appendChild(card));
    };

    const pageItems = (totalPages) => {
        if (totalPages <= 7) {
            return Array.from({ length: totalPages }, (_, index) => index + 1);
        }
        if (currentPage <= 4) return [1, 2, 3, 4, 5, "ellipsis", totalPages];
        if (currentPage >= totalPages - 3) {
            return [1, "ellipsis", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
        }
        return [1, "ellipsis", currentPage - 1, currentPage, currentPage + 1, "ellipsis", totalPages];
    };

    const findReturnCard = () => {
        if (!pendingReturnState) return null;
        return getCards().find((card) =>
            String(card.dataset.id) === String(pendingReturnState.listingId)) || null;
    };

    const restoreListingPosition = () => {
        if (!pendingReturnState || returnRestoreQueued) return false;

        const card = findReturnCard();
        if (!card || card.dataset.filterMatch !== "1") return false;

        const matchedCards = getCards().filter((item) => item.dataset.filterMatch === "1");
        const cardIndex = matchedCards.indexOf(card);
        if (cardIndex < 0) return false;

        const requiredPage = Math.floor(cardIndex / getPageSize()) + 1;
        if (currentPage !== requiredPage) {
            currentPage = requiredPage;
            renderPagination({ updateUrl: false, scroll: false, restorePosition: false });
        }

        returnRestoreQueued = true;
        window.clearTimeout(returnRestoreTimer);
        returnRestoreTimer = window.setTimeout(() => {
            window.requestAnimationFrame(() => {
                window.requestAnimationFrame(() => {
                    const liveCard = findReturnCard();
                    if (!liveCard || liveCard.hidden) {
                        returnRestoreQueued = false;
                        return;
                    }

                    const savedViewportTop = Number(pendingReturnState.cardViewportTop);
                    const fallbackTop = Math.max(16, (document.querySelector("header")?.offsetHeight || 0) + 16);
                    const viewportTop = Number.isFinite(savedViewportTop)
                        ? Math.max(fallbackTop, Math.min(savedViewportTop, window.innerHeight * 0.65))
                        : fallbackTop;
                    const absoluteTop = liveCard.getBoundingClientRect().top + window.scrollY;

                    window.scrollTo({
                        top: Math.max(0, absoluteTop - viewportTop),
                        left: 0,
                        behavior: "auto"
                    });

                    try { sessionStorage.removeItem(RETURN_STATE_KEY); } catch {}
                    pendingReturnState = null;
                    returnRestoreQueued = false;
                });
            });
        }, 40);
        return true;
    };

    const queueReturnRestoration = () => {
        if (!pendingReturnState) return;
        if (restoreListingPosition()) return;

        window.clearTimeout(returnRestoreTimer);
        returnRestoreTimer = window.setTimeout(() => {
            restoreListingPosition();
        }, 180);
    };

    const scrollToListingResults = () => {
        window.requestAnimationFrame(() => {
            document.querySelector(".listing-results")?.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        });
    };

    const renderPagination = ({ updateUrl = true, scroll = false, restorePosition = true } = {}) => {
        const cards = getCards();
        const matchedCards = cards.filter((card) => card.dataset.filterMatch === "1");
        const pageSize = getPageSize();
        activePageSize = pageSize;
        const totalPages = Math.ceil(matchedCards.length / pageSize);

        if (totalPages > 0) {
            currentPage = Math.min(Math.max(1, currentPage), totalPages);
        } else {
            currentPage = Math.max(1, currentPage);
        }

        const startIndex = (currentPage - 1) * pageSize;
        const endIndex = startIndex + pageSize;

        // Unele stiluri ale cardurilor folosesc `display:flex !important`, ceea ce poate
        // suprascrie atributul HTML `hidden`. Aplicăm și display inline cu prioritate
        // pentru ca fiecare pagină să conțină strict intervalul ei de anunțuri.
        const setCardVisible = (card, visible) => {
            card.hidden = !visible;
            if (visible) {
                card.style.removeProperty("display");
            } else {
                card.style.setProperty("display", "none", "important");
            }
        };

        cards.forEach((card) => setCardVisible(card, false));
        matchedCards.forEach((card, index) => {
            setCardVisible(card, index >= startIndex && index < endIndex);
        });

        pagination.replaceChildren();
        pagination.hidden = totalPages <= 1;

        if (totalPages > 1) {
            const createButton = (label, options = {}) => {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = label;
                button.disabled = Boolean(options.disabled);
                if (options.className) button.className = options.className;
                if (options.ariaLabel) button.setAttribute("aria-label", options.ariaLabel);
                if (options.current) button.setAttribute("aria-current", "page");
                if (Number.isInteger(options.page)) {
                    button.addEventListener("click", () => {
                        if (options.page === currentPage) return;
                        currentPage = options.page;
                        renderPagination({ updateUrl: true, scroll: true });
                    });
                }
                return button;
            };

            pagination.appendChild(createButton("‹", {
                page: currentPage - 1,
                disabled: currentPage === 1,
                ariaLabel: "Pagina anterioară"
            }));

            pageItems(totalPages).forEach((item) => {
                if (item === "ellipsis") {
                    pagination.appendChild(createButton("…", {
                        disabled: true,
                        ariaLabel: "Mai multe pagini"
                    }));
                    return;
                }
                pagination.appendChild(createButton(String(item), {
                    page: item,
                    current: item === currentPage,
                    className: item === currentPage ? "current-page" : "",
                    ariaLabel: `Pagina ${item}`
                }));
            });

            pagination.appendChild(createButton("›", {
                page: currentPage + 1,
                disabled: currentPage === totalPages,
                ariaLabel: "Pagina următoare"
            }));
        }

        if (updateUrl) updateAddress();
        if (scroll) scrollToListingResults();
        if (restorePosition) queueReturnRestoration();
    };

    const applyFilters = ({ updateUrl = true, scrollToResults = false, resetPage = true } = {}) => {
        const cards = getCards();
        const filters = currentFilters();
        const favorites = readFavorites();
        let matchedCount = 0;

        cards.forEach((card) => {
            const car = cardValues(card);
            const matches =
                (!filters.marca || car.name.startsWith(filters.marca)) &&
                (!filters.model || car.name.includes(filters.model)) &&
                (!filters.pret || car.price <= filters.pret) &&
                (!filters.an || car.year === filters.an) &&
                (!filters.combustibil || car.fuel === filters.combustibil) &&
                (!filters.judet || car.location === filters.judet) &&
                (!filters.pretMin || car.price >= filters.pretMin) &&
                (!filters.anDeLa || car.year >= filters.anDeLa) &&
                (!filters.anPanaLa || car.year <= filters.anPanaLa) &&
                (!filters.kmMax || car.km <= filters.kmMax) &&
                (!filters.putereMin || car.power >= filters.putereMin) &&
                (!filters.caroserie || car.body === filters.caroserie) &&
                (!filters.transmisie || car.transmission === filters.transmisie) &&
                (!filters.culoare || car.color.includes(filters.culoare)) &&
                (!filters.vanzator || car.sellerType === filters.vanzator) &&
                (!showFavoritesOnly || favorites.has(String(card.dataset.id)));

            card.dataset.filterMatch = matches ? "1" : "0";
            if (matches) matchedCount += 1;
        });

        if (resetPage) currentPage = 1;
        resultsCount.textContent = matchedCount;
        noResults.classList.toggle("visible", matchedCount === 0);
        sortMatchedCards();
        renderPagination({ updateUrl, scroll: scrollToResults });
    };

    const readAddress = () => {
        const params = new URLSearchParams(window.location.search);

        Object.entries(fields).forEach(([name, field]) => {
            const value = params.get(name);
            if (value !== null) field.value = value;
        });
        currentPage = Math.max(1, Number(params.get("page")) || 1);
    };

    applyButton.addEventListener("click", () =>
        applyFilters({ scrollToResults: true, resetPage: true })
    );

    const setAdvancedOpen = (open) => {
        advancedPanel.hidden = !open;
        advancedToggle.setAttribute("aria-expanded", String(open));
        advancedToggle.classList.toggle("active", open);
        advancedToggle.querySelector("span").textContent = open ? "−" : "＋";
    };

    advancedToggle.addEventListener("click", () => setAdvancedOpen(advancedPanel.hidden));
    document.getElementById("closeAdvancedFilters").addEventListener("click", () => setAdvancedOpen(false));

    resetButton.addEventListener("click", () => {
        Object.values(fields).forEach((field) => {
            field.value = "";
            field.dispatchEvent(new Event("input", { bubbles: true }));
            field.dispatchEvent(new Event("change", { bubbles: true }));
        });
        fields.moneda.value = "EUR";
        fields.moneda.dispatchEvent(new Event("change", { bubbles: true }));
        sortSelect.selectedIndex = 0;
        sortSelect.dispatchEvent(new Event("change", { bubbles: true }));
        showFavoritesOnly = false;
        currentPage = 1;
        favoritesOnlyButton.classList.remove("active");
        favoritesOnlyButton.setAttribute("aria-pressed", "false");
        favoritesOnlyButton.textContent = "♡ Doar favorite";
        setAdvancedOpen(false);
        const saveFeedback = document.getElementById("saveSearchFeedback");
        if (saveFeedback) {
            saveFeedback.hidden = true;
            saveFeedback.textContent = "";
        }
        document.dispatchEvent(new CustomEvent("rocarviofiltersreset"));
        applyFilters({ updateUrl: false, resetPage: true });
        history.replaceState(null, "", "masini.html");
    });

    favoritesOnlyButton.addEventListener("click", () => {
        showFavoritesOnly = !showFavoritesOnly;
        favoritesOnlyButton.classList.toggle("active", showFavoritesOnly);
        favoritesOnlyButton.setAttribute("aria-pressed", String(showFavoritesOnly));
        favoritesOnlyButton.textContent = showFavoritesOnly
            ? "♥ Se afișează favoritele"
            : "♡ Doar favorite";
        applyFilters({ resetPage: true });
    });

    window.addEventListener("favoriteschange", () => {
        if (showFavoritesOnly) {
            applyFilters({ updateUrl: false, resetPage: false });
        }
    });

    window.addEventListener("rocarviolistingsrendered", () => {
        window.setTimeout(() => {
            applyFilters({ updateUrl: false, resetPage: false });
        }, 120);
    });

    // Dimensiunea paginii rămâne 20 pe telefon, tabletă și desktop.

    sortSelect.addEventListener("change", () => {
        currentPage = 1;
        sortMatchedCards();
        renderPagination({ updateUrl: true, scroll: false });
    });

    fields.model.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            applyFilters({ scrollToResults: true, resetPage: true });
        }
    });

    window.addEventListener("pageshow", (event) => {
        if (event.persisted || navigationIsBackForward()) {
            if (prepareReturnState(true)) queueReturnRestoration();
        }
    });

    prepareReturnState(false);
    readAddress();
    const addressParams = new URLSearchParams(window.location.search);
    if (["pretMin", "anDeLa", "anPanaLa", "kmMax", "putereMin", "caroserie", "transmisie", "culoare", "vanzator"]
        .some((name) => addressParams.has(name))) {
        setAdvancedOpen(true);
    }
    if (addressParams.get("favorites") === "1" || addressParams.get("favorite") === "1") {
        showFavoritesOnly = true;
        favoritesOnlyButton.classList.add("active");
        favoritesOnlyButton.setAttribute("aria-pressed", "true");
        favoritesOnlyButton.textContent = "♥ Se afișează favoritele";
    }

    applyFilters({ updateUrl: false, resetPage: false });
    window.setTimeout(() => {
        applyFilters({ updateUrl: false, resetPage: false });
    }, 240);
})();
