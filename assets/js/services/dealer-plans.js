export const DEALER_PLAN_LIMITS = Object.freeze({
    "Fără pachet": Object.freeze({ listings: Infinity, promotions: 0 }),
    Start: Object.freeze({
        listings: Infinity,
        promotions: 5,
        analytics: "basic",
        teamSeats: 1,
        supportHours: 48,
        standardPrice: 249,
        launchPrice: 149,
    }),
    Pro: Object.freeze({
        listings: Infinity,
        promotions: 15,
        analytics: "advanced",
        teamSeats: 1,
        supportHours: 24,
        standardPrice: 499,
        launchPrice: 299,
    }),
    Business: Object.freeze({
        listings: Infinity,
        promotions: 30,
        analytics: "advanced-export",
        teamSeats: 3,
        supportHours: 4,
        standardPrice: 799,
        launchPrice: 499,
    }),
});

export const DEALER_PLAN_NAMES = Object.freeze({
    Start: "RoCarvio Essential",
    Pro: "RoCarvio Performance",
    Business: "RoCarvio Signature",
    "Fără pachet": "Fără pachet",
});

export const normalizeCompanyCui = (value) =>
    String(value || "").toUpperCase().replace(/[\s.-]+/g, "");

export const isValidCompanyCui = (value) =>
    /^(RO)?[0-9]{2,10}$/.test(normalizeCompanyCui(value));

export const isDealerPlan = (value) =>
    Object.prototype.hasOwnProperty.call(DEALER_PLAN_LIMITS, value);

export const dealerPlanName = (value) => DEALER_PLAN_NAMES[value] || String(value || "");
