(() => {
    const openListingFromImage = (event) => {
        const image = event.target.closest(".card > img");
        if (!image) return;

        const card = image.closest(".card");
        const listingId = card?.dataset?.id;
        if (!listingId) return;

        window.location.href = `anunt.html?id=${encodeURIComponent(listingId)}`;
    };

    document.addEventListener("click", openListingFromImage);
})();
