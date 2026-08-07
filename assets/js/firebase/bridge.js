import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import {
    collection,
    doc,
    deleteDoc,
    getDoc,
    getDocs,
    limit,
    onSnapshot,
    query,
    writeBatch,
    where
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseApp, firebaseAuth, firebaseDb } from "./config.js";
import {
    firstRealListingPhoto,
    isRealListingPhoto,
    listingPhotoSources,
} from "../services/listing-media.js";
import { isPublicListing, normalizeListingTimestamps } from "../services/listing-lifecycle.js";

const LISTINGS_KEY = "rocarvioLocalListings";
const LISTING_CARDS_COLLECTION = "listingCards";
const PUBLIC_LISTING_LIMIT = 60;
const OWN_LISTING_LIMIT = 100;
const LAST_REMOTE_SIGNATURE_KEY = "rocarvioFirebaseListingsSignature";
const DELETED_LISTINGS_KEY = "rocarvioDeletedListingIds";
const DELETED_LISTING_TTL = 7 * 24 * 60 * 60 * 1000;
const nativeStorageSetItem = Storage.prototype.setItem;
let remotePublicListings = [];
let remoteOwnedListings = [];
let listingsReadyDispatched = false;
const firestoreDocumentsUrl =
    `https://firestore.googleapis.com/v1/projects/${firebaseApp.options.projectId}`
    + "/databases/(default)/documents";

const encodeFirestoreValue = (value) => {
    if (value === null) return { nullValue: null };
    if (typeof value === "boolean") return { booleanValue: value };
    if (typeof value === "number") {
        return Number.isInteger(value)
            ? { integerValue: String(value) }
            : { doubleValue: value };
    }
    if (typeof value === "string") return { stringValue: value };
    if (Array.isArray(value)) {
        return {
            arrayValue: {
                values: value
                    .filter((item) => item !== undefined)
                    .map(encodeFirestoreValue)
            }
        };
    }
    if (typeof value === "object") {
        const fields = {};
        Object.entries(value).forEach(([key, item]) => {
            if (item !== undefined) fields[key] = encodeFirestoreValue(item);
        });
        return { mapValue: { fields } };
    }
    return { stringValue: String(value) };
};

const decodeFirestoreValue = (value = {}) => {
    if ("nullValue" in value) return null;
    if ("booleanValue" in value) return value.booleanValue;
    if ("integerValue" in value) return Number(value.integerValue);
    if ("doubleValue" in value) return Number(value.doubleValue);
    if ("timestampValue" in value) return value.timestampValue;
    if ("stringValue" in value) return value.stringValue;
    if ("arrayValue" in value) {
        return (value.arrayValue.values || []).map(decodeFirestoreValue);
    }
    if ("mapValue" in value) {
        return Object.fromEntries(
            Object.entries(value.mapValue.fields || {})
                .map(([key, item]) => [key, decodeFirestoreValue(item)])
        );
    }
    return null;
};

const decodeFirestoreDocument = (document) => ({
    ...Object.fromEntries(
        Object.entries(document.fields || {})
            .map(([key, value]) => [key, decodeFirestoreValue(value)])
    ),
    id: document.name.split("/").pop()
});

