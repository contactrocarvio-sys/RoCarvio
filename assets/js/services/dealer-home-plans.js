(() => {
    const cards = [...document.querySelectorAll("[data-public-dealer-plan]")];
    if (!cards.length) return;
    const read = (key, fallback) => {
        try { return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); }
        catch { return fallback; }
    };
    const normalizeEmail = (value = "") => String(value).trim().toLowerCase();
    const session = read("rocarvioLocalSession", null);
    const profiles = read("rocarvioLocalProfiles", []);
    const sessionEmail = normalizeEmail(session?.email);
    const profile = profiles.find((item) =>
        normalizeEmail(item.email) === sessionEmail);
    const subscriptions = read("rocarvioDealerSubscriptions", {});
    const pendingPlans = read("rocarvioPendingDealerPlans", {});
    const planNames = { Start: "Essential", Pro: "Performance", Business: "Signature" };
    const selectedPlan = profile?.accountType === "dealer"
        ? subscriptions[profile.email]?.plan
        : profile ? pendingPlans[profile.email] : sessionStorage.getItem("rocarvioPendingDealerPlan");

    const selectCard = (plan) => {
        cards.forEach((card) => {
            const selected = card.dataset.publicDealerPlan === plan;
            card.classList.toggle("selected", selected);
            const button = card.querySelector("button:not([data-plan-details])");
            button.textContent = selected ? "Plan selectat ✓" : `Alege ${planNames[card.dataset.publicDealerPlan] || card.dataset.publicDealerPlan}`;
        });
    };
    if (selectedPlan && selectedPlan !== "Fără pachet") selectCard(selectedPlan);

    cards.forEach((card) => {
        card.querySelector("button").addEventListener("click", () => {
            const plan = card.dataset.publicDealerPlan;
            if (profile?.accountType === "dealer") {
                selectCard(plan);
                window.location.href =
                    `cont.html?plan=${encodeURIComponent(plan)}#dealerAccountPanel`;
                return;
            }
            if (profile && sessionEmail === normalizeEmail(profile.email)) {
                selectCard(plan);
                pendingPlans[profile.email] = plan;
                localStorage.setItem("rocarvioPendingDealerPlans", JSON.stringify(pendingPlans));
                sessionStorage.setItem("rocarvioPendingDealerPlan", plan);
                window.location.href =
                    `cont.html?plan=${encodeURIComponent(plan)}#upgrade-dealer`;
                return;
            }
            selectCard(plan);
            sessionStorage.setItem("rocarvioPendingDealerPlan", plan);
            window.location.href = `login.html?tip=dealer&plan=${encodeURIComponent(plan)}`;
        });
    });
})();
