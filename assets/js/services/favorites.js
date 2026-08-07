(() => {
    const STORAGE_KEY = "rocarvioFavoriteCarsByUser";
    const LEGACY_KEY = "rocarvioFavoriteCars";
    let lastFavoritesSignature = null;

    const parse = (key, fallback) => {
        try {
            return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
        } catch {
            return fallback;
        }
    };

    const normalizeEmail = (value = "") => String(value).trim().toLowerCase();
    const currentEmail = () =>
        normalizeEmail(parse("rocarvioLocalSession", null)?.email);
    const matchingOwnerKey = (records, email) =>
        Object.keys(records || {}).find((key) => normalizeEmail(key) === email) || email;

    const readFavorites = () => {
        const email = currentEmail();
        if (!email) return new Set();
        const allFavorites = parse(STORAGE_KEY, {});
        const ownerKey = matchingOwnerKey(allFavorites, email);
        if (!Array.isArray(allFavorites[ownerKey])) {
            const legacy = parse(LEGACY_KEY, []);
            allFavorites[email] = Array.isArray(legacy) ? legacy : [];
            localStorage.setItem(STORAGE_KEY, JSON.stringify(allFavorites));
            localStorage.removeItem(LEGACY_KEY);
        }
        const favorites = new Set(allFavorites[ownerKey] || allFavorites[email] || []);
        if (favorites.delete("audi-a5")) favorites.add("audi-rs5");
        return favorites;
    };

    const writeFavorites = (favorites) => {
        const email = currentEmail();
        if (!email) return;
        const allFavorites = parse(STORAGE_KEY, {});
        const previousKey = matchingOwnerKey(allFavorites, email);
        if (previousKey !== email) delete allFavorites[previousKey];
        allFavorites[email] = [...favorites];
        localStorage.setItem(STORAGE_KEY, JSON.stringify(allFavorites));
    };

    const visibleListingIds = (listings) => new Set(
        (Array.isArray(listings) ? listings : [])
            .filter((listing) => listing?.id && ["Activ", "Rezervat"].includes(listing.status || "Activ"))
            .map((listing) => String(listing.id))
    );

    const pruneUnavailableFavorites = (listings) => {
        const availableIds = visibleListingIds(listings);
        const favorites = readFavorites();
        const validFavorites = new Set([...favorites].filter((id) => availableIds.has(String(id))));
        if (validFavorites.size === favorites.size) return false;
        writeFavorites(validFavorites);
        return true;
    };

    const render = ({ notify = false } = {}) => {
        const favorites = readFavorites();
        const signature = JSON.stringify([...favorites].sort());
        const favoritesChanged = signature !== lastFavoritesSignature;
        lastFavoritesSignature = signature;

        document.querySelectorAll(".favorite").forEach((button) => {
            const card = button.closest(".card");
            if (!card?.dataset.id) return;
            const carId = card.dataset.id;
            const carName = card.dataset.name || card.querySelector("h3")?.textContent || "mașina";
            const isFavorite = favorites.has(carId);
            button.classList.toggle("active", isFavorite);
            button.setAttribute("aria-pressed", String(isFavorite));
            button.textContent = isFavorite ? "♥" : "♡";
            button.setAttribute(
                "aria-label",
                `${isFavorite ? "Elimină" : "Adaugă"} ${carName} ${isFavorite ? "din" : "la"} favorite`
            );
        });
        document.querySelectorAll(".favorites-count").forEach((counter) => {
            counter.textContent = favorites.size;
        });

        if (notify && favoritesChanged) {
            window.dispatchEvent(new CustomEvent("favoriteschange", {
                detail: { source: "sync" }
            }));
        }
        return favoritesChanged;
    };

    const removeFavorite = (listingId) => {
        const id = String(listingId || "");
        if (!id) return false;
        const favorites = readFavorites();
        if (!favorites.delete(id)) return false;
        writeFavorites(favorites);
        render();
        window.dispatchEvent(new CustomEvent("favoriteschange", {
            detail: { favorites: [...favorites], removedId: id }
        }));
        return true;
    };

    document.addEventListener("click", (event) => {
        const button = event.target.closest(".favorite");
        if (!button) return;
        if (!currentEmail()) {
            event.preventDefault();
            window.location.href = `login.html?next=${encodeURIComponent(window.location.href)}`;
            return;
        }
        const card = button.closest(".card");
        if (!card?.dataset.id) return;
        const favorites = readFavorites();
        if (favorites.has(card.dataset.id)) favorites.delete(card.dataset.id);
        else favorites.add(card.dataset.id);
        writeFavorites(favorites);
        render();
        window.dispatchEvent(new CustomEvent("favoriteschange", {
            detail: { source: "user" }
        }));
    });

    window.addEventListener("storage", (event) => {
        if (!event.key || [STORAGE_KEY, LEGACY_KEY, "rocarvioLocalSession"].includes(event.key)) {
            render({ notify: true });
        }
    });
    window.addEventListener("rocarviolistingsrendered", () => render());
    window.addEventListener("rocarviolistingremoved", (event) => removeFavorite(event.detail?.listingId));
    window.addEventListener("rocarviolistingsready", (event) => {
        pruneUnavailableFavorites(event.detail?.listings || window.RoCarvioListings || []);
        render({ notify: true });
    });
    window.addEventListener("rocarviofirebasechange", (event) => {
        if (event.detail?.resource === "listings") {
            pruneUnavailableFavorites(event.detail?.listings || window.RoCarvioListings || []);
            render({ notify: true });
        } else if (event.detail?.resource === "userData" && event.detail?.changed !== false) {
            render({ notify: true });
        }
    });
    render();
})();
