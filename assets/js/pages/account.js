import { deleteField, doc, getDoc, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { updateProfile } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import { firebaseAuth, firebaseDb } from "../firebase/config.js";
import { observeAnalyticsForOwner } from "../firebase/analytics.js?v=20260729-1";
import { firstListingPhoto } from "../services/listing-media.js";
import { DEALER_PLAN_LIMITS as dealerPlanLimits, DEALER_PLAN_NAMES as dealerPlanNames, isValidCompanyCui as validCompanyCui, normalizeCompanyCui } from "../services/dealer-plans.js";
import { passwordStrengthScore } from "../services/account-validation.js";
import { loadLocalIdentity, normalizeEmailAddress } from "../services/local-session.js";
import { encodeCanvasWithinLimit } from "../services/image-processing.js";
import { isListingDueForArchive, listingExpiry, listingState, nextListingExpiry } from "../services/listing-lifecycle.js";
import { lockPageForModal, unlockPageForModal } from "../core/modal-scroll-lock.js";
import { confirmSiteAction } from "../core/site-dialog.js";

(() => {
    const { session, profiles, legacyProfile, profile } = loadLocalIdentity();
    let storedListings = [];
    try {
        storedListings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
    } catch {
        storedListings = [];
    }
    const refreshStoredListings = (listings = null) => {
        if (Array.isArray(listings)) {
            storedListings = listings;
            return;
        }
        if (Array.isArray(window.RoCarvioListings)) {
            storedListings = window.RoCarvioListings;
            return;
        }
        try {
            storedListings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
        } catch {
            storedListings = [];
        }
    };
    if (!profile || !session || profile.email !== session.email) {
        window.location.replace("login.html");
        return;
    }
    const normalizeEmail = normalizeEmailAddress;
    let isAdminAccount = false;
    let ownerAnalyticsEvents = [];
    let ownerAnalyticsLoaded = false;
    const ownerDeviceId = localStorage.getItem("rocarvioAnonymousDeviceId") || "";
    const analyticsCount = (type, listingId = "") => {
        const targetListingId = String(listingId || "");
        const uniqueVisitors = new Set();
        ownerAnalyticsEvents.forEach((event) => {
            if (event.type !== type) return;
            if (targetListingId && String(event.listingId || "") !== targetListingId) return;
            if (ownerDeviceId && event.deviceId === ownerDeviceId) return;
            const target = targetListingId
                ? targetListingId
                : String(event.listingId || event.profileEmail || profile.email);
            uniqueVisitors.add(`${target}:${event.deviceId || event.id}`);
        });
        return uniqueVisitors.size;
    };

    const accountNames = {
        buyer: "Cumpărător",
        seller: "Vânzător",
        both: "Cumpărător și vânzător",
        normal: "Cont normal",
        dealer: "Dealer auto",
    };
    const hasDealerProfessionalIdentity = () =>
        Boolean(String(profile.companyName || "").trim()) &&
        validCompanyCui(profile.companyCui) &&
        profile.dealerProfessionalConfirmed === true;
    const readPendingDealerPlans = () => {
        try {
            return JSON.parse(localStorage.getItem("rocarvioPendingDealerPlans") || "{}");
        } catch {
            return {};
        }
    };
    const writePendingDealerPlans = (plans) =>
        localStorage.setItem("rocarvioPendingDealerPlans", JSON.stringify(plans));
    const dealerUpgradePanel = document.getElementById("upgrade-dealer");
    const pendingDealerPlans = readPendingDealerPlans();
    const requestedDealerPlan = new URLSearchParams(window.location.search).get("plan");
    const pendingDealerUpgradePlan =
        (dealerPlanLimits[requestedDealerPlan] ? requestedDealerPlan : "") ||
        pendingDealerPlans[profile.email] ||
        sessionStorage.getItem("rocarvioPendingDealerPlan");
    const showDealerUpgrade = profile.accountType !== "dealer" &&
        Boolean(dealerPlanLimits[pendingDealerUpgradePlan]) &&
        pendingDealerUpgradePlan !== "Fără pachet";
    dealerUpgradePanel.hidden = !showDealerUpgrade;
    if (showDealerUpgrade) {
        const pricing = dealerPlanLimits[pendingDealerUpgradePlan];
        document.getElementById("dealerUpgradePlan").textContent =
            `${dealerPlanNames[pendingDealerUpgradePlan]} · ${pricing.launchPrice} lei / 30 zile`;
        document.getElementById("dealerUpgradeCompanyName").value =
            profile.companyName || "";
        document.getElementById("dealerUpgradeCompanyCui").value =
            profile.companyCui || "";
        document.getElementById("dealerUpgradeProfessionalConfirmation").checked =
            profile.dealerProfessionalConfirmed === true;
        if (pendingDealerPlans[profile.email] !== pendingDealerUpgradePlan) {
            pendingDealerPlans[profile.email] = pendingDealerUpgradePlan;
            writePendingDealerPlans(pendingDealerPlans);
        }
        sessionStorage.setItem("rocarvioPendingDealerPlan", pendingDealerUpgradePlan);
        if (window.location.hash === "#upgrade-dealer") {
            requestAnimationFrame(() =>
                dealerUpgradePanel.scrollIntoView({ behavior: "smooth", block: "center" }));
        }
    }
    document.getElementById("cancelDealerUpgrade").addEventListener("click", () => {
        const plans = readPendingDealerPlans();
        delete plans[profile.email];
        writePendingDealerPlans(plans);
        sessionStorage.removeItem("rocarvioPendingDealerPlan");
        dealerUpgradePanel.hidden = true;
        history.replaceState(null, "", "cont.html");
    });
    document.getElementById("confirmDealerUpgrade").addEventListener("click", async (event) => {
        const plan =
            (dealerPlanLimits[requestedDealerPlan] ? requestedDealerPlan : "") ||
            readPendingDealerPlans()[profile.email] ||
            sessionStorage.getItem("rocarvioPendingDealerPlan");
        if (!dealerPlanLimits[plan] || plan === "Fără pachet") return;
        const companyName =
            document.getElementById("dealerUpgradeCompanyName").value.trim();
        const companyCui = normalizeCompanyCui(
            document.getElementById("dealerUpgradeCompanyCui").value
        );
        const professionalConfirmed =
            document.getElementById("dealerUpgradeProfessionalConfirmation").checked;
        const upgradeError = document.getElementById("dealerUpgradeError");
        if (!companyName || !validCompanyCui(companyCui) || !professionalConfirmed) {
            upgradeError.hidden = false;
            upgradeError.textContent =
                "Completează denumirea profesională, un CUI/CIF valid și confirmă activitatea profesională.";
            document.getElementById(
                !companyName ? "dealerUpgradeCompanyName" : "dealerUpgradeCompanyCui"
            ).focus();
            return;
        }
        upgradeError.hidden = true;
        const button = event.currentTarget;
        button.disabled = true;
        button.textContent = "Se activează...";
        profile.accountType = "dealer";
        profile.companyName = companyName;
        profile.companyCui = companyCui;
        profile.dealerProfessionalConfirmed = true;
        profile.dealerProfessionalConfirmedAt = new Date().toISOString();
        profile.updatedAt = new Date().toISOString();
        const profileIndex = profiles.findIndex((item) => item.email === profile.email);
        if (profileIndex !== -1) profiles[profileIndex] = profile;
        localStorage.setItem("rocarvioLocalProfiles", JSON.stringify(profiles));
        localStorage.setItem("rocarvioLocalProfile", JSON.stringify(profile));
        const subscriptions = JSON.parse(localStorage.getItem("rocarvioDealerSubscriptions") || "{}");
        const subscription = {
            plan,
            price: dealerPlanLimits[plan].launchPrice,
            standardPrice: dealerPlanLimits[plan].standardPrice,
            currency: "RON",
            billingPeriodDays: 30,
            priceType: "launch",
            promotionsUsed: 0,
            periodStart: new Date().toISOString(),
            changedAt: new Date().toISOString(),
            demo: true
        };
        subscriptions[profile.email] = subscription;
        localStorage.setItem("rocarvioDealerSubscriptions", JSON.stringify(subscriptions));
        const plans = readPendingDealerPlans();
        delete plans[profile.email];
        writePendingDealerPlans(plans);
        sessionStorage.removeItem("rocarvioPendingDealerPlan");
        try {
            const user = firebaseAuth.currentUser;
            if (!user) throw new Error("Sesiunea Firebase nu este activă.");
            await Promise.all([
                setDoc(doc(firebaseDb, "users", user.uid), {
                    accountType: "dealer",
                    companyName,
                    companyCui,
                    dealerProfessionalConfirmed: true,
                    dealerProfessionalConfirmedAt: profile.dealerProfessionalConfirmedAt,
                    updatedAt: serverTimestamp()
                }, { merge: true }),
                setDoc(doc(firebaseDb, "userData", user.uid), {
                    dealerSubscription: subscription,
                    pendingDealerPlan: null,
                    updatedAt: serverTimestamp()
                }, { merge: true })
            ]);
        } catch (error) {
            console.error("RoCarvio dealer upgrade:", error);
            button.disabled = false;
            button.textContent = "Confirmă upgrade-ul";
            const upgradeError = document.getElementById("dealerUpgradeError");
            if (upgradeError) {
                upgradeError.hidden = false;
                upgradeError.textContent = "Upgrade-ul nu a putut fi salvat. Verifică sesiunea și conexiunea, apoi încearcă din nou.";
            }
            return;
        }
        window.location.href = "cont.html#dealerAccountPanel";
    });

    const renderProfileVerificationBadge = () => {
        const name = document.getElementById("profileName");
        const existing = name.querySelector(":scope > .rocarvio-verified-icon");
        if (profile.accountType !== "dealer" || profile.dealerVerified !== true) {
            existing?.remove();
            return;
        }
        if (existing) return;
        const badge = document.createElement("span");
        badge.className = "rocarvio-verified-icon";
        badge.setAttribute("role", "img");
        badge.setAttribute("aria-label", "Dealer verificat");
        badge.title = "Dealer verificat de RoCarvio";
        name.appendChild(badge);
    };
    const renderProfileSummary = () => {
        document.getElementById("accountGreeting").textContent = `Salut, ${profile.firstName}!`;
        document.getElementById("profileName").textContent = `${profile.firstName} ${profile.lastName}`;
        document.getElementById("profileEmail").textContent = profile.email;
        const dealerDetails = profile.accountType === "dealer"
            ? ` · Dealer · ${dealerPlanNames[profile.dealerPlan || "Start"]}`
            : "";
        document.getElementById("profileType").textContent = isAdminAccount
            ? `Administrator${dealerDetails}`
            : accountNames[profile.accountType] || "Utilizator RoCarvio";
        document.getElementById("profileInitials").textContent =
            `${profile.firstName?.[0] || ""}${profile.lastName?.[0] || ""}`.toUpperCase();
        renderProfileVerificationBadge();
    };
    renderProfileSummary();

    const adminPanelButton = document.getElementById("openAdminPanel");
    adminPanelButton.addEventListener("click", () => {
        window.location.href = "admin.html";
    });
    firebaseAuth.currentUser?.getIdTokenResult().then((token) => {
        isAdminAccount = token.claims.admin === true;
        if (!isAdminAccount) return;
        renderProfileSummary();
        adminPanelButton.hidden = false;
    }).catch((error) => console.error("RoCarvio admin role:", error));

    const notificationDate = (value) => new Date(value).toLocaleString("ro-RO", {
        day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
    });
    const renderAccountNotifications = () => {
        const list = document.getElementById("accountNotificationsList");
        const empty = document.getElementById("accountNotificationsEmpty");
        const markRead = document.getElementById("markNotificationsRead");
        const notifications = window.RoCarvioNotifications?.getAll(profile.email) || [];
        const unreadIds = new Set((window.RoCarvioNotifications?.getUnread(profile.email) || []).map((item) => item.id));
        list.replaceChildren();
        notifications.slice(0, 20).forEach((notification) => {
            const item = document.createElement("article");
            item.className = `account-notification-item${unreadIds.has(notification.id) ? " unread" : ""}`;
            const icon = document.createElement("b");
            icon.textContent = notification.icon || "●";
            const content = document.createElement("div");
            const title = document.createElement("strong");
            title.textContent = notification.title;
            const details = document.createElement("p");
            details.textContent = notification.details || "RoCarvio";
            const message = document.createElement("span");
            message.textContent = notification.message || "";
            const date = document.createElement("small");
            date.textContent = notificationDate(notification.createdAt);
            const dismiss = document.createElement("button");
            dismiss.type = "button";
            dismiss.className = "account-notification-dismiss";
            dismiss.textContent = "×";
            dismiss.setAttribute("aria-label", `Șterge notificarea: ${notification.title}`);
            dismiss.addEventListener("click", (event) => {
                event.preventDefault();
                event.stopPropagation();
                window.RoCarvioNotifications?.dismiss(notification.id, profile.email);
            });
            content.append(title, details, message, date);
            item.append(icon, content, dismiss);
            if (notification.link) {
                item.tabIndex = 0;
                item.setAttribute("role", "link");
                const open = () => { window.location.href = notification.link; };
                item.addEventListener("click", open);
                item.addEventListener("keydown", (event) => {
                    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); }
                });
            }
            list.appendChild(item);
        });
        empty.hidden = notifications.length > 0;
        markRead.hidden = unreadIds.size === 0;
    };
    renderAccountNotifications();
    document.getElementById("markNotificationsRead").addEventListener("click", () => {
        window.RoCarvioNotifications?.markAllRead(profile.email);
        renderAccountNotifications();
    });
    window.addEventListener("notificationschange", renderAccountNotifications);
    window.addEventListener("rocarvionotificationsready", renderAccountNotifications);

    const photoInput = document.getElementById("profilePhotoInput");
    const profilePhoto = document.getElementById("profilePhoto");
    const profileInitials = document.getElementById("profileInitials");
    const photoLabel = document.getElementById("profilePhotoLabel");
    const editPhotoButton = document.getElementById("editProfilePhoto");
    const removePhotoButton = document.getElementById("removeProfilePhoto");
    const photoFeedback = document.getElementById("profilePhotoFeedback");
    const openDealerBrandingButton = document.getElementById("openDealerBranding");
    const openDealerPublicProfileButton = document.getElementById("openDealerPublicProfile");
    const dealerPublishButton = document.getElementById("dealerPublishButton");
    const profileEditor = document.getElementById("profileEditor");
    const editorImage = document.getElementById("profileEditorImage");
    const profileEditorCanvas = document.getElementById("profileEditorCanvas");
    const zoomControl = document.getElementById("profileZoom");
    const positionXControl = document.getElementById("profilePositionX");
    const positionYControl = document.getElementById("profilePositionY");
    const profileZoomValue = document.getElementById("profileZoomValue");
    const profilePositionXValue = document.getElementById("profilePositionXValue");
    const profilePositionYValue = document.getElementById("profilePositionYValue");
    const profileImageDetails = document.getElementById("profileImageDetails");
    const saveProfileEditorButton = document.getElementById("saveProfileEditor");
    const profileZoomOutButton = document.getElementById("profileZoomOut");
    const profileZoomInButton = document.getElementById("profileZoomIn");
    const profileResetButton = document.getElementById("profileReset");
    const mobileAccountActionsToggle = document.getElementById("toggleAccountActionsMobile");
    const accountProfileCard = document.querySelector(".account-profile");
    let pendingPhotoData = "";
    let pendingPhotoOriginalData = "";
    let pendingPhotoMeta = null;
    const setMobileAccountActionsOpen = (open) => {
        if (!accountProfileCard || !mobileAccountActionsToggle) return;
        const expanded = Boolean(open);
        accountProfileCard.classList.toggle("mobile-actions-open", expanded);
        mobileAccountActionsToggle.setAttribute("aria-expanded", String(expanded));
        const icon = mobileAccountActionsToggle.querySelector("b");
        if (icon) icon.textContent = expanded ? "−" : "＋";
    };
    mobileAccountActionsToggle?.addEventListener("click", () => {
        setMobileAccountActionsOpen(!accountProfileCard?.classList.contains("mobile-actions-open"));
    });
    setMobileAccountActionsOpen(false);

    const readPhotoRecords = () => {
        try {
            return JSON.parse(localStorage.getItem("rocarvioProfilePhotos") || "{}");
        } catch {
            return {};
        }
    };
    const savePhotoRecord = (data, settings, originalData = "", cropped = true) => {
        const records = readPhotoRecords();
        if (data) {
            records[profile.email] = {
                data,
                originalData: originalData || data,
                settings: settings || { zoom: 1, x: 0, y: 0, coordinateVersion: 2 },
                cropped
            };
        } else {
            delete records[profile.email];
        }
        localStorage.setItem("rocarvioProfilePhotos", JSON.stringify(records));
    };
    const readPhotoSettings = () => {
        try {
            return readPhotoRecords()[profile.email]?.settings ||
                { zoom: 1, x: 0, y: 0, coordinateVersion: 2 };
        } catch {
            return { zoom: 1, x: 0, y: 0, coordinateVersion: 2 };
        }
    };

    const applyPhotoPosition = (image, settings = readPhotoSettings()) => {
        image.style.transform =
            `translate(${-(Number(settings.x) || 0)}%, ${-(Number(settings.y) || 0)}%) scale(${Number(settings.zoom) || 1})`;
    };

    const applyStoredPhoto = (image, record) => {
        if (record?.cropped) image.removeAttribute("style");
        else applyPhotoPosition(image, record?.settings || readPhotoSettings());
    };

    const showProfilePhoto = (photoData, record = readPhotoRecords()[profile.email]) => {
        const hasPhoto = Boolean(photoData);
        profilePhoto.hidden = !hasPhoto;
        profileInitials.hidden = hasPhoto;
        editPhotoButton.hidden = !hasPhoto;
        removePhotoButton.hidden = !hasPhoto;
        photoLabel.textContent = hasPhoto ? "Înlocuiește fotografia" : "Adaugă o fotografie";
        if (hasPhoto) {
            profilePhoto.src = photoData;
            applyStoredPhoto(profilePhoto, record);
        } else {
            profilePhoto.removeAttribute("src");
            profilePhoto.removeAttribute("style");
        }

        document.querySelectorAll(".account-nav-avatar").forEach((avatar) => {
            avatar.replaceChildren();
            if (hasPhoto) {
                const image = document.createElement("img");
                image.src = photoData;
                image.alt = "";
                applyStoredPhoto(image, record);
                avatar.appendChild(image);
            } else {
                avatar.textContent =
                    `${profile.firstName?.[0] || ""}${profile.lastName?.[0] || ""}`.toUpperCase();
            }
        });
    };

    const localPhotoRecord = readPhotoRecords()[profile.email] || null;
    showProfilePhoto(localPhotoRecord?.data || "", localPhotoRecord);

    const loadRemoteProfilePhoto = async () => {
        const user = firebaseAuth.currentUser;
        if (!user) return;
        try {
            const snapshot = await getDoc(doc(firebaseDb, "userData", user.uid));
            if (!snapshot.exists()) return;
            const data = snapshot.data();
            const storedPhoto = data.profilePhoto || null;
            const legacyPhotoData = data.profilePhotoData || "";
            if (!storedPhoto?.data && !legacyPhotoData) return;
            const record = storedPhoto?.data ? storedPhoto : {
                data: legacyPhotoData,
                originalData: data.profilePhotoOriginalData || legacyPhotoData,
                settings: data.profilePhotoCrop || { zoom: 1, x: 0, y: 0 },
                cropped: data.profilePhotoCropped !== false
            };
            savePhotoRecord(record.data, record.settings, record.originalData, record.cropped);
            showProfilePhoto(record.data, record);
        } catch (error) {
            console.warn("RoCarvio profile photo load:", error);
        }
    };
    loadRemoteProfilePhoto();

    const dealerInitials = () => {
        const source = String(profile.companyName || `${profile.firstName || ""} ${profile.lastName || ""}`).trim();
        return source.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "RC";
    };
    const syncDealerHeroBranding = (logoUrl = "") => {
        if (profile.accountType !== "dealer") return;

        // Fotografia personală a contului rămâne independentă de logo-ul public al dealerului.
        // Astfel, utilizatorul poate muta/redimensiona fotografia, badge-ul (logo-ul) și coperta separat.
        const personalRecord = readPhotoRecords()[profile.email];
        if (personalRecord?.data) {
            profilePhoto.alt = "Fotografia de profil";
            profilePhoto.src = personalRecord.data;
            profilePhoto.hidden = false;
            profileInitials.hidden = true;
            applyStoredPhoto(profilePhoto, personalRecord);
            return;
        }

        const preview = document.getElementById("dealerLogoPreview");
        const availableLogo = logoUrl || (!preview?.hidden ? preview?.getAttribute("src") || "" : "");
        profilePhoto.alt = "Logo-ul parcului auto";
        profilePhoto.removeAttribute("style");
        if (availableLogo) {
            profilePhoto.src = availableLogo;
            profilePhoto.hidden = false;
            profileInitials.hidden = true;
        } else {
            profilePhoto.hidden = true;
            profilePhoto.removeAttribute("src");
            profileInitials.hidden = false;
            profileInitials.textContent = dealerInitials();
        }
    };
    window.addEventListener("rocarviodealerbrandingchange", (event) => {
        syncDealerHeroBranding(event.detail?.dealerLogoUrl || "");
    });
    openDealerBrandingButton.addEventListener("click", () => {
        const branding = document.getElementById("dealerBranding");
        if (!branding) return;
        branding.scrollIntoView({ behavior: "smooth", block: "start" });
        branding.querySelector(".dealer-branding-heading h3")?.focus?.();
    });
    openDealerPublicProfileButton.addEventListener("click", () => {
        window.location.href = `profil-vanzator.html?seller=${encodeURIComponent(profile.uid)}`;
    });
    dealerPublishButton.addEventListener("click", () => {
        window.location.href = "adauga.html";
    });

    const drawProfileCrop = (targetCanvas) => {
        if (!editorImage.naturalWidth || !editorImage.naturalHeight) return false;
        const size = 640;
        targetCanvas.width = size;
        targetCanvas.height = size;
        const context = targetCanvas.getContext("2d", { alpha: true });
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.clearRect(0, 0, size, size);
        const width = editorImage.naturalWidth;
        const height = editorImage.naturalHeight;
        const zoom = Math.max(1, Number(zoomControl.value) || 1);
        const baseScale = Math.max(size / width, size / height);
        const scale = baseScale * zoom;
        const drawWidth = width * scale;
        const drawHeight = height * scale;
        // Valorile negative mută fotografia spre stânga/sus, cele pozitive spre dreapta/jos.
        // Astfel fotografia urmează degetul, nu se deplasează în sens invers.
        const panX = Math.max(-1, Math.min(1, (Number(positionXControl.value) || 0) / 100));
        const panY = Math.max(-1, Math.min(1, (Number(positionYControl.value) || 0) / 100));
        const overflowX = Math.max(0, drawWidth - size);
        const overflowY = Math.max(0, drawHeight - size);
        const offsetX = (size - drawWidth) / 2 + panX * overflowX / 2;
        const offsetY = (size - drawHeight) / 2 + panY * overflowY / 2;
        context.drawImage(editorImage, offsetX, offsetY, drawWidth, drawHeight);
        return true;
    };

    const profilePositionLabel = (value, negativeLabel, positiveLabel) => {
        const number = Number(value) || 0;
        if (number <= -85) return negativeLabel;
        if (number >= 85) return positiveLabel;
        if (Math.abs(number) <= 2) return "Centru";
        return `${number > 0 ? "+" : ""}${number}`;
    };

    const updateEditorPreview = () => {
        drawProfileCrop(profileEditorCanvas);
        profileZoomValue.textContent = `${Math.round((Number(zoomControl.value) || 1) * 100)}%`;
        profilePositionXValue.textContent = profilePositionLabel(positionXControl.value, "Stânga", "Dreapta");
        profilePositionYValue.textContent = profilePositionLabel(positionYControl.value, "Sus", "Jos");
    };

    const profileFormatBytes = (bytes) => {
        const value = Number(bytes) || 0;
        if (value < 1024) return `${value} B`;
        if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
        return `${(value / 1024 / 1024).toFixed(1)} MB`;
    };

    const openPhotoEditor = (
        photoData,
        settings = { zoom: 1, x: 0, y: 0 },
        meta = null,
        originalData = photoData
    ) => {
        pendingPhotoData = photoData;
        pendingPhotoOriginalData = originalData || photoData;
        pendingPhotoMeta = meta;
        editorImage.onload = updateEditorPreview;
        editorImage.src = photoData;
        const legacyCoordinates = settings?.coordinateVersion !== 2;
        const savedX = Number(settings?.x) || 0;
        const savedY = Number(settings?.y) || 0;
        const normalizedX = legacyCoordinates ? -(savedX / 45) * 100 : savedX;
        const normalizedY = legacyCoordinates ? -(savedY / 45) * 100 : savedY;
        zoomControl.value = String(Math.max(1, Math.min(4, Number(settings?.zoom) || 1)));
        positionXControl.value = String(Math.max(-100, Math.min(100, normalizedX)));
        positionYControl.value = String(Math.max(-100, Math.min(100, normalizedY)));
        updateEditorPreview();
        if (profileImageDetails) {
            const dimensions = meta?.width && meta?.height ? `${meta.width} × ${meta.height} px` : "imagine salvată";
            const size = meta?.size ? ` · ${profileFormatBytes(meta.size)}` : "";
            profileImageDetails.textContent = `${meta?.name || "Fotografie"} · ${dimensions}${size} · salvare finală 640 × 640 px`;
        }
        profileEditor.hidden = false;
        lockPageForModal("profile-editor");
        document.getElementById("closeProfileEditor")?.focus({ preventScroll: true });
    };

    const closePhotoEditor = () => {
        profileEditor.hidden = true;
        unlockPageForModal("profile-editor");
        pendingPhotoData = "";
        pendingPhotoOriginalData = "";
        pendingPhotoMeta = null;
        editorImage.onload = null;
        if (typeof profilePointers !== "undefined") profilePointers.clear();
        profileGesture = null;
        document.querySelector(".profile-editor-preview")?.classList.remove("dragging");
        if (profileImageDetails) profileImageDetails.textContent = "";
    };

    const encodeProfileCanvas = (sourceCanvas, maxLength = 220000) =>
        encodeCanvasWithinLimit(sourceCanvas, {
            maxLength,
            initialQuality: .86,
            minimumQuality: .28,
            qualityStep: .08,
            shrinkFactor: .84,
            minimumWidth: 320,
            minimumHeight: 320,
            maxAttempts: 9,
            keepSquare: true,
        });

    const createCroppedProfilePhoto = async () => {
        if (!editorImage.complete || !editorImage.naturalWidth) {
            await new Promise((resolve, reject) => {
                editorImage.addEventListener("load", resolve, { once: true });
                editorImage.addEventListener("error", reject, { once: true });
            });
        }
        const canvas = document.createElement("canvas");
        if (!drawProfileCrop(canvas)) throw new Error("Fotografia nu este încă pregătită.");
        return encodeProfileCanvas(canvas, 220000);
    };

    [zoomControl, positionXControl, positionYControl].forEach((control) => {
        control.addEventListener("input", updateEditorPreview);
    });

    const editorPreview = document.querySelector(".profile-editor-preview");
    const profilePointers = new Map();
    let profileGesture = null;
    const clampProfilePosition = (value) => Math.max(-100, Math.min(100, value));
    const clampProfileZoom = (value) => Math.max(1, Math.min(4, value));
    const pointerDistance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);

    const beginProfileGesture = () => {
        const pointers = [...profilePointers.values()];
        if (pointers.length >= 2) {
            profileGesture = {
                type: "pinch",
                distance: Math.max(1, pointerDistance(pointers[0], pointers[1])),
                zoom: Number(zoomControl.value) || 1
            };
        } else if (pointers.length === 1) {
            profileGesture = {
                type: "drag",
                startX: pointers[0].x,
                startY: pointers[0].y,
                positionX: Number(positionXControl.value) || 0,
                positionY: Number(positionYControl.value) || 0
            };
        } else {
            profileGesture = null;
        }
    };

    editorPreview.addEventListener("pointerdown", (event) => {
        if (!pendingPhotoData) return;
        profilePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        try { editorPreview.setPointerCapture(event.pointerId); } catch {}
        editorPreview.classList.add("dragging");
        beginProfileGesture();
        event.preventDefault();
    });

    editorPreview.addEventListener("pointermove", (event) => {
        if (!profilePointers.has(event.pointerId)) return;
        profilePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const pointers = [...profilePointers.values()];
        if (pointers.length >= 2) {
            if (profileGesture?.type !== "pinch") beginProfileGesture();
            const distance = Math.max(1, pointerDistance(pointers[0], pointers[1]));
            zoomControl.value = String(clampProfileZoom(profileGesture.zoom * distance / profileGesture.distance).toFixed(2));
            updateEditorPreview();
            event.preventDefault();
            return;
        }
        if (pointers.length === 1) {
            if (profileGesture?.type !== "drag") beginProfileGesture();
            const rectangle = editorPreview.getBoundingClientRect();
            const deltaX = pointers[0].x - profileGesture.startX;
            const deltaY = pointers[0].y - profileGesture.startY;
            positionXControl.value = String(clampProfilePosition(
                profileGesture.positionX + (deltaX / Math.max(1, rectangle.width)) * 200
            ));
            positionYControl.value = String(clampProfilePosition(
                profileGesture.positionY + (deltaY / Math.max(1, rectangle.height)) * 200
            ));
            updateEditorPreview();
            event.preventDefault();
        }
    });

    const endProfilePointer = (event) => {
        profilePointers.delete(event.pointerId);
        if (!profilePointers.size) editorPreview.classList.remove("dragging");
        beginProfileGesture();
    };
    editorPreview.addEventListener("pointerup", endProfilePointer);
    editorPreview.addEventListener("pointercancel", endProfilePointer);
    editorPreview.addEventListener("lostpointercapture", endProfilePointer);
    editorPreview.addEventListener("wheel", (event) => {
        event.preventDefault();
        const direction = event.deltaY < 0 ? 1 : -1;
        zoomControl.value = String(clampProfileZoom(Number(zoomControl.value) + direction * 0.12).toFixed(2));
        updateEditorPreview();
    }, { passive: false });

    const changeProfileZoom = (amount) => {
        zoomControl.value = String(clampProfileZoom(Number(zoomControl.value) + amount).toFixed(2));
        updateEditorPreview();
    };
    profileZoomOutButton?.addEventListener("click", () => changeProfileZoom(-0.15));
    profileZoomInButton?.addEventListener("click", () => changeProfileZoom(0.15));
    profileResetButton?.addEventListener("click", () => {
        zoomControl.value = "1";
        positionXControl.value = "0";
        positionYControl.value = "0";
        updateEditorPreview();
    });

    document.getElementById("closeProfileEditor").addEventListener("click", closePhotoEditor);
    document.getElementById("cancelProfileEditor").addEventListener("click", closePhotoEditor);
    profileEditor.addEventListener("click", (event) => {
        if (event.target === profileEditor) closePhotoEditor();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !profileEditor.hidden) closePhotoEditor();
    });
    saveProfileEditorButton.addEventListener("click", async () => {
        if (!pendingPhotoData) return;
        const settings = {
            zoom: Number(zoomControl.value),
            x: Number(positionXControl.value),
            y: Number(positionYControl.value),
            coordinateVersion: 2
        };
        saveProfileEditorButton.disabled = true;
        saveProfileEditorButton.textContent = "Se salvează…";
        try {
            const croppedData = await createCroppedProfilePhoto();
            if (!croppedData) throw new Error("Fotografia nu a putut fi procesată.");
            const originalData = pendingPhotoOriginalData || pendingPhotoData;
            const record = { data: croppedData, originalData, settings, cropped: true };
            let localSaved = true;
            try {
                savePhotoRecord(croppedData, settings, originalData, true);
            } catch (error) {
                localSaved = false;
                console.warn("RoCarvio profile photo local save:", error);
            }
            showProfilePhoto(croppedData, record);
            if (profile.accountType === "dealer" && localSaved) syncDealerHeroBranding();

            let synced = false;
            const user = firebaseAuth.currentUser;
            if (user) {
                try {
                    await setDoc(doc(firebaseDb, "userData", user.uid), {
                        profilePhoto: record,
                        profilePhotoData: deleteField(),
                        profilePhotoOriginalData: deleteField(),
                        profilePhotoCrop: deleteField(),
                        profilePhotoCropped: deleteField(),
                        profilePhotoUpdatedAt: serverTimestamp()
                    }, { merge: true });
                    synced = true;
                } catch (error) {
                    console.warn("RoCarvio profile photo sync:", error);
                }
            }
            photoFeedback.hidden = false;
            photoFeedback.className = "account-photo-feedback success";
            photoFeedback.textContent = synced
                ? "Fotografia și încadrarea au fost salvate în cont."
                : (localSaved
                    ? "Fotografia a fost salvată pe acest dispozitiv. Sincronizarea online nu a reușit."
                    : "Fotografia este afișată, dar nu a putut fi salvată permanent.");
            closePhotoEditor();
        } catch (error) {
            console.error("RoCarvio profile crop:", error);
            photoFeedback.hidden = false;
            photoFeedback.className = "account-photo-feedback error";
            photoFeedback.textContent = error?.message || "Fotografia nu a putut fi salvată.";
        } finally {
            saveProfileEditorButton.disabled = false;
            saveProfileEditorButton.textContent = "Salvează încadrarea";
        }
    });

    const publishConfirmation = document.getElementById("publishConfirmation");
    try {
        const confirmation = JSON.parse(localStorage.getItem("rocarvioLastPublishConfirmation") || "null");
        const confirmationListing = confirmation
            ? storedListings.find((listing) => listing.id === confirmation.listingId)
            : null;
        const confirmationOwner = confirmation?.ownerEmail || confirmationListing?.ownerEmail;
        const confirmationExpiry = confirmationListing
            ? listingExpiry(confirmationListing)
            : 0;
        const confirmationStillRelevant = confirmationListing &&
            ["Activ", "Rezervat"].includes(confirmationListing.status || "Activ") &&
            confirmationExpiry > Date.now();
        if (confirmation && confirmationOwner === profile.email && confirmationStillRelevant) {
            document.getElementById("confirmationTitle").textContent = confirmation.action === "updated"
                ? `„${confirmation.title}” a fost actualizat`
                : `„${confirmation.title}” a fost publicat`;
            document.getElementById("confirmationMessage").textContent =
                confirmation.action === "updated"
                    ? "Modificările anunțului au fost salvate."
                    : `Confirmarea este pregătită pentru adresa ${confirmation.email}.`;
            publishConfirmation.hidden = false;
            window.setTimeout(() => {
                if (publishConfirmation.hidden) return;
                publishConfirmation.hidden = true;
                localStorage.removeItem("rocarvioLastPublishConfirmation");
            }, 12000);
        } else if (confirmation && confirmationOwner === profile.email) {
            localStorage.removeItem("rocarvioLastPublishConfirmation");
        }
    } catch {
        localStorage.removeItem("rocarvioLastPublishConfirmation");
    }

    document.getElementById("closePublishConfirmation").addEventListener("click", () => {
        localStorage.removeItem("rocarvioLastPublishConfirmation");
        publishConfirmation.hidden = true;
    });

    const listingsContainer = document.getElementById("accountListings");
    const emptyListings = document.getElementById("accountListingsEmpty");
    const listingsTabs = [...document.querySelectorAll("[data-listings-view]")];
    const mainListingsCount = document.getElementById("accountListingsMainCount");
    const archivedListingsCount = document.getElementById("accountListingsArchivedCount");
    const DAY = 24 * 60 * 60 * 1000;
    const listingSurveyModal = document.getElementById("listingSurveyModal");
    const listingSurveyForm = document.getElementById("listingSurveyForm");
    const listingExitReason = document.getElementById("listingExitReason");
    const listingBuyerField = document.getElementById("listingBuyerField");
    const listingBuyerEmail = document.getElementById("listingBuyerEmail");
    const listingExperienceField = document.getElementById("listingExperienceField");
    const listingCommentField = document.getElementById("listingCommentField");
    const listingSurveyFeedback = document.getElementById("listingSurveyFeedback");
    const promotionModal = document.getElementById("promotionModal");
    const promotionForm = document.getElementById("promotionForm");
    const promotionListingName = document.getElementById("promotionListingName");
    const individualPromotionPlans = {
        7: { name: "Boost", price: 24 },
        15: { name: "Plus", price: 39 },
        30: { name: "Max", price: 59 },
    };
    let pendingListingAction = null;
    let pendingPromotionListingId = null;
    let preferredPromotionPlan = "15";
    let listingsView = "active";
    let lastListingsRenderSignature = "";

    const waitForListingsApi = async () => {
        if (window.RoCarvioFirebase?.removeListing && window.RoCarvioFirebase?.updateListingStatus) {
            return window.RoCarvioFirebase;
        }
        return new Promise((resolve, reject) => {
            const timeout = window.setTimeout(() => reject(new Error("Firebase nu este pregătit.")), 6000);
            window.addEventListener("rocarviofirebasebridge", (event) => {
                window.clearTimeout(timeout);
                if (event.detail?.removeListing && event.detail?.updateListingStatus) resolve(event.detail);
                else reject(new Error("Serviciul pentru anunțuri nu este disponibil."));
            }, { once: true });
        });
    };

    const expiringListingsInFlight = new Set();
    const persistExpiredOwnedListings = async () => {
        const expired = readListings().filter((listing) => {
            return isListingDueForArchive(listing)
                && !expiringListingsInFlight.has(String(listing.id));
        });
        if (!expired.length) return;
        let firebaseApi;
        try {
            firebaseApi = window.RoCarvioFirebase || await waitForListingsApi();
        } catch (error) {
            console.warn("RoCarvio expired listings service:", error);
            return;
        }
        await Promise.allSettled(expired.map(async (listing) => {
            const id = String(listing.id);
            expiringListingsInFlight.add(id);
            try {
                const archivedAt = listing.expiresAt || new Date().toISOString();
                await firebaseApi.updateListingStatus(id, {
                    status: "Arhivat",
                    archivedAt,
                    soldAt: null,
                    exitReason: "expired"
                });
            } catch (error) {
                console.warn(`RoCarvio automatic archive (${id}):`, error);
            } finally {
                expiringListingsInFlight.delete(id);
            }
        }));
    };

    const readListings = () => {
        const source = Array.isArray(window.RoCarvioListings)
            ? window.RoCarvioListings
            : storedListings;
        return (Array.isArray(source) ? source : [])
            .filter((listing) => normalizeEmail(listing.ownerEmail || listing.email) === normalizeEmail(profile.email));
    };
    let expiryArchiveTimer = null;
    const scheduleExpiryArchive = () => {
        window.clearTimeout(expiryArchiveTimer);
        const nextExpiry = nextListingExpiry(readListings());
        if (!nextExpiry) return;
        expiryArchiveTimer = window.setTimeout(() => {
            void persistExpiredOwnedListings().finally(() => {
                renderListings();
                scheduleExpiryArchive();
            });
        }, Math.max(0, nextExpiry - Date.now() + 50));
    };
    const readDealerSubscriptions = () => {
        try {
            return JSON.parse(localStorage.getItem("rocarvioDealerSubscriptions") || "{}");
        } catch {
            return {};
        }
    };
    const writeDealerSubscriptions = (subscriptions) =>
        localStorage.setItem("rocarvioDealerSubscriptions", JSON.stringify(subscriptions));
    const currentDealerSubscription = () => {
        if (profile.accountType !== "dealer") return null;
        const subscriptions = readDealerSubscriptions();
        let subscription = subscriptions[profile.email];
        const assignedPlan = ["Start", "Pro", "Business"].includes(profile.dealerPlan)
            ? profile.dealerPlan
            : "";
        if (assignedPlan && subscription?.plan !== assignedPlan) {
            const pricing = dealerPlanLimits[assignedPlan];
            subscription = {
                ...(subscription || {}),
                plan: assignedPlan,
                price: pricing.launchPrice,
                standardPrice: pricing.standardPrice,
                currency: "RON",
                billingPeriodDays: 30,
                priceType: "admin",
                promotionsUsed: 0,
                periodStart: new Date().toISOString(),
                changedAt: new Date().toISOString()
            };
            subscriptions[profile.email] = subscription;
            writeDealerSubscriptions(subscriptions);
        }
        if (!subscription) {
            subscription = {
                plan: "Fără pachet",
                promotionsUsed: 0,
                periodStart: new Date().toISOString(),
                demo: true,
            };
            subscriptions[profile.email] = subscription;
            writeDealerSubscriptions(subscriptions);
        }
        if (subscription.demo && subscription.plan === "Start" && !subscription.changedAt) {
            subscription.plan = "Fără pachet";
            subscription.promotionsUsed = 0;
            subscriptions[profile.email] = subscription;
            writeDealerSubscriptions(subscriptions);
        }
        const currentLimits = dealerPlanLimits[subscription.plan];
        if (
            currentLimits?.launchPrice &&
            ![currentLimits.launchPrice, currentLimits.standardPrice].includes(
                Number(subscription.price || 0)
            )
        ) {
            subscription.plan = "Fără pachet";
            subscription.price = 0;
            subscription.standardPrice = 0;
            subscription.promotionsUsed = 0;
            subscription.periodStart = new Date().toISOString();
            subscription.changedAt = new Date().toISOString();
            subscriptions[profile.email] = subscription;
            writeDealerSubscriptions(subscriptions);
        }
        if (Date.now() - new Date(subscription.periodStart).getTime() >= 30 * DAY) {
            subscription.promotionsUsed = 0;
            subscription.periodStart = new Date().toISOString();
            subscriptions[profile.email] = subscription;
            writeDealerSubscriptions(subscriptions);
        }
        return subscription;
    };
    const renderDealerPanel = () => {
        const panel = document.getElementById("dealerAccountPanel");
        const isDealer = profile.accountType === "dealer";
        const mobileActionsLabel = mobileAccountActionsToggle?.querySelector("span");
        if (mobileActionsLabel) mobileActionsLabel.textContent = isDealer ? "Meniu cont dealer" : "Setări și acțiuni";
        document.body.classList.toggle("dealer-account-mode", isDealer);
        document.body.classList.toggle("normal-account-mode", !isDealer);
        panel.hidden = !isDealer;
        const profileCard = document.querySelector(".account-profile");
        const accountHeading = document.querySelector(".account-heading");
        if (profileCard && accountHeading && !profileCard.classList.contains("profile-in-hero")) {
            profileCard.classList.add("profile-in-hero");
            accountHeading.prepend(profileCard);
        }
        if (!isDealer) {
            photoInput.disabled = false;
            photoLabel.hidden = false;
            editPhotoButton.hidden = !readPhotoRecords()[profile.email]?.data;
            removePhotoButton.hidden = !readPhotoRecords()[profile.email]?.data;
            openDealerBrandingButton.hidden = true;
            openDealerPublicProfileButton.hidden = true;
            dealerPublishButton.hidden = true;
            document.getElementById("promoteButton").hidden = false;
            document.getElementById("profileName").textContent = `${profile.firstName} ${profile.lastName}`;
            renderProfileVerificationBadge();
            document.getElementById("profileEmail").textContent = profile.email;
            document.getElementById("profileType").textContent = isAdminAccount
                ? "Administrator"
                : accountNames[profile.accountType] || "Utilizator RoCarvio";
            document.getElementById("accountListingsKicker").textContent = "GARAJUL TĂU";
            document.getElementById("accountListingsTitle").textContent = "Anunțurile mele";
            document.getElementById("accountListingsPublish").textContent = "＋ Publică un anunț";
            profilePhoto.alt = "Fotografia de profil";
            showProfilePhoto(readPhotoRecords()[profile.email]?.data || "");
            document.documentElement.classList.remove("dealer-preload");
            return;
        }
        profileCard?.classList.add("dealer-profile-in-hero");
        photoInput.disabled = false;
        photoLabel.hidden = false;
        editPhotoButton.hidden = !readPhotoRecords()[profile.email]?.data;
        removePhotoButton.hidden = !readPhotoRecords()[profile.email]?.data;
        openDealerBrandingButton.hidden = false;
        openDealerPublicProfileButton.hidden = false;
        dealerPublishButton.hidden = false;
        document.getElementById("promoteButton").hidden = true;
        document.getElementById("profileName").textContent =
            profile.companyName || `${profile.firstName} ${profile.lastName}`;
        renderProfileVerificationBadge();
        document.getElementById("profileEmail").textContent = profile.email;
        document.getElementById("accountListingsKicker").textContent = "STOC AUTO";
        document.getElementById("accountListingsTitle").textContent = "Mașinile dealerului";
        document.getElementById("accountListingsPublish").textContent = "＋ Publică o mașină";
        syncDealerHeroBranding();
        requestAnimationFrame(() =>
            document.documentElement.classList.remove("dealer-preload"));
        const subscription = currentDealerSubscription();
        const limits = dealerPlanLimits[subscription.plan] || dealerPlanLimits["Fără pachet"];
        const activeListings = readListings().filter((listing) =>
            ["Activ", "Rezervat"].includes(listingState(listing))).length;
        document.getElementById("dealerCurrentPlan").textContent = dealerPlanNames[subscription.plan] || subscription.plan;
        document.getElementById("profileType").textContent = isAdminAccount
            ? `Administrator · Dealer · ${dealerPlanNames[subscription.plan] || subscription.plan}`
            : `Dealer auto · ${dealerPlanNames[subscription.plan] || subscription.plan}`;
        const activePrice = Number(subscription.price || limits.launchPrice || 0);
        document.getElementById("dealerPlanRenewal").textContent = activePrice
            ? `${activePrice} lei / 30 zile · ${subscription.priceType === "standard" ? "preț standard" : "preț de lansare"}`
            : "publicare gratuită";
        document.getElementById("dealerListingsUsage").textContent = Number.isFinite(limits.listings)
            ? `${activeListings} din ${limits.listings} active`
            : `${activeListings} active · nelimitat`;
        const dealerListings = readListings();
        document.getElementById("dealerViewsUsage").textContent =
            dealerListings.reduce((total, listing) => total + Number(listing.views || 0), 0).toLocaleString("ro-RO");
        let dealerMessages = [];
        try {
            dealerMessages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]");
        } catch {
            dealerMessages = [];
        }
        document.getElementById("dealerLeadsUsage").textContent = new Set(
            dealerMessages
                .filter((message) => message.sellerEmail === profile.email)
                .map((message) => message.buyerEmail || message.senderEmail)
                .filter(Boolean)
        ).size;
        if (ownerAnalyticsLoaded) {
            const listingViews = analyticsCount("listing_view");
            const profileViews = analyticsCount("profile_view");
            const phoneReveals = analyticsCount("phone_reveal");
            document.getElementById("dealerViewsUsage").textContent =
                listingViews.toLocaleString("ro-RO");
            document.getElementById("dealerProfileViewsUsage").textContent =
                `Profil dealer: ${profileViews.toLocaleString("ro-RO")}`;
            document.getElementById("dealerPhoneUsage").textContent =
                `Telefon afișat: ${phoneReveals.toLocaleString("ro-RO")}`;
        }
        const promotionsRemaining = Math.max(0, limits.promotions - (subscription.promotionsUsed || 0));
        document.getElementById("dealerPromotionsUsage").textContent =
            limits.promotions ? `${promotionsRemaining} din ${limits.promotions}` : "Fără pachet";
        document.getElementById("dealerPromotionsProgress").style.width =
            limits.promotions
                ? `${Math.min(100, promotionsRemaining / limits.promotions * 100)}%`
                : "0%";
        document.getElementById("dealerPromotionCenterCount").textContent =
            `${promotionsRemaining} ${promotionsRemaining === 1 ? "promovare disponibilă" : "promovări disponibile"}`;
        document.getElementById("dealerPromotionCenterHint").textContent = limits.promotions
            ? `${dealerPlanNames[subscription.plan] || subscription.plan} · fiecare promovare este valabilă 30 de zile`
            : "Activează un pachet dealer pentru promovări incluse";
        document.getElementById("dealerChooseListing").textContent = activeListings
            ? "Alege mașina din stoc"
            : "Publică prima mașină";
        document.querySelectorAll("[data-dealer-plan]").forEach((card) => {
            const selected = card.dataset.dealerPlan === subscription.plan;
            card.classList.toggle("selected", selected);
            const button = card.querySelector("button:not([data-plan-details])");
            button.disabled = selected;
            button.textContent = selected ? "Plan activ ✓" : `Alege ${dealerPlanNames[card.dataset.dealerPlan] || card.dataset.dealerPlan}`;
        });
        const dashboardLinks = [...document.querySelectorAll(".account-dashboard a")];
        const dashboardContent = [
            ["#anunturile-mele", "Anunțurile dealerului", `${activeListings} anunțuri active`, "Administrează →"],
            ["mesaje.html", "Clienți interesați", "Vezi mesajele și cererile primite", "Deschide →"],
            ["adauga.html", "Publică o mașină", "Adaugă rapid un anunț nou", "Publică →"],
            [`profil-vanzator.html?seller=${encodeURIComponent(profile.uid)}`, "Profilul public", "Vezi pagina companiei", "Previzualizează →"]
        ];
        dashboardLinks.forEach((link, index) => {
            const content = dashboardContent[index];
            if (!content) return;
            link.href = content[0];
            link.querySelector("strong").textContent = content[1];
            link.querySelector("span").textContent = content[2];
            link.querySelector("b").textContent = content[3];
        });
    };
    const plansChooser = document.getElementById("dealerPlansChooser");
    if (
        profile.accountType === "dealer" &&
        dealerPlanLimits[requestedDealerPlan] &&
        requestedDealerPlan !== "Fără pachet"
    ) {
        plansChooser.hidden = false;
        document.getElementById("toggleDealerPlans").textContent = "Închide pachetele";
        requestAnimationFrame(() =>
            plansChooser.scrollIntoView({ behavior: "smooth", block: "center" }));
    }
    document.getElementById("toggleDealerPlans").addEventListener("click", () => {
        plansChooser.hidden = !plansChooser.hidden;
        document.getElementById("toggleDealerPlans").textContent =
            plansChooser.hidden ? "Schimbă pachetul" : "Închide pachetele";
    });
    document.getElementById("dealerChooseListing").addEventListener("click", () => {
        const activeListings = readListings().filter((listing) =>
            ["Activ", "Rezervat"].includes(listingState(listing)));
        if (!activeListings.length) {
            window.location.href = "adauga.html";
            return;
        }
        document.getElementById("anunturile-mele").scrollIntoView({ behavior: "smooth", block: "start" });
        const feedback = document.getElementById("accountActionFeedback");
        feedback.hidden = false;
        feedback.textContent = "Alege «Folosește promovarea inclusă» pe mașina căreia vrei să-i crești vizibilitatea.";
    });
    document.getElementById("dealerViewPlans").addEventListener("click", () => {
        window.location.href = "planuri-dealer.html#comparatie-planuri";
    });
    document.querySelectorAll("[data-dealer-plan] button:not([data-plan-details])").forEach((button) => {
        button.addEventListener("click", async () => {
            if (profile.accountType !== "dealer") return;
            const feedback = document.getElementById("dealerAccountFeedback");
            if (!hasDealerProfessionalIdentity()) {
                feedback.hidden = false;
                feedback.className = "dealer-account-feedback error";
                feedback.textContent =
                    "Înainte de activarea unui abonament dealer, completează denumirea companiei și un CUI/CIF valid în Profilul companiei.";
                dealerCompanyForm.hidden = false;
                toggleDealerCompany.textContent = "Închide formularul";
                document.getElementById("dealerCompanyName").focus();
                document.querySelector(".dealer-company-settings").scrollIntoView({
                    behavior: "smooth",
                    block: "center"
                });
                return;
            }
            const plan = button.closest("[data-dealer-plan]").dataset.dealerPlan;
            const subscriptions = readDealerSubscriptions();
            const previous = currentDealerSubscription();
            subscriptions[profile.email] = {
                ...previous,
                plan,
                price: dealerPlanLimits[plan].launchPrice,
                standardPrice: dealerPlanLimits[plan].standardPrice,
                currency: "RON",
                billingPeriodDays: 30,
                priceType: "launch",
                changedAt: new Date().toISOString(),
                demo: true,
            };
            writeDealerSubscriptions(subscriptions);
            button.disabled = true;
            try {
                const user = firebaseAuth.currentUser;
                if (!user) throw new Error("Sesiunea Firebase nu este activă.");
                await Promise.all([
                    setDoc(doc(firebaseDb, "users", user.uid), {
                        accountType: "dealer",
                        updatedAt: serverTimestamp()
                    }, { merge: true }),
                    setDoc(doc(firebaseDb, "userData", user.uid), {
                        dealerSubscription: subscriptions[profile.email],
                        updatedAt: serverTimestamp()
                    }, { merge: true })
                ]);
            } catch (error) {
                console.error("RoCarvio dealer plan:", error);
                feedback.hidden = false;
                feedback.className = "dealer-account-feedback error";
                feedback.textContent = "Pachetul nu a putut fi sincronizat. Încearcă din nou.";
                button.disabled = false;
                return;
            }
            feedback.hidden = false;
            feedback.className = "dealer-account-feedback success";
            feedback.textContent =
                `Planul ${dealerPlanNames[plan]} a fost activat la prețul de lansare de ${dealerPlanLimits[plan].launchPrice} lei / 30 zile.`;
            plansChooser.hidden = true;
            document.getElementById("toggleDealerPlans").textContent = "Schimbă pachetul";
            renderDealerPanel();
        });
    });
    const dealerCompanyForm = document.getElementById("dealerCompanyForm");
    const toggleDealerCompany = document.getElementById("toggleDealerCompany");
    toggleDealerCompany.addEventListener("click", () => {
        dealerCompanyForm.hidden = !dealerCompanyForm.hidden;
        toggleDealerCompany.textContent =
            dealerCompanyForm.hidden ? "Editează profilul" : "Închide formularul";
    });
    const companyFields = {
        companyName: "dealerCompanyName",
        companyCui: "dealerCompanyCui",
        companyPhone: "dealerCompanyPhone",
        companyWebsite: "dealerCompanyWebsite",
        companyAddress: "dealerCompanyAddress",
        companyDescription: "dealerCompanyDescription"
    };
    Object.entries(companyFields).forEach(([key, id]) => {
        document.getElementById(id).value = profile[key] || "";
    });
    document.getElementById("dealerCompanyProfessionalConfirmation").checked =
        profile.dealerProfessionalConfirmed === true;
    dealerCompanyForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (profile.accountType !== "dealer") return;
        const feedback = document.getElementById("dealerCompanyFeedback");
        const companyName = document.getElementById("dealerCompanyName").value.trim();
        const companyCui = normalizeCompanyCui(
            document.getElementById("dealerCompanyCui").value
        );
        const professionalConfirmed =
            document.getElementById("dealerCompanyProfessionalConfirmation").checked;
        if (!companyName || !validCompanyCui(companyCui) || !professionalConfirmed) {
            feedback.hidden = false;
            feedback.className = "dealer-account-feedback error";
            feedback.textContent =
                "Completează denumirea companiei, un CUI/CIF valid și confirmă activitatea profesională.";
            return;
        }
        Object.entries(companyFields).forEach(([key, id]) => {
            profile[key] = document.getElementById(id).value.trim();
        });
        profile.companyName = companyName;
        profile.companyCui = companyCui;
        profile.dealerProfessionalConfirmed = true;
        profile.dealerProfessionalConfirmedAt =
            profile.dealerProfessionalConfirmedAt || new Date().toISOString();
        profile.updatedAt = new Date().toISOString();
        const profileIndex = profiles.findIndex((item) => item.email === profile.email);
        if (profileIndex !== -1) profiles[profileIndex] = profile;
        localStorage.setItem("rocarvioLocalProfiles", JSON.stringify(profiles));
        localStorage.setItem("rocarvioLocalProfile", JSON.stringify(profile));
        try {
            const user = firebaseAuth.currentUser;
            if (!user) throw new Error("Sesiunea Firebase nu este activă.");
            const timestamp = serverTimestamp();
            await Promise.all([
                setDoc(doc(firebaseDb, "users", user.uid), {
                    ...Object.fromEntries(Object.keys(companyFields).map((key) => [key, profile[key]])),
                    dealerProfessionalConfirmed: true,
                    dealerProfessionalConfirmedAt: profile.dealerProfessionalConfirmedAt,
                    updatedAt: timestamp
                }, { merge: true }),
                setDoc(doc(firebaseDb, "publicProfiles", user.uid), {
                    uid: user.uid,
                    companyName: profile.companyName,
                    companyDescription: profile.companyDescription,
                    companyWebsite: profile.companyWebsite,
                    updatedAt: timestamp
                }, { merge: true })
            ]);
            feedback.className = "dealer-account-feedback success";
            feedback.textContent = "Profilul companiei a fost salvat.";
            dealerCompanyForm.hidden = true;
            toggleDealerCompany.textContent = "Editează profilul";
        } catch (error) {
            console.error("RoCarvio company profile:", error);
            feedback.className = "dealer-account-feedback error";
            feedback.textContent = "Profilul nu a putut fi sincronizat. Încearcă din nou.";
        }
        feedback.hidden = false;
        renderDealerPanel();
    });
    document.getElementById("downgradeDealerAccount").addEventListener("click", async () => {
        if (profile.accountType !== "dealer") return;
        const confirmed = await confirmSiteAction(
            "Revii la cont normal? Abonamentul dealer selectat va fi eliminat, dar anunțurile tale vor rămâne în cont.",
            { title: "Revii la cont normal?", confirmLabel: "Revino la cont normal" }
        );
        if (!confirmed) return;
        profile.accountType = "normal";
        profile.updatedAt = new Date().toISOString();
        const profileIndex = profiles.findIndex((item) => item.email === profile.email);
        if (profileIndex !== -1) profiles[profileIndex] = profile;
        localStorage.setItem("rocarvioLocalProfiles", JSON.stringify(profiles));
        localStorage.setItem("rocarvioLocalProfile", JSON.stringify(profile));
        const subscriptions = readDealerSubscriptions();
        delete subscriptions[profile.email];
        writeDealerSubscriptions(subscriptions);
        const pendingPlans = readPendingDealerPlans();
        delete pendingPlans[profile.email];
        writePendingDealerPlans(pendingPlans);
        sessionStorage.removeItem("rocarvioPendingDealerPlan");
        window.location.href = "cont.html";
    });

    listingsTabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            const nextView = tab.dataset.listingsView;
            if (!nextView || nextView === listingsView) return;
            listingsView = nextView;
            renderListings();
        });
        tab.addEventListener("keydown", (event) => {
            if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
            event.preventDefault();
            const currentIndex = listingsTabs.indexOf(tab);
            const direction = event.key === "ArrowRight" ? 1 : -1;
            const nextTab = listingsTabs[(currentIndex + direction + listingsTabs.length) % listingsTabs.length];
            nextTab.click();
            nextTab.focus();
        });
    });

    const renderListings = () => {
        const ownListings = readListings().filter((listing) => listingState(listing) !== "Șters");
        const mainListings = ownListings.filter((listing) => listingState(listing) !== "Arhivat");
        const archivedListings = ownListings.filter((listing) => listingState(listing) === "Arhivat");
        const listings = listingsView === "archived" ? archivedListings : mainListings;
        mainListingsCount.textContent = String(mainListings.length);
        archivedListingsCount.textContent = String(archivedListings.length);
        listingsTabs.forEach((tab) => {
            const selected = tab.dataset.listingsView === listingsView;
            tab.classList.toggle("active", selected);
            tab.setAttribute("aria-selected", String(selected));
            tab.tabIndex = selected ? 0 : -1;
        });
        emptyListings.textContent = listingsView === "archived"
            ? "Nu ai anunțuri arhivate."
            : "Nu ai anunțuri active sau în curs de administrare.";
        const incomingMessagesByListing = new Map();
        try {
            const messages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]");
            messages.forEach((message) => {
                if (normalizeEmail(message.sellerEmail) !== normalizeEmail(profile.email)) return;
                const senderEmail = normalizeEmail(message.senderEmail || message.buyerEmail);
                if (!senderEmail || senderEmail === normalizeEmail(profile.email)) return;
                const listingId = String(message.carId || "");
                if (!listingId) return;
                incomingMessagesByListing.set(
                    listingId,
                    (incomingMessagesByListing.get(listingId) || 0) + 1
                );
            });
        } catch {
            // Mesajele vor fi afișate după următoarea sincronizare Firebase.
        }
        const nextListingsRenderSignature = JSON.stringify({
            view: listingsView,
            accountType: profile.accountType,
            dealerSubscription: currentDealerSubscription(),
            ownerAnalyticsLoaded,
            ownerAnalytics: ownerAnalyticsEvents
                .map((event) => [
                    event.id || "",
                    event.type || "",
                    event.listingId || "",
                    event.profileEmail || "",
                    event.deviceId || ""
                ])
                .sort((first, second) => first.join("|").localeCompare(second.join("|"))),
            incomingMessages: [...incomingMessagesByListing.entries()]
                .sort(([first], [second]) => first.localeCompare(second)),
            listings: listings
                .map((listing) => {
                    const photo = String(firstListingPhoto(listing) || "");
                    return [
                        String(listing.id || ""),
                        listingState(listing),
                        listing.title || "",
                        Number(listing.year) || 0,
                        Number(listing.mileage) || 0,
                        listing.city || "",
                        JSON.stringify(Array.isArray(listing.equipment) ? listing.equipment : []),
                        listing.tuning?.stage || "",
                        Number(listing.tuning?.power) || 0,
                        Number(listing.price) || 0,
                        listing.currency || "EUR",
                        listing.createdAt || "",
                        listing.expiresAt || "",
                        listing.promotedUntil || "",
                        listing.soldAt || "",
                        `${photo.length}:${photo.slice(0, 80)}:${photo.slice(-40)}`
                    ];
                })
                .sort((first, second) => first[0].localeCompare(second[0]))
        });
        if (nextListingsRenderSignature === lastListingsRenderSignature) return;
        lastListingsRenderSignature = nextListingsRenderSignature;
        listingsContainer.replaceChildren();
        emptyListings.hidden = listings.length > 0;
        listings.forEach((listing) => {
            const card = document.createElement("article");
            const image = document.createElement("img");
            image.src = firstListingPhoto(listing);
            image.addEventListener("error", () => { image.src = "assets/img/Hero nou.webp"; }, { once: true });
            image.alt = listing.title;
            const content = document.createElement("div");
            const title = document.createElement("h3");
            title.textContent = listing.title;
            const details = document.createElement("p");
            details.textContent = `${listing.year} · ${Number(listing.mileage).toLocaleString("ro-RO")} km · ${listing.city}`;
            const equipment = document.createElement("p");
            const equipmentCount = listing.equipment?.length || 0;
            equipment.textContent = equipmentCount
                ? `${equipmentCount} dotări selectate`
                : "Dotări nespecificate";
            const tuning = document.createElement("p");
            tuning.className = listing.tuning ? "account-listing-tuning active" : "account-listing-tuning";
            tuning.textContent = listing.tuning
                ? `${listing.tuning.stage} · ${Number(listing.tuning.power).toLocaleString("ro-RO")} CP declarați`
                : "Configurație standard declarată";
            const price = document.createElement("strong");
            price.textContent = `${Number(listing.price).toLocaleString("ro-RO")} ${listing.currency === "RON" ? "lei" : "€"}`;
            const stats = document.createElement("ul");
            stats.className = "account-listing-stats";
            stats.setAttribute("aria-label", "Performanța anunțului");
            const addStat = (label, value) => {
                const item = document.createElement("li");
                const amount = document.createElement("strong");
                const caption = document.createElement("span");
                amount.textContent = String(value);
                caption.textContent = label;
                item.append(amount, caption);
                stats.appendChild(item);
            };
            addStat(
                "Vizualizări",
                ownerAnalyticsLoaded
                    ? analyticsCount("listing_view", listing.id).toLocaleString("ro-RO")
                    : "—"
            );
            addStat(
                "Telefon afișat",
                ownerAnalyticsLoaded
                    ? analyticsCount("phone_reveal", listing.id).toLocaleString("ro-RO")
                    : "—"
            );
            addStat(
                "Mesaje primite",
                (incomingMessagesByListing.get(String(listing.id)) || 0).toLocaleString("ro-RO")
            );
            const actions = document.createElement("div");
            const status = document.createElement("span");
            const currentState = listingState(listing);
            status.textContent = currentState;
            status.className = `listing-status ${currentState === "Activ" ? "active" : currentState === "Rezervat" ? "reserved" : currentState === "Inactiv" ? "inactive" : currentState === "Vândut" ? "sold" : "archived"}`;
            const validity = document.createElement("small");
            if (currentState === "Activ") {
                const daysLeft = Math.max(1, Math.ceil((listingExpiry(listing) - Date.now()) / DAY));
                validity.textContent = `Valabil încă ${daysLeft} ${daysLeft === 1 ? "zi" : "zile"}`;
            } else if (currentState === "Inactiv") {
                validity.textContent = "Perioada de 30 de zile a expirat";
            } else {
                validity.textContent = "Anunțul nu mai este public";
            }
            const view = document.createElement("a");
            view.href = `anunt.html?id=${encodeURIComponent(listing.id)}`;
            view.textContent = "Vezi anunțul";
            const edit = document.createElement("a");
            edit.href = `adauga.html?edit=${encodeURIComponent(listing.id)}`;
            edit.textContent = "Editează";
            const renew = document.createElement("button");
            renew.type = "button";
            renew.className = "listing-renew";
            renew.textContent = currentState === "Activ" ? "Prelungește 30 zile" : "Repostează 30 zile";
            renew.addEventListener("click", async () => {
                const all = [...readListings()];
                const target = all.find((item) => String(item.id) === String(listing.id));
                if (!target) return;
                const previousText = renew.textContent;
                renew.disabled = true;
                renew.textContent = "Se salvează...";
                const renewedAt = new Date().toISOString();
                try {
                    const firebaseApi = window.RoCarvioFirebase || await waitForListingsApi();
                    await firebaseApi.updateListingStatus(target.id, {
                        status: "Activ",
                        soldAt: null,
                        archivedAt: null,
                        exitReason: "",
                        createdAt: renewedAt,
                        expiresAt: new Date(Date.now() + 30 * DAY).toISOString(),
                        renewedAt
                    });
                    listingsView = "active";
                    renderListings();
                    scheduleExpiryArchive();
                } catch (error) {
                    console.error("RoCarvio reactivate listing:", error);
                    renew.disabled = false;
                    renew.textContent = previousText;
                    const feedback = document.getElementById("accountActionFeedback");
                    feedback.hidden = false;
                    feedback.textContent = listingActionErrorMessage(error);
                }
            });
            const reserve = document.createElement("button");
            reserve.type = "button";
            reserve.className = "listing-reserve";
            reserve.textContent = currentState === "Rezervat" ? "Reactivează" : "Marchează rezervat";
            reserve.addEventListener("click", async () => {
                const previousText = reserve.textContent;
                reserve.disabled = true;
                reserve.textContent = "Se salvează...";
                try {
                    const firebaseApi = window.RoCarvioFirebase || await waitForListingsApi();
                    await firebaseApi.updateListingStatus(listing.id, {
                        status: currentState === "Rezervat" ? "Activ" : "Rezervat"
                    });
                } catch (error) {
                    console.error("RoCarvio listing reservation update:", error);
                    reserve.disabled = false;
                    reserve.textContent = previousText;
                    const feedback = document.getElementById("accountActionFeedback");
                    feedback.hidden = false;
                    feedback.textContent = listingActionErrorMessage(error);
                }
            });
            const promote = document.createElement("button");
            promote.type = "button";
            promote.className = "listing-promote";
            const isPromoted = new Date(listing.promotedUntil || 0).getTime() > Date.now();
            if (isPromoted) {
                const promotedDate = new Date(listing.promotedUntil).toLocaleDateString("ro-RO");
                promote.textContent = `Promovat până la ${promotedDate}`;
                promote.disabled = true;
                promote.title = "Această mașină are deja o promovare activă.";
            } else if (profile.accountType === "dealer") {
                const subscription = currentDealerSubscription();
                const limits = dealerPlanLimits[subscription.plan] || dealerPlanLimits["Fără pachet"];
                const remaining = Math.max(0, limits.promotions - (subscription.promotionsUsed || 0));
                promote.textContent = remaining
                    ? "Folosește promovarea inclusă"
                    : "Promovare suplimentară";
            } else {
                promote.textContent = "Promovează";
            }
            if (!isPromoted) promote.addEventListener("click", () => openPromotionModal(listing.id));
            const sold = document.createElement("button");
            sold.type = "button";
            sold.className = "listing-sold";
            sold.textContent = "Marchează vândut";
            sold.addEventListener("click", () => openListingSurvey(listing, "sold"));
            const archive = document.createElement("button");
            archive.type = "button";
            archive.textContent = "Arhivează";
            archive.addEventListener("click", () => openListingSurvey(listing, "archive"));
            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "Șterge";
            remove.addEventListener("click", () => openListingSurvey(listing, "delete"));
            actions.append(status, view, edit, renew);
            if (!["Arhivat", "Vândut"].includes(currentState)) actions.append(reserve, promote, sold, archive);
            actions.appendChild(remove);
            content.append(title, details, equipment, tuning, price, stats, validity, actions);
            card.append(image, content);
            listingsContainer.appendChild(card);
        });
    };

    const listingActionErrorMessage = (error) => {
        const code = String(error?.code || "");
        const message = String(error?.message || "");
        if (code.includes("permission-denied") || /missing or insufficient permissions/i.test(message)) {
            return "Schimbarea nu a putut fi salvată în cont. Reautentifică-te și încearcă din nou. Dacă site-ul tocmai a fost actualizat, publică și regulile Firestore din arhivă.";
        }
        if (/network|offline|internet|unavailable/i.test(`${code} ${message}`)) {
            return "Conexiunea cu RoCarvio a fost întreruptă. Verifică internetul și încearcă din nou.";
        }
        return "Schimbarea nu a putut fi salvată. Datele anunțului au rămas nemodificate; încearcă din nou.";
    };

    const showListingSurveyFeedback = (message = "") => {
        listingSurveyFeedback.textContent = message;
        listingSurveyFeedback.hidden = !message;
    };

    const openListingSurvey = (listing, action) => {
        pendingListingAction = { listingId: listing.id, action };
        showListingSurveyFeedback();
        document.getElementById("listingSurveyTitle").textContent =
            action === "archive" ? "De ce arhivezi anunțul?" :
                action === "sold" ? "Unde ai vândut mașina?" : "De ce ștergi anunțul?";
        const confirmListingAction = document.getElementById("confirmListingAction");
        confirmListingAction.disabled = false;
        confirmListingAction.textContent =
            action === "archive" ? "Confirmă arhivarea" :
                action === "sold" ? "Confirmă vânzarea" : "Confirmă ștergerea";
        listingSurveyForm.reset();
        listingBuyerEmail.replaceChildren(new Option("Alege cumpărătorul", ""));
        listingBuyerField.hidden = true;
        listingBuyerEmail.required = false;
        listingExperienceField.hidden = action !== "sold";
        listingCommentField.hidden = action !== "sold";
        const allowedReasons = action === "sold"
            ? new Set(["sold_rocarvio", "sold_elsewhere"])
            : action === "archive"
                ? new Set(["not_selling", "other"])
                : new Set(["sold_rocarvio", "sold_elsewhere", "not_selling", "duplicate", "other"]);
        [...listingExitReason.options].forEach((option) => {
            if (!option.value) {
                option.hidden = false;
                option.disabled = false;
                return;
            }
            const allowed = allowedReasons.has(option.value);
            option.hidden = !allowed;
            option.disabled = !allowed;
        });
        if (action === "sold") {
            listingExitReason.value = "sold_rocarvio";
            let messages = [];
            try {
                messages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]");
            } catch {
                messages = [];
            }
            const buyers = new Map();
            messages
                .filter((message) => message.carId === listing.id && message.buyerEmail)
                .forEach((message) => buyers.set(message.buyerEmail, message.buyerName || message.buyerEmail));
            buyers.forEach((name, email) => listingBuyerEmail.add(new Option(`${name} · ${email}`, email)));
            listingBuyerField.hidden = false;
            listingBuyerEmail.required = false;
        } else {
            listingExitReason.value = "";
        }
        listingSurveyModal.hidden = false;
        document.body.classList.add("listing-survey-open");
    };

    const closeListingSurvey = () => {
        listingSurveyModal.hidden = true;
        document.body.classList.remove("listing-survey-open");
        showListingSurveyFeedback();
        pendingListingAction = null;
    };

    document.getElementById("closeListingSurvey").addEventListener("click", closeListingSurvey);
    document.getElementById("cancelListingSurvey").addEventListener("click", closeListingSurvey);
    listingSurveyModal.addEventListener("click", (event) => {
        if (event.target === listingSurveyModal) closeListingSurvey();
    });
    listingExitReason.addEventListener("change", () => {
        const needsBuyer = pendingListingAction?.action === "sold" && listingExitReason.value === "sold_rocarvio";
        listingBuyerField.hidden = !needsBuyer;
        listingBuyerEmail.required = false;
    });
    listingSurveyForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!pendingListingAction) return;
        const reason = document.getElementById("listingExitReason").value;
        const feedback = {
            listingId: pendingListingAction.listingId,
            action: pendingListingAction.action,
            reason,
            soldThroughRocarvio: reason === "sold_rocarvio",
            buyerEmail: reason === "sold_rocarvio" ? listingBuyerEmail.value : "",
            rating: Number(document.getElementById("listingExperienceRating").value) || null,
            comment: document.getElementById("listingSurveyComment").value.trim(),
            submittedAt: new Date().toISOString(),
        };
        const savedFeedback = JSON.parse(localStorage.getItem("rocarvioListingFeedback") || "[]");
        savedFeedback.push(feedback);
        localStorage.setItem("rocarvioListingFeedback", JSON.stringify(savedFeedback));

        const all = Array.isArray(window.RoCarvioListings)
            ? window.RoCarvioListings
            : storedListings;
        const soldListing = all.find((item) => item.id === pendingListingAction.listingId);
        if (pendingListingAction.action === "sold" && reason === "sold_rocarvio" && soldListing && listingBuyerEmail.value) {
            let transactions = [];
            try {
                transactions = JSON.parse(localStorage.getItem("rocarvioCompletedTransactions") || "[]");
            } catch {
                transactions = [];
            }
            transactions = transactions.filter((transaction) => transaction.listingId !== soldListing.id);
            transactions.push({
                listingId: soldListing.id,
                listingTitle: soldListing.title,
                sellerEmail: soldListing.ownerEmail || profile.email,
                buyerEmail: listingBuyerEmail.value,
                completedAt: new Date().toISOString(),
                verified: true,
            });
            localStorage.setItem("rocarvioCompletedTransactions", JSON.stringify(transactions));
        }
        if (pendingListingAction.action === "archive" || pendingListingAction.action === "sold") {
            const target = all.find((item) => String(item.id) === String(pendingListingAction.listingId));
            if (!target) return;
            const confirmButton = document.getElementById("confirmListingAction");
            const previousButtonText = confirmButton.textContent;
            confirmButton.disabled = true;
            confirmButton.textContent = "Se salvează...";
            const statusChanges = {
                status: pendingListingAction.action === "archive" ? "Arhivat" : "Vândut",
                archivedAt: new Date().toISOString(),
                soldAt: pendingListingAction.action === "sold" ? new Date().toISOString() : null,
                exitReason: reason
            };
            try {
                const firebaseApi = window.RoCarvioFirebase || await waitForListingsApi();
                await firebaseApi.updateListingStatus(target.id, statusChanges);
            } catch (error) {
                console.error("RoCarvio listing status update:", error);
                confirmButton.disabled = false;
                confirmButton.textContent = previousButtonText;
                showListingSurveyFeedback(listingActionErrorMessage(error));
                return;
            }
        } else {
            const listingId = String(pendingListingAction.listingId);
            const confirmButton = document.getElementById("confirmListingAction");
            const previousButtonText = confirmButton.textContent;
            confirmButton.disabled = true;
            confirmButton.textContent = "Se șterge...";
            try {
                const firebaseApi = await waitForListingsApi();
                await firebaseApi.removeListing(listingId);
            } catch (error) {
                console.error("RoCarvio delete listing:", error);
                confirmButton.disabled = false;
                confirmButton.textContent = previousButtonText;
                showListingSurveyFeedback(listingActionErrorMessage(error));
                return;
            }
        }
        closeListingSurvey();
        renderListings();
        scheduleExpiryArchive();
    });

    const activatePromotion = async (listingId, durationDays, includedInDealerPlan = false) => {
        const target = readListings().find((item) => String(item.id) === String(listingId));
        if (!target) return false;
        const promotionEnd = Date.now() + durationDays * DAY;
        const firebaseApi = window.RoCarvioFirebase || await waitForListingsApi();
        await firebaseApi.updateListingStatus(target.id, {
            status: "Activ",
            promotedUntil: new Date(promotionEnd).toISOString(),
            expiresAt: new Date(Math.max(listingExpiry(target), promotionEnd)).toISOString(),
            promotionDemo: true,
            promotionPlanDays: durationDays,
            promotedAt: new Date().toISOString()
        });
        const feedback = document.getElementById("accountActionFeedback");
        feedback.hidden = false;
        feedback.textContent = includedInDealerPlan
            ? "Promovarea inclusă în abonamentul dealer a fost activată pentru 30 de zile."
            : `Pachetul de promovare pentru ${durationDays} zile a fost activat.`;
        renderListings();
        renderDealerPanel();
        return true;
    };

    const openPromotionModal = (listingId) => {
        if (profile.accountType === "dealer") {
            if (!hasDealerProfessionalIdentity()) {
                const feedback = document.getElementById("accountActionFeedback");
                feedback.hidden = false;
                feedback.textContent =
                    "Promovările dealer pot fi folosite după completarea denumirii companiei, a CUI-ului și confirmarea activității profesionale.";
                dealerCompanyForm.hidden = false;
                toggleDealerCompany.textContent = "Închide formularul";
                document.querySelector(".dealer-company-settings").scrollIntoView({
                    behavior: "smooth",
                    block: "center"
                });
                return;
            }
            const subscriptions = readDealerSubscriptions();
            const subscription = currentDealerSubscription();
            const limits = dealerPlanLimits[subscription.plan] || dealerPlanLimits["Fără pachet"];
            const remaining = Math.max(0, limits.promotions - (subscription.promotionsUsed || 0));
            if (remaining > 0) {
                void activatePromotion(listingId, 30, true).then((activated) => {
                    if (!activated) return;
                    subscription.promotionsUsed = (subscription.promotionsUsed || 0) + 1;
                    subscriptions[profile.email] = subscription;
                    writeDealerSubscriptions(subscriptions);
                }).catch((error) => {
                    console.error("RoCarvio dealer promotion:", error);
                    const feedback = document.getElementById("accountActionFeedback");
                    feedback.hidden = false;
                    feedback.textContent = listingActionErrorMessage(error);
                });
                return;
            }
        }
        pendingPromotionListingId = listingId;
        promotionForm.reset();
        const selectedPlan = promotionForm.querySelector(
            `input[name="promotionPlan"][value="${preferredPromotionPlan}"]`
        ) || promotionForm.querySelector('input[name="promotionPlan"][value="15"]');
        if (selectedPlan) selectedPlan.checked = true;
        const selectedListing = readListings().find((listing) =>
            String(listing.id) === String(listingId));
        promotionListingName.textContent = selectedListing
            ? `Promovezi „${selectedListing.title}”. Alege perioada dorită.`
            : "Promovezi un singur anunț. Alege perioada dorită.";
        promotionModal.hidden = false;
        document.body.classList.add("promotion-modal-open");
    };

    const closePromotionModal = () => {
        promotionModal.hidden = true;
        document.body.classList.remove("promotion-modal-open");
        pendingPromotionListingId = null;
    };

    document.getElementById("closePromotionModal").addEventListener("click", closePromotionModal);
    document.getElementById("cancelPromotionModal").addEventListener("click", closePromotionModal);
    promotionModal.addEventListener("click", (event) => {
        if (event.target === promotionModal) closePromotionModal();
    });
    promotionForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!pendingPromotionListingId) return;
        const selectedPlan = promotionForm.querySelector('input[name="promotionPlan"]:checked');
        if (!selectedPlan) return;
        const durationDays = Number(selectedPlan.value);
        const plan = individualPromotionPlans[durationDays];
        if (!plan) return;
        const pendingPromotion = {
            listingId: pendingPromotionListingId,
            ownerEmail: profile.email,
            plan: plan.name,
            durationDays,
            price: plan.price,
            currency: "RON",
            status: "awaiting_payment",
            createdAt: new Date().toISOString(),
        };
        localStorage.setItem("rocarvioPendingPromotion", JSON.stringify(pendingPromotion));
        const feedback = document.getElementById("accountActionFeedback");
        feedback.hidden = false;
        feedback.textContent =
            `Ai selectat pachetul ${plan.name}: ${durationDays} zile pentru ${plan.price} lei. ` +
            "Plata online va fi disponibilă la lansare; promovarea nu a fost încă activată.";
        closePromotionModal();
    });
    renderListings();
    void persistExpiredOwnedListings();
    scheduleExpiryArchive();
    renderDealerPanel();
    let stopOwnerAnalytics = () => {};
    try {
        stopOwnerAnalytics = observeAnalyticsForOwner(
            profile.email,
            (events) => {
                ownerAnalyticsEvents = events;
                ownerAnalyticsLoaded = true;
                renderListings();
                renderDealerPanel();
            },
            (error) => {
                console.warn("RoCarvio account analytics:", error);
                ownerAnalyticsLoaded = true;
                renderListings();
            }
        );
    } catch (error) {
        console.warn("RoCarvio account analytics:", error);
        ownerAnalyticsLoaded = true;
        renderListings();
    }
    window.addEventListener("beforeunload", () => {
        stopOwnerAnalytics();
        window.clearTimeout(expiryArchiveTimer);
    }, { once: true });
    window.addEventListener("rocarviofirebasebootstrapupdated", () => {
        refreshStoredListings();
        renderListings();
        scheduleExpiryArchive();
        renderDealerPanel();
        renderAccountNotifications();
    });
    window.addEventListener("rocarviolistingsready", (event) => {
        refreshStoredListings(event.detail?.listings);
        renderListings();
        void persistExpiredOwnedListings();
        scheduleExpiryArchive();
        renderDealerPanel();
    });
    window.addEventListener("rocarviofirebasechange", (event) => {
        if (event.detail?.resource === "profile") {
            const refreshedProfile = loadLocalIdentity().profile;
            if (!refreshedProfile || normalizeEmail(refreshedProfile.email) !== normalizeEmail(profile.email)) return;
            Object.assign(profile, refreshedProfile);
            renderProfileSummary();
            renderListings();
            renderDealerPanel();
            renderAccountNotifications();
            return;
        }
        if (event.detail?.resource === "listings") {
            refreshStoredListings(event.detail?.listings);
            renderListings();
            void persistExpiredOwnedListings();
            scheduleExpiryArchive();
            renderDealerPanel();
            return;
        }
        if (event.detail?.resource === "messages") renderListings();
    });
    window.addEventListener("rocarviofirebasedataready", () => {
        refreshStoredListings();
        renderListings();
        scheduleExpiryArchive();
    });

    const optimizeProfilePhoto = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => {
            const image = new Image();
            image.onerror = reject;
            image.onload = () => {
                const maximum = 1200;
                const scale = Math.min(1, maximum / Math.max(image.naturalWidth, image.naturalHeight));
                const canvas = document.createElement("canvas");
                canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
                const context = canvas.getContext("2d");
                context.imageSmoothingEnabled = true;
                context.imageSmoothingQuality = "high";
                context.drawImage(image, 0, 0, canvas.width, canvas.height);
                const dataUrl = encodeProfileCanvas(canvas, 280000);
                resolve({
                    dataUrl,
                    width: image.naturalWidth,
                    height: image.naturalHeight,
                    size: file.size,
                    name: file.name || "Fotografie"
                });
            };
            image.src = reader.result;
        };
        reader.readAsDataURL(file);
    });

    photoInput.addEventListener("change", async () => {
        const file = photoInput.files?.[0];
        if (!file) return;

        photoFeedback.hidden = false;
        if (!file.type.startsWith("image/")) {
            photoFeedback.className = "account-photo-feedback error";
            photoFeedback.textContent = "Alege o fotografie în format JPG, PNG sau WEBP.";
            photoInput.value = "";
            return;
        }
        if (file.size > 25 * 1024 * 1024) {
            photoFeedback.className = "account-photo-feedback error";
            photoFeedback.textContent = "Fotografia este prea mare. Alege una de maximum 25 MB.";
            photoInput.value = "";
            return;
        }

        try {
            photoFeedback.className = "account-photo-feedback";
            photoFeedback.textContent = "Pregătim fotografia pentru profil...";
            const optimized = await optimizeProfilePhoto(file);
            photoFeedback.hidden = true;
            openPhotoEditor(optimized.dataUrl, { zoom: 1, x: 0, y: 0, coordinateVersion: 2 }, optimized, optimized.dataUrl);
            photoInput.value = "";
        } catch (error) {
            console.error("RoCarvio profile prepare:", error);
            photoFeedback.className = "account-photo-feedback error";
            photoFeedback.textContent = "Fotografia nu a putut fi pregătită.";
            photoInput.value = "";
        }
    });

    editPhotoButton.addEventListener("click", () => {
        const record = readPhotoRecords()[profile.email];
        if (!record?.data) return;
        photoFeedback.hidden = true;
        const source = record.originalData || record.data;
        openPhotoEditor(
            source,
            record.settings || readPhotoSettings(),
            { name: "Fotografie salvată" },
            source
        );
    });

    removePhotoButton.addEventListener("click", async () => {
        try {
            savePhotoRecord("", null);
        } catch (error) {
            console.warn("RoCarvio profile photo local remove:", error);
        }
        showProfilePhoto(null);
        if (profile.accountType === "dealer") syncDealerHeroBranding();
        const user = firebaseAuth.currentUser;
        if (user) {
            try {
                await setDoc(doc(firebaseDb, "userData", user.uid), {
                    profilePhoto: deleteField(),
                    profilePhotoData: deleteField(),
                    profilePhotoOriginalData: deleteField(),
                    profilePhotoCrop: deleteField(),
                    profilePhotoCropped: deleteField(),
                    profilePhotoUpdatedAt: serverTimestamp()
                }, { merge: true });
            } catch (error) {
                console.warn("RoCarvio profile photo remove sync:", error);
            }
        }
        photoFeedback.hidden = false;
        photoFeedback.className = "account-photo-feedback success";
        photoFeedback.textContent = "Fotografia a fost ștearsă. Sunt afișate din nou inițialele tale.";
    });

    const settingsModal = document.getElementById("accountSettingsModal");
    const profileSettingsForm = document.getElementById("accountProfileForm");
    const passwordSettingsForm = document.getElementById("accountPasswordForm");
    const preferencesSettingsForm = document.getElementById("accountPreferencesForm");
    const deleteAccountForm = document.getElementById("deleteAccountForm");
    const readPreferences = () => {
        try {
            return JSON.parse(localStorage.getItem("rocarvioAccountPreferences") || "{}");
        } catch {
            return {};
        }
    };
    const saveProfilesState = () => {
        localStorage.setItem("rocarvioLocalProfiles", JSON.stringify(profiles));
        localStorage.setItem("rocarvioLocalProfile", JSON.stringify(profile));
    };
    const showSettingFeedback = (id, message, type = "success") => {
        const element = document.getElementById(id);
        element.hidden = false;
        element.className = `account-setting-feedback ${type}`;
        element.textContent = message;
    };
    const populateSettings = () => {
        document.getElementById("settingsAccountEmail").textContent = profile.email;
        document.getElementById("settingsFirstName").value = profile.firstName || "";
        document.getElementById("settingsLastName").value = profile.lastName || "";
        document.getElementById("settingsAccountType").value =
            profile.accountType === "dealer" ? "dealer" : "normal";
        const preferences = readPreferences()[profile.email] || {
            messages: true,
            listings: true,
            marketing: false,
            publicProfile: true,
        };
        document.getElementById("settingsMessageNotifications").checked = preferences.messages !== false;
        document.getElementById("settingsListingNotifications").checked = preferences.listings !== false;
        document.getElementById("settingsMarketingNotifications").checked = preferences.marketing === true;
        document.getElementById("settingsPublicProfile").checked = preferences.publicProfile !== false;
    };
    const openSettings = () => {
        populateSettings();
        settingsModal.hidden = false;
        settingsModal.scrollTop = 0;
        settingsModal.querySelector(".account-settings-card").scrollTop = 0;
        document.body.classList.add("account-settings-open");
    };
    const closeSettings = () => {
        settingsModal.hidden = true;
        document.body.classList.remove("account-settings-open");
        deleteAccountForm.hidden = true;
    };
    document.getElementById("openAccountSettings").addEventListener("click", openSettings);
    document.getElementById("closeAccountSettings").addEventListener("click", closeSettings);
    settingsModal.addEventListener("click", (event) => {
        if (event.target === settingsModal) closeSettings();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && !settingsModal.hidden) closeSettings();
    });

    profileSettingsForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const firstName = document.getElementById("settingsFirstName").value.trim();
        const lastName = document.getElementById("settingsLastName").value.trim();
        const accountType = profile.accountType === "dealer" ? "dealer" : "normal";
        if (!firstName || !lastName) return;
        const updatedAt = new Date().toISOString();
        try {
            const user = firebaseAuth.currentUser;
            if (!user) throw new Error("Sesiunea Firebase nu mai este activă.");
            const displayName = `${firstName} ${lastName}`.trim();
            const timestamp = serverTimestamp();
            await Promise.all([
                setDoc(doc(firebaseDb, "users", user.uid), {
                    uid: user.uid,
                    email: user.email,
                    firstName,
                    lastName,
                    updatedAt: timestamp
                }, { merge: true }),
                setDoc(doc(firebaseDb, "publicProfiles", user.uid), {
                    uid: user.uid,
                    displayName,
                    updatedAt: timestamp
                }, { merge: true })
            ]);
            if (user.displayName !== displayName) await updateProfile(user, { displayName });
            profile.firstName = firstName;
            profile.lastName = lastName;
            profile.updatedAt = updatedAt;
        } catch (error) {
            console.error("RoCarvio profile update:", error);
            showSettingFeedback(
                "accountProfileFeedback",
                "Profilul nu a putut fi actualizat. Verifică conexiunea și încearcă din nou.",
                "error"
            );
            return;
        }
        saveProfilesState();

        const ownerName = `${firstName} ${lastName}`.trim();
        const listings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
        listings.forEach((listing) => {
            if (listing.ownerEmail === profile.email) listing.ownerName = ownerName;
        });
        localStorage.setItem("rocarvioLocalListings", JSON.stringify(listings));
        const messages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]");
        messages.forEach((message) => {
            if (message.sellerEmail === profile.email) message.sellerName = ownerName;
            if (message.buyerEmail === profile.email) message.buyerName = ownerName;
            if (message.senderEmail === profile.email) message.senderName = ownerName;
        });
        localStorage.setItem("rocarvioMessages", JSON.stringify(messages));
        const reviews = JSON.parse(localStorage.getItem("rocarvioSellerReviews") || "[]");
        reviews.forEach((review) => {
            if (review.reviewerEmail === profile.email) review.reviewerName = ownerName;
        });
        localStorage.setItem("rocarvioSellerReviews", JSON.stringify(reviews));

        document.getElementById("accountGreeting").textContent = `Salut, ${firstName}!`;
        document.getElementById("profileName").textContent = ownerName;
        document.getElementById("profileType").textContent = accountNames[accountType] || "Utilizator RoCarvio";
        profileInitials.textContent = `${firstName[0] || ""}${lastName[0] || ""}`.toUpperCase();
        document.querySelectorAll(".account-nav-name").forEach((name) => name.textContent = firstName);
        renderDealerPanel();
        showSettingFeedback("accountProfileFeedback", "Informațiile profilului au fost actualizate.");
    });

    passwordSettingsForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const currentPassword = document.getElementById("settingsCurrentPassword").value;
        const newPassword = document.getElementById("settingsNewPassword").value;
        const confirmedPassword = document.getElementById("settingsConfirmPassword").value;
        if (passwordStrengthScore(newPassword) < 3) {
            showSettingFeedback("accountPasswordFeedback", "Parola nouă trebuie să aibă minimum 8 caractere, o literă mare și o cifră.", "error");
            return;
        }
        if (newPassword !== confirmedPassword) {
            showSettingFeedback("accountPasswordFeedback", "Parolele noi nu sunt identice.", "error");
            return;
        }
        try {
            const [
                { EmailAuthProvider, reauthenticateWithCredential, updatePassword },
                { firebaseAuth }
            ] = await Promise.all([
                import("https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js"),
                import("../firebase/config.js")
            ]);
            const user = firebaseAuth.currentUser;
            if (!user?.email) throw new Error("auth/requires-recent-login");
            await reauthenticateWithCredential(
                user,
                EmailAuthProvider.credential(user.email, currentPassword)
            );
            await updatePassword(user, newPassword);
            passwordSettingsForm.reset();
            showSettingFeedback("accountPasswordFeedback", "Parola contului a fost schimbată.");
        } catch (error) {
            const message = error?.code === "auth/invalid-credential"
                ? "Parola actuală nu este corectă."
                : "Parola nu a putut fi schimbată. Reautentifică-te și încearcă din nou.";
            showSettingFeedback("accountPasswordFeedback", message, "error");
        }
    });

    preferencesSettingsForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const preferences = readPreferences();
        preferences[profile.email] = {
            messages: document.getElementById("settingsMessageNotifications").checked,
            listings: document.getElementById("settingsListingNotifications").checked,
            marketing: document.getElementById("settingsMarketingNotifications").checked,
            publicProfile: document.getElementById("settingsPublicProfile").checked,
            updatedAt: new Date().toISOString(),
        };
        localStorage.setItem("rocarvioAccountPreferences", JSON.stringify(preferences));
        showSettingFeedback("accountPreferencesFeedback", "Preferințele contului au fost salvate.");
    });

    document.getElementById("exportAccountData").addEventListener("click", () => {
        const listings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]")
            .filter((listing) => listing.ownerEmail === profile.email);
        const messages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]")
            .filter((message) => message.sellerEmail === profile.email || message.buyerEmail === profile.email);
        const reviews = JSON.parse(localStorage.getItem("rocarvioSellerReviews") || "[]")
            .filter((review) => review.sellerEmail === profile.email || review.reviewerEmail === profile.email);
        const exportData = {
            exportedAt: new Date().toISOString(),
            profile,
            preferences: readPreferences()[profile.email] || {},
            listings,
            messages,
            reviews,
        };
        const url = URL.createObjectURL(new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `rocarvio-date-${profile.email.replace(/[^a-z0-9]/gi, "-")}.json`;
        link.click();
        URL.revokeObjectURL(url);
        showSettingFeedback("accountExportFeedback", "Copia datelor contului a fost pregătită pentru descărcare.");
    });

    document.getElementById("deactivateAccount").addEventListener("click", async () => {
        if (!await confirmSiteAction(
            "Vrei să dezactivezi temporar contul? Îl vei putea reactiva la următoarea autentificare.",
            { title: "Dezactivezi temporar contul?", confirmLabel: "Dezactivează" }
        )) return;
        try {
            const [
                { signOut },
                { doc, serverTimestamp, setDoc },
                { firebaseAuth, firebaseDb }
            ] = await Promise.all([
                import("https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js"),
                import("https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js"),
                import("../firebase/config.js")
            ]);
            await setDoc(doc(firebaseDb, "users", firebaseAuth.currentUser.uid), {
                deactivated: true,
                deactivatedAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            }, { merge: true });
            await signOut(firebaseAuth);
            localStorage.removeItem("rocarvioLocalSession");
            localStorage.removeItem("rocarvioLocalProfile");
            window.location.replace("login.html?deactivated=1");
        } catch (error) {
            showSettingFeedback(
                "accountProfileFeedback",
                "Contul nu a putut fi dezactivat. Încearcă din nou.",
                "error"
            );
        }
    });

    document.getElementById("showDeleteAccount").addEventListener("click", () => {
        deleteAccountForm.hidden = !deleteAccountForm.hidden;
        if (!deleteAccountForm.hidden) document.getElementById("deleteAccountPassword").focus();
    });
    deleteAccountForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const confirmation = document.getElementById("deleteAccountConfirmation").value.trim()
            .toLocaleUpperCase("ro").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (confirmation !== "STERGE") {
            showSettingFeedback("deleteAccountFeedback", "Scrie exact „ȘTERGE” pentru confirmare.", "error");
            return;
        }
        try {
            const [
                {
                    EmailAuthProvider,
                    deleteUser,
                    reauthenticateWithCredential
                },
                {
                    collection,
                    deleteDoc,
                    doc,
                    getDocs,
                    query,
                    where
                },
                { firebaseAuth, firebaseDb }
            ] = await Promise.all([
                import("https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js"),
                import("https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js"),
                import("../firebase/config.js")
            ]);
            const user = firebaseAuth.currentUser;
            if (!user?.email) throw new Error("auth/requires-recent-login");
            await reauthenticateWithCredential(
                user,
                EmailAuthProvider.credential(
                    user.email,
                    document.getElementById("deleteAccountPassword").value
                )
            );

            const ownListingSnapshots = await Promise.all([
                getDocs(query(
                    collection(firebaseDb, "listings"),
                    where("ownerUid", "==", user.uid)
                )),
                getDocs(query(
                    collection(firebaseDb, "listings"),
                    where("ownerEmail", "==", user.email)
                ))
            ]);
            const ownListingIds = new Set();
            ownListingSnapshots.forEach((snapshot) => snapshot.docs.forEach((listing) => {
                ownListingIds.add(listing.id);
            }));
            const firebaseApi = window.RoCarvioFirebase || await waitForListingsApi();
            for (const listingId of ownListingIds) {
                await firebaseApi.updateListingStatus(listingId, {
                    status: "Arhivat",
                    ownerName: "Utilizator șters",
                    archivedAt: new Date().toISOString(),
                    exitReason: "account_deleted"
                });
            }
            await Promise.all([
                deleteDoc(doc(firebaseDb, "userData", user.uid)),
                deleteDoc(doc(firebaseDb, "users", user.uid)),
                deleteDoc(doc(firebaseDb, "publicProfiles", user.uid))
            ]);
            await deleteUser(user);
            [
                "rocarvioLocalSession",
                "rocarvioLocalProfile",
                "rocarvioLocalProfiles",
                "rocarvioLocalCredentials",
                "rocarvioLocalListings",
                "rocarvioMessages",
                "rocarvioSellerReviews",
                "rocarvioCompletedTransactions"
            ].forEach((key) => localStorage.removeItem(key));
            window.location.replace("index.html?accountDeleted=1");
        } catch (error) {
            const message = error?.code === "auth/invalid-credential"
                ? "Parola contului nu este corectă."
                : "Contul nu a putut fi șters. Reautentifică-te și încearcă din nou.";
            showSettingFeedback("deleteAccountFeedback", message, "error");
        }
    });

    document.getElementById("promoteButton").addEventListener("click", () => {
        const target = profile.accountType === "dealer"
            ? document.getElementById("dealerPromotionCenter")
            : document.getElementById("promovare-anunt");
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        const feedback = document.getElementById("accountActionFeedback");
        feedback.hidden = false;
        feedback.textContent = profile.accountType === "dealer"
            ? "Promovările pachetului se folosesc din centrul de vizibilitate, direct pe mașina aleasă din stoc."
            : "Alege perioada de promovare, apoi anunțul pe care dorești să o aplici.";
    });

    document.querySelectorAll("[data-select-promotion-plan]").forEach((button) => {
        button.addEventListener("click", () => {
            preferredPromotionPlan = button.dataset.selectPromotionPlan || "15";
            const eligibleListings = readListings().filter((listing) =>
                ["Activ", "Rezervat"].includes(listingState(listing)));
            const feedback = document.getElementById("accountActionFeedback");
            feedback.hidden = false;
            if (!eligibleListings.length) {
                feedback.textContent =
                    "Publică mai întâi un anunț activ, apoi vei putea cumpăra promovarea selectată.";
                document.getElementById("anunturile-mele").scrollIntoView({
                    behavior: "smooth",
                    block: "start"
                });
                return;
            }
            if (eligibleListings.length === 1) {
                openPromotionModal(eligibleListings[0].id);
                return;
            }
            const selected = individualPromotionPlans[Number(preferredPromotionPlan)];
            feedback.textContent =
                `Ai ales ${selected?.name || "promovarea"} pentru ${preferredPromotionPlan} zile. ` +
                "Apasă „Promovează” pe anunțul dorit.";
            document.getElementById("anunturile-mele").scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        });
    });

    document.getElementById("siteFeedbackForm")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const status = document.getElementById("siteFeedbackStatus");
        const button = form.querySelector('button[type="submit"]');
        const type = document.getElementById("siteFeedbackType").value;
        const message = document.getElementById("siteFeedbackMessage").value.trim();
        if (message.length < 5) return;
        button.disabled = true;
        status.hidden = false;
        status.className = "account-setting-feedback";
        status.textContent = "Se trimite...";
        try {
            const feedbackId = `${firebaseAuth.currentUser.uid}-${Date.now()}`;
            await setDoc(doc(firebaseDb, "siteFeedback", feedbackId), {
                ownerUid: firebaseAuth.currentUser.uid,
                ownerEmail: profile.email,
                ownerName: `${profile.firstName} ${profile.lastName}`.trim(),
                type,
                message,
                page: "cont.html",
                createdAt: serverTimestamp()
            });
            await window.RoCarvioEmail.notify({
                subject: `[RoCarvio] Feedback nou: ${type}`,
                category: "Feedback despre site",
                message,
                userEmail: profile.email,
                details: { Nume: `${profile.firstName} ${profile.lastName}`.trim() }
            });
            form.reset();
            status.className = "account-setting-feedback success";
            status.textContent = "Mulțumim! Feedbackul tău a fost trimis.";
        } catch (error) {
            console.error("RoCarvio site feedback:", error);
            status.className = "account-setting-feedback error";
            status.textContent = "Feedbackul nu a putut fi trimis. Verifică internetul și încearcă din nou.";
        } finally {
            button.disabled = false;
        }
    });

    document.getElementById("logoutButton").addEventListener("click", async () => {
        try {
            const [{ signOut }, { firebaseAuth }] = await Promise.all([
                import("https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js"),
                import("../firebase/config.js")
            ]);
            await signOut(firebaseAuth);
        } catch (error) {
            console.error("RoCarvio logout Firebase:", error);
        } finally {
            [
                "rocarvioLocalSession",
                "rocarvioLocalProfile",
                "rocarvioLocalProfiles",
                "rocarvioFavoriteCarsByUser",
                "rocarvioSavedSearches",
                "rocarvioPriceAlerts",
                "rocarvioRecentlyViewedByUser",
                "rocarvioAccountPreferences",
                "rocarvioDealerSubscriptions",
                "rocarvioPendingDealerPlans",
                "rocarvioNotificationReads",
                "rocarvioConversationReads",
                "rocarvioDeletedMessagesByUser",
                "rocarvioBlockedUsers",
                "rocarvioListingFeedback",
                "rocarvioConversationReports",
                "rocarvioCompareCars",
                "rocarvioMessages",
                "rocarvioSellerReviews",
                "rocarvioProfilePhotos",
                "rocarvioCompletedTransactions"
            ].forEach((key) => localStorage.removeItem(key));
            window.location.replace("login.html");
        }
    });
})();
