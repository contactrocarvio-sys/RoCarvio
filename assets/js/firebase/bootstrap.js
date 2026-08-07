import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import {
    collection,
    doc,
    getDoc,
    getDocs,
    limit,
    query,
    where
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseAuth, firebaseDb } from "./config.js";
import { isPublicListing, normalizeListingTimestamps } from "../services/listing-lifecycle.js";

const loader = document.querySelector('script[data-load-script]');
const pageScript = loader?.dataset.loadScript;
const requiresAuth = loader?.hasAttribute("data-require-auth") || false;
const normalizeEmail = (value) => String(value || "").trim().toLowerCase();
const stripHeavyFields = (value) => {
    if (Array.isArray(value)) return value.map(stripHeavyFields);
    if (!value || typeof value !== "object") return value;
    const copy = { ...value };
    ["images", "photos", "gallery", "imageData", "photoData"].forEach((field) => {
        const data = copy[field];
        if (Array.isArray(data)) {
            copy[field] = data.filter((item) => typeof item === "string" && !item.startsWith("data:")).slice(0, 3);
        } else if (typeof data === "string" && data.startsWith("data:")) {
            delete copy[field];
        }
    });
    if (typeof copy.image === "string" && copy.image.startsWith("data:")) delete copy.image;
    return copy;
};

const writeCache = (key, value) => {
    const attempts = [
        () => value,
        () => stripHeavyFields(value),
        () => (Array.isArray(value) ? stripHeavyFields(value).slice(0, 60) : stripHeavyFields(value)),
        () => (Array.isArray(value) ? stripHeavyFields(value).slice(0, 20) : stripHeavyFields(value))
    ];
    for (const build of attempts) {
        try {
            localStorage.setItem(key, JSON.stringify(build()));
            return true;
        } catch (error) {
            if (!/quota/i.test(String(error?.name || error?.message))) return false;
        }
    }
    return false;
};

const readCache = (key, fallback) => {
    try {
        const value = JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
        return value ?? fallback;
    } catch {
        return fallback;
    }
};
const hasAuthenticatedCache = (user) => {
    if (!user) return false;
    const email = normalizeEmail(user.email);
    const session = readCache("rocarvioLocalSession", null);
    const directProfile = readCache("rocarvioLocalProfile", null);
    const cachedProfile = normalizeEmail(directProfile?.email) === email
        ? directProfile
        : readCache("rocarvioLocalProfiles", [])
            .find((item) => normalizeEmail(item?.email) === email);
    const sessionMatches = session?.uid
        ? session.uid === user.uid
        : normalizeEmail(session?.email) === email;
    const profileMatches = Boolean(cachedProfile)
        && (!cachedProfile.uid || cachedProfile.uid === user.uid);
    return sessionMatches && profileMatches;
};

const waitForAuth = () => new Promise((resolve) => {
    const stop = onAuthStateChanged(firebaseAuth, (user) => {
        stop();
        resolve(user);
    });
});

const getQuerySnapshot = async (reference) => {
    if (reference?.type === "document") return getDoc(reference);
    return getDocs(reference);
};

const loadListings = async (user) => {
    const queries = [query(
        collection(firebaseDb, "listingCards"),
        where("status", "in", ["Activ", "Rezervat"]),
        limit(60)
    )];
    if (user) {
        queries.push(query(
            collection(firebaseDb, "listingCards"),
            where("ownerUid", "==", user.uid),
            limit(100)
        ));
        queries.push(query(
            collection(firebaseDb, "listings"),
            where("ownerUid", "==", user.uid),
            limit(100)
        ));
        if (user.email) {
            queries.push(query(
                collection(firebaseDb, "listings"),
                where("ownerEmail", "==", user.email),
                limit(100)
            ));
        }
    }
    const snapshots = await Promise.all(queries.map((reference) => getQuerySnapshot(reference)));
    const listings = new Map();
    snapshots[0].docs
        .map((item) => normalizeListingTimestamps({ ...item.data(), id: item.id }))
        .filter((listing) => isPublicListing(listing))
        .forEach((listing) => listings.set(listing.id, listing));
    snapshots.slice(1).forEach((snapshot) => snapshot.docs.forEach((item) =>
        listings.set(item.id, normalizeListingTimestamps({ ...item.data(), id: item.id }))
    ));
    writeCache("rocarvioLocalListings", [...listings.values()]);
};

