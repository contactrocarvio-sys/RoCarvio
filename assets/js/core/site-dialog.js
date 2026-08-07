import { lockPageForModal, unlockPageForModal } from "./modal-scroll-lock.js";

let dialog;
let activeRequest = null;
const pendingRequests = [];

const ensureDialog = () => {
    if (dialog) return dialog;

    dialog = document.createElement("div");
    dialog.className = "listing-survey-modal";
    dialog.hidden = true;
    dialog.innerHTML = `
        <form aria-labelledby="siteDialogTitle" aria-modal="true" class="listing-survey-card" novalidate role="dialog">
            <button aria-label="Închide" class="listing-survey-close" type="button">×</button>
            <span>ROCARVIO</span>
            <h2 id="siteDialogTitle"></h2>
            <p></p>
            <label for="siteDialogDetails" hidden>
                Detalii
                <textarea id="siteDialogDetails" name="details" maxlength="500" rows="4"></textarea>
            </label>
            <div class="listing-survey-actions">
                <button class="site-dialog-cancel" type="button">Renunță</button>
                <button class="primary site-dialog-confirm" type="submit">Confirmă</button>
            </div>
        </form>
    `;
    document.body.append(dialog);

    const close = () => settleActive(null);
    dialog.querySelector(".listing-survey-close").addEventListener("click", close);
    dialog.querySelector(".site-dialog-cancel").addEventListener("click", close);
    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) close();
    });
    dialog.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        if (!activeRequest) return;
        const input = dialog.querySelector("textarea");
        if (activeRequest.type === "prompt") {
            const value = input.value.trim();
            if (activeRequest.required && !value) {
                input.focus();
                return;
            }
            settleActive(value || null);
            return;
        }
        settleActive(true);
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && activeRequest) settleActive(null);
    });
    return dialog;
};

const renderActiveRequest = () => {
    const modal = ensureDialog();
    const request = activeRequest;
    if (!request) return;

    const form = modal.querySelector("form");
    const title = modal.querySelector("h2");
    const message = modal.querySelector("p");
    const field = modal.querySelector("label");
    const input = modal.querySelector("textarea");
    const cancel = modal.querySelector(".site-dialog-cancel");
    const confirm = modal.querySelector(".site-dialog-confirm");

    title.textContent = request.title;
    message.textContent = request.message;
    field.hidden = request.type !== "prompt";
    input.value = "";
    input.placeholder = request.placeholder || "";
    input.required = request.required === true;
    cancel.hidden = request.type === "notice";
    cancel.textContent = request.cancelLabel;
    confirm.textContent = request.confirmLabel;
    form.querySelector(".listing-survey-actions").style.gridTemplateColumns =
        request.type === "notice" ? "1fr" : "";
    modal.hidden = false;
    lockPageForModal("site-dialog");
    window.requestAnimationFrame(() => {
        (request.type === "prompt" ? input : confirm).focus();
    });
};

const settleActive = (value) => {
    if (!activeRequest) return;
    const completed = activeRequest;
    activeRequest = null;
    dialog.hidden = true;
    unlockPageForModal("site-dialog");
    completed.resolve(value);
    const next = pendingRequests.shift();
    if (!next) return;
    activeRequest = next;
    renderActiveRequest();
};

const openDialog = (request) => new Promise((resolve) => {
    const queued = { ...request, resolve };
    if (activeRequest) {
        pendingRequests.push(queued);
        return;
    }
    activeRequest = queued;
    renderActiveRequest();
});

export const showSiteNotice = (message, options = {}) => openDialog({
    type: "notice",
    title: options.title || "RoCarvio",
    message,
    confirmLabel: options.confirmLabel || "Închide",
    cancelLabel: ""
});

export const confirmSiteAction = (message, options = {}) => openDialog({
    type: "confirm",
    title: options.title || "Confirmă acțiunea",
    message,
    confirmLabel: options.confirmLabel || "Confirmă",
    cancelLabel: options.cancelLabel || "Renunță"
}).then(Boolean);

export const promptSiteAction = (message, options = {}) => openDialog({
    type: "prompt",
    title: options.title || "Spune-ne mai multe",
    message,
    placeholder: options.placeholder || "",
    required: options.required !== false,
    confirmLabel: options.confirmLabel || "Trimite",
    cancelLabel: options.cancelLabel || "Renunță"
});
