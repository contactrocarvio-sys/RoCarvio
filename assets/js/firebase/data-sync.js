import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import {
    collection,
    doc,
    getDoc,
    getDocs,
    limit,
    onSnapshot,
    query,
    serverTimestamp,
    setDoc,
    where,
    writeBatch
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseAuth, firebaseDb } from "./config.js";


const CURRENT_PAGE = window.location.pathname.split("/").pop() || "index.html";
const PAGE_DATA = {
    account: CURRENT_PAGE === "cont.html",
    messages: CURRENT_PAGE === "mesaje.html",
    publicSeller: CURRENT_PAGE === "profil-vanzator.html" || CURRENT_PAGE === "audi-rs5.html",
    state: new Set(["index.html", "masini.html", "compara.html", "adauga.html", "cont.html", "mesaje.html", "evaluare.html"]).has(CURRENT_PAGE)
};
const AUXILIARY_LIMIT = 60;

const SYNCABLE_USER_STATE_KEYS = Object.freeze({
    rocarvioFavoriteCarsByUser: { field: "favorites", scoped: true, fallback: [] },
    rocarvioSavedSearches: { field: "savedSearches", scoped: true, fallback: [] },
    rocarvioPriceAlerts: { field: "priceAlerts", scoped: true, fallback: [] },
    rocarvioRecentlyViewedByUser: { field: "recentlyViewed", scoped: true, fallback: [] },
    rocarvioAccountPreferences: { field: "accountPreferences", scoped: true, fallback: {} },
    rocarvioNotificationReads: { field: "notificationRead", scoped: true, fallback: null },
    rocarvioNotificationDismissals: { field: "notificationDismissals", scoped: true, fallback: [] },
    rocarvioConversationReads: { field: "conversationReads", scoped: false, fallback: {} },
    rocarvioDeletedMessagesByUser: { field: "deletedMessages", scoped: true, fallback: [] },
    rocarvioBlockedUsers: { field: "blockedUsers", scoped: true, fallback: [] },
    rocarvioListingFeedback: { field: "listingFeedback", scoped: false, fallback: [] },
    rocarvioConversationReports: { field: "conversationReports", scoped: false, fallback: [] }
});

const MESSAGE_KEY = "rocarvioMessages";
const REVIEW_KEY = "rocarvioSellerReviews";
const PROFILE_PHOTOS_KEY = "rocarvioProfilePhotos";
const TRANSACTIONS_KEY = "rocarvioCompletedTransactions";
const PUBLIC_REVIEW_SIGNATURE_KEY = "rocarvioPublicReviewSignature";

const nativeSetItem = Storage.prototype.setItem;
const parse = (key, fallback) => {
    try {
        const value = JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
        return value ?? fallback;
    } catch {
        return fallback;
    }
};
const writeLocal = (key, value) => nativeSetItem.call(localStorage, key, JSON.stringify(value));
const normalizeEmail = (value) => String(value || "").trim().toLowerCase();
const sameValue = (first, second) => JSON.stringify(first ?? null) === JSON.stringify(second ?? null);
const sellerContextFromPage = () => {
    const params = new URLSearchParams(window.location.search);
    const sellerParam = String(params.get("seller") || "").trim();
    const listingId = params.get("listing") || params.get("id");
    const listing = listingId
        ? parse("rocarvioLocalListings", [])
            .find((item) => String(item.id) === String(listingId))
        : null;
    const sellerUid = String(
        listing?.ownerUid
        || (!sellerParam.includes("@") ? sellerParam : "")
        || (normalizeEmail(sellerParam) === normalizeEmail(firebaseAuth.currentUser?.email)
            ? firebaseAuth.currentUser?.uid
            : "")
    ).trim();
    const sellerEmail = normalizeEmail(
        listing?.ownerEmail
        || listing?.email
        || (sellerParam.includes("@") ? sellerParam : "")
    );
    return { sellerUid, sellerEmail };
};
const RECENTLY_VIEWED_KEY = "rocarvioRecentlyViewedByUser";
const recentlyViewedTime = (item) => {
    const value = new Date(item?.viewedAt || 0).getTime();
    return Number.isFinite(value) ? value : 0;
};
const mergeRecentlyViewed = (localItems, remoteItems) => {
    const byId = new Map();
    [
        ...(Array.isArray(remoteItems) ? remoteItems : []),
        ...(Array.isArray(localItems) ? localItems : [])
    ].forEach((item) => {
        if (!item?.id) return;
        const id = String(item.id);
        const previous = byId.get(id);
        if (!previous) {
            byId.set(id, item);
            return;
        }
        if (recentlyViewedTime(item) >= recentlyViewedTime(previous)) {
            byId.set(id, { ...previous, ...item });
        } else {
            byId.set(id, { ...item, ...previous });
        }
    });
    return [...byId.values()]
        .sort((first, second) => recentlyViewedTime(second) - recentlyViewedTime(first))
        .slice(0, 8);
};