const loadUser = async (user) => {
    if (!user) return;
    const email = normalizeEmail(user.email);
    const [profileSnapshot, stateSnapshot] = await Promise.all([
        getQuerySnapshot(doc(firebaseDb, "users", user.uid)),
        getQuerySnapshot(doc(firebaseDb, "userData", user.uid))
    ]);
    const state = stateSnapshot.exists() ? stateSnapshot.data() : null;
    const profile = {
        ...(profileSnapshot.exists() ? profileSnapshot.data() : {}),
        uid: user.uid,
        email: user.email,
        firstName: profileSnapshot.data()?.firstName || email.split("@")[0],
        lastName: profileSnapshot.data()?.lastName || "",
        accountType: profileSnapshot.data()?.accountType || "normal",
        localDemo: false
    };
    writeCache("rocarvioLocalProfiles", [profile]);
    writeCache("rocarvioLocalProfile", profile);
    writeCache("rocarvioLocalSession", {
        uid: user.uid,
        email: user.email,
        startedAt: new Date().toISOString(),
        localDemo: false
    });

    if (profile.profilePhoto) {
        writeCache("rocarvioProfilePhotos", { [email]: profile.profilePhoto });
    }

    if (state) {
        const scopedFields = {
            rocarvioFavoriteCarsByUser: ["favorites", []],
            rocarvioSavedSearches: ["savedSearches", []],
            rocarvioPriceAlerts: ["priceAlerts", []],
            rocarvioRecentlyViewedByUser: ["recentlyViewed", []],
            rocarvioAccountPreferences: ["accountPreferences", {}],
            rocarvioNotificationReads: ["notificationRead", null],
            rocarvioNotificationDismissals: ["notificationDismissals", []],
            rocarvioDeletedMessagesByUser: ["deletedMessages", []],
            rocarvioBlockedUsers: ["blockedUsers", []]
        };
        Object.entries(scopedFields).forEach(([key, [field, fallback]]) => {
            writeCache(key, { [email]: state[field] ?? fallback });
        });
        const directFields = {
            rocarvioListingFeedback: ["listingFeedback", []],
            rocarvioConversationReports: ["conversationReports", []],
            rocarvioConversationReads: ["conversationReads", {}],
            rocarvioCompareCars: ["compareCars", []]
        };
        Object.entries(directFields).forEach(([key, [field, fallback]]) => {
            writeCache(key, state[field] ?? fallback);
        });
        if (state.profilePhoto) {
            writeCache("rocarvioProfilePhotos", { [email]: state.profilePhoto });
        }
    }

    const currentPage = window.location.pathname.split("/").pop() || "index.html";
    const needsAuxiliaryData = new Set(["cont.html", "mesaje.html"]).has(currentPage);
    if (!needsAuxiliaryData) return;
    Promise.all([
        getQuerySnapshot(query(collection(firebaseDb, "messages"), where("participants", "array-contains", email), limit(40))),
        getQuerySnapshot(query(collection(firebaseDb, "reviews"), where("sellerEmail", "==", email), limit(40))),
        getQuerySnapshot(query(collection(firebaseDb, "reviews"), where("reviewerEmail", "==", email), limit(40))),
        getQuerySnapshot(query(collection(firebaseDb, "transactions"), where("participants", "array-contains", email), limit(40)))
    ]).then(([messages, receivedReviews, writtenReviews, transactions]) => {
        writeCache("rocarvioMessages", messages.docs.map((item) => ({ ...item.data(), id: item.id })));
        const reviews = new Map();
        [...receivedReviews.docs, ...writtenReviews.docs].forEach((item) =>
            reviews.set(item.id, { ...item.data(), id: item.id })
        );
        writeCache("rocarvioSellerReviews", [...reviews.values()]);
        writeCache(
            "rocarvioCompletedTransactions",
            transactions.docs.map((item) => ({ ...item.data(), id: item.id }))
        );
    }).catch((error) => console.error("RoCarvio auxiliary data:", error));
};

const loadRequestedListing = async () => {
    const params = new URLSearchParams(window.location.search);
    const listingId = params.get("edit") || params.get("listing") || params.get("id");
    if (!listingId) return;
    const snapshot = await getDoc(doc(firebaseDb, "listings", String(listingId)));
    if (!snapshot.exists()) return;
    const fullListing = normalizeListingTimestamps({ ...snapshot.data(), id: snapshot.id });
    const cached = readCache("rocarvioLocalListings", []);
    writeCache("rocarvioLocalListings", [
        fullListing,
        ...cached.filter((item) => String(item.id) !== String(snapshot.id))
    ]);
};

