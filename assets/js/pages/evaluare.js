(() => {
    const form = document.getElementById("valuationForm");
    if (!form) return;

    const yearSelect = document.getElementById("an");
    const currentYear = new Date().getFullYear();
    for (let year = currentYear; year >= 1980; year -= 1) {
        yearSelect.add(new Option(String(year), String(year)));
    }

    const brandValues = {
        Dacia: 22000, Renault: 27000, Peugeot: 28000, Citroen: 27000, Opel: 28000,
        Ford: 30000, Volkswagen: 35000, Skoda: 33000, Seat: 32000, Toyota: 36000,
        Honda: 35000, Hyundai: 33000, Kia: 34000, Nissan: 34000, Mazda: 35000,
        Audi: 52000, BMW: 55000, "Mercedes-Benz": 57000, Volvo: 50000, Lexus: 53000,
        Tesla: 52000, Porsche: 95000, Land_Rover: 65000, "Land Rover": 65000,
        Ferrari: 220000, Lamborghini: 240000, Bentley: 190000
    };

    const formatPrice = (value) => new Intl.NumberFormat("ro-RO", {
        style: "currency", currency: "EUR", maximumFractionDigits: 0
    }).format(value);

    const digitsOnly = (value = "") => String(value).replace(/\D/g, "");
    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const brand = document.getElementById("marca").value;
        const model = document.getElementById("model").value.trim();
        const year = Number(yearSelect.value);
        const engine = Number(digitsOnly(document.getElementById("valuationEngine").value));
        const km = Number(digitsOnly(document.getElementById("valuationKm").value));
        const emission = document.getElementById("valuationEmission").value;
        const fuel = document.getElementById("valuationFuel").value;
        const gearbox = document.getElementById("valuationGearbox").value;
        const condition = document.getElementById("valuationCondition").value;

        const base = brandValues[brand] || 32000;
        const age = Math.max(0, currentYear - year);
        const ageFactor = Math.max(.12, Math.pow(.88, age));
        const expectedKm = Math.max(15000, age * 15000);
        const kmFactor = Math.max(.68, Math.min(1.12, 1 - ((km - expectedKm) / 100000) * .12));
        const conditionFactors = { excellent: 1.08, good: 1, average: .88, repairs: .70 };
        const fuelFactor = fuel === "Electric" ? .94 : fuel === "Hibrid" || fuel === "Plug-in hybrid" ? 1.04 : 1;
        const gearboxFactor = gearbox === "Automată" ? 1.04 : .98;
        const emissionFactors = {
            "Euro 1": .80, "Euro 2": .86, "Euro 3": .92, "Euro 4": .97,
            "Euro 5": 1, "Euro 6": 1.01, "Euro 6d-TEMP": 1.015, "Euro 6d": 1.02
        };
        const engineFactor = engine
            ? Math.max(.94, Math.min(1.08, 1 + ((engine - 1800) / 20000)))
            : 1;
        const midpoint = Math.max(1200, base * ageFactor * kmFactor * (conditionFactors[condition] || 1) * fuelFactor * gearboxFactor * (emissionFactors[emission] || 1) * engineFactor);
        const low = Math.round(midpoint * .91 / 100) * 100;
        const high = Math.round(midpoint * 1.09 / 100) * 100;

        document.getElementById("valuationCarName").textContent = `${brand} ${model}`;
        document.getElementById("valuationRange").textContent = `${formatPrice(low)} – ${formatPrice(high)}`;
        document.getElementById("valuationSummary").innerHTML = `<span>${year}</span><span>${engine.toLocaleString("ro-RO")} cm³</span><span>${km.toLocaleString("ro-RO")} km</span><span>${emission}</span><span>${fuel}</span><span>${gearbox}</span>`;
        const result = document.getElementById("valuationResult");
        document.getElementById("valuationFormVisual").hidden = true;
        result.hidden = false;
        result.scrollIntoView({ behavior: "smooth", block: "center" });
    });

    document.getElementById("valuationReset").addEventListener("click", () => {
        form.reset();
        document.getElementById("valuationResult").hidden = true;
        document.getElementById("valuationFormVisual").hidden = false;
        form.scrollIntoView({ behavior: "smooth", block: "start" });
    });
})();
