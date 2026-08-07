import {
    applyActionCode,
    confirmPasswordReset,
    verifyPasswordResetCode
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import { firebaseAuth } from "../firebase/config.js";

firebaseAuth.languageCode = "ro";

const params = new URLSearchParams(window.location.search);
const mode = params.get("mode");
const actionCode = params.get("oobCode");
const loading = document.getElementById("emailActionLoading");
const passwordForm = document.getElementById("emailActionPasswordForm");
const passwordInput = document.getElementById("emailActionPassword");
const passwordConfirm = document.getElementById("emailActionPasswordConfirm");
const feedback = document.getElementById("emailActionFeedback");
const accountText = document.getElementById("emailActionAccount");
const result = document.getElementById("emailActionResult");
const resultIcon = document.getElementById("emailActionIcon");
const resultLabel = document.getElementById("emailActionLabel");
const resultTitle = document.getElementById("emailActionTitle");
const resultMessage = document.getElementById("emailActionMessage");
const resultLink = document.getElementById("emailActionLink");
const resetProgress = document.getElementById("emailActionResetProgress");
const resetProgressSteps = [...resetProgress.querySelectorAll("span[data-step]")];
const resetProgressLines = [...resetProgress.querySelectorAll("i")];

if (mode === "resetPassword") {
    resetProgress.hidden = false;
}

const errorMessageFor = (error) => {
    const messages = {
        "auth/expired-action-code": "Linkul a expirat. Solicită un email nou și încearcă din nou.",
        "auth/invalid-action-code": "Linkul nu mai este valid sau a fost deja folosit.",
        "auth/user-disabled": "Acest cont a fost dezactivat.",
        "auth/user-not-found": "Contul asociat acestui link nu mai există.",
        "auth/weak-password": "Parola este prea slabă. Folosește minimum 8 caractere."
    };
    return messages[error?.code]
        || "Nu am putut finaliza solicitarea. Încearcă din nou folosind un link nou.";
};

const showResult = ({
    success = true,
    label,
    title,
    message,
    link = "login.html",
    linkText = "Mergi la autentificare"
}) => {
    loading.hidden = true;
    passwordForm.hidden = true;
    result.hidden = false;
    result.classList.toggle("error", !success);
    resultIcon.textContent = success ? "✓" : "!";
    resultLabel.textContent = label;
    resultTitle.textContent = title;
    resultMessage.textContent = message;
    resultLink.href = link;
    resultLink.textContent = linkText;
};

const showError = (error) => showResult({
    success: false,
    label: "LINK INVALID",
    title: "Acțiunea nu a putut fi finalizată",
    message: errorMessageFor(error),
    link: mode === "resetPassword" ? "resetare-parola.html" : "login.html",
    linkText: mode === "resetPassword"
        ? "Solicită un link nou"
        : "Înapoi la autentificare"
});

const handleAction = async () => {
    if (!mode || !actionCode) {
        showError({ code: "auth/invalid-action-code" });
        return;
    }

    try {
        if (mode === "verifyEmail") {
            await applyActionCode(firebaseAuth, actionCode);
            showResult({
                label: "CONT CONFIRMAT",
                title: "Adresa de email a fost confirmată",
                message: "Contul tău RoCarvio este activ. Acum te poți autentifica.",
                link: "login.html?confirmare=finalizata",
                linkText: "Intră în cont"
            });
            return;
        }

        if (mode === "resetPassword") {
            const accountEmail = await verifyPasswordResetCode(firebaseAuth, actionCode);
            loading.hidden = true;
            passwordForm.hidden = false;
            accountText.textContent = `Setează o parolă nouă pentru ${accountEmail}.`;
            passwordInput.focus();
            return;
        }

        if (mode === "recoverEmail" || mode === "verifyAndChangeEmail") {
            await applyActionCode(firebaseAuth, actionCode);
            showResult({
                label: "EMAIL ACTUALIZAT",
                title: "Adresa de email a fost actualizată",
                message: "Modificarea a fost confirmată în siguranță.",
                link: "login.html",
                linkText: "Mergi la autentificare"
            });
            return;
        }

        showError({ code: "auth/invalid-action-code" });
    } catch (error) {
        showError(error);
    }
};

passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    feedback.hidden = true;

    if (passwordInput.value !== passwordConfirm.value) {
        feedback.hidden = false;
        feedback.className = "auth-feedback error";
        feedback.textContent = "Parolele introduse nu coincid.";
        passwordConfirm.focus();
        return;
    }

    const button = passwordForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
        await confirmPasswordReset(firebaseAuth, actionCode, passwordInput.value);
        resetProgressSteps.forEach((step) => {
            step.classList.remove("active");
            step.classList.add("done");
            step.removeAttribute("aria-current");
            step.textContent = "✓";
        });
        resetProgressLines.forEach((line) => line.classList.add("done"));
        showResult({
            label: "PAROLĂ ACTUALIZATĂ",
            title: "Parola a fost schimbată",
            message: "Acum te poți autentifica folosind parola nouă.",
            link: "login.html?parola=resetata",
            linkText: "Intră în cont"
        });
    } catch (error) {
        feedback.hidden = false;
        feedback.className = "auth-feedback error";
        feedback.textContent = errorMessageFor(error);
    } finally {
        button.disabled = false;
    }
});

document.querySelectorAll(".toggle-password").forEach((button) => {
    button.addEventListener("click", () => {
        const input = document.getElementById(button.dataset.target);
        const reveal = input.type === "password";
        input.type = reveal ? "text" : "password";
        button.textContent = reveal ? "Ascunde" : "Arată";
        button.setAttribute("aria-label", reveal ? "Ascunde parola" : "Arată parola");
    });
});

handleAction();
