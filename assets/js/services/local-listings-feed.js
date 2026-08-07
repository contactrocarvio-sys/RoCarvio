import { isPublicListing, nextListingExpiry } from "./listing-lifecycle.js";

(() => {
    const EUR_TO_RON = 5;
    const MAX_TIMER_DELAY = 2_147_000_000;
    const TEST_LISTING_IDS = new Set([
        "audi-rs5",
        "bmw-m3",
        "volkswagen-golf-r",
        "mercedes-c200"
    ]);
    const listingContainer = document.querySelector(".listing-cards");
    const homeContainer = document.querySelector(".recomandate .cards");
    if (!listingContainer && !homeContainer) return;

    let lastRenderSignature = "";
    let renderTimer = null;
    let initialFallbackTimer = null;
    let hardFallbackTimer = null;
    let expiryTimer = null;
    let listingsDataReady = Boolean(window.RoCarvioListingsReady);

    const readListings = () => {
        let listings = [];
        try {
            const now = Date.now();
            const sourceListings = Array.isArray(window.RoCarvioListings)
                ? window.RoCarvioListings
                : JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
            let deletedIds = new Set();
            try {
                const deleted = JSON.parse(localStorage.getItem("rocarvioDeletedListingIds") || "{}");
                deletedIds = new Set(Array.isArray(deleted) ? deleted.map(String) : Object.keys(deleted || {}));
            } catch {
                deletedIds = new Set();
            }
            listings = sourceListings
                .filter((listing) => !deletedIds.has(String(listing?.id || "")))
                .filter((listing) => !TEST_LISTING_IDS.has(String(listing?.id || "")))
                .filter((listing) => isPublicListing(listing, now))
                .sort((first, second) => {
                    const firstPromoted = new Date(first.promotedUntil || 0).getTime() > now ? 1 : 0;
                    const secondPromoted = new Date(second.promotedUntil || 0).getTime() > now ? 1 : 0;
                    if (firstPromoted !== secondPromoted) return secondPromoted - firstPromoted;
                    return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
                });
        } catch {
            listings = [];
        }
        return listings;
    };

    const normalizedFuel = (fuel) => {
        if (fuel === "Diesel") return "Motorină";
        if (fuel === "Plug-in hybrid") return "Plug-in Hybrid";
        return fuel;
    };

    const euroPrice = (listing) =>
        listing.currency === "RON" ? Number(listing.price) / EUR_TO_RON : Number(listing.price);

    const listingPhotoSources = (listing = {}) => {
        const values = [];
        [listing.photos, listing.images, listing.imageUrls, listing.photoUrls].forEach((collectionValue) => {
            if (Array.isArray(collectionValue)) values.push(...collectionValue);
        });
        values.push(listing.photo, listing.image, listing.imageUrl);
        const unique = [...new Set(values.filter((source) => typeof source === "string" && source.trim()))];
        const real = unique.filter((source) => source !== "assets/img/Hero nou.webp"
            && !source.endsWith("/Imagini/Hero%20nou.webp"));
        return real.length ? real : unique;
    };
    const firstListingPhoto = (listing) => listingPhotoSources(listing)[0] || "assets/img/Hero nou.webp";
    const isPlaceholderPhoto = (source = "") => {
        const value = String(source || "").trim();
        return !value || value === "assets/img/Hero nou.webp" || value.endsWith("/Imagini/Hero%20nou.webp");
    };

    const photoSignature = (source = "") => {
        const value = String(source || "");
        return `${value.length}:${value.slice(0, 70)}:${value.slice(-35)}`;
    };

    const hydrateCardPhoto = async (image, listingId) => {
        try {
            let firebaseApi = window.RoCarvioFirebase;
            if (!firebaseApi?.getListing) {
                firebaseApi = await new Promise((resolve, reject) => {
                    const timeout = window.setTimeout(() => reject(new Error("Firebase indisponibil")), 5000);
                    window.addEventListener("rocarviofirebasebridge", (event) => {
                        window.clearTimeout(timeout);
                        resolve(event.detail);
                    }, { once: true });
                });
            }
            const fullListing = await firebaseApi.getListing(listingId);
            const source = firstListingPhoto(fullListing || {});
            if (!isPlaceholderPhoto(source)) image.src = source;
        } catch {
            // Fotografia principală rămâne cea din cache sau imaginea de rezervă.
        }
    };

    const cardSignature = (listing, isListingPage) => JSON.stringify([
        String(listing.id),
        listing.title || "",
        listing.brand || "",
        listing.model || "",
        Number(listing.year) || 0,
        Number(listing.mileage) || 0,
        listing.fuel || "",
        Number(listing.price) || 0,
        listing.currency || "EUR",
        Number(listing.power) || 0,
        listing.transmission || "",
        listing.county || "",
        listing.status || "Activ",
        listing.promotedUntil || "",
        listing.createdAt || "",
        photoSignature(firstListingPhoto(listing)),
        isListingPage ? 1 : 0
    ]);

    const createCard = (listing, isListingPage) => {
        const card = document.createElement(isListingPage ? "article" : "div");
        const fuel = normalizedFuel(listing.fuel);
        const priceEur = euroPrice(listing);
        const imageSource = firstListingPhoto(listing);
        card.className = "card local-feed-card";
        card.dataset.renderSignature = cardSignature(listing, isListingPage);
        Object.assign(card.dataset, {
            id: String(listing.id),
            name: `${listing.brand || ""} ${listing.model || ""}`.trim() || listing.title,
            price: `${Math.round(priceEur)} €`,
            year: String(listing.year || ""),
            km: `${listing.mileage || 0} km`,
            fuel,
            location: listing.county || "",
            power: listing.power ? `${listing.power} CP` : "",
            transmission: listing.transmission || "",
            image: imageSource,
            equipment: JSON.stringify(Array.isArray(listing.equipment) ? listing.equipment : []),
            created: listing.createdAt || "",
            promoted: new Date(listing.promotedUntil || 0).getTime() > Date.now() ? "1" : "0",
        });

        const favorite = document.createElement("button");
        favorite.type = "button";
        favorite.className = "favorite";
        favorite.textContent = "♡";
        favorite.setAttribute("aria-pressed", "false");
        favorite.setAttribute("aria-label", `Adaugă ${listing.title || "mașina"} la favorite`);
        card.appendChild(favorite);

        const listingAge = Date.now() - new Date(listing.createdAt || 0).getTime();
        const isPromoted = new Date(listing.promotedUntil || 0).getTime() > Date.now();
        if (listing.status === "Rezervat") {
            const badge = document.createElement("div");
            badge.className = "badge rezervat";
            badge.textContent = "REZERVAT";
            card.appendChild(badge);
        } else if (isPromoted) {
            const badge = document.createElement("div");
            badge.className = "badge promovat";
            badge.textContent = "PROMOVAT";
            card.appendChild(badge);
        } else if (listingAge >= 0 && listingAge <= 2 * 24 * 60 * 60 * 1000) {
            const badge = document.createElement("div");
            badge.className = "badge nou";
            badge.textContent = "NOU";
            card.appendChild(badge);
        }

        const image = document.createElement("img");
        image.src = imageSource;
        image.alt = listing.title || "Anunț auto";
        image.loading = "lazy";
        image.decoding = "async";
        image.className = "uniform-listing-image";
        image.addEventListener("error", () => {
            if (image.dataset.fallbackApplied) return;
            image.dataset.fallbackApplied = "true";
            image.src = "assets/img/Hero nou.webp";
        });
        if (isPlaceholderPhoto(imageSource)) void hydrateCardPhoto(image, listing.id);

        const content = document.createElement("div");
        content.className = "card-content";
        const title = document.createElement("h3");
        title.textContent = listing.title || "Anunț auto";
        const owner = document.createElement("p");
        owner.className = "dealer-card-owner";
        owner.textContent = listing.ownerName || "Vanzator RoCarvio";
        const subtitle = document.createElement("p");
        subtitle.textContent = [
            listing.year,
            Number(listing.mileage || 0) ? `${Number(listing.mileage).toLocaleString("ro-RO")} km` : "",
            fuel,
        ].filter(Boolean).join(" • ");
        const price = document.createElement("h4");
        price.textContent = `${Math.round(priceEur).toLocaleString("ro-RO")} €`;
        const specs = document.createElement("div");
        specs.className = "specs";
        [listing.power ? `${listing.power} CP` : "", listing.transmission || "", listing.county || ""]
            .filter(Boolean)
            .forEach((text) => {
                const item = document.createElement("span");
                item.textContent = text;
                specs.appendChild(item);
            });

        const details = document.createElement("a");
        details.href = `anunt.html?id=${encodeURIComponent(listing.id)}`;
        details.className = isListingPage ? "details-link" : "";
        const detailsButton = document.createElement("button");
        detailsButton.type = "button";
        detailsButton.textContent = "Vezi detalii";
        details.appendChild(detailsButton);

        if (isListingPage) {
            const actions = document.createElement("div");
            actions.className = "card-actions";
            const compare = document.createElement("button");
            compare.type = "button";
            compare.className = "compare-btn";
            compare.textContent = "Compară";
            compare.setAttribute("aria-pressed", "false");
            actions.append(details, compare);
            content.append(title, owner, subtitle, price, specs, actions);
        } else {
            content.append(title, owner, subtitle, price, specs, details);
        }
        card.append(image, content);
        return card;
    };

    const reconcileContainer = (container, listings, isListingPage) => {
        if (!container) return false;
        const desiredIds = new Set(listings.map((listing) => String(listing.id)));
        let changed = false;

        container.querySelectorAll(":scope > .local-feed-card").forEach((card) => {
            if (!desiredIds.has(String(card.dataset.id))) {
                card.remove();
                changed = true;
            }
        });

        const existingById = new Map(
            [...container.querySelectorAll(":scope > .local-feed-card")]
                .map((card) => [String(card.dataset.id), card])
        );
        let cursor = container.firstElementChild;

        listings.forEach((listing) => {
            const id = String(listing.id);
            const signature = cardSignature(listing, isListingPage);
            let card = existingById.get(id);

            if (!card) {
                card = createCard(listing, isListingPage);
                changed = true;
            } else if (card.dataset.renderSignature !== signature) {
                const replacement = createCard(listing, isListingPage);
                const wasCursor = card === cursor;
                card.replaceWith(replacement);
                card = replacement;
                if (wasCursor) cursor = card;
                changed = true;
            }

            if (card !== cursor) {
                container.insertBefore(card, cursor);
                changed = true;
            }
            cursor = card.nextElementSibling;
        });

        return changed;
    };

    const finishHomeInitialLoad = (force = false) => {
        if (!homeContainer) return;
        const hasRenderedCards = homeContainer.querySelector(":scope > .local-feed-card");
        if (!force && !listingsDataReady && !hasRenderedCards) return;
        homeContainer.dataset.loaded = "true";
        homeContainer.setAttribute("aria-busy", "false");
        document.body.classList.remove("home-loading");
        window.clearTimeout(hardFallbackTimer);
    };

    const dispatchListingsRendered = () => {
        window.requestAnimationFrame(() => {
            window.dispatchEvent(new CustomEvent("rocarviolistingsrendered", {
                detail: { source: "local-listings-feed" }
            }));
        });
    };

    const renderListings = () => {
        const listings = readListings();
        const nextExpiry = nextListingExpiry(listings);
        window.clearTimeout(expiryTimer);
        if (nextExpiry) {
            expiryTimer = window.setTimeout(() => {
                if (Date.now() >= nextExpiry) lastRenderSignature = "";
                renderListings();
            }, Math.min(MAX_TIMER_DELAY, Math.max(0, nextExpiry - Date.now() + 50)));
        }
        const signature = JSON.stringify(listings.map((listing) => cardSignature(listing, true)));
        if (signature === lastRenderSignature) {
            finishHomeInitialLoad();
            return;
        }
        lastRenderSignature = signature;

        const listingChanged = reconcileContainer(listingContainer, listings, true);
        const homeChanged = reconcileContainer(homeContainer, listings.slice(0, 4), false);
        finishHomeInitialLoad();
        if (listingChanged || homeChanged) {
            dispatchListingsRendered();
        }
    };

    const scheduleRender = (delay = 220) => {
        window.clearTimeout(renderTimer);
        renderTimer = window.setTimeout(renderListings, delay);
    };

    const renderWhenListingsReady = () => {
        listingsDataReady = true;
        window.clearTimeout(initialFallbackTimer);
        scheduleRender(60);
    };

    if (homeContainer) homeContainer.setAttribute("aria-busy", "true");
    // Randăm imediat cache-ul o singură dată. Snapshotul Firestore va reconcilia
    // doar diferențele, fără un al doilea fallback care reconstruiește feedul.
    renderListings();
    initialFallbackTimer = window.setTimeout(() => {
        if (!listingsDataReady) finishHomeInitialLoad(true);
    }, 1800);
    hardFallbackTimer = window.setTimeout(() => {
        renderListings();
        finishHomeInitialLoad(true);
    }, 8000);
    window.addEventListener("rocarviolistingsready", renderWhenListingsReady);
    window.addEventListener("rocarviofirebasechange", (event) => {
        if (event.detail?.resource === "listings" && event.detail?.changed !== false) {
            scheduleRender(260);
        }
    });

    if (window.RoCarvioListingsReady) renderWhenListingsReady();
    import("./dealer-verification.js?v=20260801-2");
})();
