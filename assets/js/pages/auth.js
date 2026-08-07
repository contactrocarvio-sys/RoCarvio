import { passwordStrengthScore } from "../services/account-validation.js";
(() => {
    const loginTab = document.getElementById("loginTab");
    const registerTab = document.getElementById("registerTab");
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");
    const registerPassword = document.getElementById("registerPassword");
    const strengthBar = document.getElementById("strengthBar");
    const passwordHint = document.getElementById("passwordHint");
    const dealerPlanField = document.getElementById("dealerPlanField");
    const dealerPlanSelect = document.getElementById("registerDealerPlan");
    const dealerBusinessFields = document.getElementById("dealerBusinessFields");
    const dealerCompanyName = document.getElementById("registerCompanyName");
    const dealerCompanyCui = document.getElementById("registerCompanyCui");
    const dealerDeclaration = document.getElementById("registerDealerDeclaration");
    const registerGoogle = document.getElementById("registerGoogle");

    const showForm = (formName) => {
        const showLogin = formName === "login";
        if (!loginForm || !registerForm) return;
        loginForm.hidden = !showLogin;
        registerForm.hidden = showLogin;
        loginForm.classList.toggle("active", showLogin);
        registerForm.classList.toggle("active", !showLogin);
        loginTab?.classList.toggle("active", showLogin);
        registerTab?.classList.toggle("active", !showLogin);
        loginTab?.setAttribute("aria-selected", String(showLogin));
        registerTab?.setAttribute("aria-selected", String(!showLogin));
    };

    loginTab?.addEventListener("click", () => showForm("login"));
    registerTab?.addEventListener("click", () => showForm("register"));

    const syncDealerPlan = () => {
        const isDealer = registerForm?.querySelector(
            'input[name="accountType"]:checked'
        )?.value === "dealer";
        if (dealerPlanField) {
            dealerPlanField.hidden = !isDealer;
            dealerPlanField.style.display = isDealer ? "grid" : "none";
        }
        if (dealerPlanSelect) {
            dealerPlanSelect.disabled = !isDealer;
            dealerPlanSelect.required = isDealer;
            if (!isDealer) dealerPlanSelect.value = "";
        }
        if (dealerBusinessFields) {
            dealerBusinessFields.hidden = !isDealer;
            dealerBusinessFields.style.display = isDealer ? "grid" : "none";
        }
        [dealerCompanyName, dealerCompanyCui, dealerDeclaration].forEach((field) => {
            if (!field) return;
            field.disabled = !isDealer;
            field.required = isDealer;
            if (!isDealer) {
                if (field.type === "checkbox") field.checked = false;
                else field.value = "";
            }
        });
        if (registerGoogle) {
            registerGoogle.disabled = isDealer;
            registerGoogle.title = isDealer
                ? "Contul dealer se creează momentan cu email și parolă, împreună cu datele profesionale."
                : "";
        }
    };
    registerForm?.querySelectorAll('input[name="accountType"]').forEach((choice) =>
        choice.addEventListener("change", syncDealerPlan)
    );

    const authParams = new URLSearchParams(window.location.search);
    const requestedAccountType = authParams.get("tip");
    const requestedDealerPlan =
        authParams.get("plan") || sessionStorage.getItem("rocarvioPendingDealerPlan");
    if (requestedAccountType === "dealer") {
        showForm("register");
        const dealerChoice = registerForm?.querySelector(
            'input[name="accountType"][value="dealer"]'
        );
        if (dealerChoice) dealerChoice.checked = true;
        if (
            dealerPlanSelect &&
            ["Start", "Pro", "Business"].includes(requestedDealerPlan)
        ) {
            dealerPlanSelect.value = requestedDealerPlan;
        }
    }
    syncDealerPlan();

    document.querySelectorAll(".toggle-password").forEach((button) => {
        button.addEventListener("click", () => {
            const input = document.getElementById(button.dataset.target);
            if (!input) return;
            const reveal = input.type === "password";
            input.type = reveal ? "text" : "password";
            button.textContent = reveal ? "Ascunde" : "Arată";
            button.setAttribute(
                "aria-label",
                reveal ? "Ascunde parola" : "Arată parola"
            );
        });
    });

    registerPassword?.addEventListener("input", () => {
        const score = passwordStrengthScore(registerPassword.value);
        if (strengthBar) {
            strengthBar.style.width = `${score * 25}%`;
            strengthBar.dataset.score = String(score);
        }
        if (passwordHint) {
            passwordHint.textContent = [
                "Folosește minimum 8 caractere, o literă mare și o cifră.",
                "Parolă slabă",
                "Parolă acceptabilă",
                "Parolă bună",
                "Parolă puternică"
            ][score];
        }
    });

    document.getElementById("forgotPassword")?.addEventListener("click", () => {
        window.location.href = "resetare-parola.html";
    });

})();