let currentUser = null;
let applyingRemote = false;
let stateTimer = null;
const unsubscribers = [];
const PRIVATE_CACHE_KEYS = [
    "rocarvioLocalSession",
    "rocarvioLocalProfile",
    "rocarvioLocalProfiles",
    "rocarvioFavoriteCarsByUser",
    "rocarvioSavedSearches",
    "rocarvioPriceAlerts",
    "rocarvioRecentlyViewedByUser",
    "rocarvioAccountPreferences",
    "rocarvioNotificationReads",
    "rocarvioConversationReads",
    "rocarvioDeletedMessagesByUser",
    "rocarvioBlockedUsers",
    "rocarvioListingFeedback",
    "rocarvioConversationReports",
    MESSAGE_KEY,
    REVIEW_KEY,
    PROFILE_PHOTOS_KEY,
    TRANSACTIONS_KEY
];

const hydrateSessionProfile = async () => {
    if (!currentUser) return false;
    const snapshot = await getDoc(doc(firebaseDb, "users", currentUser.uid));
    const remote = snapshot.exists() ? snapshot.data() : {};
    const profile = {
        ...remote,
        uid: currentUser.uid,
        email: currentUser.email,
        firstName: remote.firstName || currentUser.email.split("@")[0],
        lastName: remote.lastName || "",
        accountType: remote.accountType || "normal",
        localDemo: false
    };
    const previousSession = parse("rocarvioLocalSession", null);
    const changed = previousSession?.uid !== currentUser.uid;
    const profiles = parse("rocarvioLocalProfiles", [])
        .filter((item) => normalizeEmail(item.email) !== normalizeEmail(currentUser.email));
    profiles.push(profile);
    applyingRemote = true;
    writeLocal("rocarvioLocalProfiles", profiles);
    writeLocal("rocarvioLocalProfile", profile);
    writeLocal("rocarvioLocalSession", {
        email: currentUser.email,
        uid: currentUser.uid,
        startedAt: previousSession?.startedAt || new Date().toISOString(),
        localDemo: false
    });
    applyingRemote = false;
    return changed;
};

const matchingScopedOwner = (stored, email) =>
    Object.keys(stored || {}).find((key) => normalizeEmail(key) === email) || email;

const localValueFor = (key, config, email) => {
    const stored = parse(key, config.scoped ? {} : config.fallback);
    if (!config.scoped) return stored;
    const ownerKey = matchingScopedOwner(stored, email);
    return Object.prototype.hasOwnProperty.call(stored, ownerKey)
        ? stored[ownerKey]
        : config.fallback;
};

const applyScopedValue = (key, config, email, value) => {
    if (!config.scoped) {
        writeLocal(key, value ?? config.fallback);
        return;
    }
    const stored = parse(key, {});
    const previousOwner = matchingScopedOwner(stored, email);
    if (previousOwner !== email) delete stored[previousOwner];
    stored[email] = value ?? config.fallback;
    writeLocal(key, stored);
};

const pushUserState = async () => {
    const authenticatedUser = firebaseAuth.currentUser;
    if (
        applyingRemote ||
        !currentUser?.uid ||
        !authenticatedUser?.uid ||
        authenticatedUser.uid !== currentUser.uid
    ) return;
    const email = normalizeEmail(authenticatedUser.email);
    const payload = { email, updatedAt: serverTimestamp() };
    Object.entries(SYNCABLE_USER_STATE_KEYS).forEach(([key, config]) => {
        payload[config.field] = localValueFor(key, config, email);
    });
    const photoRecords = parse(PROFILE_PHOTOS_KEY, {});
    const profilePhoto = photoRecords[email];
    payload.profilePhoto = profilePhoto?.data && String(profilePhoto.data).length <= 450000
        ? {
            data: profilePhoto.data,
            settings: profilePhoto.settings || { zoom: 1, x: 0, y: 0 },
            cropped: profilePhoto.cropped === true
        }
        : null;
    await setDoc(doc(firebaseDb, "userData", authenticatedUser.uid), payload, { merge: true });
};

