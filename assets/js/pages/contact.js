import { addDoc, collection, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseDb } from "../firebase/config.js";

const form = document.getElementById("contactForm");
const message = document.getElementById("contactMessage");
const messageLength = document.getElementById("messageLength");
const feedback = document.getElementById("contactFeedback");
const reportButton = document.getElementById("reportProblem");
const reason = document.getElementById("contactReason");

message.addEventListener("input", () => {
    messageLength.textContent = message.value.length;
});

reportButton.addEventListener("click", () => {
    reason.value = "Siguranță sau tentativă de fraudă";
    reason.scrollIntoView({ behavior: "smooth", block: "center" });
    reason.focus();
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    feedback.hidden = true;
    const reference = `RC-${Date.now().toString().slice(-8)}`;
    const request = {
        reference,
        name: document.getElementById("contactName").value.trim(),
        email: document.getElementById("contactEmail").value.trim().toLowerCase(),
        phone: document.getElementById("contactPhone").value.trim(),
        reason: reason.value,
        message: message.value.trim(),
        createdAt: new Date().toISOString(),
        status: "new"
    };

    try {
        await Promise.all([
            addDoc(collection(firebaseDb, "contactRequests"), {
                ...request,
                firebaseCreatedAt: serverTimestamp()
            }),
            window.RoCarvioEmail?.notify({
                subject: `[RoCarvio] Solicitare nouă ${reference}: ${request.reason}`,
                category: "Formular de contact",
                message: request.message,
                userEmail: request.email,
                details: {
                    Referință: reference,
                    Nume: request.name,
                    Telefon: request.phone || "Nespecificat",
                    Motiv: request.reason
                }
            }) || Promise.reject(new Error("Serviciul de e-mail nu este disponibil."))
        ]);
        feedback.hidden = false;
        feedback.className = "contact-feedback success";
        feedback.textContent = `Solicitarea ${reference} a fost transmisă echipei RoCarvio.`;
        form.reset();
        messageLength.textContent = "0";
    } catch (error) {
        console.error("RoCarvio contact Firebase:", error);
        feedback.hidden = false;
        feedback.className = "contact-feedback error";
        feedback.textContent =
            "Solicitarea nu a putut fi transmisă. Verifică conexiunea și încearcă din nou.";
    } finally {
        submitButton.disabled = false;
    }
});
