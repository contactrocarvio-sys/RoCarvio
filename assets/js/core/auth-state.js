(() => {
    const dataResetVersion = "20260729-firebase-zero-1";
    if (localStorage.getItem("rocarvioDataResetVersion") !== dataResetVersion) {
        Object.keys(localStorage)
            .filter((key) => key.startsWith("rocarvio"))
            .forEach((key) => localStorage.removeItem(key));
        Object.keys(sessionStorage)
            .filter((key) => key.startsWith("rocarvio"))
            .forEach((key) => sessionStorage.removeItem(key));
        localStorage.setItem("rocarvioDataResetVersion", dataResetVersion);
    }
    localStorage.removeItem("rocarvioDealerSubscriptions");
    localStorage.removeItem("rocarvioPendingDealerPlans");

    let session = null;
    let profiles = [];
    let legacyProfile = null;
    try {
        session = JSON.parse(localStorage.getItem("rocarvioLocalSession") || "null");
        profiles = JSON.parse(localStorage.getItem("rocarvioLocalProfiles") || "[]");
        legacyProfile = JSON.parse(localStorage.getItem("rocarvioLocalProfile") || "null");
    } catch {
        session = null;
        profiles = [];
        legacyProfile = null;
    }
    if (legacyProfile?.email && !profiles.some((item) => item.email === legacyProfile.email)) profiles.push(legacyProfile);
    let listings = [];
    let messages = [];
    try {
        listings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
        messages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]");
    } catch {
        listings = [];
        messages = [];
    }
    const orphanEmails = [...new Set(listings
        .filter((item) => item.exitReason !== "account_deleted")
        .map((item) => item.ownerEmail)
        .filter((email) => email && !email.endsWith("@local.invalid")))]
        .filter((email) => !profiles.some((item) => item.email === email));
    orphanEmails.forEach((email) => {
        const listing = listings.find((item) => item.ownerEmail === email);
        const message = messages.find((item) => item.sellerEmail === email && item.sellerName);
        const recoveredName = listing?.ownerName || message?.sellerName ||
            email.split("@")[0].replace(/[._-]+/g, " ");
        const parts = recoveredName.trim().split(/\s+/);
        profiles.push({
            firstName: parts[0] ? parts[0][0].toUpperCase() + parts[0].slice(1) : "Utilizator",
            lastName: parts.slice(1).join(" "),
            email,
            accountType: "normal",
            createdAt: listing?.createdAt || new Date().toISOString(),
            localDemo: true,
            recovered: true,
        });
    });
    localStorage.setItem("rocarvioLocalProfiles", JSON.stringify(profiles));
    if (orphanEmails.length) {
        let records = {};
        try {
            records = JSON.parse(localStorage.getItem("rocarvioProfilePhotos") || "{}");
        } catch {
            records = {};
        }
        const legacyPhoto = localStorage.getItem("rocarvioProfilePhoto");
        if (legacyPhoto && !Object.keys(records).length) {
            records[orphanEmails[0]] = {
                data: legacyPhoto,
                settings: JSON.parse(localStorage.getItem("rocarvioProfilePhotoSettings") || "null") ||
                    { zoom: 1, x: 0, y: 0 },
            };
            localStorage.setItem("rocarvioProfilePhotos", JSON.stringify(records));
        }
    }
    const profile = profiles.find((item) => item.email === session?.email) || legacyProfile;
    const isLoggedIn = Boolean(profile && session && profile.email === session.email);

    document.querySelectorAll('a[href*="adauga.html"]').forEach((link) => {
        if (isLoggedIn) {
            return;
        }
        const target = new URL(link.href, window.location.href);
        const next = `${target.pathname.split("/").pop() || "adauga.html"}${target.search}${target.hash}`;
        link.href = `login.html?next=${encodeURIComponent(next)}`;
    });

    const renderUnreadMessages = () => {
        const links = document.querySelectorAll(".messages-link");
        if (!links.length) return;
        let currentMessages = [];
        let readTimes = {};
        let deletedMessages = new Set();
        try {
            currentMessages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]");
            readTimes = JSON.parse(localStorage.getItem("rocarvioConversationReads") || "{}");
            const deletedRecords = JSON.parse(localStorage.getItem("rocarvioDeletedMessagesByUser") || "{}");
            deletedMessages = new Set(deletedRecords[session?.email] || []);
        } catch {
            currentMessages = [];
            readTimes = {};
            deletedMessages = new Set();
        }
        const grouped = new Map();
        if (isLoggedIn) {
            currentMessages
                .filter((message) =>
                    !deletedMessages.has(message.id) &&
                    (message.buyerEmail === session.email || message.sellerEmail === session.email))
                .forEach((message) => {
                    const key = `${message.carId}|${message.buyerEmail || ""}|${message.sellerEmail || ""}`;
                    const existing = grouped.get(key);
                    if (!existing || new Date(message.createdAt) > new Date(existing.createdAt)) {
                        grouped.set(key, message);
                    }
                });
        }
        const unreadCount = [...grouped.entries()].filter(([key, message]) => {
            const outgoing = message.senderEmail
                ? message.senderEmail === session.email
                : message.buyerEmail === session.email;
            const accountReadKey = `${session.email}|${key}`;
            return !outgoing &&
                new Date(message.createdAt).getTime() > new Date(readTimes[accountReadKey] || 0).getTime();
        }).length;

        links.forEach((link) => {
            let badge = link.querySelector(".messages-count");
            if (!badge) {
                badge = document.createElement("span");
                badge.className = "messages-count";
                link.appendChild(badge);
            }
            badge.textContent = String(unreadCount);
            badge.hidden = unreadCount === 0;
            link.setAttribute(
                "aria-label",
                unreadCount ? `Mesaje, ${unreadCount} conversații necitite` : "Mesaje"
            );
        });
    };
    renderUnreadMessages();
    window.addEventListener("messagesreadchange", renderUnreadMessages);
    window.addEventListener("storage", (event) => {
        if (["rocarvioMessages", "rocarvioConversationReads", "rocarvioDeletedMessagesByUser"].includes(event.key)) {
            renderUnreadMessages();
        }
    });

    const renderNotifications = () => {
        if (!isLoggedIn) return;
        const unreadCount = window.RoCarvioNotifications?.getUnread(profile.email).length || 0;
        document.querySelectorAll(".notification-link").forEach((link) => {
            const badge = link.querySelector(".notification-count");
            if (!badge) return;
            badge.textContent = String(unreadCount);
            badge.hidden = unreadCount === 0;
            link.setAttribute(
                "aria-label",
                unreadCount ? `Notificări, ${unreadCount} necitite` : "Notificări"
            );
        });
    };

    if (isLoggedIn) {
        document.querySelectorAll(".header-buttons").forEach((actions) => {
            if (actions.querySelector(".notification-link")) return;
            const link = document.createElement("a");
            link.href = "cont.html#notificari";
            link.className = "notification-link";
            link.innerHTML = '<span aria-hidden="true">●</span> Notificări <b class="notification-count" hidden>0</b>';
            const publishLink = actions.querySelector(".btn-publica");
            const accountLink = actions.querySelector(".login-link");
            actions.insertBefore(link, publishLink || accountLink || null);
        });
        renderNotifications();
    }
    window.addEventListener("notificationschange", renderNotifications);
    window.addEventListener("storage", (event) => {
        if (["rocarvioSellerReviews", "rocarvioNotificationReads"].includes(event.key)) {
            renderNotifications();
        }
    });

    document.querySelectorAll(".login-link").forEach((link) => {
        if (!isLoggedIn) return;
        link.href = "cont.html";
        link.textContent = "";
        link.classList.add("account-nav-user");

        const avatar = document.createElement("span");
        avatar.className = "account-nav-avatar";
        let photoRecords = {};
        try {
            photoRecords = JSON.parse(localStorage.getItem("rocarvioProfilePhotos") || "{}");
        } catch {
            photoRecords = {};
        }
        const photoRecord = photoRecords[profile.email] || null;
        const savedPhoto = photoRecord?.data || (profiles.length <= 1 ? localStorage.getItem("rocarvioProfilePhoto") : "");

        if (savedPhoto) {
            const image = document.createElement("img");
            image.src = savedPhoto;
            image.alt = "";
            try {
                const settings = photoRecord?.settings ||
                    JSON.parse(localStorage.getItem("rocarvioProfilePhotoSettings") || "null");
                // Fotografiile salvate de editor sunt deja decupate la 640 × 640 px.
                // Reaplicarea transformării pe fiecare pagină le deplasa a doua oară.
                if (photoRecord?.cropped !== true && settings) {
                    image.style.transform =
                        `translate(${-(Number(settings.x) || 0)}%, ${-(Number(settings.y) || 0)}%) scale(${Number(settings.zoom) || 1})`;
                }
            } catch {
                // Folosește încadrarea standard dacă setările locale nu pot fi citite.
            }
            avatar.appendChild(image);
        } else {
            avatar.textContent =
                `${profile.firstName?.[0] || ""}${profile.lastName?.[0] || ""}`.toUpperCase();
        }

        const name = document.createElement("span");
        name.className = "account-nav-name";
        name.textContent = profile.firstName || "Contul meu";

        link.append(avatar, name);
        link.setAttribute("aria-label", "Deschide contul meu");
        const currentPage = window.location.pathname.split("/").pop() || "index.html";
        if (currentPage === "cont.html") {
            link.setAttribute("aria-current", "page");
            link.addEventListener("click", (event) => {
                event.preventDefault();
                window.scrollTo({ top: 0, behavior: "smooth" });
            });
        }
    });
})();
