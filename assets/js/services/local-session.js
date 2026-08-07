export const normalizeEmailAddress = (value) =>
    String(value || "").trim().toLowerCase();

const readJson = (key, fallback) => {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
    } catch {
        return fallback;
    }
};

export const loadLocalIdentity = () => {
    const session = readJson("rocarvioLocalSession", null);
    const storedProfiles = readJson("rocarvioLocalProfiles", []);
    const profiles = Array.isArray(storedProfiles) ? [...storedProfiles] : [];
    const legacyProfile = readJson("rocarvioLocalProfile", null);

    const legacyEmail = normalizeEmailAddress(legacyProfile?.email);
    if (legacyEmail && !profiles.some((item) => normalizeEmailAddress(item?.email) === legacyEmail)) {
        profiles.push(legacyProfile);
    }

    const sessionEmail = normalizeEmailAddress(session?.email);
    const profile = profiles.find((item) => normalizeEmailAddress(item?.email) === sessionEmail)
        || (legacyEmail === sessionEmail ? legacyProfile : null);

    return {
        session,
        profiles,
        legacyProfile,
        profile,
        sessionEmail,
        isAuthenticated: Boolean(sessionEmail && profile),
    };
};