const scheduleUserState = () => {
    const authenticatedUser = firebaseAuth.currentUser;
    if (!currentUser?.uid || authenticatedUser?.uid !== currentUser.uid) return;
    window.clearTimeout(stateTimer);
    stateTimer = window.setTimeout(() => {
        pushUserState().catch((error) => console.error("RoCarvio user data sync:", error));
    }, 250);
};

const pushPublicProfilePhoto = async () => {
    if (!currentUser || applyingRemote) return;
    const email = normalizeEmail(currentUser.email);
    const record = parse(PROFILE_PHOTOS_KEY, {})[email] || null;
    const safeRecord = record?.data && String(record.data).length <= 450000
        ? {
            data: record.data,
            settings: record.settings || { zoom: 1, x: 0, y: 0 },
            cropped: record.cropped === true
        }
        : null;
    await setDoc(doc(firebaseDb, "publicProfiles", currentUser.uid), {
        uid: currentUser.uid,
        profilePhoto: safeRecord,
        updatedAt: serverTimestamp()
    }, { merge: true });
};

const hydrateUserState = async () => {
    if (!currentUser) return;
    const snapshot = await getDoc(doc(firebaseDb, "userData", currentUser.uid));
    const email = normalizeEmail(currentUser.email);
    const remote = snapshot.exists() ? snapshot.data() : null;

    if (!remote) {
        await pushUserState();
        return;
    }

    let recentNeedsPush = false;
    let changed = false;
    applyingRemote = true;
    Object.entries(SYNCABLE_USER_STATE_KEYS).forEach(([key, config]) => {
        const hasRemoteValue = Object.prototype.hasOwnProperty.call(remote, config.field);
        if (key === RECENTLY_VIEWED_KEY) {
            const localValue = localValueFor(key, config, email);
            const remoteValue = hasRemoteValue ? remote[config.field] : config.fallback;
            const merged = mergeRecentlyViewed(localValue, remoteValue);
            if (!sameValue(localValue, merged)) changed = true;
            applyScopedValue(key, config, email, merged);
            if (!sameValue(merged, remoteValue)) recentNeedsPush = true;
        } else if (hasRemoteValue) {
            const remoteValue = remote[config.field];
            if (!sameValue(localValueFor(key, config, email), remoteValue)) changed = true;
            applyScopedValue(key, config, email, remoteValue);
        }
    });
    if (remote.profilePhoto) {
        const records = parse(PROFILE_PHOTOS_KEY, {});
        records[email] = remote.profilePhoto;
        writeLocal(PROFILE_PHOTOS_KEY, records);
    }
    applyingRemote = false;

    if (recentNeedsPush) await pushUserState();
    window.dispatchEvent(new CustomEvent("rocarviofirebasechange", {
        detail: { resource: "userData", changed }
    }));
};

const messageBelongsToUser = (message, email) =>
    [message.senderEmail, message.buyerEmail, message.sellerEmail, message.recipientEmail]
        .map(normalizeEmail)
        .includes(email);

const reviewIdFor = (review) => String(
    review.id || [
        "review",
        String(review.sellerUid || ""),
        String(review.reviewerUid || ""),
        review.listingId || "general"
    ].map((part) => encodeURIComponent(part)).join("--")
);

const transactionIdFor = (transaction) => String(
    transaction.id || [
        "transaction",
        transaction.listingId || "listing",
        normalizeEmail(transaction.sellerEmail),
        normalizeEmail(transaction.buyerEmail)
    ].map((part) => encodeURIComponent(part)).join("--")
);

