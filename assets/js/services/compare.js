import { showSiteNotice } from "../core/site-dialog.js";

(() => {
    const STORAGE_KEY = "rocarvioCompareCars";
    const MAX_CARS = 2;
    const bar = document.getElementById("compareBar");
    const count = document.getElementById("compareCount");
    const names = document.getElementById("compareNames");
    const go = document.getElementById("compareGo");
    const clear = document.getElementById("compareClear");
    const icon = bar?.querySelector(".compare-icon");
    if (!bar || !count || !names || !go || !clear) return;

    const readStoredCars = () => {
        try {
            const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
            return Array.isArray(value) ? value.slice(0, MAX_CARS) : [];
        } catch {
            return [];
        }
    };

    let selectedCars = readStoredCars();

    const writeCars = (cars) => {
        selectedCars = cars.slice(0, MAX_CARS);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(selectedCars));
    };

    const carFromCard = (card) => {
        const localListings = (() => {
            try {
                return JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
            } catch {
                return [];
            }
        })();
        const sourceListing = [
            ...localListings,
            ...(window.rocarvioDemoListings || [])
        ].find((listing) => String(listing.id) === String(card.dataset.id));

        let equipment = [];
        try {
            equipment = JSON.parse(card.dataset.equipment || "[]");
        } catch {
            equipment = [];
        }

        return {
            id: String(card.dataset.id),
            name: card.dataset.name,
            price: card.dataset.price,
            year: card.dataset.year,
            km: card.dataset.km,
            fuel: card.dataset.fuel,
            power: card.dataset.power,
            transmission: card.dataset.transmission,
            location: card.dataset.location,
            image: card.dataset.image,
            equipment: equipment.length ? equipment : sourceListing?.equipment || []
        };
    };

    const render = () => {
        const selectedIds = new Set(selectedCars.map((car) => String(car.id)));
        document.querySelectorAll(".listing-cards .card").forEach((card) => {
            const button = card.querySelector(".compare-btn");
            if (!button) return;
            const active = selectedIds.has(String(card.dataset.id));
            button.classList.toggle("selected", active);
            button.setAttribute("aria-pressed", String(active));
            button.textContent = active ? "Selectată" : "Compară";
        });

        const hasSelection = selectedCars.length > 0;
        bar.classList.toggle("visible", hasSelection);
        document.body.classList.toggle("compare-selection-active", hasSelection);
        if (icon) {
            icon.textContent = `${selectedCars.length}/${MAX_CARS}`;
            icon.setAttribute(
                "aria-label",
                `${selectedCars.length} din ${MAX_CARS} mașini selectate`
            );
        }
        count.textContent = `${selectedCars.length} ${
            selectedCars.length === 1 ? "mașină selectată" : "mașini selectate"
        }`;
        names.replaceChildren();
        if (selectedCars.length) {
            selectedCars.forEach((car, index) => {
                const selectedName = document.createElement("span");
                selectedName.className = "compare-selected-name";
                selectedName.textContent = `${index + 1}. ${car.name}`;
                names.appendChild(selectedName);
            });
        } else {
            names.textContent = "Alege două mașini pentru comparație.";
        }

        const ready = selectedCars.length === MAX_CARS;
        go.classList.toggle("disabled", !ready);
        go.setAttribute("aria-disabled", String(!ready));
    };

    document.addEventListener("click", async (event) => {
        const button = event.target.closest(".compare-btn");
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();

        const card = button.closest(".card");
        if (!card?.dataset.id) return;
        const id = String(card.dataset.id);
        const nextSelection = [...selectedCars];
        const index = nextSelection.findIndex((item) => String(item.id) === id);

        if (index >= 0) {
            nextSelection.splice(index, 1);
        } else if (nextSelection.length < MAX_CARS) {
            nextSelection.push(carFromCard(card));
        } else {
            await showSiteNotice(
                "Poți compara maximum două mașini. Elimină una dintre cele selectate.",
                { title: "Ai ales deja două mașini" }
            );
            return;
        }

        writeCars(nextSelection);
        render();
    });

    clear.addEventListener("click", (event) => {
        event.preventDefault();
        writeCars([]);
        render();
    });

    go.addEventListener("click", async (event) => {
        if (selectedCars.length !== MAX_CARS) {
            event.preventDefault();
            await showSiteNotice(
                "Selectează două mașini înainte de comparație.",
                { title: "Mai este nevoie de o mașină" }
            );
        }
    });

    window.addEventListener("storage", (event) => {
        if (event.key !== STORAGE_KEY) return;
        selectedCars = readStoredCars();
        render();
    });
    window.addEventListener("rocarviolistingsrendered", render);
    render();
})();
