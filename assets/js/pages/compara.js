(() => {
    const STORAGE_KEY = "rocarvioCompareCars";
    const content = document.getElementById("compareContent");
    const clearButton = document.getElementById("clearComparison");

    const readCars = () => {
        try {
            const cars = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
            const listings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
            return Array.isArray(cars) ? cars.slice(0, 2).map((car) => {
                const listing = [...listings, ...(window.rocarvioDemoListings || [])]
                    .find((item) => String(item.id) === String(car.id));
                return {
                    ...car,
                    equipment: Array.isArray(car.equipment) && car.equipment.length
                        ? car.equipment
                        : Array.isArray(listing?.equipment) ? listing.equipment : []
                };
            }) : [];
        } catch {
            return [];
        }
    };

    const escapeHtml = (value = "") =>
        String(value).replace(/[&<>"']/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;",
        })[char]);

    const formatGroupedNumber = (value) => {
        const digits = String(value ?? "").replace(/\D/g, "");
        if (!digits) return "";
        return Number(digits).toLocaleString("ro-RO", { maximumFractionDigits: 0 });
    };

    const formatPrice = (value) => {
        const raw = String(value ?? "").trim();
        const number = formatGroupedNumber(raw);
        if (!number) return raw || "—";
        if (/lei|ron/i.test(raw)) return `${number} lei`;
        return `${number} €`;
    };

    const formatMileage = (value) => {
        const number = formatGroupedNumber(value);
        return number ? `${number} km` : "—";
    };

    const compareValue = (car, key) => {
        if (key === "km") return formatMileage(car[key]);
        return car[key] || "—";
    };

    const render = () => {
        const cars = readCars();
        clearButton.hidden = cars.length === 0;

        if (cars.length !== 2) {
            content.innerHTML = `
                <div class="compare-empty">
                    <div class="compare-empty-icon">⚖</div>
                    <h2>Selectează două mașini</h2>
                    <p>Revino la pagina Mașini și apasă butonul „Compară” pe două anunțuri.</p>
                    <a href="masini.html">Alege mașinile</a>
                </div>
            `;
            return;
        }

        const rows = [
            ["An fabricație", "year"],
            ["Kilometraj", "km"],
            ["Combustibil", "fuel"],
            ["Putere", "power"],
            ["Transmisie", "transmission"],
            ["Județ", "location"],
        ];

        content.innerHTML = `
            <div class="compare-grid">
                <div class="compare-section-title compare-cars-title">
                    <span>COMPARAȚIE</span>
                    <strong>Caracteristici</strong>
                </div>
                <div class="compare-cars-row">
                    ${cars.map((car) => `
                        <a class="compare-car-head" href="anunt.html?id=${encodeURIComponent(car.id)}" aria-label="Deschide anunțul ${escapeHtml(car.name)}">
                            <img src="${escapeHtml(car.image)}" alt="${escapeHtml(car.name)}">
                            <h2>${escapeHtml(car.name)}</h2>
                            <strong>${escapeHtml(formatPrice(car.price))}</strong>
                        </a>
                    `).join("")}
                </div>

                <div class="compare-section-title">
                    <span>SPECIFICAȚII</span>
                    <strong>Caracteristici principale</strong>
                </div>
                ${rows.map(([label, key]) => `
                    <div class="compare-label compare-label-${key}"><span>${escapeHtml(label)}</span></div>
                    ${cars.map((car) => `<div class="compare-value"><strong>${escapeHtml(compareValue(car, key))}</strong></div>`).join("")}
                `).join("")}
                <div class="compare-section-title">
                    <span>ECHIPARE</span>
                    <strong>Dotări și opțiuni</strong>
                </div>
                <div class="compare-label compare-equipment-label"><span>Dotări incluse</span></div>
                ${cars.map((car) => {
                    const equipment = Array.isArray(car.equipment) ? car.equipment : [];
                    return `<div class="compare-value compare-equipment">${
                        equipment.length
                            ? `<ul>${equipment.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
                            : "<span>Dotări nespecificate</span>"
                    }</div>`;
                }).join("")}
            </div>
        `;
    };

    clearButton.addEventListener("click", () => {
        clearButton.disabled = true;
        clearButton.textContent = "Se șterge...";
        localStorage.setItem(STORAGE_KEY, "[]");
        render();
        window.setTimeout(() => {
            window.location.href = "masini.html";
        }, 650);
    });

    render();
})();
