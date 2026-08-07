const AUTH_EMAIL_ENDPOINT =
    "https://script.google.com/macros/s/AKfycbx4H7WH-qv9dTGnlzlrC9E1zEpBt5ZeW9uCYLE86KclRHR0RY88u9BtCkJHMw-_E_d2/exec";

const emailForm = document.getElementById("resetEmailForm");
const emailInput = document.getElementById("resetEmail");
const feedback = document.getElementById("resetEmailFeedback");
const progressSteps = [...document.querySelectorAll(".reset-progress span")];
const progressLines = [...document.querySelectorAll(".reset-progress i")];
const success = document.getElementById("resetSuccess");
const successMessage = document.getElementById("resetSuccessMessage");
const changeEmailButton = document.getElementById("resetChangeEmail");

const requestedEmail = new URLSearchParams(window.location.search).get("email");
if (requestedEmail) emailInput.value = requestedEmail;

const messages = {
    "auth/invalid-email": "Adresa de email nu este validă.",
    "auth/too-many-requests": "Ai făcut prea multe încercări. Încearcă din nou mai târziu."
};

const setCurrentStep = (step) => {
    progressSteps.forEach((item, index) => {
        const itemStep = index + 1;
        item.classList.toggle("done", itemStep < step);
        item.classList.toggle("active", itemStep === step);
        if (itemStep === step) item.setAttribute("aria-current", "step");
        else item.removeAttribute("aria-current");
        item.textContent = itemStep < step ? "✓" : String(itemStep);
    });
    progressLines.forEach((line, index) => {
        line.classList.toggle("done", index + 1 < step);
    });
};

emailForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = emailInput.value.trim().toLowerCase();
    const button = emailForm.querySelector('button[type="submit"]');
    button.disabled = true;
    feedback.hidden = true;

    try {
        await fetch(AUTH_EMAIL_ENDPOINT, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "text/plain;charset=UTF-8" },
            body: JSON.stringify({
                action: "sendPasswordResetEmail",
                email
            })
        });
        emailForm.hidden = true;
        success.hidden = false;
        setCurrentStep(2);
        successMessage.textContent =
            `Dacă există un cont pentru ${email}, vei primi un link securizat. Deschide-l pentru a continua la pasul 3 și verifică și folderul Spam.`;
    } catch (error) {
        feedback.hidden = false;
        feedback.className = "auth-feedback error";
        feedback.textContent = messages[error?.code]
            || "Nu am putut trimite emailul de resetare. Verifică adresa și încearcă din nou.";
    } finally {
        button.disabled = false;
    }
});

changeEmailButton.addEventListener("click", () => {
    success.hidden = true;
    emailForm.hidden = false;
    setCurrentStep(1);
    emailInput.focus();
    emailInput.select();
});