const messagePayload = (message) => {
    const id = String(message?.id || "").trim();
    const senderEmail = normalizeEmail(message?.senderEmail);
    const recipientEmail = normalizeEmail(message?.recipientEmail);
    const senderUid = String(message?.senderUid || "").trim();
    const recipientUid = String(message?.recipientUid || "").trim();
    const sellerEmail = normalizeEmail(message?.sellerEmail);
    const buyerEmail = normalizeEmail(message?.buyerEmail);
    const sellerUid = String(
        message?.sellerUid || (sellerEmail === senderEmail ? senderUid : recipientUid)
    ).trim();
    const buyerUid = String(
        message?.buyerUid || (buyerEmail === senderEmail ? senderUid : recipientUid)
    ).trim();

    if (!id || !senderEmail || !recipientEmail || !senderUid || !recipientUid ||
        senderUid === recipientUid || !sellerEmail || !buyerEmail || !sellerUid || !buyerUid) {
        throw new Error("Mesajul nu are participanți Firebase valizi.");
    }

    return {
        id,
        carId: String(message.carId || ""),
        carName: String(message.carName || ""),
        carImage: String(message.carImage || ""),
        sellerEmail,
        sellerName: String(message.sellerName || ""),
        sellerUid,
        buyerEmail,
        buyerName: String(message.buyerName || ""),
        buyerUid,
        senderEmail,
        senderUid,
        senderName: String(message.senderName || ""),
        recipientEmail,
        recipientUid,
        participants: [senderEmail, recipientEmail],
        participantUids: [senderUid, recipientUid],
        text: String(message.text || ""),
        createdAt: message.createdAt || new Date().toISOString(),
        firebaseUpdatedAt: serverTimestamp()
    };
};

const pushMessages = async () => {
    if (!currentUser || applyingRemote) return;
    const email = normalizeEmail(currentUser.email);
    const messages = parse(MESSAGE_KEY, []).filter((message) =>
        message?.id && normalizeEmail(message.senderEmail) === email
    );
    if (!messages.length) return;
    const batch = writeBatch(firebaseDb);
    messages.forEach((message) => {
        batch.set(doc(firebaseDb, "messages", String(message.id)), messagePayload({
            ...message,
            senderUid: currentUser.uid
        }), { merge: true });
    });
    await batch.commit();
};

const hydrateMessages = async () => {
    if (!currentUser) return;
    const snapshot = await getDocs(query(
        collection(firebaseDb, "messages"),
        where("participantUids", "array-contains", currentUser.uid),
        limit(AUXILIARY_LIMIT)
    ));
    if (snapshot.empty) {
        await pushMessages();
        return;
    }
    const byId = new Map(parse(MESSAGE_KEY, []).map((item) => [String(item.id), item]));
    snapshot.docs.forEach((item) => byId.set(item.id, { ...byId.get(item.id), ...item.data(), id: item.id }));
    applyingRemote = true;
    writeLocal(MESSAGE_KEY, [...byId.values()]);
    applyingRemote = false;
};

const pushReviews = async () => {
    if (!currentUser || applyingRemote) return;
    const email = normalizeEmail(currentUser.email);
    const reviews = parse(REVIEW_KEY, []).filter((review) =>
        review && normalizeEmail(review.reviewerEmail) === email
    );
    if (!reviews.length) return;
    const batch = writeBatch(firebaseDb);
    reviews.forEach((review) => {
        const reviewId = reviewIdFor(review);
        const sellerUid = String(review.sellerUid || "").trim();
        const reviewerUid = currentUser.uid;
        if (!sellerUid || sellerUid === reviewerUid) {
            throw new Error("Recenzia nu are un vânzător Firebase valid.");
        }
        const canonicalReview = {
            id: reviewId,
            sellerUid,
            sellerEmail: normalizeEmail(review.sellerEmail),
            reviewerUid,
            reviewerEmail: email,
            reviewerName: String(review.reviewerName || ""),
            listingId: String(review.listingId || ""),
            verifiedTransaction: review.verifiedTransaction === true,
            rating: Number(review.rating) || 0,
            comment: String(review.comment || ""),
            createdAt: review.createdAt || new Date().toISOString(),
            firebaseUpdatedAt: serverTimestamp()
        };
        const reviewCard = {
            id: canonicalReview.id,
            sellerUid: canonicalReview.sellerUid,
            reviewerName: canonicalReview.reviewerName,
            listingId: canonicalReview.listingId,
            verifiedTransaction: canonicalReview.verifiedTransaction,
            rating: canonicalReview.rating,
            comment: canonicalReview.comment,
            createdAt: canonicalReview.createdAt
        };
        batch.set(doc(firebaseDb, "reviews", reviewId), canonicalReview, { merge: true });
        batch.set(doc(firebaseDb, "reviewCards", reviewId), reviewCard);
    });
    await batch.commit();
};

