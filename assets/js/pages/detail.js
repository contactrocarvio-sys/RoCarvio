(() => {
    const FAVORITES_KEY = "rocarvioFavoriteCarsByUser";
    const parse = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
    };
    const owner = parse("rocarvioLocalSession", null)?.email || "";
    const mainImage = document.getElementById("mainCarImage");
    const thumbnails = [...document.querySelectorAll(".detail-thumbnails button")];
    const lightbox = document.getElementById("imageLightbox");
    const lightboxImage = document.getElementById("lightboxImage");
    const openGallery = document.getElementById("openGallery");
    const closeGallery = document.getElementById("closeGallery");
    const favoriteButton = document.getElementById("detailFavorite");
    const favoriteCounters = [...document.querySelectorAll(".favorites-count")];
    const sellerButton = document.getElementById("showSeller");
    const sellerContact = document.getElementById("sellerContact");
    const sellerMessageForm = document.getElementById("sellerMessageForm");
    const messageFeedback = document.getElementById("messageFeedback");
    const carId = document.body.dataset.id;

    const readFavorites = () => {
        try {
            const favoritesByUser = parse(FAVORITES_KEY, {});
            const favorites = favoritesByUser[owner];
            return new Set(Array.isArray(favorites) ? favorites : []);
        } catch {
            return new Set();
        }
    };

    const renderFavorite = () => {
        const favorites = readFavorites();
        const active = favorites.has(carId);

        favoriteButton.classList.toggle("active", active);
        favoriteButton.setAttribute("aria-pressed", String(active));
        favoriteButton.textContent = active ? "♥" : "♡";
        favoriteButton.setAttribute(
            "aria-label",
            `${active ? "Elimină" : "Adaugă"} Audi RS5 ${active ? "din" : "la"} favorite`
        );
        favoriteCounters.forEach((counter) => {
            counter.textContent = favorites.size;
        });
    };

    const selectImage = (index) => {
        const normalizedIndex = (index + thumbnails.length) % thumbnails.length;
        const selectedThumbnail = thumbnails[normalizedIndex];

        mainImage.src = selectedThumbnail.dataset.image;
        lightboxImage.src = selectedThumbnail.dataset.image;
        thumbnails.forEach((thumbnail) => thumbnail.classList.remove("active"));
        selectedThumbnail.classList.add("active");
        if (lightbox.hidden) {
            selectedThumbnail.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
        }
    };

    const activeImageIndex = () =>
        Math.max(0, thumbnails.findIndex((thumbnail) => thumbnail.classList.contains("active")));

    thumbnails.forEach((button, index) => {
        button.addEventListener("click", () => selectImage(index));
    });

    const showLightbox = () => {
        lightboxImage.src = mainImage.src;
        lightbox.hidden = false;
        document.body.classList.add("lightbox-open");
    };

    const hideLightbox = () => {
        lightbox.hidden = true;
        document.body.classList.remove("lightbox-open");
    };

    openGallery.addEventListener("click", showLightbox);
    closeGallery.addEventListener("click", hideLightbox);
    lightbox.addEventListener("click", (event) => {
        if (event.target === lightbox) hideLightbox();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !lightbox.hidden) hideLightbox();

        if (event.key === "ArrowLeft") {
            event.preventDefault();
            selectImage(activeImageIndex() - 1);
        }

        if (event.key === "ArrowRight") {
            event.preventDefault();
            selectImage(activeImageIndex() + 1);
        }
    });

    favoriteButton.addEventListener("click", () => {
        if (!owner) {
            window.location.href = `login.html?next=${encodeURIComponent(window.location.href)}`;
            return;
        }
        const favorites = readFavorites();

        if (favorites.has(carId)) {
            favorites.delete(carId);
        } else {
            favorites.add(carId);
        }

        const favoritesByUser = parse(FAVORITES_KEY, {});
        favoritesByUser[owner] = [...favorites];
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(favoritesByUser));
        renderFavorite();
    });

    sellerButton.addEventListener("click", () => {
        sellerContact.hidden = !sellerContact.hidden;
        sellerButton.textContent = sellerContact.hidden
            ? "Contactează vânzătorul"
            : "Ascunde datele de contact";
    });

    sellerMessageForm.addEventListener("submit", (event) => {
        event.preventDefault();

        const session = parse("rocarvioLocalSession", null);
        const profiles = parse("rocarvioLocalProfiles", []);
        const buyerProfile = profiles.find((item) => item.email === session?.email);
        if (!session?.email || !buyerProfile) {
            messageFeedback.hidden = false;
            messageFeedback.innerHTML =
                'Trebuie să fii conectat pentru a trimite mesaje. <a href="login.html">Intră în cont</a>.';
            return;
        }
        const buyerName = document.getElementById("buyerName").value.trim();
        const buyerMessage = document.getElementById("buyerMessage").value.trim();
        const messages = parse("rocarvioMessages", []);
        messages.push({
            id: `message-${Date.now()}`,
            carId,
            carName: "Audi RS5",
            carImage: mainImage.src,
            sellerEmail: "vanzator-demo@rocarvio.local",
            sellerName: "Vânzător RoCarvio",
            buyerEmail: session.email,
            buyerName,
            senderEmail: session.email,
            senderName: buyerName,
            text: buyerMessage,
            createdAt: new Date().toISOString(),
        });
        localStorage.setItem("rocarvioMessages", JSON.stringify(messages));

        messageFeedback.hidden = false;
        messageFeedback.innerHTML =
            'Mesajul a fost trimis. <a href="mesaje.html">Deschide conversația →</a>';
        const sendButton = sellerMessageForm.querySelector("button[type='submit']");
        sendButton.textContent = "Mesaj trimis ✓";
        sendButton.disabled = true;
    });

    window.addEventListener("storage", renderFavorite);
    renderFavorite();
})();
