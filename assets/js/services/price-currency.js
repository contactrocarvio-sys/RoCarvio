(() => {
    const EUR_TO_RON = 5;
    const controls = [
        {
            currency: document.getElementById("homeMoneda"),
            price: document.getElementById("homePret"),
            options: document.getElementById("homePriceOptions"),
        },
        {
            currency: document.getElementById("moneda"),
            price: document.getElementById("pret"),
            options: document.getElementById("listingPriceOptions"),
        },
    ].filter((control) => control.currency && control.price && control.options);

    const formatNumber = (value) =>
        new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(value);

    const numberFromText = (value = "") =>
        Number(String(value).replace(/\D/g, "")) || 0;

    controls.forEach((control) => {
        [...control.options.options].forEach((option) => {
            option.dataset.eur = option.value;
        });

        const currencyFromAddress = new URLSearchParams(window.location.search).get("moneda");
        if (currencyFromAddress === "RON") {
            control.currency.value = "RON";
        }

        let previousCurrency = control.currency.value;

        const updateSuggestions = () => {
            const isRon = control.currency.value === "RON";
            control.price.placeholder = isRon ? "Fără limită în lei" : "Fără limită în euro";
            control.price.step = isRon ? "1000" : "500";

            [...control.options.options].forEach((option) => {
                const euroValue = Number(option.dataset.eur);
                const displayedValue = isRon ? euroValue * EUR_TO_RON : euroValue;
                option.value = String(displayedValue);
                option.label = `${formatNumber(displayedValue)} ${isRon ? "lei" : "€"}`;
                option.textContent = option.label;
            });

            document.querySelectorAll(".card[data-price]").forEach((card) => {
                const euroPrice = numberFromText(card.dataset.price);
                const displayedPrice = isRon ? euroPrice * EUR_TO_RON : euroPrice;
                const priceElement = card.querySelector(".card-content h4");

                if (priceElement) {
                    priceElement.textContent =
                        `${formatNumber(displayedPrice)} ${isRon ? "lei" : "€"}`;
                }
            });
        };

        control.currency.addEventListener("change", () => {
            const amount = numberFromText(control.price.value);

            if (amount > 0 && previousCurrency !== control.currency.value) {
                const converted = control.currency.value === "RON"
                    ? Math.round(amount * EUR_TO_RON)
                    : Math.round(amount / EUR_TO_RON);
                control.price.value = formatNumber(converted);
                control.price.dispatchEvent(new Event("input", { bubbles: true }));
            }

            previousCurrency = control.currency.value;
            updateSuggestions();
        });
        updateSuggestions();
    });
})();