const hydrateReviews = async () => {
    if (!currentUser) return;
    const [received, written] = await Promise.all([
        getDocs(query(collection(firebaseDb, "reviews"), where("sellerUid", "==", currentUser.uid), limit(AUXILIARY_LIMIT))),
        getDocs(query(collection(firebaseDb, "reviews"), where("reviewerUid", "==", currentUser.uid), limit(AUXILIARY_LIMIT)))
    ]);
    const byId = new Map(parse(REVIEW_KEY, []).map((item) => [String(item.id), item]));
    [...received.docs, ...written.docs].forEach((item) =>
        byId.set(item.id, { ...byId.get(item.id), ...item.data(), id: item.id })
    );
    applyingRemote = true;
    writeLocal(REVIEW_KEY, [...byId.values()]);
    applyingRemote = false;
    if (received.empty && written.empty) await pushReviews();
};

const pushTransactions = async () => {
    if (!currentUser || applyingRemote) return;
    const email = normalizeEmail(currentUser.email);
    const transactions = parse(TRANSACTIONS_KEY, []).filter((transaction) =>
        transaction && [transaction.sellerEmail, transaction.buyerEmail]
            .map(normalizeEmail).includes(email)
    );
    if (!transactions.length) return;
    const batch = writeBatch(firebaseDb);
    transactions.forEach((transaction) => {
        const id = transactionIdFor(transaction);
        batch.set(doc(firebaseDb, "transactions", id), {
            ...transaction,
            id,
            participants: [
                normalizeEmail(transaction.sellerEmail),
                normalizeEmail(transaction.buyerEmail)
            ].filter(Boolean),
            firebaseUpdatedAt: serverTimestamp()
        }, { merge: true });
    });
    await batch.commit();
};

const hydrateTransactions = async () => {
    if (!currentUser) return;
    const email = normalizeEmail(currentUser.email);
    const snapshot = await getDocs(query(
        collection(firebaseDb, "transactions"),
        where("participants", "array-contains", email),
        limit(AUXILIARY_LIMIT)
    ));
    if (snapshot.empty) {
        await pushTransactions();
        return;
    }
    const byId = new Map(parse(TRANSACTIONS_KEY, []).map((item) => [transactionIdFor(item), item]));
    snapshot.docs.forEach((item) => byId.set(item.id, { ...byId.get(item.id), ...item.data(), id: item.id }));
    applyingRemote = true;
    writeLocal(TRANSACTIONS_KEY, [...byId.values()]);
    applyingRemote = false;
};

const hydratePublicReviewsFromPage = async () => {
    const { sellerUid } = sellerContextFromPage();
    if (!sellerUid) return;

    const snapshot = await getDocs(query(
        collection(firebaseDb, "reviewCards"),
        where("sellerUid", "==", sellerUid),
        limit(AUXILIARY_LIMIT)
    ));
    const remote = snapshot.docs.map((item) => ({ ...item.data(), id: item.id }));
    const signature = JSON.stringify(remote.map((item) => [item.id, item.updatedAt || item.createdAt || ""]));
    const signatureKey = `${PUBLIC_REVIEW_SIGNATURE_KEY}:${sellerUid}`;
    if (sessionStorage.getItem(signatureKey) === signature) return;

    const byId = new Map(parse(REVIEW_KEY, []).map((item) => [reviewIdFor(item), item]));
    remote.forEach((item) => byId.set(item.id, { ...byId.get(item.id), ...item }));
    applyingRemote = true;
    writeLocal(REVIEW_KEY, [...byId.values()]);
    applyingRemote = false;
    sessionStorage.setItem(signatureKey, signature);
    window.dispatchEvent(new CustomEvent("rocarviofirebasechange", {
        detail: { resource: "reviews", changed: true }
    }));
};

