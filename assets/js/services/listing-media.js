export const LISTING_FALLBACK_PHOTO = "assets/img/Hero nou.webp";

const LEGACY_FALLBACK_SUFFIX = "/Imagini/Hero%20nou.webp";

const normalizePhotoSource = (source) =>
    typeof source === "string" ? source.trim() : "";

export const isRealListingPhoto = (source) => {
    const value = normalizePhotoSource(source);
    return Boolean(value)
        && value !== LISTING_FALLBACK_PHOTO
        && !value.endsWith(LEGACY_FALLBACK_SUFFIX);
};

export const listingPhotoSources = (listing = {}) => {
    const values = [
        listing.mainPhoto,
        listing.primaryPhoto,
        listing.coverPhoto,
        listing.mainImage,
    ];

    [listing.photos, listing.images, listing.imageUrls, listing.photoUrls]
        .forEach((collectionValue) => {
            if (Array.isArray(collectionValue)) values.push(...collectionValue);
        });

    values.push(listing.photo, listing.image, listing.imageUrl);

    const unique = [...new Set(values.map(normalizePhotoSource).filter(Boolean))];
    const realPhotos = unique.filter(isRealListingPhoto);
    return realPhotos.length ? realPhotos : unique;
};

export const firstListingPhoto = (
    listing,
    fallback = LISTING_FALLBACK_PHOTO,
) => listingPhotoSources(listing)[0] || fallback;

export const firstRealListingPhoto = (listing, fallback = "") => {
    const photos = listingPhotoSources(listing);
    return photos.find(isRealListingPhoto) || photos[0] || fallback;
};
