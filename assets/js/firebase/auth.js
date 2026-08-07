import {
    browserLocalPersistence,
    createUserWithEmailAndPassword,
    getRedirectResult,
    GoogleAuthProvider,
    setPersistence,
    signOut,
    signInWithPopup,
    signInWithRedirect,
    signInWithEmailAndPassword,
    updateProfile
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import {
    DEALER_PLAN_LIMITS,
    isValidCompanyCui as validCompanyCui,
    normalizeCompanyCui
} from "../services/dealer-plans.js";
import { firebaseAuth, firebaseDb } from "./config.js";

firebaseAuth.languageCode = "ro";

const AUTH_EMAIL_ENDPOINT =
    "https://script.google.com/macros/s/AKfycbx4H7WH-qv9dTGnlzlrC9E1zEpBt5ZeW9uCYLE86KclRHR0RY88u9BtCkJHMw-_E_d2/exec";
const sendAuthEmailRequest = async (payload) => {
    await fetch(AUTH_EMAIL_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify(payload)
    });
};

const readProfiles = () => {
    try { return JSON.parse(localStorage.getItem("rocarvioLocalProfiles") || "[]"); }
    catch { return []; }
};

const saveLocalSession = (profile, user) => {
    const profiles = readProfiles().filter((item) => item.email?.toLowerCase() !== profile.email.toLowerCase());
    profiles.push(profile);
    localStorage.setItem("rocarvioLocalProfiles", JSON.stringify(profiles));
    localStorage.setItem("rocarvioLocalProfile", JSON.stringify(profile));
    localStorage.setItem("rocarvioLocalSession", JSON.stringify({
        email: profile.email,
        uid: user.uid,
        startedAt: new Date().toISOString(),
        localDemo: false
    }));
};