const loadPublicSeller = async () => {
    const params = new URLSearchParams(window.location.search);
    const sellerParam = String(params.get("seller") || "").trim();
    const listingId = params.get("listing") || params.get("id");
    const listing = listingId
        ? readCache("rocarvioLocalListings", [])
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
    if (!sellerUid && !sellerEmail) return;

    const [profileSnapshot, reviews] = await Promise.all([
        sellerUid
            ? getQuerySnapshot(doc(firebaseDb, "publicProfiles", sellerUid))
            : Promise.resolve(null),
        sellerEmail
            ? getQuerySnapshot(query(collection(firebaseDb, "reviews"), where("sellerEmail", "==", sellerEmail), limit(60)))
            : Promise.resolve(null)
    ]);
    if (profileSnapshot?.exists()) {
        const remoteProfile = {
            ...profileSnapshot.data(),
            uid: profileSnapshot.id,
            localDemo: false
        };
        const cachedProfiles = readCache("rocarvioPublicProfiles", [])
            .filter((item) => item.uid !== sellerUid);
        cachedProfiles.push(remoteProfile);
        writeCache("rocarvioPublicProfiles", cachedProfiles);
    }
    if (reviews) {
        writeCache(
            "rocarvioSellerReviews",
            reviews.docs.map((item) => ({ ...item.data(), id: item.id }))
        );
    }
};

const startPage = async () => {
    if (pageScript) await import(`../pages/${pageScript}`);
    document.body.classList.remove("auth-pending");
    window.dispatchEvent(new CustomEvent("rocarviofirebasebootstrapready"));
};

const refreshInBackground = async (tasks) => {
    try {
        await Promise.all(tasks);
        window.dispatchEvent(new CustomEvent("rocarviofirebasebootstrapupdated"));
    } catch (error) {
        console.error("RoCarvio Firebase background sync:", error);
    }
};

try {
    const user = await waitForAuth();
    if (requiresAuth && !user) {
        const next =
            `${window.location.pathname.split("/").pop() || "index.html"}`
            + `${window.location.search}${window.location.hash}`;
        window.location.replace(`login.html?next=${encodeURIComponent(next)}`);
    } else {
        const cacheReady = hasAuthenticatedCache(user);
        if (user && !cacheReady) {
            // Prima autentificare pe dispozitiv are nevoie doar de profil înainte de afișare.
            await loadUser(user);
        }

        const currentPage = window.location.pathname.split("/").pop() || "index.html";
        const isPublicSellerPage = String(pageScript || "").startsWith("profil-vanzator.js");
        const needsListingFeed = new Set(["cont.html", "profil-vanzator.html"]).has(currentPage);
        if (isPublicSellerPage) {
            // Previzualizarea dealerului trebuie să aibă profilul companiei și anunțurile
            // înainte să fie desenată, altfel câmpurile publice apar abia după refresh.
            await Promise.all([
                loadListings(user),
                loadPublicSeller().catch(() => {
                    // Pagina rămâne accesibilă și dacă profilul public nu răspunde temporar.
                })
            ]);
        }

        if (currentPage === "adauga.html" && new URLSearchParams(window.location.search).has("edit")) {
            await loadRequestedListing();
        }
        await startPage();

        // Conținutul secundar nu mai ține contul blocat la fiecare navigare.
        void refreshInBackground([
            needsListingFeed && !isPublicSellerPage ? loadListings(user) : Promise.resolve(),
            cacheReady ? loadUser(user) : Promise.resolve(),
            isPublicSellerPage ? Promise.resolve() : loadPublicSeller().catch(() => {
                // Pagina rămâne accesibilă dacă profilul public nu este disponibil temporar.
            })
        ]);
    }
} catch (error) {
    console.error("RoCarvio Firebase bootstrap:", error);
    document.body.classList.remove("auth-pending");
    const fallback = document.getElementById("localListingError")
        || document.getElementById("publishFeedback")
        || document.getElementById("accountActionFeedback");
    if (fallback) {
        fallback.hidden = false;
        fallback.textContent = "Datele nu au putut fi încărcate din Firebase. Reîncarcă pagina.";
    }
}
