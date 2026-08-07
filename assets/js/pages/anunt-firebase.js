import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseDb } from "../firebase/config.js";
import { listingPhotoSources } from "../services/listing-media.js";
import { normalizeListingTimestamps } from "../services/listing-lifecycle.js";

const LISTINGS_KEY = "rocarvioLocalListings";
const listingId = new URLSearchParams(window.location.search).get("id");

const readCachedListings = () => {
    try {
        const value = JSON.parse(localStorage.getItem(LISTINGS_KEY) || "[]");
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
};

const normalizeListing = (data, id) => {
    const listing = normalizeListingTimestamps({ ...data, id: String(id) });
    listing.photos = listingPhotoSources(listing);
    listing.mainPhoto = listing.photos[0] || "";
    return listing;
};

const cacheListing = (listing) => {
    window.RoCarvioCurrentListing = listing;
    const listings = readCachedListings();
    const firstPhoto = listingPhotoSources(listing)[0] || "";
    const cacheListingValue = {
        ...listing,
        // În cache păstrăm doar fotografia principală; galeria completă rămâne în
        // window.RoCarvioCurrentListing, citită direct din Firestore.
        photos: firstPhoto ? [firstPhoto] : [],
    };
    const index = listings.findIndex((item) => String(item.id) === String(listing.id));
    if (index >= 0) listings[index] = { ...listings[index], ...cacheListingValue };
    else listings.push(cacheListingValue);
    try {
        localStorage.setItem(LISTINGS_KEY, JSON.stringify(listings));
    } catch (error) {
        console.warn("RoCarvio: anunțul este afișat direct din Firebase; cache-ul local este plin.", error);
    }
};

const cachePublicProfile = (profile) => {
    let profiles = [];
    try {
        profiles = JSON.parse(localStorage.getItem("rocarvioPublicProfiles") || "[]");
    } catch {
        profiles = [];
    }
    const next = profiles.filter((item) => item.uid !== profile.uid);
    next.push(profile);
    localStorage.setItem("rocarvioPublicProfiles", JSON.stringify(next));
};

try {
    if (listingId) {
        const [detailsSnapshot, contactsSnapshot] = await Promise.all([
            getDoc(doc(firebaseDb, "listingDetails", String(listingId))),
            getDoc(doc(firebaseDb, "listingContacts", String(listingId)))
        ]);
        if (detailsSnapshot.exists()) {
            const remoteListing = normalizeListing({
                ...detailsSnapshot.data(),
                ...(contactsSnapshot.exists() ? contactsSnapshot.data() : {})
            }, detailsSnapshot.id);
            if (!remoteListing.photos.length) {
                const cachedListing = readCachedListings()
                    .find((item) => String(item.id) === String(detailsSnapshot.id));
                remoteListing.photos = listingPhotoSources(cachedListing || {});
            }
            cacheListing(remoteListing);
            if (remoteListing.ownerUid) {
                const profileSnapshot = await getDoc(
                    doc(firebaseDb, "publicProfiles", remoteListing.ownerUid)
                );
                if (profileSnapshot.exists()) {
                    cachePublicProfile({
                        ...profileSnapshot.data(),
                        uid: profileSnapshot.id,
                        localDemo: false
                    });
                }
            }
        }
    }
} catch (error) {
    console.error("RoCarvio Firestore listing detail:", error);
}

try {
    await import("./anunt-local.js?v=20260803-engine-emissions-3");
} finally {
    document.documentElement.classList.remove("rocarvio-detail-loading");
}
