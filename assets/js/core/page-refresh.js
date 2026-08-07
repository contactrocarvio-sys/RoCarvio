(() => {
    // Firebase sincronizează datele în fundal. Pagina nu trebuie reîncărcată
    // automat la fiecare actualizare, deoarece acest lucru poate crea o buclă
    // de refresh pe paginile de cont și profil.
    window.addEventListener("rocarviofirebasechange", (event) => {
        const resource = event.detail?.resource;
        const refreshable = [
            "listings",
            "reviews",
            "userData",
            "messages",
            "transactions",
            "publicProfile"
        ].includes(resource);

        if (!refreshable || !event.detail?.changed) return;

        // Anunțăm componentele paginii că datele s-au schimbat, fără reload.
        window.dispatchEvent(new CustomEvent("rocarviofirebaseupdated", {
            detail: event.detail
        }));
    });
})();