const runListingsQuery = async (field, operator, value, token = "", collectionId = LISTING_CARDS_COLLECTION, resultLimit = PUBLIC_LISTING_LIMIT) => {
    const encodedValue = operator === "IN"
        ? { arrayValue: { values: value.map((item) => ({ stringValue: item })) } }
        : encodeFirestoreValue(value);
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            const response = await fetch(`${firestoreDocumentsUrl}:runQuery`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { Authorization: `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    structuredQuery: {
                        from: [{ collectionId }],
                        where: {
                            fieldFilter: {
                                field: { fieldPath: field },
                                op: operator,
                                value: encodedValue
                            }
                        },
                        limit: resultLimit
                    }
                })
            });
            if (response.ok) {
                const rows = await response.json();
                return rows.filter((row) => row.document).map((row) =>
                    decodeFirestoreDocument(row.document)
                );
            }
            lastError = new Error(`Firestore listings query failed (${response.status}).`);
            if (response.status !== 429 && response.status < 500) break;
        } catch (error) {
            lastError = error;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 300 * (attempt + 1)));
    }
    throw lastError || new Error("Firestore listings query failed.");
};

const readLocalListings = () => {
    try {
        const value = JSON.parse(localStorage.getItem(LISTINGS_KEY) || "[]");
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
};

const readDeletedListingRecords = () => {
    let records = {};
    try {
        const parsed = JSON.parse(localStorage.getItem(DELETED_LISTINGS_KEY) || "{}");
        if (Array.isArray(parsed)) {
            parsed.forEach((id) => { records[String(id)] = Date.now(); });
        } else if (parsed && typeof parsed === "object") {
            records = parsed;
        }
    } catch {
        records = {};
    }

    const now = Date.now();
    const fresh = {};
    Object.entries(records).forEach(([id, deletedAt]) => {
        const timestamp = Number(deletedAt) || now;
        if (now - timestamp <= DELETED_LISTING_TTL) fresh[String(id)] = timestamp;
    });
    if (Object.keys(fresh).length !== Object.keys(records).length) {
        try { nativeStorageSetItem.call(localStorage, DELETED_LISTINGS_KEY, JSON.stringify(fresh)); } catch {}
    }
    return fresh;
};

const readDeletedListingIds = () => new Set(Object.keys(readDeletedListingRecords()));

const markListingDeleted = (listingId) => {
    const id = String(listingId || "");
    if (!id) return;
    const records = readDeletedListingRecords();
    records[id] = Date.now();
    try { nativeStorageSetItem.call(localStorage, DELETED_LISTINGS_KEY, JSON.stringify(records)); } catch {}
};

const clearListingDeleted = (listingId) => {
    const id = String(listingId || "");
    if (!id) return;
    const records = readDeletedListingRecords();
    if (!(id in records)) return;
    delete records[id];
    try { nativeStorageSetItem.call(localStorage, DELETED_LISTINGS_KEY, JSON.stringify(records)); } catch {}
};

const firstPhotoForCache = (listing) => firstRealListingPhoto(listing);

const compactListingForCache = (listing) => {
    const normalizedListing = normalizeListingTimestamps(listing);
    const firstPhoto = firstPhotoForCache(normalizedListing);
    const {
        images, imageUrls, photoUrls, photo, image, imageUrl,
        mainPhoto, primaryPhoto, coverPhoto, mainImage,
        ...cacheableListing
    } = normalizedListing;
    return {
        ...cacheableListing,
        // Păstrăm numai fotografia principală în localStorage. Astfel cardurile și
        // contul afișează poza imediat, fără să salvăm toate cele 8 imagini base64.
        photos: firstPhoto ? [firstPhoto] : [],
    };
};

const minimalListingForCache = (listing) => {
    const normalizedListing = normalizeListingTimestamps(listing);
    const firstPhoto = firstPhotoForCache(normalizedListing);
    return {
        id: String(normalizedListing.id || ""),
        ownerUid: normalizedListing.ownerUid || "",
        ownerEmail: normalizedListing.ownerEmail || normalizedListing.email || "",
        ownerName: normalizedListing.ownerName || "",
        title: normalizedListing.title || "",
        brand: normalizedListing.brand || "",
        model: normalizedListing.model || "",
        year: Number(normalizedListing.year) || 0,
        mileage: Number(normalizedListing.mileage) || 0,
        fuel: normalizedListing.fuel || "",
        transmission: normalizedListing.transmission || "",
        power: Number(normalizedListing.power) || 0,
        body: normalizedListing.body || "",
        color: normalizedListing.color || "",
        price: Number(normalizedListing.price) || 0,
        currency: normalizedListing.currency || "EUR",
        county: normalizedListing.county || "",
        city: normalizedListing.city || "",
        phone: normalizedListing.phone || "",
        email: normalizedListing.email || normalizedListing.ownerEmail || "",
        status: normalizedListing.status || "Activ",
        createdAt: normalizedListing.createdAt || "",
        updatedAt: normalizedListing.updatedAt || "",
        expiresAt: normalizedListing.expiresAt || "",
        promotedUntil: normalizedListing.promotedUntil || null,
        photos: firstPhoto ? [firstPhoto] : [],
    };
};

const writeListingsCacheSafely = (listings) => {
    const compact = listings.map(compactListingForCache);
    try {
        // Ștergerea valorii vechi eliberează imediat fotografiile base64 deja
        // stocate de versiunile anterioare.
        localStorage.removeItem(LISTINGS_KEY);
        nativeStorageSetItem.call(localStorage, LISTINGS_KEY, JSON.stringify(compact));
        return compact;
    } catch (error) {
        console.warn("RoCarvio: cache-ul complet al anunțurilor nu încape; se salvează varianta minimă.", error);
        const minimal = listings.map(minimalListingForCache);
        try {
            localStorage.removeItem(LISTINGS_KEY);
            nativeStorageSetItem.call(localStorage, LISTINGS_KEY, JSON.stringify(minimal));
            return minimal;
        } catch (minimalError) {
            console.warn("RoCarvio: localStorage este plin; anunțurile rămân disponibile din Firebase în memoria paginii.", minimalError);
            try { localStorage.removeItem(LISTINGS_KEY); } catch {}
            return [];
        }
    }
};

const normalizeRemoteListing = (listing) => {
    const normalized = normalizeListingTimestamps(listing);
    normalized.photos = listingPhotoSources(normalized);
    normalized.mainPhoto = normalized.photos[0] || "";
    return normalized;
};

const photoSignature = (source) => {
    const value = String(source || "");
    return `${value.length}:${value.slice(0, 80)}:${value.slice(-40)}`;
};
const listingSignature = (listings) => JSON.stringify(
    listings
        .map((listing) => [
            String(listing.id),
            listing.status || "Activ",
            listing.promotedUntil || "",
            listing.expiresAt || "",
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
            listing.city || "",
            listing.body || "",
            listing.color || "",
            listing.description || "",
            JSON.stringify(Array.isArray(listing.equipment) ? listing.equipment : []),
            photoSignature(firstPhotoForCache(listing))
        ])
        .sort((first, second) => first[0].localeCompare(second[0]))
);

const signalListingsReady = (listings, changed) => {
    window.RoCarvioListingsReady = true;
    if (listingsReadyDispatched) return;
    listingsReadyDispatched = true;
    window.dispatchEvent(new CustomEvent("rocarviolistingsready", {
        detail: { listings, changed }
    }));
};

const cacheRemoteListings = (remoteListings) => {
    const deletedIds = readDeletedListingIds();
    const remoteById = new Map();
    remoteListings.forEach((listing) => {
        const id = String(listing.id);
        if (deletedIds.has(id)) return;
        remoteById.set(id, { ...normalizeRemoteListing(listing), id });
    });

    const merged = [...remoteById.values()];
    const previousInMemory = Array.isArray(window.RoCarvioListings)
        ? window.RoCarvioListings
        : readLocalListings();
    const nextSignature = listingSignature(merged);
    const currentSignature = listingSignature(previousInMemory);

    // Sursa completă rămâne în memorie. Astfel, cardurile pot folosi toate
    // fotografiile fără ca localStorage să fie încărcat cu megabytes de base64.
    window.RoCarvioListings = merged;
    window.RoCarvioGetListings = () => window.RoCarvioListings || [];
    try { sessionStorage.setItem(LAST_REMOTE_SIGNATURE_KEY, nextSignature); } catch {}

    writeListingsCacheSafely(merged);

    const changed = nextSignature !== currentSignature;
    if (changed) {
        window.dispatchEvent(new CustomEvent("rocarviofirebasechange", {
            detail: { resource: "listings", changed: true, listings: merged }
        }));
    }
    signalListingsReady(merged, changed);
    return merged;
};

const authReady = new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (user) => {
        unsubscribe();
        resolve(user);
    });
});

const requireUser = async () => {
    const user = firebaseAuth.currentUser || await authReady;
    if (!user) throw new Error("Trebuie să fii autentificat pentru a salva un anunț.");
    return user;
};

const compactPhotoForFirestore = async (source, targetLength = 85000) => {
    if (typeof source !== "string" || !source.startsWith("data:image/")) return source;
    if (source.length <= targetLength) return source;

    const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("Una dintre fotografii nu a putut fi pregătită pentru publicare."));
        element.src = source;
    });

    let maximum = 1100;
    let quality = 0.76;
    let result = source;
    for (let attempt = 0; attempt < 10; attempt += 1) {
        const naturalWidth = image.naturalWidth || image.width || 1;
        const naturalHeight = image.naturalHeight || image.height || 1;
        const scale = Math.min(1, maximum / Math.max(naturalWidth, naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(naturalHeight * scale));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("Fotografia nu a putut fi optimizată pe acest dispozitiv.");
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.fillStyle = "#111";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const webp = canvas.toDataURL("image/webp", quality);
        result = webp.startsWith("data:image/webp")
            ? webp
            : canvas.toDataURL("image/jpeg", quality);
        if (result.length <= targetLength) break;
        maximum = Math.max(420, Math.round(maximum * 0.84));
        quality = Math.max(0.38, quality - 0.055);
    }

    if (result.length > Math.max(targetLength + 12000, 98000)) {
        throw new Error("Una dintre fotografii este prea mare. Elimin-o sau alege o fotografie mai simplă.");
    }
    return result;
};

const prepareListingPhotos = async (listing) => {
    const knownRemote = (Array.isArray(window.RoCarvioListings) ? window.RoCarvioListings : [])
        .find((item) => String(item.id) === String(listing.id));
    // Ordinea din formular este autoritară: fotografia de pe poziția 0 este
    // fotografia principală aleasă de utilizator.
    const orderedSubmittedPhotos = Array.isArray(listing.photos)
        ? listing.photos.filter(isRealListingPhoto)
        : [];
    const submittedPhotos = orderedSubmittedPhotos.length
        ? orderedSubmittedPhotos
        : listingPhotoSources(listing).filter(isRealListingPhoto);
    const remotePhotos = listingPhotoSources(knownRemote).filter(isRealListingPhoto);
    const photos = (submittedPhotos.length ? submittedPhotos : remotePhotos).slice(0, 8);
    const targetLength = Math.min(85000, Math.floor(680000 / Math.max(1, photos.length)));
    const compacted = [];
    // Secvențial pentru a consuma mai puțină memorie pe iPhone.
    for (const source of photos) {
        compacted.push(await compactPhotoForFirestore(source, targetLength));
    }
    return compacted.filter((source) => typeof source === "string" && source.length > 0);
};


const createListingThumbnail = async (source) => {
    if (!isRealListingPhoto(source)) return "";
    return compactPhotoForFirestore(source, 22000);
};

const listingCardPayload = async (listing, photos) => {
    const thumbnail = await createListingThumbnail(photos[0]);
    const card = minimalListingForCache({ ...listing, photos: thumbnail ? [thumbnail] : [] });
    return {
        ...card,
        ownerUid: listing.ownerUid,
        ownerEmail: listing.ownerEmail,
        mainPhoto: thumbnail,
        photoCount: photos.length,
        firebaseUpdatedAt: listing.firebaseUpdatedAt || listing.updatedAt || new Date().toISOString()
    };
};

const saveListing = async (listing) => {
    const user = await requireUser();
    if (!listing?.id) throw new Error("Anunțul nu are un identificator valid.");

    const authenticatedEmail = String(user.email || "").trim().toLowerCase();
    const ownerEmail = String(listing.ownerEmail || listing.email || user.email || "").trim().toLowerCase();
    if (ownerEmail && authenticatedEmail && ownerEmail !== authenticatedEmail) {
        throw new Error("Anunțul poate fi salvat numai de proprietarul contului.");
    }

    const photos = await prepareListingPhotos(listing);
    if (!photos.length) throw new Error("Adaugă cel puțin o fotografie.");

    const now = new Date().toISOString();
    const remoteListing = {
        ...listing,
        id: String(listing.id),
        ownerUid: user.uid,
        ownerEmail: authenticatedEmail,
        email: authenticatedEmail,
        photos,
        // Salvăm separat și fotografia principală în Firestore. Astfel ea nu
        // depinde de cache-ul browserului și rămâne aceeași pe toate dispozitivele.
        mainPhoto: photos[0],
        mainPhotoIndex: 0,
        updatedAt: now,
        firebaseUpdatedAt: now
    };

    // Fotografiile comprimate sunt salvate direct în documentul Firestore,
    // exact ca înainte de introducerea Firebase Storage.
    const listingReference = doc(firebaseDb, "listings", String(listing.id));

    // Documentul complet și indexul pentru carduri reprezintă aceeași publicare.
    // Le scriem atomic, ca un anunț nou să nu poată deveni public fără cardul lui.
    const cardReference = doc(firebaseDb, LISTING_CARDS_COLLECTION, String(listing.id));
    const batch = writeBatch(firebaseDb);
    batch.set(listingReference, remoteListing, { merge: true });
    batch.set(cardReference, await listingCardPayload(remoteListing, photos), { merge: true });
    await batch.commit();

    const savedSnapshot = await getDoc(listingReference);
    if (!savedSnapshot.exists()) {
        throw new Error("Anunțul nu a putut fi confirmat după publicare.");
    }
    const persistedListing = normalizeRemoteListing({
        ...savedSnapshot.data(),
        id: savedSnapshot.id
    });
    if (persistedListing.photos.length !== photos.length) {
        throw new Error(`Au fost salvate ${persistedListing.photos.length} din ${photos.length} fotografii. Publicarea nu a fost confirmată.`);
    }
    clearListingDeleted(listing.id);

    const currentListings = Array.isArray(window.RoCarvioListings)
        ? window.RoCarvioListings
        : [];
    window.RoCarvioListings = [
        persistedListing,
        ...currentListings.filter((item) => String(item.id) !== String(persistedListing.id))
    ];
    window.RoCarvioGetListings = () => window.RoCarvioListings || [];
    window.dispatchEvent(new CustomEvent("rocarviofirebasechange", {
        detail: { resource: "listings", changed: true, listings: window.RoCarvioListings }
    }));
    return persistedListing;
};

export const updateListingStatus = async (listingId, changes = {}, { asAdmin = false } = {}) => {
    const id = String(listingId || "");
    if (!id) throw new Error("Anunțul nu are un identificator valid.");
    const user = await requireUser();
    const listingReference = doc(firebaseDb, "listings", id);
    const snapshot = await getDoc(listingReference);
    if (!snapshot.exists()) throw new Error("Anunțul nu mai există în Firestore.");
    const current = normalizeRemoteListing({ ...snapshot.data(), id: snapshot.id });
    const ownerEmail = current.ownerEmail || current.email || user.email || "";
    const ownsByUid = Boolean(current.ownerUid) && current.ownerUid === user.uid;
    const ownsByEmail = String(ownerEmail).trim().toLowerCase() === String(user.email || "").trim().toLowerCase();
    const tokenResult = asAdmin ? await user.getIdTokenResult() : null;
    const isAdmin = tokenResult?.claims?.admin === true;
    if (asAdmin && !isAdmin) throw new Error("Această actualizare necesită drepturi de administrator.");
    if (!isAdmin && !ownsByUid && !ownsByEmail) {
        throw new Error("Anunțul poate fi modificat numai de proprietarul contului.");
    }
    const now = new Date().toISOString();
    if (!ownerEmail) throw new Error("Anunțul nu are proprietarul identificat corect.");
    const nextStatus = changes.status ?? current.status ?? "Activ";
    if (!["Activ", "Rezervat", "Arhivat", "Vândut"].includes(nextStatus)) {
        throw new Error("Statusul anunțului nu este valid.");
    }
    const allowed = {
        ...(isAdmin
            ? (current.ownerUid ? { ownerUid: current.ownerUid } : {})
            : { ownerUid: user.uid }),
        ownerEmail,
        status: nextStatus,
        ownerName: changes.ownerName ?? current.ownerName ?? "",
        archivedAt: changes.archivedAt ?? null,
        soldAt: changes.soldAt ?? null,
        exitReason: changes.exitReason ?? "",
        expiresAt: changes.expiresAt ?? current.expiresAt ?? null,
        renewedAt: changes.renewedAt ?? current.renewedAt ?? null,
        promotedUntil: changes.promotedUntil ?? current.promotedUntil ?? null,
        promotedAt: changes.promotedAt ?? current.promotedAt ?? null,
        promotionDemo: changes.promotionDemo ?? current.promotionDemo ?? false,
        promotionPlan: changes.promotionPlan ?? current.promotionPlan ?? null,
        promotionPlanDays: changes.promotionPlanDays ?? current.promotionPlanDays ?? null,
        promotionGrantedBy: changes.promotionGrantedBy ?? current.promotionGrantedBy ?? null,
        createdAt: changes.createdAt ?? current.createdAt ?? now,
        updatedAt: now,
        firebaseUpdatedAt: now
    };
    const cardReference = doc(firebaseDb, LISTING_CARDS_COLLECTION, id);
    const cardSnapshot = await getDoc(cardReference);
    const batch = writeBatch(firebaseDb);
    batch.update(listingReference, allowed);
    if (cardSnapshot.exists()) {
        batch.update(cardReference, allowed);
    } else {
        const fallbackPhotos = listingPhotoSources(current);
        batch.set(
            cardReference,
            await listingCardPayload({ ...current, ...allowed }, fallbackPhotos),
            { merge: true }
        );
    }
    await batch.commit();

    const updated = normalizeRemoteListing({ ...current, ...allowed, id });
    const currentListings = Array.isArray(window.RoCarvioListings) ? window.RoCarvioListings : readLocalListings();
    cacheRemoteListings([updated, ...currentListings.filter((item) => String(item.id) !== id)]);
    return updated;
};

const getListing = async (listingId) => {
    if (!listingId) return null;
    const snapshot = await getDoc(doc(firebaseDb, "listings", String(listingId)));
    if (!snapshot.exists()) return null;
    return normalizeRemoteListing({ ...snapshot.data(), id: snapshot.id });
};

export const removeListing = async (listingId) => {
    const id = String(listingId || "");
    if (!id) throw new Error("Anunțul nu are un identificator valid.");

    const user = await requireUser();
    const token = await user.getIdToken();
    const response = await fetch(
        `${firestoreDocumentsUrl}/listings/${encodeURIComponent(id)}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
    );
    if (!response.ok && response.status !== 404) {
        throw new Error("Anunțul nu a putut fi șters din Firestore.");
    }
    await deleteDoc(doc(firebaseDb, LISTING_CARDS_COLLECTION, id)).catch((error) => {
        if (String(error?.code || "") !== "not-found") throw error;
    });

    // Îl eliminăm imediat și din toate sursele locale. Marcajul temporar împiedică
    // un snapshot întârziat sau un cache vechi să readucă pe ecran cardul șters.
    markListingDeleted(id);
    remotePublicListings = remotePublicListings.filter((listing) => String(listing.id) !== id);
    remoteOwnedListings = remoteOwnedListings.filter((listing) => String(listing.id) !== id);
    const currentListings = Array.isArray(window.RoCarvioListings)
        ? window.RoCarvioListings
        : readLocalListings();
    cacheRemoteListings(currentListings.filter((listing) => String(listing.id) !== id));
    window.dispatchEvent(new CustomEvent("rocarviolistingremoved", { detail: { listingId: id } }));
    return true;
};

const loadListings = async () => {
    try {
        const user = firebaseAuth.currentUser || await authReady;
        const token = user ? await user.getIdToken() : "";
        const snapshots = [
            (await runListingsQuery("status", "IN", ["Activ", "Rezervat"], token))
                .filter((listing) => isPublicListing(listing))
        ];
        if (user) {
            snapshots.push(await runListingsQuery(
                "ownerUid", "EQUAL", user.uid, token,
                LISTING_CARDS_COLLECTION, OWN_LISTING_LIMIT
            ));
            snapshots.push(await runListingsQuery(
                "ownerUid", "EQUAL", user.uid, token,
                "listings", OWN_LISTING_LIMIT
            ));
            const ownerEmail = String(user.email || "").trim();
            if (ownerEmail) {
                snapshots.push(await runListingsQuery(
                    "ownerEmail", "EQUAL", ownerEmail, token,
                    "listings", OWN_LISTING_LIMIT
                ));
            }
        }
        let remoteById = new Map();
        snapshots.forEach((listings) => listings.forEach((item) => remoteById.set(item.id, item)));

        // Compatibilitate pentru anunțurile create înainte de Etapa 5. Fallback-ul
        // se execută numai cât timp nu există încă documente lightweight.
        if (!remoteById.size) {
            const legacy = await runListingsQuery(
                "status", "IN", ["Activ", "Rezervat"], token,
                "listings", PUBLIC_LISTING_LIMIT
            );
            remoteById = new Map(legacy
                .filter((listing) => isPublicListing(listing))
                .map((item) => [item.id, item]));
        }
        return cacheRemoteListings([...remoteById.values()]);
    } catch (error) {
        console.warn("RoCarvio folosește temporar cache-ul anunțurilor:", error.message);
        return readLocalListings();
    }
};

let unsubscribeListings = [];
let observedAuthUid = null;
const stopListingObservers = () => {
    while (unsubscribeListings.length) {
        try {
            unsubscribeListings.pop()();
        } catch {
            // Un observator Firestore fusese deja închis.
        }
    }
    remotePublicListings = [];
    remoteOwnedListings = [];
};
const observeListings = () => {
    const user = firebaseAuth.currentUser;
    const authUid = user?.uid || null;
    if (unsubscribeListings.length && observedAuthUid === authUid) return unsubscribeListings;
    if (unsubscribeListings.length) stopListingObservers();
    observedAuthUid = authUid;
    let publicReady = false;
    let ownedReady = !user;

    const publishCombined = () => {
        if (!publicReady || !ownedReady) return;
        const combined = new Map();
        [...remotePublicListings, ...remoteOwnedListings].forEach((listing) =>
            combined.set(String(listing.id), listing)
        );
        cacheRemoteListings([...combined.values()]);
    };

    const publicQuery = query(
        collection(firebaseDb, LISTING_CARDS_COLLECTION),
        where("status", "in", ["Activ", "Rezervat"]),
        limit(PUBLIC_LISTING_LIMIT)
    );
    const loadLegacyPublicListings = async () => {
        const legacySnapshot = await getDocs(query(
            collection(firebaseDb, "listings"),
            where("status", "in", ["Activ", "Rezervat"]),
            limit(PUBLIC_LISTING_LIMIT)
        ));
        return legacySnapshot.docs.map((item) =>
            normalizeRemoteListing({ ...item.data(), id: item.id })
        );
    };

    const finishPublicListings = (listings) => {
        remotePublicListings = listings.filter((listing) => isPublicListing(listing));
        publicReady = true;
        publishCombined();
    };

    unsubscribeListings.push(onSnapshot(
        publicQuery,
        async (snapshot) => {
            const cardListings = snapshot.docs.map((item) =>
                normalizeRemoteListing({ ...item.data(), id: item.id })
            );
            // Anunțurile vechi nu au încă documente listingCards. Citim colecția
            // completă numai cât timp feedul lightweight nu conține niciun anunț.
            if (!cardListings.length) {
                try {
                    finishPublicListings(await loadLegacyPublicListings());
                } catch (error) {
                    console.error("RoCarvio Firestore legacy listings:", error);
                    finishPublicListings(readLocalListings());
                }
                return;
            }
            finishPublicListings(cardListings);
        },
        async (error) => {
            // Un deploy static pe Netlify nu publică automat firestore.rules.
            // Dacă regulile live încă nu cunosc listingCards, folosim colecția
            // publică listings în loc să lăsăm Home fără carduri.
            console.warn("RoCarvio listingCards indisponibil; folosim listings:", error);
            try {
                finishPublicListings(await loadLegacyPublicListings());
            } catch (legacyError) {
                console.error("RoCarvio Firestore listings:", legacyError);
                finishPublicListings(readLocalListings());
            }
        }
    ));

    if (user) {
        const ownQuery = query(
            collection(firebaseDb, LISTING_CARDS_COLLECTION),
            where("ownerUid", "==", user.uid),
            limit(OWN_LISTING_LIMIT)
        );
        const loadLegacyOwnedListings = async () => {
            const queries = [
                getDocs(query(
                    collection(firebaseDb, "listings"),
                    where("ownerUid", "==", user.uid),
                    limit(OWN_LISTING_LIMIT)
                ))
            ];
            const ownerEmail = String(user.email || "").trim();
            if (ownerEmail) {
                queries.push(getDocs(query(
                    collection(firebaseDb, "listings"),
                    where("ownerEmail", "==", ownerEmail),
                    limit(OWN_LISTING_LIMIT)
                )));
            }
            const snapshots = await Promise.allSettled(queries);
            const ownedById = new Map();
            snapshots.forEach((result) => {
                if (result.status !== "fulfilled") return;
                result.value.docs.forEach((item) => {
                    ownedById.set(String(item.id), normalizeRemoteListing({ ...item.data(), id: item.id }));
                });
            });
            if (!ownedById.size && snapshots.every((result) => result.status === "rejected")) {
                throw snapshots[0].reason;
            }
            return [...ownedById.values()];
        };

        const mergeOwnedListings = (cards, fullListings) => {
            const merged = new Map();
            cards.forEach((listing) => merged.set(String(listing.id), listing));
            // Documentul complet este sursa canonică pentru statusurile private
            // (Arhivat/Vândut) și înlocuiește cardul lightweight când există.
            fullListings.forEach((listing) => merged.set(String(listing.id), listing));
            return [...merged.values()];
        };
        unsubscribeListings.push(onSnapshot(
            ownQuery,
            async (snapshot) => {
                const cards = snapshot.docs.map((item) =>
                    normalizeRemoteListing({ ...item.data(), id: item.id })
                );
                let fullListings = [];
                try {
                    fullListings = await loadLegacyOwnedListings();
                } catch (error) {
                    console.warn("RoCarvio full own listings:", error);
                }
                remoteOwnedListings = mergeOwnedListings(cards, fullListings);
                ownedReady = true;
                publishCombined();
            },
            async (error) => {
                console.warn("RoCarvio listingCards proprii indisponibile; folosim listings:", error);
                try { remoteOwnedListings = await loadLegacyOwnedListings(); }
                catch (legacyError) {
                    console.error("RoCarvio Firestore own listings:", legacyError);
                    remoteOwnedListings = readLocalListings().filter((listing) =>
                        String(listing.ownerEmail || "").toLowerCase() === String(user.email || "").toLowerCase()
                    );
                }
                ownedReady = true;
                publishCombined();
            }
        ));
    }
    return unsubscribeListings;
};

const api = {
    getListing,
    loadListings,
    observeListings,
    removeListing,
    saveListing,
    updateListingStatus
};
window.RoCarvioFirebase = api;
window.dispatchEvent(new CustomEvent("rocarviofirebasebridge", { detail: api }));

// Firestore este sursa de adevăr. Nu republicăm automat documente lipsă din
// cache-ul local, deoarece un anunț șters ar putea fi recreat dintr-un cache vechi.
const listingFeedPages = new Set(["index.html", "masini.html", "cont.html", "profil-vanzator.html"]);
const currentPage = window.location.pathname.split("/").pop() || "index.html";
try {
    if (listingFeedPages.has(currentPage)) {
        observeListings();
        onAuthStateChanged(firebaseAuth, () => {
            try {
                observeListings();
            } catch (error) {
                console.warn("RoCarvio Firebase authentication refresh:", error.message);
            }
        });
    } else signalListingsReady(readLocalListings(), false);
} catch (error) {
    console.warn("RoCarvio Firebase initialization:", error.message);
    signalListingsReady(readLocalListings(), false);
}
