(() => {
    const STORAGE_KEY = "rocarvioRecentlyViewedByUser";
    const GUEST_KEY = "local-guest";
    const TEST_LISTING_IDS = new Set([
        "audi-rs5",
        "bmw-m3",
        "volkswagen-golf-r",
        "mercedes-c200"
    ]);

    const parse = (key, fallback) => {
        try {
            return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
        } catch {
            return fallback;
        }
    };

    const normalizeEmail = (value = "") => String(value).trim().toLowerCase();
    const currentOwner = () =>
        normalizeEmail(parse("rocarvioLocalSession", null)?.email) || GUEST_KEY;
    const matchingOwnerKey = (records, owner) =>
        Object.keys(records || {}).find((key) => normalizeEmail(key) === owner) || owner;
    const viewedTime = (item) => {
        const value = new Date(item?.viewedAt || 0).getTime();
        return Number.isFinite(value) ? value : 0;
    };
    const mergeItems = (...groups) => {
        const byId = new Map();
        groups.flat().forEach((item) => {
            if (!item?.id) return;
            const id = String(item.id);
            const previous = byId.get(id);
            if (!previous || viewedTime(item) >= viewedTime(previous)) {
                byId.set(id, { ...(previous || {}), ...item, id });
            }
        });
        return [...byId.values()]
            .sort((first, second) => viewedTime(second) - viewedTime(first))
            .slice(0, 8);
    };

    const section = document.getElementById("recentlyViewedSection");
    const grid = document.getElementById("recentlyViewedGrid");
    const clear = document.getElementById("clearRecentlyViewed");
    if (!section || !grid || !clear) return;

    let lastRenderSignature = null;
    let renderTimer = null;

    const readItems = () => {
        const records = parse(STORAGE_KEY, {});
        const owner = currentOwner();
        const ownerKey = matchingOwnerKey(records, owner);
        let items = Array.isArray(records[ownerKey]) ? records[ownerKey] : [];

        // Dacă pagina anunțului s-a deschis înainte ca sesiunea Firebase să fie
        // restaurată, istoricul a fost salvat temporar ca vizitator. Îl mutăm
        // automat în cont imediat ce sesiunea devine disponibilă.
        if (owner !== GUEST_KEY) {
            const guestKey = matchingOwnerKey(records, GUEST_KEY);
            const guestItems = Array.isArray(records[guestKey]) ? records[guestKey] : [];
            if (guestItems.length) {
                items = mergeItems(items, guestItems);
                records[owner] = items;
                if (guestKey !== owner) delete records[guestKey];
                if (ownerKey !== owner && ownerKey !== guestKey) delete records[ownerKey];
                localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
            }
        }

        return items
            .filter((item) => !TEST_LISTING_IDS.has(String(item?.id || "")))
            .slice(0, 8);
    };

    const normalizedFuel = (fuel = "") => {
        if (fuel === "Diesel") return "Motorină";
        if (fuel === "Plug-in hybrid") return "Plug-in Hybrid";
        return fuel;
    };

    const isPlaceholderImage = (source = "") => {
        const value = String(source || "").trim();
        return !value || value === "assets/img/Hero nou.webp" || value.endsWith("/Imagini/Hero%20nou.webp");
    };
    const firstPhoto = (photos) => (Array.isArray(photos)
        ? photos.find((photo) => typeof photo === "string" && photo.trim())
        : "") || "";

    const isVisibleListing = (listing) =>
        listing && ["Activ", "Rezervat"].includes(listing.status || "Activ");

    const resolveItem = (item, availableListings) => {
        const sourceListing = availableListings.find((listing) =>
            String(listing.id) === String(item.id) && isVisibleListing(listing)
        );
        if (!sourceListing) return null;
        const sourcePhoto = firstPhoto(sourceListing.photos);
        const storedPhoto = item.image || "";
        const image = !isPlaceholderImage(sourcePhoto)
            ? sourcePhoto
            : !isPlaceholderImage(storedPhoto) ? storedPhoto : "assets/img/Hero nou.webp";
        return {
            ...sourceListing,
            id: String(sourceListing.id),
            title: sourceListing.title || "Anunț auto",
            image,
            year: sourceListing.year || "",
            mileage: Number(sourceListing.mileage || 0),
            fuel: normalizedFuel(sourceListing.fuel || ""),
            price: Number(sourceListing.price || 0),
            currency: sourceListing.currency || "EUR",
            power: sourceListing.power || "",
            transmission: sourceListing.transmission || "",
            location: sourceListing.county || sourceListing.city || "",
            county: sourceListing.county || "",
            city: sourceListing.city || "",
            ownerName: sourceListing.ownerName || "Vânzător RoCarvio",
            status: sourceListing.status || "Activ",
            promotedUntil: sourceListing.promotedUntil || null,
            createdAt: sourceListing.createdAt || "",
            viewedAt: item.viewedAt || "",
        };
    };

    const persistValidHistory = (validItems) => {
        const records = parse(STORAGE_KEY, {});
        const owner = currentOwner();
        const ownerKey = matchingOwnerKey(records, owner);
        const previous = Array.isArray(records[ownerKey]) ? records[ownerKey] : [];
        if (JSON.stringify(previous) === JSON.stringify(validItems)) return;
        if (ownerKey !== owner) delete records[ownerKey];
        if (validItems.length) records[owner] = validItems;
        else delete records[owner];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    };

    const itemSignature = (item) => JSON.stringify([
        item.id,
        item.title,
        item.image,
        item.year,
        item.mileage,
        item.fuel,
        item.price,
        item.currency,
        item.power,
        item.transmission,
        item.location,
        item.createdAt,
        item.viewedAt,
    ]);

    const euroPrice = (item) => item.currency === "RON"
        ? Number(item.price || 0) / 5
        : Number(item.price || 0);

    const createCard = (item) => {
        const card = document.createElement("div");
        card.className = "card local-feed-card recently-viewed-card";
        const priceEur = euroPrice(item);
        Object.assign(card.dataset, {
            id: item.id,
            name: item.title,
            price: `${Math.round(priceEur)} €`,
            year: String(item.year),
            km: `${item.mileage} km`,
            fuel: item.fuel,
            location: item.location,
            power: item.power ? `${item.power} CP` : "",
            transmission: item.transmission,
            image: item.image,
            equipment: JSON.stringify(Array.isArray(item.equipment) ? item.equipment : []),
            created: item.createdAt || "",
            promoted: new Date(item.promotedUntil || 0).getTime() > Date.now() ? "1" : "0",
        });

        const favorite = document.createElement("button");
        favorite.type = "button";
        favorite.className = "favorite";
        favorite.textContent = "♡";
        favorite.setAttribute("aria-pressed", "false");
        favorite.setAttribute("aria-label", `Adaugă ${item.title} la favorite`);
        card.appendChild(favorite);

        const listingAge = Date.now() - new Date(item.createdAt || 0).getTime();
        const isPromoted = new Date(item.promotedUntil || 0).getTime() > Date.now();
        if (item.status === "Rezervat") {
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
        image.src = item.image;
        image.alt = item.title;
        image.loading = "lazy";
        image.decoding = "async";
        image.className = "uniform-listing-image";
        image.addEventListener("error", () => {
            if (!image.src.includes("Hero%20nou.webp") && !image.src.endsWith("assets/img/Hero nou.webp")) {
                image.src = "assets/img/Hero nou.webp";
            }
        }, { once: true });

        const content = document.createElement("div");
        content.className = "card-content";

        const title = document.createElement("h3");
        title.textContent = item.title;

        const owner = document.createElement("p");
        owner.className = "dealer-card-owner";
        owner.textContent = item.ownerName || "Vânzător RoCarvio";

        const subtitle = document.createElement("p");
        subtitle.textContent = [
            item.year,
            item.mileage ? `${item.mileage.toLocaleString("ro-RO")} km` : "",
            item.fuel,
        ].filter(Boolean).join(" • ");

        const priceElement = document.createElement("h4");
        priceElement.textContent = `${Math.round(priceEur).toLocaleString("ro-RO")} €`;

        const specs = document.createElement("div");
        specs.className = "specs";
        [item.power ? `${item.power} CP` : "", item.transmission, item.location]
            .filter(Boolean)
            .forEach((value) => {
                const spec = document.createElement("span");
                spec.textContent = value;
                specs.appendChild(spec);
            });

        const details = document.createElement("a");
        details.href = `anunt.html?id=${encodeURIComponent(item.id)}`;
        const detailsButton = document.createElement("button");
        detailsButton.type = "button";
        detailsButton.textContent = "Vezi detalii";
        details.appendChild(detailsButton);

        content.append(title, owner, subtitle, priceElement, specs, details);
        card.append(image, content);
        return card;
    };

    const render = () => {
        let availableListings = Array.isArray(window.RoCarvioListings)
            ? window.RoCarvioListings
            : [];
        if (!availableListings.length) {
            try {
                const stored = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
                availableListings = Array.isArray(stored) ? stored : [];
            } catch {
                availableListings = [];
            }
        }

        const historyItems = readItems();
        const resolvedItems = historyItems
            .map((item) => resolveItem(item, availableListings))
            .filter(Boolean)
            .slice(0, 3);
        if (window.RoCarvioListingsReady === true) {
            const validIds = new Set(resolvedItems.map((item) => String(item.id)));
            persistValidHistory(historyItems.filter((item) => validIds.has(String(item.id))).slice(0, 3));
        }
        const signature = JSON.stringify(resolvedItems.map(itemSignature));
        section.hidden = resolvedItems.length === 0;
        section.setAttribute("aria-hidden", resolvedItems.length === 0 ? "true" : "false");
        if (signature === lastRenderSignature) return;
        lastRenderSignature = signature;

        const fragment = document.createDocumentFragment();
        resolvedItems.forEach((item) => fragment.appendChild(createCard(item)));
        grid.replaceChildren(fragment);

        window.dispatchEvent(new CustomEvent("rocarviolistingsrendered", {
            detail: { source: "recently-viewed" }
        }));
    };

    const removeListingFromHistory = (listingId) => {
        const id = String(listingId || "");
        if (!id) return;
        const records = parse(STORAGE_KEY, {});
        let changed = false;
        Object.keys(records).forEach((key) => {
            if (!Array.isArray(records[key])) return;
            const next = records[key].filter((item) => String(item?.id || "") !== id);
            if (next.length === records[key].length) return;
            changed = true;
            if (next.length) records[key] = next;
            else delete records[key];
        });
        if (!changed) return;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
        scheduleRender(0);
    };

    const scheduleRender = (delay = 60) => {
        window.clearTimeout(renderTimer);
        renderTimer = window.setTimeout(render, delay);
    };

    clear.addEventListener("click", () => {
        const records = parse(STORAGE_KEY, {});
        const owner = currentOwner();
        const ownerKey = matchingOwnerKey(records, owner);
        delete records[ownerKey];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
        lastRenderSignature = null;
        scheduleRender(0);
    });

    window.addEventListener("pageshow", () => scheduleRender(0));
    window.addEventListener("storage", (event) => {
        if (!event.key || [STORAGE_KEY, "rocarvioLocalSession", "rocarvioLocalListings"].includes(event.key)) {
            scheduleRender();
        }
    });
    window.addEventListener("rocarviorecentlyviewedchange", () => scheduleRender(0));
    window.addEventListener("rocarviolistingremoved", (event) => removeListingFromHistory(event.detail?.listingId));
    window.addEventListener("rocarviofirebasesessionupdated", () => scheduleRender(0));
    window.addEventListener("rocarviofirebasebootstrapupdated", () => scheduleRender(0));
    window.addEventListener("rocarviofirebasechange", (event) => {
        if (["userData", "listings"].includes(event.detail?.resource)) scheduleRender();
    });
    window.addEventListener("rocarviofirebasedataready", () => scheduleRender(0));
    window.addEventListener("rocarviolistingsready", () => scheduleRender());

    // Afișăm imediat istoricul local. Firebase poate completa ulterior datele,
    // fără ca secțiunea să dispară între cele două etape.
    render();
})();
