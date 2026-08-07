import { trackAnalyticsEvent } from "../firebase/analytics.js?v=20260729-1";
import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseAuth, firebaseDb } from "../firebase/config.js";
import { isPublicListing, listingState } from "../services/listing-lifecycle.js";
import { promptSiteAction } from "../core/site-dialog.js";

(() => {
    const listingId = new URLSearchParams(window.location.search).get("id");
    let listings = [];
    try {
        listings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
    } catch {
        listings = [];
    }
    const listing = (window.RoCarvioCurrentListing && String(window.RoCarvioCurrentListing.id) === String(listingId)
        ? window.RoCarvioCurrentListing
        : null) || listings.find((item) => String(item.id) === String(listingId)) ||
        (window.rocarvioDemoListings || []).find((item) => String(item.id) === String(listingId));
    const parseStorage = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
    };
    const recentStorageKey = "rocarvioRecentlyViewedByUser";
    const fallbackImage = "assets/img/Hero nou.webp";
    const requestedRecentPhotos = new Set();
    const normalizeEmail = (value = "") => String(value).trim().toLowerCase();
    const firstPhoto = (photos) => (Array.isArray(photos)
        ? photos.find((photo) => typeof photo === "string" && photo.trim())
        : "") || fallbackImage;
    const isFallbackImage = (source = "") => {
        const value = String(source || "").trim();
        return !value || value === fallbackImage || value.endsWith("/Imagini/Hero%20nou.webp");
    };
    const recentOwner = normalizeEmail(parseStorage("rocarvioLocalSession", null)?.email) || "local-guest";
    const page = document.getElementById("localListingPage");
    const error = document.getElementById("localListingError");
    const session = parseStorage("rocarvioLocalSession", null);
    const ownsListing = (candidate) => {
        return Boolean(candidate.ownerUid && session?.uid === candidate.ownerUid);
    };
    if (!listing || (!listing.demo && !isPublicListing(listing) && !ownsListing(listing))) {
        error.hidden = false;
        return;
    }

    page.hidden = false;
    document.title = `${listing.title} - RoCarvio`;
    document.getElementById("breadcrumbTitle").textContent = listing.title;
    const currentListingState = listingState(listing);
    const isReserved = !listing.demo && currentListingState === "Rezervat";
    const isInactive = !listing.demo && !isPublicListing(listing);
    const listingBadge = document.getElementById("listingBadge");
    listingBadge.textContent = isInactive ? "ANUNȚ INACTIV" : isReserved ? "REZERVAT" : "ANUNȚ ACTIV";
    listingBadge.classList.toggle("inactive", isInactive);
    listingBadge.classList.toggle("reserved", isReserved);
    document.getElementById("localTitle").textContent = listing.title;
    document.getElementById("localSubtitle").textContent =
        `${listing.year} • ${Number(listing.mileage).toLocaleString("ro-RO")} km • ${listing.fuel}`;
    const publishedDate = new Date(listing.createdAt);
    document.getElementById("localPublishedAt").textContent = Number.isNaN(publishedDate.getTime())
        ? ""
        : `Publicat la ${new Intl.DateTimeFormat("ro-RO", {
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        }).format(publishedDate)}`;
    document.getElementById("localPrice").textContent =
        `${Number(listing.price).toLocaleString("ro-RO")} ${listing.currency === "RON" ? "lei" : "€"}`;
    document.getElementById("localDescription").textContent = listing.description;

    try {
        const allRecent = parseStorage(recentStorageKey, {});
        const storedOwner = Object.keys(allRecent)
            .find((key) => normalizeEmail(key) === recentOwner) || recentOwner;
        const recent = Array.isArray(allRecent[storedOwner]) ? allRecent[storedOwner] : [];
        const recentImage = firstPhoto(listing.photos);
        const item = {
            id: listing.id,
            title: listing.title,
            image: recentImage.startsWith("data:") ? "" : recentImage,
            year: listing.year,
            mileage: listing.mileage,
            price: listing.price,
            currency: listing.currency,
            fuel: listing.fuel,
            createdAt: listing.createdAt,
            power: listing.power,
            transmission: listing.transmission,
            city: listing.city,
            county: listing.county,
            viewedAt: new Date().toISOString(),
        };
        const updated = [item, ...recent.filter((entry) => entry.id !== listing.id)].slice(0, 8);
        if (storedOwner !== recentOwner) delete allRecent[storedOwner];
        allRecent[recentOwner] = updated;
        localStorage.setItem(recentStorageKey, JSON.stringify(allRecent));
        window.dispatchEvent(new CustomEvent("rocarviorecentlyviewedchange"));
    } catch {
        // Istoricul recent rămâne opțional dacă spațiul local nu este disponibil.
    }

    const renderRecentlyViewed = () => {
        const section = document.getElementById("detailRecentlyViewedSection");
        const grid = document.getElementById("detailRecentlyViewedGrid");
        let recentItems = [];
        try {
            const allRecent = parseStorage(recentStorageKey, {});
            recentItems = (Array.isArray(allRecent[recentOwner]) ? allRecent[recentOwner] : [])
                .filter((item) => item.id !== listing.id)
                .slice(0, 4);
        } catch {
            recentItems = [];
        }
        section.hidden = recentItems.length === 0;
        grid.replaceChildren();
        recentItems.forEach((item) => {
            const source = listings.find((entry) => entry.id === item.id) ||
                (window.rocarvioDemoListings || []).find((entry) => entry.id === item.id) || {};

            const normalizedFuel = (fuel = "") => {
                if (fuel === "Diesel") return "Motorină";
                if (fuel === "Plug-in hybrid") return "Plug-in Hybrid";
                return fuel;
            };
            const fuel = normalizedFuel(source.fuel || item.fuel || "");
            const currency = source.currency || item.currency || "EUR";
            const rawPrice = Number(source.price ?? item.price ?? 0);
            const priceEur = currency === "RON" ? rawPrice / 5 : rawPrice;
            const mileage = Number(source.mileage ?? item.mileage ?? 0);
            const power = source.power || item.power || "";
            const transmission = source.transmission || item.transmission || "";
            const county = source.county || item.county || source.city || item.city || "";
            const title2 = source.title || item.title || "Anunț auto";
            const createdAt = source.createdAt || item.createdAt || "";
            const promotedUntil = source.promotedUntil || item.promotedUntil || null;

            const card = document.createElement("div");
            card.className = "card local-feed-card recently-viewed-card";
            Object.assign(card.dataset, {
                id: String(item.id),
                name: title2,
                price: `${Math.round(priceEur)} €`,
                year: String(source.year || item.year || ""),
                km: `${mileage} km`,
                fuel,
                location: county,
                power: power ? `${power} CP` : "",
                transmission,
                created: createdAt,
                promoted: new Date(promotedUntil || 0).getTime() > Date.now() ? "1" : "0",
            });

            const favorite = document.createElement("button");
            favorite.type = "button";
            favorite.className = "favorite";
            favorite.textContent = "♡";
            favorite.setAttribute("aria-pressed", "false");
            favorite.setAttribute("aria-label", `Adaugă ${title2} la favorite`);
            card.appendChild(favorite);

            const listingAge = Date.now() - new Date(createdAt || 0).getTime();
            const isPromoted = new Date(promotedUntil || 0).getTime() > Date.now();
            const status = source.status || item.status || "Activ";
            if (status === "Rezervat") {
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
            const sourceImage = firstPhoto(source?.photos);
            image.src = !isFallbackImage(sourceImage)
                ? sourceImage
                : item.image || fallbackImage;
            image.alt = title2;
            image.className = "uniform-listing-image";
            image.dataset.recentListingId = String(item.id);
            image.loading = "lazy";
            image.decoding = "async";
            const loadFirebasePhoto = async () => {
                const id = String(item.id || "");
                if (!id || requestedRecentPhotos.has(id)) return;
                requestedRecentPhotos.add(id);
                try {
                    const snapshot = await getDoc(doc(firebaseDb, "listings", id));
                    const remotePhoto = snapshot.exists() ? firstPhoto(snapshot.data()?.photos) : fallbackImage;
                    if (!isFallbackImage(remotePhoto)) image.src = remotePhoto;
                } catch (photoError) {
                    console.warn("RoCarvio: fotografia anunțului recent nu a putut fi încărcată.", photoError);
                }
            };
            image.addEventListener("error", () => {
                if (image.dataset.fallbackApplied) return;
                image.dataset.fallbackApplied = "true";
                image.src = fallbackImage;
                void loadFirebasePhoto();
            }, { once: true });
            if (isFallbackImage(image.src)) void loadFirebasePhoto();

            const content = document.createElement("div");
            content.className = "card-content";
            const titleElement = document.createElement("h3");
            titleElement.textContent = title2;
            const owner = document.createElement("p");
            owner.className = "dealer-card-owner";
            owner.textContent = source.ownerName || item.ownerName || "Vânzător RoCarvio";
            const subtitle = document.createElement("p");
            subtitle.textContent = [
                source.year || item.year || "",
                mileage ? `${mileage.toLocaleString("ro-RO")} km` : "",
                fuel,
            ].filter(Boolean).join(" • ");
            const price = document.createElement("h4");
            price.textContent = `${Math.round(priceEur).toLocaleString("ro-RO")} €`;
            const specs = document.createElement("div");
            specs.className = "specs";
            [power ? `${power} CP` : "", transmission, county]
                .filter(Boolean)
                .forEach((value) => {
                    const tag = document.createElement("span");
                    tag.textContent = value;
                    specs.appendChild(tag);
                });

            const detailsLink = document.createElement("a");
            detailsLink.href = `anunt.html?id=${encodeURIComponent(item.id)}`;
            const detailsButton = document.createElement("button");
            detailsButton.type = "button";
            detailsButton.textContent = "Vezi detalii";
            detailsLink.appendChild(detailsButton);

            content.append(titleElement, owner, subtitle, price, specs, detailsLink);
            card.append(image, content);
            grid.appendChild(card);
        });
    };
    renderRecentlyViewed();

    const clearDetailRecentlyViewed = document.getElementById("clearDetailRecentlyViewed");
    if (clearDetailRecentlyViewed) {
        clearDetailRecentlyViewed.addEventListener("click", () => {
            try {
                const allRecent = parseStorage(recentStorageKey, {});
                delete allRecent[recentOwner];
                localStorage.setItem(recentStorageKey, JSON.stringify(allRecent));
            } catch {
                // Istoricul recent rămâne opțional dacă spațiul local nu este disponibil.
            }
            window.dispatchEvent(new CustomEvent("rocarviorecentlyviewedchange"));
            renderRecentlyViewed();
        });
    }

    const addSpecs = (containerId, specs) => {
        const container = document.getElementById(containerId);
        specs.filter(([, value]) => value !== "" && value !== null && value !== undefined).forEach(([label, value]) => {
            const item = document.createElement("div");
            const name = document.createElement("span");
            name.textContent = label;
            const content = document.createElement("strong");
            content.textContent = value;
            item.append(name, content);
            container.appendChild(item);
        });
    };

    const engineCapacity = Number(listing.engineCapacity ?? listing.capacitateMotor ?? 0);
    const emissionStandard = listing.emissionStandard ?? listing.normaPoluare ?? "";
    addSpecs("localSpecs", [
        ["An fabricație", listing.year],
        ["Kilometraj", `${Number(listing.mileage).toLocaleString("ro-RO")} km`],
        ["Combustibil", listing.fuel],
        ["Transmisie", listing.transmission],
        ["Putere", `${listing.power} CP`],
        ["Capacitate motor", engineCapacity ? `${engineCapacity.toLocaleString("ro-RO")} cm³` : "Nespecificată"],
        ["Normă de poluare", emissionStandard || "Nespecificată"],
        ["Locație", `${listing.city}, ${listing.county}`],
    ]);
    addSpecs("localExtraSpecs", [
        ["Marcă", listing.brand], ["Model", listing.model], ["Caroserie", listing.body],
        ["Culoare", listing.color], ["VIN", listing.vin || "Nespecificat"],
    ]);

    const equipment = document.getElementById("localEquipment");
    (listing.equipment || []).forEach((name) => {
        const item = document.createElement("span");
        item.textContent = `✓ ${name}`;
        equipment.appendChild(item);
    });
    if (!listing.equipment?.length) {
        const item = document.createElement("span");
        item.textContent = "Dotările nu au fost specificate.";
        equipment.appendChild(item);
    }
    if (listing.otherEquipment) {
        document.getElementById("localOtherEquipment").textContent = listing.otherEquipment;
        document.getElementById("localOtherEquipmentBox").hidden = false;
    }

    document.getElementById("localTuningSection").hidden = false;
    if (listing.tuning) {
        addSpecs("localTuningSpecs", [
            ["Nivel", listing.tuning.stage], ["Putere declarată", `${listing.tuning.power} CP`],
            ["Atelier / tuner", listing.tuning.shop || "Nespecificat"],
            ["Documente", listing.tuning.documents || "Nespecificat"],
            ["Omologare", listing.tuning.approved || "Nespecificat"],
        ]);
        document.getElementById("localTuningDescription").textContent = listing.tuning.description;
    } else {
        addSpecs("localTuningSpecs", [["Stare declarată", "Configurație standard"]]);
        document.getElementById("localTuningDescription").textContent =
            "Vânzătorul nu a declarat modificări de tip Stage sau alte intervenții de tuning.";
    }

    const phone = document.getElementById("localPhone");
    phone.href = `tel:${listing.phone.replace(/\s/g, "")}`;
    phone.textContent = `📞 ${listing.phone}`;
    const email = document.getElementById("localEmail");
    email.href = `mailto:${listing.email}`;
    email.textContent = `✉️ ${listing.email}`;
    document.getElementById("showLocalSeller").addEventListener("click", () => {
        const seller = document.getElementById("localSeller");
        seller.hidden = !seller.hidden;
        if (!seller.hidden) {
            trackAnalyticsEvent({
                type: "phone_reveal",
                ownerEmail: sellerEmail,
                listingId: String(listing.id)
            });
        }
    });
    if (isInactive) {
        const contactButton = document.getElementById("showLocalSeller");
        contactButton.disabled = true;
        contactButton.textContent = "Anunțul nu mai este activ";
    }

    const shareButton = document.getElementById("shareLocalListing");
    const shareFeedback = document.getElementById("shareListingFeedback");
    shareButton.addEventListener("click", async () => {
        const shareData = {
            title: listing.title,
            text: `${listing.title} pe RoCarvio`,
            url: window.location.href,
        };
        try {
            if (navigator.share) {
                await navigator.share(shareData);
                shareFeedback.textContent = "Anunțul a fost distribuit.";
            } else {
                await navigator.clipboard.writeText(window.location.href);
                shareFeedback.textContent = "Linkul anunțului a fost copiat.";
            }
            shareFeedback.className = "detail-share-feedback success";
        } catch (error) {
            if (error?.name === "AbortError") return;
            shareFeedback.textContent = "Nu am putut copia automat linkul. Îl poți copia din bara de adresă.";
            shareFeedback.className = "detail-share-feedback error";
        }
        shareFeedback.hidden = false;
    });

    document.getElementById("reportLocalListing")?.addEventListener("click", async () => {
        const reason = await promptSiteAction(
            "Descrie pe scurt motivul raportării (anunț suspect, informații incorecte, fraudă etc.).",
            {
                title: "Raportează anunțul",
                placeholder: "Descrie situația",
                confirmLabel: "Trimite raportarea"
            }
        );
        if (!reason?.trim()) return;
        const reporterEmail = localStorage.getItem("rocarvioLocalSession")
            ? JSON.parse(localStorage.getItem("rocarvioLocalSession") || "null")?.email || ""
            : "";
        window.RoCarvioEmail?.notify({
            subject: `[RoCarvio] Anunț raportat: ${listing.title}`,
            category: "Raportare anunț",
            message: reason.trim(),
            userEmail: reporterEmail,
            details: {
                Anunț: listing.title,
                "ID anunț": listing.id,
                Vânzător: listing.ownerEmail || listing.email,
                Link: window.location.href
            }
        }).then(() => {
            shareFeedback.hidden = false;
            shareFeedback.className = "detail-share-feedback success";
            shareFeedback.textContent = "Raportarea a fost trimisă echipei RoCarvio.";
        }).catch(() => {
            shareFeedback.hidden = false;
            shareFeedback.className = "detail-share-feedback error";
            shareFeedback.textContent = "Raportarea nu a putut fi trimisă. Încearcă din nou.";
        });
    });

    const sellerEmail = listing.ownerEmail || listing.email;
    trackAnalyticsEvent({
        type: "listing_view",
        ownerEmail: sellerEmail,
        listingId: String(listing.id)
    });
    let localProfile = null;
    let localSession = null;
    let localProfiles = [];
    let publicProfiles = [];
    let photoRecords = {};
    try {
        localProfile = JSON.parse(localStorage.getItem("rocarvioLocalProfile") || "null");
        localSession = JSON.parse(localStorage.getItem("rocarvioLocalSession") || "null");
        localProfiles = JSON.parse(localStorage.getItem("rocarvioLocalProfiles") || "[]");
        publicProfiles = JSON.parse(localStorage.getItem("rocarvioPublicProfiles") || "[]");
        photoRecords = JSON.parse(localStorage.getItem("rocarvioProfilePhotos") || "{}");
    } catch {
        localProfile = null;
        localSession = null;
        localProfiles = [];
        publicProfiles = [];
        photoRecords = {};
    }
    localProfile = localProfiles.find((item) => item.email === localSession?.email) || localProfile;
    const sellerUid = listing.ownerUid || "";
    const sellerProfile = publicProfiles.find((item) => item.uid === sellerUid)
        || (localSession?.uid === sellerUid ? localProfile : null);
    const isProfileOwner = localSession?.uid === sellerUid;
    const sellerProfileIsPublic = Boolean(sellerProfile) || isProfileOwner;
    const sellerName = sellerProfile
        ? sellerProfileIsPublic
            ? sellerProfile.companyName
                || sellerProfile.displayName
                || `${sellerProfile.firstName || ""} ${sellerProfile.lastName || ""}`.trim()
            : "Vânzător RoCarvio"
        : listing.ownerName || "Vânzător RoCarvio";
    const sellerInitials = sellerName.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
    const sellerJoined = sellerProfile?.createdAt
        ? new Date(sellerProfile.createdAt).toLocaleDateString("ro-RO", { month: "long", year: "numeric" })
        : "iulie 2026";
    const sellerListingsCount = listing.demo
        ? 1
        : listings.filter((item) => item.ownerUid === sellerUid).length;
    const sellerAvatar = document.getElementById("sellerProfileInitials");
    sellerAvatar.textContent = sellerInitials;
    sellerAvatar.dataset.dealerLogoFor = sellerUid;
    if (sellerProfile && sellerProfileIsPublic) {
        const savedSellerPhoto = sellerProfile.profilePhoto?.data || photoRecords[sellerUid]?.data;
        if (savedSellerPhoto) {
            sellerAvatar.textContent = "";
            sellerAvatar.style.backgroundImage = `url("${savedSellerPhoto}")`;
        }
    }
    document.getElementById("sellerProfileName").textContent = sellerName;
    document.getElementById("sellerProfileName").dataset.dealerUid = sellerUid;
    document.getElementById("sellerProfileMeta").textContent =
        `${sellerProfile?.accountType === "dealer" ? "Dealer auto" : "Persoană fizică"} · Membru din ${sellerJoined} · ${sellerListingsCount} ${sellerListingsCount === 1 ? "anunț" : "anunțuri"}`;
    const miniSellerAvatar = document.getElementById("listingSellerAvatar");
    miniSellerAvatar.textContent = sellerInitials;
    miniSellerAvatar.dataset.dealerLogoFor = sellerUid;
    if (sellerProfile && sellerProfileIsPublic) {
        const savedSellerPhoto = sellerProfile.profilePhoto?.data || photoRecords[sellerUid]?.data;
        if (savedSellerPhoto) {
            miniSellerAvatar.textContent = "";
            miniSellerAvatar.style.backgroundImage = `url("${savedSellerPhoto}")`;
        }
    }
    document.getElementById("listingSellerName").textContent = sellerName;
    document.getElementById("listingSellerName").dataset.dealerUid = sellerUid;
    const sellerProfileLink = document.getElementById("listingSellerProfileLink");
    if (sellerProfileIsPublic) {
        sellerProfileLink.href =
            `profil-vanzator.html?seller=${encodeURIComponent(sellerUid)}&listing=${encodeURIComponent(listing.id)}`;
    } else {
        sellerProfileLink.removeAttribute("href");
        sellerProfileLink.classList.add("private");
        sellerProfileLink.querySelector("b").textContent = "Profil privat";
    }

    const sellerMessageForm = document.getElementById("localSellerMessageForm");
    const buyerNameInput = document.getElementById("localBuyerName");
    const buyerMessageInput = document.getElementById("localBuyerMessage");
    const messageFeedback = document.getElementById("localMessageFeedback");
    let reviewTransactionConfirmed = false;
    const resolvedSellerUid = listing.ownerUid || sellerProfile?.uid || "";
    let sellerBlockCheck = null;

    const resolveSellerUid = async () => {
        return resolvedSellerUid;
    };
    const readSellerBlockState = async () => {
        const currentUid = firebaseAuth.currentUser?.uid || "";
        const sellerUid = await resolveSellerUid();
        if (!currentUid || !sellerUid) return { blocked: false, sellerUid };
        const [sellerBlockSnapshot, buyerBlockSnapshot] = await Promise.all([
            getDoc(doc(firebaseDb, "blocks", `${sellerUid}__${currentUid}`)),
            getDoc(doc(firebaseDb, "blocks", `${currentUid}__${sellerUid}`))
        ]);
        return {
            blocked: (sellerBlockSnapshot.exists() && sellerBlockSnapshot.data()?.active !== false)
                || (buyerBlockSnapshot.exists() && buyerBlockSnapshot.data()?.active !== false),
            sellerUid
        };
    };
    const showSellerBlockState = ({ blocked }) => {
        if (!blocked) return;
        buyerMessageInput.disabled = true;
        sellerMessageForm.querySelector("button").disabled = true;
        messageFeedback.hidden = false;
        messageFeedback.textContent = `Ai fost blocat(ă) de ${sellerName}. Nu îi mai poți trimite mesaje.`;
        messageFeedback.className = "message-feedback error";
    };

    buyerNameInput.value = localProfile ? `${localProfile.firstName} ${localProfile.lastName}` : "";
    buyerMessageInput.value = `Bună ziua! Sunt interesat de ${listing.title}. Mai este disponibilă?`;
    if (localProfile && localSession?.email === localProfile.email && localProfile.email !== sellerEmail) {
        sellerBlockCheck = readSellerBlockState();
        sellerBlockCheck.then(showSellerBlockState).catch((blockError) =>
            console.error("RoCarvio seller block state:", blockError)
        );
    }
    sellerMessageForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (isInactive) {
            messageFeedback.hidden = false;
            messageFeedback.textContent = "Acest anunț nu mai este activ și nu poate primi mesaje noi.";
            return;
        }
        if (!localProfile || localSession?.email !== localProfile.email) {
            messageFeedback.hidden = false;
            messageFeedback.innerHTML = 'Trebuie să fii conectat pentru a trimite mesaje. <a href="login.html">Intră în cont</a>.';
            return;
        }
        if (localProfile.email === sellerEmail) {
            messageFeedback.hidden = false;
            messageFeedback.textContent = "Nu poți trimite un mesaj propriului anunț.";
            return;
        }
        try {
            const blockState = await readSellerBlockState();
            if (blockState.blocked) {
                showSellerBlockState(blockState);
                return;
            }
        } catch (blockError) {
            console.error("RoCarvio seller block check:", blockError);
            messageFeedback.hidden = false;
            messageFeedback.textContent = "Starea de blocare nu a putut fi verificată. Mesajul nu a fost trimis.";
            return;
        }
        let savedMessages = [];
        try {
            savedMessages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]");
        } catch {
            savedMessages = [];
        }
        const currentUid = firebaseAuth.currentUser?.uid || "";
        const sellerUid = await resolveSellerUid();
        if (!currentUid || !sellerUid) {
            throw new Error("Participanții mesajului nu au identificatori Firebase valizi.");
        }
        savedMessages.push({
            id: `message-${Date.now()}`,
            carId: listing.id,
            carName: listing.title,
            carImage: (listing.photos?.[0] || "").startsWith("data:")
                ? ""
                : listing.photos?.[0] || "assets/img/Hero nou.webp",
            sellerEmail: normalizeEmail(sellerEmail),
            sellerName,
            sellerUid,
            buyerEmail: normalizeEmail(localProfile.email),
            buyerName: `${localProfile.firstName} ${localProfile.lastName}`,
            buyerUid: currentUid,
            senderEmail: normalizeEmail(localProfile.email),
            senderUid: currentUid,
            senderName: `${localProfile.firstName} ${localProfile.lastName}`,
            recipientEmail: normalizeEmail(sellerEmail),
            recipientUid: sellerUid,
            participantUids: [currentUid, sellerUid],
            text: buyerMessageInput.value.trim(),
            createdAt: new Date().toISOString(),
        });
        localStorage.setItem("rocarvioMessages", JSON.stringify(savedMessages));
        messageFeedback.hidden = false;
        messageFeedback.innerHTML = 'Mesajul a fost trimis. <a href="mesaje.html">Deschide conversația →</a>';
        const sendButton = sellerMessageForm.querySelector("button");
        sendButton.textContent = "Mesaj trimis ✓";
        sendButton.disabled = true;
    });

    const reviewsContainer = document.getElementById("sellerReviews");
    const reviewForm = document.getElementById("sellerReviewForm");
    const reviewFeedback = document.getElementById("sellerReviewFeedback");
    const readReviews = () => {
        try {
            const reviews = JSON.parse(localStorage.getItem("rocarvioSellerReviews") || "[]");
            return Array.isArray(reviews) ? reviews : [];
        } catch {
            return [];
        }
    };
    const renderReviews = () => {
        const sellerReviews = readReviews().filter((review) => review.sellerUid === sellerUid);
        reviewsContainer.replaceChildren();
        if (!sellerReviews.length) {
            const empty = document.createElement("p");
            empty.className = "seller-reviews-empty";
            empty.textContent = "Acest vânzător nu are încă recenzii.";
            reviewsContainer.appendChild(empty);
        } else {
            sellerReviews.slice().reverse().slice(0, 6).forEach((review) => {
                const card = document.createElement("article");
                const heading = document.createElement("div");
                const author = document.createElement("strong");
                author.textContent = review.reviewerName;
                const rating = document.createElement("span");
                rating.textContent = `${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}`;
                heading.append(author, rating);
                if (review.verifiedTransaction) {
                    const badge = document.createElement("b");
                    badge.className = "verified-review-badge";
                    badge.textContent = "Tranzacție confirmată";
                    card.appendChild(badge);
                }
                const comment = document.createElement("p");
                comment.textContent = review.comment;
                const date = document.createElement("small");
                date.textContent = new Date(review.createdAt).toLocaleDateString("ro-RO");
                card.append(heading, comment, date);
                reviewsContainer.appendChild(card);
            });
        }
        if (sellerReviews.length) {
            const average = sellerReviews.reduce((sum, review) => sum + review.rating, 0) / sellerReviews.length;
            document.getElementById("sellerRatingValue").textContent = `${average.toFixed(1)} ★`;
            document.getElementById("sellerRatingCount").textContent =
                `${sellerReviews.length} ${sellerReviews.length === 1 ? "recenzie" : "recenzii"}`;
        }
    };

    const reviewerIsLoggedIn = localProfile && localSession?.email === localProfile.email;
    if (reviewerIsLoggedIn) {
        try {
            const transactions = JSON.parse(localStorage.getItem("rocarvioCompletedTransactions") || "[]");
            reviewTransactionConfirmed = transactions.some((transaction) =>
                transaction.listingId === listing.id &&
                transaction.sellerEmail === sellerEmail &&
                transaction.buyerEmail === localProfile.email &&
                transaction.verified === true);
        } catch {
            reviewTransactionConfirmed = false;
        }
    }
    if (!reviewerIsLoggedIn) {
        reviewForm.querySelector("button").disabled = true;
        reviewFeedback.hidden = false;
        reviewFeedback.innerHTML = 'Trebuie să fii conectat pentru a publica o recenzie. <a href="login.html">Intră în cont</a>.';
    } else if (localProfile.email === sellerEmail) {
        reviewForm.hidden = true;
        const note = document.createElement("p");
        note.className = "seller-reviews-empty";
        note.textContent = "Nu poți lăsa o recenzie propriului profil.";
        reviewsContainer.insertAdjacentElement("afterend", note);
    } else if (!reviewTransactionConfirmed) {
        reviewForm.querySelector("button").disabled = true;
        reviewFeedback.hidden = false;
        reviewFeedback.textContent = "Recenzia se activează doar după ce vânzătorul confirmă vânzarea prin RoCarvio și te selectează drept cumpărător.";
    }

    reviewForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!reviewerIsLoggedIn || localProfile.email === sellerEmail || !reviewTransactionConfirmed) return;
        const allReviews = readReviews();
        const existingIndex = allReviews.findIndex((review) =>
            review.sellerUid === sellerUid &&
            review.reviewerUid === firebaseAuth.currentUser?.uid &&
            review.listingId === listing.id);
        const review = {
            sellerUid,
            sellerEmail,
            reviewerUid: firebaseAuth.currentUser?.uid || "",
            reviewerEmail: localProfile.email,
            reviewerName: `${localProfile.firstName} ${localProfile.lastName}`,
            listingId: listing.id,
            verifiedTransaction: true,
            rating: Number(document.getElementById("sellerReviewRating").value),
            comment: document.getElementById("sellerReviewComment").value.trim(),
            createdAt: new Date().toISOString(),
        };
        if (existingIndex === -1) allReviews.push(review);
        else allReviews[existingIndex] = review;
        localStorage.setItem("rocarvioSellerReviews", JSON.stringify(allReviews));
        window.RoCarvioEmail.notify({
            subject: `[RoCarvio] Recenzie nouă pentru ${listing.title}`,
            category: "Recenzie vânzător",
            message: review.comment || "Recenzie fără comentariu.",
            userEmail: review.reviewerEmail,
            details: {
                Evaluare: `${review.rating}/5`,
                Vânzător: review.sellerEmail,
                Anunț: listing.title,
                "ID anunț": listing.id
            }
        }).catch((error) => console.error("RoCarvio review email:", error));
        reviewForm.reset();
        reviewFeedback.hidden = false;
        reviewFeedback.textContent = existingIndex === -1 ? "Recenzia a fost publicată local." : "Recenzia a fost actualizată.";
        reviewFeedback.className = "seller-review-feedback success";
        renderReviews();
    });
    renderReviews();

    const photos = Array.isArray(listing.photos)
        ? listing.photos.filter((photo) => typeof photo === "string" && photo.trim())
        : [];
    if (!photos.length) photos.push(fallbackImage);
    const mainImage = document.getElementById("localMainImage");
    const mainImageFrame = document.getElementById("openLocalGallery");
    const thumbnails = document.getElementById("localThumbnails");
    const lightbox = document.getElementById("localLightbox");
    const lightboxImage = document.getElementById("localLightboxImage");
    lightbox.hidden = true;
    document.body.classList.remove("lightbox-open");
    let photoIndex = 0;

    const selectPhoto = (index) => {
        photoIndex = (index + photos.length) % photos.length;
        const source = photos[photoIndex];
        const cssImage = `url(${JSON.stringify(source)})`;
        mainImage.src = source;
        mainImageFrame.style.setProperty("--gallery-image", cssImage);
        lightbox.style.setProperty("--lightbox-image", cssImage);
        lightboxImage.src = source;
        [...thumbnails.children].forEach((button, buttonIndex) =>
            button.classList.toggle("active", buttonIndex === photoIndex));
    };
    const useFallbackImage = (image) => {
        if (image.dataset.fallbackApplied) return;
        image.dataset.fallbackApplied = "true";
        image.src = fallbackImage;
    };
    mainImage.addEventListener("error", () => useFallbackImage(mainImage));
    lightboxImage.addEventListener("error", () => useFallbackImage(lightboxImage));
    photos.forEach((source, index) => {
        const button = document.createElement("button");
        button.type = "button";
        const image = document.createElement("img");
        image.src = source;
        image.alt = `Fotografia ${index + 1}`;
        image.loading = "lazy";
        image.decoding = "async";
        image.addEventListener("error", () => useFallbackImage(image), { once: true });
        button.appendChild(image);
        button.addEventListener("click", () => selectPhoto(index));
        thumbnails.appendChild(button);
    });
    selectPhoto(0);

    document.getElementById("openLocalGallery").addEventListener("click", () => {
        lightbox.hidden = false;
        document.body.classList.add("lightbox-open");
    });
    const closeGallery = () => {
        lightbox.hidden = true;
        document.body.classList.remove("lightbox-open");
    };
    document.getElementById("closeLocalGallery").addEventListener("click", closeGallery);
    lightbox.addEventListener("click", (event) => {
        if (event.target === lightbox) closeGallery();
    });
    document.getElementById("previousLocalPhoto").addEventListener("click", () => selectPhoto(photoIndex - 1));
    document.getElementById("nextLocalPhoto").addEventListener("click", () => selectPhoto(photoIndex + 1));
    let swipeStartX = null;
    lightboxImage.addEventListener("pointerdown", (event) => {
        swipeStartX = event.clientX;
        lightboxImage.setPointerCapture(event.pointerId);
    });
    lightboxImage.addEventListener("pointerup", (event) => {
        if (swipeStartX === null) return;
        const distance = event.clientX - swipeStartX;
        swipeStartX = null;
        if (Math.abs(distance) < 45) return;
        selectPhoto(photoIndex + (distance < 0 ? 1 : -1));
    });
    document.addEventListener("keydown", (event) => {
        if (lightbox.hidden) return;
        if (event.key === "Escape") closeGallery();
        if (event.key === "ArrowLeft") selectPhoto(photoIndex - 1);
        if (event.key === "ArrowRight") selectPhoto(photoIndex + 1);
    });
    import("../services/dealer-verification.js?v=20260801-3");
})();
