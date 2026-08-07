import { addDoc, collection, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseDb } from "../firebase/config.js";

const form = document.getElementById("newsletterForm");
const emailInput = document.getElementById("newsletterEmail");
const feedback = document.getElementById("newsletterFeedback");

if (form && emailInput && feedback) {
    const showFeedback = (message, type) => {
        feedback.hidden = false;
        feedback.className = `newsletter-feedback ${type}`;
        feedback.textContent = message;
    };
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const email = emailInput.value.trim().toLowerCase();
        if (!emailInput.checkValidity()) {
            showFeedback("Introdu o adresă de email validă.", "error");
            emailInput.focus();
            return;
        }
        const submitButton = form.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        try {
            await addDoc(collection(firebaseDb, "newsletterSubscriptions"), {
                email, consent: true, source: "homepage", createdAt: serverTimestamp()
            });
            form.reset();
            showFeedback("Te-ai abonat cu succes.", "success");
        } catch (error) {
            console.error("RoCarvio newsletter subscription:", error);
            showFeedback("Abonarea nu a putut fi salvată. Încearcă din nou.", "error");
        } finally {
            submitButton.disabled = false;
        }
    });
}