const hydratePublicProfileFromPage = async () => {
    const { sellerUid } = sellerContextFromPage();
    if (!sellerUid) return;

    const snapshot = await getDoc(doc(firebaseDb, "publicProfiles", sellerUid));
    if (!snapshot.exists()) return;
    const remoteProfile = { ...snapshot.data(), uid: snapshot.id, localDemo: false };
    const existingProfiles = parse("rocarvioPublicProfiles", []);
    const previousProfile = existingProfiles.find((item) => item.uid === sellerUid);
    const changed = !sameValue(previousProfile, remoteProfile);
    const profiles = existingProfiles.filter((item) => item.uid !== sellerUid);
    profiles.push(remoteProfile);
    applyingRemote = true;
    writeLocal("rocarvioPublicProfiles", profiles);
    applyingRemote = false;
    window.dispatchEvent(new CustomEvent("rocarviofirebasechange", {
        detail: { resource: "publicProfile", changed }
    }));
};

const observeCurrentUserProfile = () => {
    if (!currentUser) return;
    const email = normalizeEmail(currentUser.email);
    unsubscribers.push(onSnapshot(
        doc(firebaseDb, "users", currentUser.uid),
        (snapshot) => {
            if (!snapshot.exists()) return;
            const remote = snapshot.data();
            const profiles = parse("rocarvioLocalProfiles", []);
            const previous = profiles.find((item) => normalizeEmail(item.email) === email)
                || parse("rocarvioLocalProfile", null);
            const next = {
                ...previous,
                ...remote,
                uid: currentUser.uid,
                email: currentUser.email,
                localDemo: false
            };
            const updated = profiles.filter((item) => normalizeEmail(item.email) !== email);
            updated.push(next);
            applyingRemote = true;
            writeLocal("rocarvioLocalProfiles", updated);
            writeLocal("rocarvioLocalProfile", next);
            applyingRemote = false;
            window.dispatchEvent(new CustomEvent("rocarviofirebasechange", {
                detail: { resource: "profile", changed: !sameValue(previous, next) }
            }));
        },
        (error) => console.error("RoCarvio profile observer:", error)
    ));
};

const observeUserState = () => {
    if (!currentUser) return;
    const email = normalizeEmail(currentUser.email);
    unsubscribers.push(onSnapshot(
        doc(firebaseDb, "userData", currentUser.uid),
        (snapshot) => {
            if (!snapshot.exists()) return;
            const remote = snapshot.data();
            const nextValues = [];
            let changed = false;
            let recentNeedsPush = false;

            Object.entries(SYNCABLE_USER_STATE_KEYS).forEach(([key, config]) => {
                const hasRemoteValue = Object.prototype.hasOwnProperty.call(remote, config.field);
                if (key === RECENTLY_VIEWED_KEY) {
                    const localValue = localValueFor(key, config, email);
                    const remoteValue = hasRemoteValue ? remote[config.field] : config.fallback;
                    const merged = mergeRecentlyViewed(localValue, remoteValue);
                    nextValues.push([key, config, merged]);
                    if (!sameValue(localValue, merged)) changed = true;
                    if (!sameValue(remoteValue, merged)) recentNeedsPush = true;
                } else if (hasRemoteValue) {
                    const remoteValue = remote[config.field];
                    nextValues.push([key, config, remoteValue]);
                    if (!sameValue(localValueFor(key, config, email), remoteValue)) changed = true;
                }
            });

            applyingRemote = true;
            nextValues.forEach(([key, config, value]) =>
                applyScopedValue(key, config, email, value)
            );
            if (remote.profilePhoto) {
                const records = parse(PROFILE_PHOTOS_KEY, {});
                records[email] = remote.profilePhoto;
                writeLocal(PROFILE_PHOTOS_KEY, records);
            }
            applyingRemote = false;

            window.dispatchEvent(new CustomEvent("rocarviofirebasechange", {
                detail: { resource: "userData", changed }
            }));
            if (recentNeedsPush) scheduleUserState();
        },
        (error) => console.error("RoCarvio user data observer:", error)
    ));
};

const observeMessages = () => {
    if (!currentUser) return;
    unsubscribers.push(onSnapshot(
        query(collection(firebaseDb, "messages"), where("participantUids", "array-contains", currentUser.uid), limit(AUXILIARY_LIMIT)),
        (snapshot) => {
            const remote = snapshot.docs.map((item) => ({ ...item.data(), id: item.id }));
            const changed = !sameValue(parse(MESSAGE_KEY, []), remote);
            applyingRemote = true;
            writeLocal(MESSAGE_KEY, remote);
            applyingRemote = false;
            window.dispatchEvent(new CustomEvent("rocarviofirebasechange", {
                detail: { resource: "messages", changed }
            }));
        },
        (error) => console.error("RoCarvio messages observer:", error)
    ));
};

