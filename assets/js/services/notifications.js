(() => {
    const READS_KEY = "rocarvioNotificationReads";
    const DISMISSED_KEY = "rocarvioNotificationDismissals";
    const normalizeEmail = (value = "") => String(value).trim().toLowerCase();
    const parse = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)) ?? fallback; }
        catch { return fallback; }
    };
    const timestamp = (value) => {
        const result = new Date(value || 0).getTime();
        return Number.isFinite(result) ? result : 0;
    };
    const sessionEmail = () => normalizeEmail(parse("rocarvioLocalSession", null)?.email);
    const sessionUid = () => String(parse("rocarvioLocalSession", null)?.uid || "");
    const listingTitle = (listing = {}) => listing.title || `${listing.brand || ""} ${listing.model || ""}`.trim() || "Anunțul tău";
    const conversationKey = (message) => `${message.carId}|${message.buyerEmail || ""}|${message.sellerEmail || ""}`;
    const isIncoming = (message, email) => {
        const sender = normalizeEmail(message.senderEmail || message.buyerEmail);
        const recipient = normalizeEmail(message.recipientEmail || message.sellerEmail);
        return recipient === email && sender !== email;
    };
    const listingNotification = (listing, email) => {
        if (normalizeEmail(listing.ownerEmail || listing.email) !== email) return null;
        const status = String(listing.status || "Activ").trim().toLowerCase();
        const base = {
            id: `listing:${listing.id}:${status}`,
            createdAt: listing.firebaseUpdatedAt || listing.updatedAt || listing.createdAt,
            link: `anunt.html?id=${encodeURIComponent(listing.id)}`,
            details: listingTitle(listing),
            icon: "◆"
        };
        if (["respins", "respinsă", "rejected"].includes(status)) {
            return { ...base, type: "listing-rejected", title: "Anunțul a fost respins", message: listing.moderationReason || "Verifică anunțul și corectează informațiile semnalate." };
        }
        if (["aprobat", "aprobată", "approved"].includes(status)) {
            return { ...base, type: "listing-approved", title: "Anunțul a fost aprobat", message: "Anunțul este pregătit pentru afișare pe RoCarvio." };
        }
        if (["în așteptare", "in asteptare", "pending", "pending_review"].includes(status)) {
            return { ...base, type: "listing-pending", title: "Anunțul este în verificare", message: "Vei primi o actualizare după finalizarea verificării." };
        }
        if (["arhivat", "archived"].includes(status)) {
            return { ...base, type: "listing-archived", title: "Anunțul a fost arhivat", message: "Anunțul nu mai este vizibil în rezultatele publice." };
        }
        if (["activ", "active", "publicat", "published"].includes(status)) {
            return { ...base, id: `listing:${listing.id}:published`, type: "listing-published", title: "Anunțul a fost publicat", message: "Anunțul este vizibil pe RoCarvio." };
        }
        return null;
    };

    const getLastRead = (email = sessionEmail()) => {
        const reads = parse(READS_KEY, {});
        const owner = Object.keys(reads).find((key) => normalizeEmail(key) === email) || email;
        return timestamp(reads[owner]);
    };

    const getAll = (emailValue = sessionEmail()) => {
        const email = normalizeEmail(emailValue);
        if (!email) return [];
        const listings = parse("rocarvioLocalListings", []);
        const messages = parse("rocarvioMessages", []);
        const reviews = parse("rocarvioSellerReviews", []);
        const deleted = new Set(parse("rocarvioDeletedMessagesByUser", {})[email] || []);
        const notifications = [];
        const dismissedRecords = parse(DISMISSED_KEY, {});
        const dismissedOwner = Object.keys(dismissedRecords).find((key) => normalizeEmail(key) === email) || email;
        const dismissed = new Set(Array.isArray(dismissedRecords[dismissedOwner]) ? dismissedRecords[dismissedOwner] : []);

        listings.forEach((listing) => {
            const notification = listingNotification(listing, email);
            if (notification) notifications.push(notification);
        });
        messages.forEach((message) => {
            if (!message?.id || deleted.has(message.id) || !isIncoming(message, email)) return;
            const sender = message.senderName || message.buyerName || "Un utilizator";
            notifications.push({
                id: `message:${message.id}`,
                type: "message",
                title: `${sender} ți-a trimis un mesaj`,
                details: message.carName || message.carTitle || "Conversație RoCarvio",
                message: message.text || "Ai primit un mesaj nou.",
                createdAt: message.createdAt,
                link: `mesaje.html?conversation=${encodeURIComponent(conversationKey(message))}`,
                icon: "✉"
            });
        });
        reviews.forEach((review) => {
            if (normalizeEmail(review.sellerEmail) !== email) return;
            const listing = listings.find((entry) => String(entry.id) === String(review.listingId));
            const rating = Math.max(0, Math.min(5, Number(review.rating) || 0));
            notifications.push({
                id: `review:${review.id || `${review.listingId}:${review.reviewerEmail}:${review.createdAt}`}`,
                type: "review",
                title: `${review.reviewerName || "Un cumpărător"} ți-a lăsat o recenzie`,
                details: `${"★".repeat(rating)}${"☆".repeat(5 - rating)}${listing ? ` · ${listingTitle(listing)}` : ""}`,
                message: review.comment || "Recenzie fără comentariu.",
                createdAt: review.createdAt,
                link: `profil-vanzator.html?seller=${encodeURIComponent(sessionUid())}`,
                icon: "★"
            });
        });

        const unique = new Map();
        notifications.forEach((item) => {
            if (!item.id || !timestamp(item.createdAt)) return;
            const previous = unique.get(item.id);
            if (!previous || timestamp(item.createdAt) > timestamp(previous.createdAt)) unique.set(item.id, item);
        });
        return [...unique.values()]
            .filter((item) => !dismissed.has(item.id))
            .sort((a, b) => timestamp(b.createdAt) - timestamp(a.createdAt));
    };

    const getUnread = (email = sessionEmail()) => {
        const lastRead = getLastRead(email);
        return getAll(email).filter((item) => timestamp(item.createdAt) > lastRead);
    };

    const markAllRead = (emailValue = sessionEmail()) => {
        const email = normalizeEmail(emailValue);
        if (!email) return;
        const reads = parse(READS_KEY, {});
        Object.keys(reads).forEach((key) => {
            if (normalizeEmail(key) === email && key !== email) delete reads[key];
        });
        reads[email] = new Date().toISOString();
        localStorage.setItem(READS_KEY, JSON.stringify(reads));
        window.dispatchEvent(new CustomEvent("notificationschange"));
    };

    const dismiss = (notificationId, emailValue = sessionEmail()) => {
        const email = normalizeEmail(emailValue);
        const id = String(notificationId || "");
        if (!email || !id) return false;
        const records = parse(DISMISSED_KEY, {});
        const owner = Object.keys(records).find((key) => normalizeEmail(key) === email) || email;
        const values = new Set(Array.isArray(records[owner]) ? records[owner] : []);
        values.add(id);
        if (owner !== email) delete records[owner];
        records[email] = [...values].slice(-200);
        localStorage.setItem(DISMISSED_KEY, JSON.stringify(records));
        window.dispatchEvent(new CustomEvent("notificationschange"));
        return true;
    };

    const notifyChanged = () => window.dispatchEvent(new CustomEvent("notificationschange"));
    ["messagesreadchange", "rocarviolistingsrendered"].forEach((name) => window.addEventListener(name, notifyChanged));
    window.addEventListener("rocarviofirebasechange", (event) => {
        if (["messages", "reviews", "listings", "userData"].includes(event.detail?.resource)) notifyChanged();
    });
    window.addEventListener("storage", (event) => {
        if (["rocarvioMessages", "rocarvioSellerReviews", "rocarvioLocalListings", READS_KEY, "rocarvioDeletedMessagesByUser", DISMISSED_KEY].includes(event.key)) notifyChanged();
    });

    window.RoCarvioNotifications = { dismiss, getAll, getUnread, getLastRead, markAllRead };
    window.dispatchEvent(new CustomEvent("rocarvionotificationsready"));
})();
