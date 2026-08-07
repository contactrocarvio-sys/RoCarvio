import { trackAnalyticsEvent } from "../firebase/analytics.js?v=20260729-1";
import { DEALER_PLAN_NAMES as dealerPlanNames } from "../services/dealer-plans.js";
import { isPublicListing } from "../services/listing-lifecycle.js";

(() => {
    const params = new URLSearchParams(window.location.search);
    const sellerParam = params.get("seller") || "";
    const sourceListingId = params.get("listing") || "";
    let localListings = [];
    let profiles = [];
    let publicProfiles = [];
    let photoRecords = {};
    let session = null;
    try {
        localListings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
        profiles = JSON.parse(localStorage.getItem("rocarvioLocalProfiles") || "[]");
        publicProfiles = JSON.parse(localStorage.getItem("rocarvioPublicProfiles") || "[]");
        photoRecords = JSON.parse(localStorage.getItem("rocarvioProfilePhotos") || "{}");
        session = JSON.parse(localStorage.getItem("rocarvioLocalSession") || "null");
    } catch {
        localListings = [];
        profiles = [];
        publicProfiles = [];
        photoRecords = {};
        session = null;
    }
    const allListings = [...localListings, ...(window.rocarvioDemoListings || [])];
    const sourceListing = allListings.find((listing) => listing.id === sourceListingId);
    const sellerUid = sourceListing?.ownerUid
        || (!sellerParam.includes("@") ? sellerParam : "")
        || (session?.email === sellerParam ? session?.uid : "");
    const sellerEmail = sourceListing?.ownerEmail
        || sourceListing?.email
        || (sellerParam.includes("@") ? sellerParam : "")
        || (session?.uid === sellerUid ? session.email : "");
    const sellerListings = allListings.filter((listing) =>
        listing.ownerUid === sellerUid && isPublicListing(listing));
    const sellerProfile = publicProfiles.find((item) => item.uid === sellerUid)
        || (session?.uid === sellerUid ? profiles.find((item) => item.uid === sellerUid) : null);
    const isOwnProfile = Boolean(session?.uid && session.uid === sellerUid);
    if (!isOwnProfile && sellerEmail) {
        trackAnalyticsEvent({
            type: "profile_view",
            ownerEmail: sellerEmail,
            profileEmail: sellerEmail
        });
    }
    const sellerName = sellerProfile
        ? sellerProfile.companyName
            || sellerProfile.displayName
            || `${sellerProfile.firstName || ""} ${sellerProfile.lastName || ""}`.trim()
        : sourceListing?.ownerName || "Vânzător RoCarvio";
    const initials = sellerName.split(/\s+/).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
    const avatar = document.getElementById("publicSellerAvatar");
    avatar.textContent = initials;
    avatar.dataset.dealerLogoFor = sellerUid;
    document.getElementById("publicSellerCover").dataset.dealerCoverFor = sellerUid;
    if (sellerProfile) {
        const photo = sellerProfile.profilePhoto?.data || photoRecords[sellerUid]?.data;
        if (photo) {
            avatar.textContent = "";
            avatar.style.backgroundImage = `url("${photo}")`;
        }
    }
    document.getElementById("publicSellerName").textContent = sellerName;
    document.getElementById("publicSellerName").dataset.dealerUid = sellerUid;
    const joinedDate = new Date(sellerProfile?.createdAt || "");
    const joined = Number.isNaN(joinedDate.getTime())
        ? "2026"
        : joinedDate.toLocaleDateString("ro-RO", { month: "long", year: "numeric" });
    document.getElementById("publicSellerMeta").textContent =
        `${sellerProfile?.accountType === "dealer" ? "Dealer auto" : "Persoană fizică"} · Membru din ${joined} · ${sellerListings.length} ${sellerListings.length === 1 ? "anunț activ" : "anunțuri active"}`;

    const dealerPlan = ["Start", "Pro", "Business"].includes(sellerProfile?.dealerPlan)
        ? sellerProfile.dealerPlan
        : "Start";
    const trustLine = document.getElementById("dealerTrustLine");
    const verifiedBadge = document.getElementById("dealerVerifiedBadge");
    const packageBadge = document.getElementById("dealerPackageBadge");
    packageBadge.className = "dealer-package-inline";
    packageBadge.dataset.dealerPackageFor = sellerUid;
    document.getElementById("publicSellerMeta").insertAdjacentElement("afterend", packageBadge);
    if (sellerProfile?.accountType === "dealer") {
        trustLine.hidden = true;
        verifiedBadge.hidden = true;
        packageBadge.textContent = `Plan · ${dealerPlanNames[dealerPlan]}`;
    }

    const companyDetails = document.getElementById("publicCompanyDetails");
    const companyValues = {
        description: String(sellerProfile?.companyDescription || "").trim(),
        phone: String(sellerProfile?.companyPhone || "").trim(),
        website: String(sellerProfile?.companyWebsite || "").trim(),
        address: String(sellerProfile?.companyAddress || "").trim(),
        cui: String(sellerProfile?.companyCui || "").trim()
    };
    const hasCompanyDetails = sellerProfile?.accountType === "dealer"
        && Object.values(companyValues).some(Boolean);
    companyDetails.hidden = !hasCompanyDetails;
    if (hasCompanyDetails) {
        const description = document.getElementById("publicCompanyDescription");
        description.hidden = !companyValues.description;
        description.textContent = companyValues.description;

        const phoneBox = document.getElementById("publicCompanyPhoneBox");
        const phoneLink = document.getElementById("publicCompanyPhone");
        phoneBox.hidden = !companyValues.phone;
        phoneLink.textContent = companyValues.phone;
        phoneLink.href = companyValues.phone ? `tel:${companyValues.phone.replace(/\s/g, "")}` : "";

        const websiteBox = document.getElementById("publicCompanyWebsiteBox");
        const websiteLink = document.getElementById("publicCompanyWebsite");
        websiteBox.hidden = !companyValues.website;
        if (companyValues.website) {
            const websiteHref = /^https?:\/\//i.test(companyValues.website)
                ? companyValues.website
                : `https://${companyValues.website}`;
            websiteLink.href = websiteHref;
            websiteLink.textContent = companyValues.website.replace(/^https?:\/\//i, "").replace(/\/$/, "");
        }

        const addressBox = document.getElementById("publicCompanyAddressBox");
        addressBox.hidden = !companyValues.address;
        document.getElementById("publicCompanyAddress").textContent = companyValues.address;

        const cuiBox = document.getElementById("publicCompanyCuiBox");
        cuiBox.hidden = !companyValues.cui;
        document.getElementById("publicCompanyCui").textContent = companyValues.cui;
    }
    if (isOwnProfile) {
        document.body.classList.add("seller-owner-preview-mode");
        document.getElementById("sellerOwnerPreview").hidden = false;
        document.getElementById("sellerBreadcrumbHome").href = "cont.html";
        document.getElementById("sellerBreadcrumbHome").textContent = "Contul meu";
        document.getElementById("sellerBreadcrumbMiddle").hidden = true;
        document.getElementById("sellerBreadcrumbMiddle").previousElementSibling.hidden = true;
        document.getElementById("sellerBreadcrumbCurrent").textContent = "Previzualizare profil public";
        document.getElementById("publicSellerLabel").textContent = "PROFIL PUBLIC DEALER";
        document.getElementById("publicSellerListingsTitle").textContent = "Anunțurile companiei";
        document.getElementById("publicSellerReviewsTitle").textContent = "Recenziile primite";
        document.getElementById("publicSellerListingsEmpty").textContent =
            "Nu ai momentan anunțuri active în profilul public.";
    }

    const listingsGrid = document.getElementById("publicSellerListings");
    const listingsEmpty = document.getElementById("publicSellerListingsEmpty");
    sellerListings.forEach((listing) => {
        const card = document.createElement("a");
        card.href = `anunt.html?id=${encodeURIComponent(listing.id)}`;
        const image = document.createElement("img");
        image.src = listing.photos?.[0] || "assets/img/Hero nou.webp";
        image.alt = listing.title;
        const content = document.createElement("div");
        const title = document.createElement("h3");
        title.textContent = listing.title;
        const details = document.createElement("p");
        details.textContent = `${listing.year} · ${Number(listing.mileage).toLocaleString("ro-RO")} km`;
        const price = document.createElement("strong");
        price.textContent = `${Number(listing.price).toLocaleString("ro-RO")} ${listing.currency === "RON" ? "lei" : "€"}`;
        const meta = document.createElement("div");
        meta.className = "recently-viewed-meta";
        [`${listing.power} CP`, listing.transmission, [listing.city, listing.county].filter(Boolean).join(", ")]
            .filter(Boolean)
            .forEach((value) => {
                const tag = document.createElement("span");
                tag.textContent = value;
                meta.appendChild(tag);
            });
        content.append(title, details, price, meta);
        card.append(image, content);
        listingsGrid.appendChild(card);
    });
    listingsEmpty.hidden = sellerListings.length !== 0;

    const reviewsContainer = document.getElementById("publicSellerReviews");
    const reviewForm = document.getElementById("publicSellerReviewForm");
    const reviewFeedback = document.getElementById("publicSellerReviewFeedback");
    const readAllReviews = () => {
        try {
            const stored = JSON.parse(localStorage.getItem("rocarvioSellerReviews") || "[]");
            return Array.isArray(stored) ? stored : [];
        } catch {
            return [];
        }
    };
    const renderReviews = () => {
        const reviews = readAllReviews().filter((review) => review.sellerUid === sellerUid);
        reviewsContainer.replaceChildren();
        if (!reviews.length) {
            const empty = document.createElement("p");
            empty.className = "seller-reviews-empty";
            empty.textContent = "Acest vânzător nu are încă recenzii.";
            reviewsContainer.appendChild(empty);
            document.getElementById("publicSellerRating").textContent = "—";
            document.getElementById("publicSellerReviewCount").textContent = "Fără recenzii";
            return;
        }
        reviews.slice().reverse().forEach((review) => {
            const card = document.createElement("article");
            const heading = document.createElement("div");
            const author = document.createElement("strong");
            author.textContent = review.reviewerName;
            const stars = document.createElement("span");
            stars.textContent = `${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}`;
            heading.append(author, stars);
            if (review.verifiedTransaction) {
                const badge = document.createElement("b");
                badge.className = "verified-review-badge";
                badge.textContent = "Tranzacție confirmată";
                card.appendChild(badge);
            }
            const comment = document.createElement("p");
            comment.textContent = review.comment;
            const date = document.createElement("small");
            date.textContent = new Date(review.createdAt).toLocaleDateString("ro-RO");
            card.append(heading, comment, date);
            reviewsContainer.appendChild(card);
        });
        const average = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
        document.getElementById("publicSellerRating").textContent = `${average.toFixed(1)} ★`;
        document.getElementById("publicSellerReviewCount").textContent =
            `${reviews.length} ${reviews.length === 1 ? "recenzie" : "recenzii"}`;
    };

    const viewerProfile = profiles.find((item) => item.email === session?.email);
    let transactionConfirmed = false;
    try {
        const transactions = JSON.parse(localStorage.getItem("rocarvioCompletedTransactions") || "[]");
        transactionConfirmed = transactions.some((transaction) =>
            transaction.listingId === sourceListingId &&
            transaction.sellerEmail === sellerEmail &&
            transaction.buyerEmail === viewerProfile?.email &&
            transaction.verified === true);
    } catch {
        transactionConfirmed = false;
    }
    if (!viewerProfile) {
        reviewForm.querySelector("button").disabled = true;
        reviewFeedback.hidden = false;
        reviewFeedback.innerHTML = 'Conectează-te pentru a verifica dreptul la recenzie. <a href="login.html">Intră în cont</a>.';
    } else if (isOwnProfile) {
        reviewForm.hidden = true;
    } else if (!transactionConfirmed) {
        reviewForm.querySelector("button").disabled = true;
        reviewFeedback.hidden = false;
        reviewFeedback.textContent = "Recenzia se activează după ce vânzătorul te selectează drept cumpărător.";
    }
    reviewForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!viewerProfile || !transactionConfirmed) return;
        const allReviews = readAllReviews();
        const existingIndex = allReviews.findIndex((review) =>
            review.sellerUid === sellerUid &&
            review.reviewerUid === session?.uid &&
            review.listingId === sourceListingId);
        const review = {
            sellerUid,
            sellerEmail,
            reviewerUid: session?.uid || "",
            reviewerEmail: viewerProfile.email,
            reviewerName: `${viewerProfile.firstName} ${viewerProfile.lastName}`.trim(),
            listingId: sourceListingId,
            verifiedTransaction: true,
            rating: Number(document.getElementById("publicSellerReviewRating").value),
            comment: document.getElementById("publicSellerReviewComment").value.trim(),
            createdAt: new Date().toISOString(),
        };
        if (existingIndex === -1) allReviews.push(review);
        else allReviews[existingIndex] = review;
        localStorage.setItem("rocarvioSellerReviews", JSON.stringify(allReviews));
        window.RoCarvioEmail.notify({
            subject: "[RoCarvio] Recenzie nouă pentru un vânzător",
            category: "Recenzie vânzător",
            message: review.comment || "Recenzie fără comentariu.",
            userEmail: review.reviewerEmail,
            details: {
                Evaluare: `${review.rating}/5`,
                Vânzător: review.sellerEmail,
                "ID anunț": review.listingId
            }
        }).catch((error) => console.error("RoCarvio review email:", error));
        reviewForm.reset();
        reviewFeedback.hidden = false;
        reviewFeedback.className = "seller-review-feedback success";
        reviewFeedback.textContent = existingIndex === -1 ? "Recenzia verificată a fost publicată." : "Recenzia a fost actualizată.";
        renderReviews();
    });
    renderReviews();
    import("../services/dealer-verification.js?v=20260801-3");
})();
