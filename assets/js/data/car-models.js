(() => {
    const API_URL = "https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMake";
    const modelCache = new Map();

    const controls = [
        {
            make: document.getElementById("homeMarca"),
            model: document.getElementById("homeModel"),
            year: document.getElementById("homeAn"),
            listId: "homeModelOptions",
        },
        {
            make: document.getElementById("marca"),
            model: document.getElementById("model"),
            year: document.getElementById("an"),
            listId: "listingModelOptions",
        },
    ].filter((control) => control.make && control.model);

    const makeAliases = {
        "Citroën": "Citroen",
        "KGM": "SsangYong",
        "Maybach": "Mercedes-Benz",
        "MINI": "Mini",
        "Škoda": "Skoda",
    };

    const localFallback = {
        Audi: ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "Q2", "Q3", "Q4 e-tron", "Q5", "Q6 e-tron", "Q7", "Q8", "R8", "RS3", "RS4", "RS5", "RS6", "RS7", "RS Q8", "S3", "S4", "S5", "S6", "S7", "S8", "TT", "e-tron", "e-tron GT"],
        BMW: ["Seria 1", "Seria 2", "Seria 3", "Seria 4", "Seria 5", "Seria 6", "Seria 7", "Seria 8", "i3", "i4", "i5", "i7", "i8", "iX", "iX1", "iX2", "iX3", "M2", "M3", "M4", "M5", "M8", "X1", "X2", "X3", "X4", "X5", "X6", "X7", "XM", "Z4"],
        Dacia: ["Bigster", "Dokker", "Duster", "Jogger", "Lodgy", "Logan", "Logan MCV", "Pick-Up", "Sandero", "Sandero Stepway", "Solenza", "Spring"],
        "Mercedes-Benz": ["Clasa A", "Clasa B", "Clasa C", "Clasa E", "Clasa G", "Clasa S", "CLA", "CLE", "CLS", "EQA", "EQB", "EQC", "EQE", "EQS", "GLA", "GLB", "GLC", "GLE", "GLS", "SL", "SLC", "Vito", "Clasa V"],
        Volkswagen: ["Amarok", "Arteon", "Beetle", "Bora", "Caddy", "Caravelle", "CC", "Crafter", "Eos", "Golf", "Golf Plus", "ID.3", "ID.4", "ID.5", "ID.7", "Jetta", "Multivan", "Passat", "Phaeton", "Polo", "Scirocco", "Sharan", "T-Cross", "T-Roc", "Taigo", "Tiguan", "Touareg", "Touran", "Transporter", "Up"],
    };

    const createSuggestions = (input) => {
        const wrapper = input.parentElement;
        if (!wrapper) return null;
        if (getComputedStyle(wrapper).position === "static") wrapper.style.position = "relative";

        const panel = document.createElement("div");
        panel.className = "model-suggestions";
        panel.hidden = true;
        wrapper.appendChild(panel);
        return panel;
    };

    const renderSuggestions = (panel, input, models) => {
        if (!panel) return;
        const query = input.value.trim().toLocaleLowerCase("ro");
        const visibleModels = models
            .filter((model) => !query || model.toLocaleLowerCase("ro").includes(query))
            .slice(0, 80);

        panel.replaceChildren();
        if (!visibleModels.length) {
            const empty = document.createElement("div");
            empty.className = "model-suggestions-empty";
            empty.textContent = "Nu există modele pentru selecția curentă.";
            panel.appendChild(empty);
            return;
        }

        visibleModels.forEach((model) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = model;
            button.addEventListener("click", (event) => {
                event.preventDefault();
                input.value = model;
                panel.hidden = true;
                input.dispatchEvent(new Event("change", { bubbles: true }));
            });
            panel.appendChild(button);
        });
    };

    const uniqueModels = (models) =>
        [...new Set(models.filter(Boolean))].sort((a, b) =>
            a.localeCompare(b, "ro", { numeric: true })
        );

    controls.forEach((control) => {
        const suggestions = createSuggestions(control.model);
        let availableModels = [];
        let requestNumber = 0;
        const makeFromAddress = new URLSearchParams(window.location.search).get("marca");

        if (makeFromAddress) {
            control.make.value = makeFromAddress;
        }

        const loadModels = async () => {
            const selectedMake = control.make.value;
            const selectedYear = control.year?.value || "";
            const currentRequest = ++requestNumber;

            if (!selectedMake) {
                availableModels = [];
                if (suggestions) suggestions.hidden = true;
                control.model.placeholder = "Alege mai întâi marca";
                return;
            }

            control.model.placeholder = "Se încarcă modelele...";

            const cacheKey = `${selectedMake}-${selectedYear || "all"}`;

            if (modelCache.has(cacheKey)) {
                availableModels = modelCache.get(cacheKey);
                renderSuggestions(suggestions, control.model, availableModels);
                control.model.placeholder = "Alege sau scrie modelul";
                return;
            }

            const apiMake = makeAliases[selectedMake] || selectedMake;

            try {
                const endpoint = selectedYear
                    ? `https://vpic.nhtsa.dot.gov/api/vehicles/GetModelsForMakeYear/make/${encodeURIComponent(apiMake)}/modelyear/${selectedYear}?format=json`
                    : `${API_URL}/${encodeURIComponent(apiMake)}?format=json`;
                const response = await fetch(endpoint);
                if (!response.ok) throw new Error("Model API unavailable");

                const data = await response.json();
                const apiModels = Array.isArray(data.Results)
                    ? data.Results.map((item) => item.Model_Name)
                    : [];
                const models = uniqueModels([
                    ...(localFallback[selectedMake] || []),
                    ...apiModels,
                ]);

                if (currentRequest !== requestNumber) return;
                modelCache.set(cacheKey, models);
                availableModels = models;
                renderSuggestions(suggestions, control.model, availableModels);
                control.model.placeholder = models.length
                    ? "Alege sau scrie modelul"
                    : "Scrie modelul";
            } catch {
                if (currentRequest !== requestNumber) return;
                const fallbackModels = uniqueModels(localFallback[selectedMake] || []);
                availableModels = fallbackModels;
                renderSuggestions(suggestions, control.model, availableModels);
                control.model.placeholder = fallbackModels.length
                    ? "Alege sau scrie modelul"
                    : "Scrie modelul manual";
            }
        };

        control.make.addEventListener("change", () => {
            control.model.value = "";
            loadModels();
        });
        control.year?.addEventListener("change", loadModels);

        control.model.addEventListener("focus", () => {
            if (!control.make.value) return;
            renderSuggestions(suggestions, control.model, availableModels);
            if (suggestions) suggestions.hidden = false;
        });
        control.model.addEventListener("click", () => {
            if (!control.make.value) return;
            renderSuggestions(suggestions, control.model, availableModels);
            if (suggestions) suggestions.hidden = false;
        });
        control.model.addEventListener("input", () => {
            renderSuggestions(suggestions, control.model, availableModels);
            if (suggestions) suggestions.hidden = false;
        });
        document.addEventListener("pointerdown", (event) => {
            if (!suggestions || suggestions.hidden) return;
            if (event.target !== control.model && !suggestions.contains(event.target)) {
                suggestions.hidden = true;
            }
        });

        loadModels();
    });
})();
