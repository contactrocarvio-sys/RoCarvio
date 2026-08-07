export const LISTING_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

const LISTING_TIMESTAMP_FIELDS = [
    "createdAt",
    "updatedAt",
    "firebaseUpdatedAt",
    "expiresAt",
    "promotedUntil",
    "promotedAt",
    "archivedAt",
    "soldAt",
    "renewedAt"
];

export const listingTimestampMillis = (value) => {
    if (value === null || value === undefined || value === "") return null;
    if (value?.toDate instanceof Function) {
        const milliseconds = value.toDate().getTime();
        return Number.isFinite(milliseconds) ? milliseconds : null;
    }
    if (value && typeof value === "object" && "seconds" in value) {
        const seconds = Number(value.seconds);
        const nanoseconds = Number(value.nanoseconds || 0);
        const milliseconds = seconds * 1000 + Math.floor(nanoseconds / 1000000);
        return Number.isFinite(milliseconds) ? milliseconds : null;
    }
    if (value instanceof Date) {
        const milliseconds = value.getTime();
        return Number.isFinite(milliseconds) ? milliseconds : null;
    }
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    const milliseconds = new Date(value).getTime();
    return Number.isFinite(milliseconds) ? milliseconds : null;
};

export const listingTimestampToIso = (value) => {
    const milliseconds = listingTimestampMillis(value);
    return milliseconds === null ? value : new Date(milliseconds).toISOString();
};

export const normalizeListingTimestamps = (listing = {}) => {
    const normalized = { ...listing };
    LISTING_TIMESTAMP_FIELDS.forEach((field) => {
        if (normalized[field] !== null && normalized[field] !== undefined && normalized[field] !== "") {
            normalized[field] = listingTimestampToIso(normalized[field]);
        }
    });
    return normalized;
};

export const normalizedListingStatus = (listing = {}) => String(listing.status || "")
    .trim()
    .toLocaleLowerCase("ro-RO")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export const listingExpiry = (listing = {}) => {
    const explicitExpiry = listingTimestampMillis(listing.expiresAt);
    if (explicitExpiry !== null) return explicitExpiry;
    const publishedAt = listingTimestampMillis(listing.createdAt);
    return publishedAt === null ? 0 : publishedAt + LISTING_LIFETIME_MS;
};

export const listingState = (listing = {}, now = Date.now()) => {
    const status = normalizedListingStatus(listing);
    if (listing.soldAt || ["vandut", "sold"].includes(status)) return "Vândut";
    if (["arhivat", "archived"].includes(status)) return "Arhivat";
    if (["sters", "deleted"].includes(status)) return "Șters";
    if (listingExpiry(listing) <= now) return "Arhivat";
    if (["rezervat", "reserved"].includes(status)) return "Rezervat";
    return "Activ";
};

export const isListingDueForArchive = (listing = {}, now = Date.now()) =>
    listing.demo !== true
    && ["", "activ", "rezervat", "reserved"].includes(normalizedListingStatus(listing))
    && listingExpiry(listing) <= now;

export const nextListingExpiry = (listings, now = Date.now()) => {
    if (!Array.isArray(listings)) return null;
    const upcoming = listings
        .filter((listing) => listing.demo !== true
            && ["", "activ", "rezervat", "reserved"].includes(normalizedListingStatus(listing)))
        .map((listing) => listingExpiry(listing))
        .filter((expiry) => expiry > now);
    return upcoming.length ? Math.min(...upcoming) : null;
};

export const isPublicListing = (listing = {}, now = Date.now()) => {
    if (listing.demo === true) {
        return ["", "activ", "rezervat", "reserved"].includes(normalizedListingStatus(listing));
    }
    const state = listingState(listing, now);
    return ["Activ", "Rezervat"].includes(state) && listingExpiry(listing) > now;
};
