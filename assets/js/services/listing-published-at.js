(() => {
    const formatPublishedAt = (value) => {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "";
        const dateText = new Intl.DateTimeFormat("ro-RO", {
            day: "numeric",
            month: "long",
            year: "numeric",
        }).format(date);
        const timeText = new Intl.DateTimeFormat("ro-RO", {
            hour: "2-digit",
            minute: "2-digit",
        }).format(date);
        return `Adăugat la ${dateText}, ora ${timeText}`;
    };

    const addPublishedDates = () => {
        document.querySelectorAll(".card[data-created]").forEach((card) => {
            if (card.querySelector(".listing-published-at")) return;
            const text = formatPublishedAt(card.dataset.created);
            const content = card.querySelector(".card-content");
            if (!text || !content) return;
            const publishedAt = document.createElement("small");
            publishedAt.className = "listing-published-at";
            publishedAt.textContent = text;
            const actions = content.querySelector(".card-actions");
            if (actions) content.insertBefore(publishedAt, actions);
            else content.appendChild(publishedAt);
        });
    };

    addPublishedDates();
    window.addEventListener("rocarviolistingsrendered", addPublishedDates);
    window.addEventListener("rocarviofirebasechange", (event) => {
        if (event.detail?.resource === "listings") {
            requestAnimationFrame(addPublishedDates);
        }
    });
})();