const publicProfilePayload = (profile, userId, timestamp) => ({
    uid: userId,
    displayName: [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim(),
    companyName: String(profile.companyName || "").trim(),
    companyDescription: String(profile.companyDescription || "").trim(),
    companyWebsite: String(profile.companyWebsite || "").trim(),
    ...(profile.profilePhoto ? { profilePhoto: profile.profilePhoto } : {}),
    ...(profile.createdAt ? { createdAt: profile.createdAt } : {}),
    updatedAt: timestamp
});

const messageFor = (error, action) => {
    const messages = {
        "auth/email-already-in-use": "Există deja un cont cu această adresă de email. Autentifică-te.",
        "auth/invalid-email": "Adresa de email nu este validă.",
        "auth/weak-password": "Parola nu îndeplinește cerințele de securitate.",
        "auth/invalid-credential": "Emailul sau parola nu sunt corecte.",
        "auth/user-not-found": "Nu există un cont asociat acestei adrese de email.",
        "auth/wrong-password": "Emailul sau parola nu sunt corecte.",
        "auth/too-many-requests": "Prea multe încercări. Încearcă din nou peste câteva minute."
    };
    return messages[error?.code] || `Nu am putut ${action}. Verifică conexiunea și încearcă din nou.`;
};

const registerForm = document.getElementById("registerForm");
const loginForm = document.getElementById("loginForm");
const loginFeedback = document.getElementById("loginFeedback");
const authPageParams = new URLSearchParams(window.location.search);

if (authPageParams.get("confirmare") === "finalizata" && loginFeedback) {
    loginFeedback.hidden = false;
    loginFeedback.className = "auth-feedback success";
    loginFeedback.textContent =
        "Adresa de email a fost confirmată. Acum te poți autentifica în cont.";
}

if (authPageParams.get("parola") === "resetata" && loginFeedback) {
    loginFeedback.hidden = false;
    loginFeedback.className = "auth-feedback success";
    loginFeedback.textContent =
        "Parola a fost actualizată. Te poți autentifica folosind parola nouă.";
}

const destinationAfterLogin = (isAdmin = false) => {
    const requested = new URLSearchParams(window.location.search).get("next");
    if (!requested) return isAdmin ? "admin.html" : "cont.html";
    try {
        const target = new URL(requested, window.location.href);
        return target.origin === window.location.origin
            ? `${target.pathname}${target.search}${target.hash}`
            : "cont.html";
    } catch {
        return "cont.html";
    }
};

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

const socialProviders = {
    google: { provider: googleProvider, label: "Google" }
};

const finishSocialSignIn = async (user) => {
    const reference = doc(firebaseDb, "users", user.uid);
    const snapshot = await getDoc(reference);
    const displayParts = String(user.displayName || "").trim().split(/\s+/);
    const existing = snapshot.exists() ? snapshot.data() : {};
    const email = String(user.email || existing.email || "").trim().toLowerCase();
    if (!email) {
        const error = new Error("Providerul nu a transmis adresa de email.");
        error.code = "auth/missing-email";
        throw error;
    }
    const profile = {
        ...existing,
        uid: user.uid,
        email,
        emailVerified: Boolean(user.emailVerified),
        firstName: existing.firstName || displayParts[0] || email.split("@")[0],
        lastName: existing.lastName || displayParts.slice(1).join(" "),
        accountType: existing.accountType || "normal",
        localDemo: false
    };
    const timestamp = serverTimestamp();
    const batch = writeBatch(firebaseDb);
    batch.set(reference, {
        ...profile,
        createdAt: existing.createdAt || timestamp,
        updatedAt: timestamp
    }, { merge: true });
    batch.set(
        doc(firebaseDb, "publicProfiles", user.uid),
        publicProfilePayload(profile, user.uid, timestamp),
        { merge: true }
    );
    await batch.commit();
    saveLocalSession(profile, user);
    window.location.href = destinationAfterLogin();
};

const startSocialSignIn = async (providerName, feedback) => {
    const config = socialProviders[providerName];
    if (!config || !feedback) return;
    try {
        feedback.hidden = false;
        feedback.className = "auth-feedback";
        feedback.textContent = `Se deschide autentificarea ${config.label}...`;
        await setPersistence(firebaseAuth, browserLocalPersistence);
        const credential = await signInWithPopup(firebaseAuth, config.provider);
        await finishSocialSignIn(credential.user);
    } catch (error) {
        if (["auth/popup-blocked", "auth/cancelled-popup-request"].includes(error?.code)) {
            sessionStorage.setItem("rocarvioSocialRedirect", providerName);
            await signInWithRedirect(firebaseAuth, config.provider);
            return;
        }
        feedback.className = "auth-feedback error";
        feedback.textContent = error?.code === "auth/operation-not-allowed"
            ? `Autentificarea ${config.label} trebuie activată în Firebase.`
            : error?.code === "auth/popup-closed-by-user"
                ? `Fereastra ${config.label} a fost închisă înainte de autentificare.`
                : error?.code === "auth/account-exists-with-different-credential"
                    ? "Există deja un cont cu același email. Autentifică-te prin metoda folosită inițial."
                    : error?.code === "auth/missing-email"
                        ? "Providerul nu a transmis adresa de email necesară contului RoCarvio."
                        : messageFor(error, `face autentificarea cu ${config.label}`);
    }
};

document.getElementById("loginGoogle")?.addEventListener("click", () =>
    startSocialSignIn("google", document.getElementById("loginFeedback")));
document.getElementById("registerGoogle")?.addEventListener("click", () =>
    startSocialSignIn("google", document.getElementById("registerFeedback")));

getRedirectResult(firebaseAuth).then((credential) => {
    if (credential?.user) return finishSocialSignIn(credential.user);
    return null;
}).catch((error) => {
    const feedback = document.getElementById("loginFeedback");
    if (!feedback) return;
    feedback.hidden = false;
    feedback.className = "auth-feedback error";
    feedback.textContent = messageFor(error, "finaliza autentificarea");
});

registerForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const feedback = document.getElementById("registerFeedback");
    const password = document.getElementById("registerPassword").value;
    const profile = {
        firstName: document.getElementById("registerFirstName").value.trim(),
        lastName: document.getElementById("registerLastName").value.trim(),
        email: document.getElementById("registerEmail").value.trim().toLowerCase(),
        accountType: registerForm.querySelector('input[name="accountType"]:checked')?.value || "both",
        localDemo: false
    };
    const selectedDealerPlan = document.getElementById("registerDealerPlan")?.value || "";
    const dealerCompanyName = document.getElementById("registerCompanyName")?.value.trim() || "";
    const dealerCompanyCui = normalizeCompanyCui(
        document.getElementById("registerCompanyCui")?.value
    );
    const dealerDeclaration = Boolean(
        document.getElementById("registerDealerDeclaration")?.checked
    );
    if (profile.accountType === "dealer" && !DEALER_PLAN_LIMITS[selectedDealerPlan]) {
        feedback.hidden = false;
        feedback.className = "auth-feedback error";
        feedback.textContent = "Alege un abonament pentru a crea un cont dealer.";
        return;
    }
    if (
        profile.accountType === "dealer" &&
        (!dealerCompanyName || !validCompanyCui(dealerCompanyCui) || !dealerDeclaration)
    ) {
        feedback.hidden = false;
        feedback.className = "auth-feedback error";
        feedback.textContent =
            "Pentru contul dealer completează denumirea firmei sau a parcului, un CUI/CIF valid și confirmă activitatea profesională.";
        return;
    }
    if (profile.accountType === "dealer") {
        profile.companyName = dealerCompanyName;
        profile.companyCui = dealerCompanyCui;
        profile.dealerProfessionalConfirmed = true;
        profile.dealerProfessionalConfirmedAt = new Date().toISOString();
    }
    try {
        await setPersistence(firebaseAuth, browserLocalPersistence);
        const credential = await createUserWithEmailAndPassword(firebaseAuth, profile.email, password);
        profile.uid = credential.user.uid;
        profile.emailVerified = false;
        await updateProfile(credential.user, {
            displayName: `${profile.firstName} ${profile.lastName}`.trim()
        });
        const timestamp = serverTimestamp();
        const batch = writeBatch(firebaseDb);
        batch.set(doc(firebaseDb, "users", credential.user.uid), {
            ...profile,
            createdAt: timestamp,
            updatedAt: timestamp
        });
        batch.set(
            doc(firebaseDb, "publicProfiles", credential.user.uid),
            publicProfilePayload(profile, credential.user.uid, timestamp)
        );
        await batch.commit();
        if (profile.accountType === "dealer") {
            const subscriptions = JSON.parse(
                localStorage.getItem("rocarvioDealerSubscriptions") || "{}"
            );
            const pricing = DEALER_PLAN_LIMITS[selectedDealerPlan];
            subscriptions[profile.email] = {
                plan: selectedDealerPlan,
                price: pricing.launchPrice,
                standardPrice: pricing.standardPrice,
                currency: "RON",
                billingPeriodDays: 30,
                priceType: "launch",
                promotionsUsed: 0,
                periodStart: new Date().toISOString(),
                changedAt: new Date().toISOString()
            };
            localStorage.setItem(
                "rocarvioDealerSubscriptions",
                JSON.stringify(subscriptions)
            );
        }
        try {
            const idToken = await credential.user.getIdToken(true);
            await sendAuthEmailRequest({
                action: "sendVerificationEmail",
                idToken
            });
        } catch (verificationError) {
            await signOut(firebaseAuth);
            localStorage.removeItem("rocarvioLocalSession");
            localStorage.removeItem("rocarvioLocalProfile");
            feedback.hidden = false;
            feedback.className = "auth-feedback error";
            feedback.textContent =
                "Contul a fost creat, dar emailul de confirmare nu a putut fi trimis. Autentifică-te pentru a-l retrimite.";
            return;
        }
        await signOut(firebaseAuth);
        localStorage.removeItem("rocarvioLocalSession");
        localStorage.removeItem("rocarvioLocalProfile");
        feedback.hidden = false;
        feedback.className = "auth-feedback success";
        feedback.textContent =
            "Contul a fost creat. Ți-am trimis un email de confirmare. Deschide linkul primit, apoi autentifică-te. Dacă nu găsești emailul în Mesaje primite, verifică și folderul Spam.";
        registerForm.reset();
    } catch (error) {
        feedback.hidden = false;
        feedback.className = "auth-feedback error";
        feedback.textContent = messageFor(error, "crea contul");
    }
}, true);

loginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const feedback = document.getElementById("loginFeedback");
    const email = document.getElementById("loginEmail").value.trim().toLowerCase();
    const password = document.getElementById("loginPassword").value;
    const submitButton = loginForm.querySelector('button[type="submit"]');
    try {
        if (submitButton) submitButton.disabled = true;
        await setPersistence(firebaseAuth, browserLocalPersistence);
        const credential = await signInWithEmailAndPassword(firebaseAuth, email, password);
        if (!credential.user.emailVerified) {
            try {
                const idToken = await credential.user.getIdToken(true);
                await sendAuthEmailRequest({
                    action: "sendVerificationEmail",
                    idToken
                });
            } catch (verificationError) {
                if (verificationError?.code !== "auth/too-many-requests") {
                    throw verificationError;
                }
            }
            await signOut(firebaseAuth);
            feedback.hidden = false;
            feedback.className = "auth-feedback error";
            feedback.textContent =
                "Contul nu este confirmat. Ți-am retrimis emailul de confirmare; verifică și folderul Spam.";
            return;
        }
        const snapshot = await getDoc(doc(firebaseDb, "users", credential.user.uid));
        const profile = snapshot.exists()
            ? { ...snapshot.data(), uid: credential.user.uid, email: credential.user.email, emailVerified: true, localDemo: false }
            : { uid: credential.user.uid, email: credential.user.email, emailVerified: true, firstName: credential.user.email.split("@")[0], lastName: "", accountType: "both", localDemo: false };
        const timestamp = serverTimestamp();
        const batch = writeBatch(firebaseDb);
        batch.set(doc(firebaseDb, "users", credential.user.uid), {
            uid: credential.user.uid,
            email: credential.user.email,
            ...(!snapshot.exists() ? profile : {}),
            emailVerified: true,
            updatedAt: timestamp
        }, { merge: true });
        batch.set(
            doc(firebaseDb, "publicProfiles", credential.user.uid),
            publicProfilePayload(profile, credential.user.uid, timestamp),
            { merge: true }
        );
        await batch.commit();
        if (profile.deactivated) {
            profile.deactivated = false;
            delete profile.deactivatedAt;
            await setDoc(doc(firebaseDb, "users", credential.user.uid), {
                deactivated: false,
                updatedAt: serverTimestamp()
            }, { merge: true });
        }
        saveLocalSession(profile, credential.user);
        feedback.hidden = false;
        feedback.className = "auth-feedback success";
        feedback.textContent = `Bine ai revenit, ${profile.firstName}. Te trimitem către contul tău...`;
        const token = await credential.user.getIdTokenResult(true);
        window.setTimeout(() => { window.location.href = destinationAfterLogin(token.claims.admin === true); }, 700);
    } catch (error) {
        feedback.hidden = false;
        feedback.className = "auth-feedback error";
        feedback.textContent = messageFor(error, "face autentificarea");
    } finally {
        if (submitButton) submitButton.disabled = false;
        document.getElementById("loginPassword").value = "";
    }
}, true);
