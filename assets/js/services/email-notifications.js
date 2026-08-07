(() => {
    const ENDPOINT = "https://script.google.com/macros/s/AKfycbx4H7WH-qv9dTGnlzlrC9E1zEpBt5ZeW9uCYLE86KclRHR0RY88u9BtCkJHMw-_E_d2/exec";

    const notify = async ({ subject, category, message, userEmail = "", details = {} }) => {
        const extraDetails = Object.entries(details)
            .map(([label, value]) => `${label}: ${value || "—"}`)
            .join("\n");

        await fetch(ENDPOINT, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "text/plain;charset=UTF-8" },
            body: JSON.stringify({
                subject,
                category,
                message: [message, extraDetails].filter(Boolean).join("\n\n"),
                userEmail,
                page: window.location.href
            })
        });
    };

    window.RoCarvioEmail = { notify };
})();