Storage.prototype.setItem = function setItemWithFirebase(key, value) {
    nativeSetItem.call(this, key, value);
    if (this !== localStorage || !currentUser || applyingRemote) return;
    if (SYNCABLE_USER_STATE_KEYS[key] || key === PROFILE_PHOTOS_KEY) scheduleUserState();
    if (key === PROFILE_PHOTOS_KEY) {
        pushPublicProfilePhoto().catch((error) =>
            console.error("RoCarvio public profile photo sync:", error)
        );
    }
    if (key === MESSAGE_KEY) {
        pushMessages().catch((error) => console.error("RoCarvio messages sync:", error));
    }
    if (key === REVIEW_KEY) {
        pushReviews().catch((error) => console.error("RoCarvio reviews sync:", error));
    }
    if (key === TRANSACTIONS_KEY) {
        pushTransactions().catch((error) => console.error("RoCarvio transactions sync:", error));
    }
};

onAuthStateChanged(firebaseAuth, async (user) => {
    while (unsubscribers.length) {
        try {
            unsubscribers.pop()();
        } catch {
            // Observatorul era deja închis.
        }
    }
    currentUser = user;
    localStorage.removeItem("rocarvioLocalCredentials");
    if (!user) {
        const recentRecords = parse(RECENTLY_VIEWED_KEY, {});
        const guestKey = Object.keys(recentRecords)
            .find((key) => normalizeEmail(key) === "local-guest") || "local-guest";
        const guestHistory = Array.isArray(recentRecords[guestKey])
            ? recentRecords[guestKey]
            : [];

        PRIVATE_CACHE_KEYS.forEach((key) => {
            if (key !== RECENTLY_VIEWED_KEY) localStorage.removeItem(key);
        });
        if (guestHistory.length) {
            writeLocal(RECENTLY_VIEWED_KEY, { "local-guest": guestHistory });
        } else {
            localStorage.removeItem(RECENTLY_VIEWED_KEY);
        }
        window.dispatchEvent(new CustomEvent("rocarviofirebasedataready"));
        return;
    }
    try {
        const sessionChanged = await hydrateSessionProfile();
        const hydrationTasks = [];
        if (PAGE_DATA.state || PAGE_DATA.account || PAGE_DATA.messages) hydrationTasks.push(hydrateUserState());
        if (PAGE_DATA.account || PAGE_DATA.messages) hydrationTasks.push(hydrateMessages());
        if (PAGE_DATA.account) hydrationTasks.push(hydrateReviews(), hydrateTransactions());
        await Promise.all(hydrationTasks);

        if (PAGE_DATA.account) observeCurrentUserProfile();
        if (PAGE_DATA.state || PAGE_DATA.account || PAGE_DATA.messages) observeUserState();
        // Singurul listener pentru colecții cu creștere continuă rămâne pe pagina
        // Mesaje, unde actualizarea în timp real este funcționalitate esențială.
        if (PAGE_DATA.messages) observeMessages();
        window.dispatchEvent(new CustomEvent("rocarviofirebasedataready"));
        // Profilul local este deja actualizat de hydrateSessionProfile().
        // Nu reîncărcăm pagina: firebase-bootstrap.js pornește scriptul paginii
        // numai după ce autentificarea și datele utilizatorului sunt pregătite.
        if (sessionChanged) {
            window.dispatchEvent(new CustomEvent("rocarviofirebasesessionupdated", {
                detail: { uid: user.uid }
            }));
        }
    } catch (error) {
        console.error("RoCarvio Firebase data initialization:", error);
    }
});

if (PAGE_DATA.publicSeller) {
    hydratePublicReviewsFromPage().catch((error) =>
        console.error("RoCarvio public reviews sync:", error)
    );
    hydratePublicProfileFromPage().catch((error) =>
        console.error("RoCarvio public profile sync:", error)
    );
}
window.addEventListener("rocarviofirebasechange", (event) => {
    if (event.detail?.resource !== "listings") return;
    hydratePublicReviewsFromPage().catch((error) =>
        console.error("RoCarvio public reviews sync:", error)
    );
    hydratePublicProfileFromPage().catch((error) =>
        console.error("RoCarvio public profile sync:", error)
    );
});
