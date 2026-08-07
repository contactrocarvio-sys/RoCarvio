import { loadLocalIdentity, normalizeEmailAddress } from "../services/local-session.js";
import { LISTING_LIFETIME_MS } from "../services/listing-lifecycle.js";
(() => {
    const { session, profile, sessionEmail } = loadLocalIdentity();
    const normalizeEmail = normalizeEmailAddress;
    if (!profile || !session || normalizeEmail(profile.email) !== sessionEmail) {
        const next = `${window.location.pathname.split("/").pop() || "adauga.html"}${window.location.search}`;
        window.location.replace(`login.html?next=${encodeURIComponent(next)}`);
        return;
    }

    const form = document.getElementById("publishForm");
    const yearInput = document.getElementById("an");
    const photoInput = document.getElementById("listingPhotos");
    const photoPreview = document.getElementById("photoPreview");
    const photoFeedback = document.getElementById("photoFeedback");
    const description = document.getElementById("descriereAnunt");
    const listingTitle = document.getElementById("titluAnunt");
    const titleMinimumHint = document.getElementById("titleMinimumHint");
    const descriptionMinimumHint = document.getElementById("descriptionMinimumHint");
    const digitsOnly = (value = "") => String(value).replace(/\D/g, "");
    const numericValue = (id) => Number(digitsOnly(document.getElementById(id)?.value || "")) || 0;
    const formatThousands = (value = "") => {
        const digits = digitsOnly(value);
        return digits
            ? new Intl.NumberFormat("ro-RO", { maximumFractionDigits: 0 }).format(Number(digits))
            : "";
    };

    const updateTextCounters = () => {
        const titleLength = listingTitle.value.length;
        const descriptionLength = description.value.length;
        document.getElementById("titleCount").textContent = titleLength;
        document.getElementById("descriptionCount").textContent = descriptionLength;
        titleMinimumHint?.classList.toggle("is-met", titleLength >= 5);
        descriptionMinimumHint?.classList.toggle("is-met", descriptionLength >= 10);
    };
    const publishFeedback = document.getElementById("publishFeedback");
    const brandSelect = document.getElementById("marca");
    const brandEquipmentGroup = document.getElementById("brandEquipmentGroup");
    const brandEquipmentTitle = document.getElementById("brandEquipmentTitle");
    const brandEquipmentOptions = document.getElementById("brandEquipmentOptions");
    const hasTuning = document.getElementById("hasTuning");
    const tuningFields = document.getElementById("tuningFields");
    const reviewPanel = document.getElementById("publishReview");
    const reviewScore = document.getElementById("reviewScore");
    const reviewTitle = document.getElementById("reviewTitle");
    const reviewSummary = document.getElementById("reviewSummary");
    const reviewChecks = document.getElementById("reviewChecks");
    const publishButton = document.getElementById("publishButton");
    const editListingId = new URLSearchParams(window.location.search).get("edit");
    let allStoredListings = [];
    try {
        allStoredListings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
    } catch {
        allStoredListings = [];
    }
    const editedListing = editListingId
        ? allStoredListings.find((listing) =>
            listing.id === editListingId && listing.ownerEmail === profile.email)
        : null;
    // ID-ul unui anunț nou se generează o singură dată pentru această pagină.
    // Astfel, o reluare după o eroare parțială nu poate crea copii ale aceluiași anunț.
    const draftListingId = editedListing?.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    let photos = [];
    let reviewed = false;
    let publishing = false;

    const brandPackages = {
        Audi: ["S-line Exterior", "S-line Interior", "S-line Competition", "Audi Sport", "Black Optics", "Quattro"],
        BMW: ["M Sport", "M Sport Pro", "M Performance", "Shadow Line", "XDrive"],
        "Mercedes-Benz": ["AMG Line Exterior", "AMG Line Interior", "Night Package", "AMG Performance", "4MATIC"],
        Volkswagen: ["R-Line Exterior", "R-Line Interior", "GTI", "GTE", "4MOTION"],
        Škoda: ["Sportline", "Monte Carlo", "Laurin & Klement", "RS"],
        Seat: ["FR", "Xcellence", "Cupra Line"],
        Cupra: ["VZ", "VZ Performance", "Tribe Edition"],
        Ford: ["ST-Line", "ST-Line X", "ST", "Vignale"],
        Hyundai: ["N Line", "N Performance", "Premium"],
        Kia: ["GT Line", "GT", "X-Line"],
        Renault: ["Esprit Alpine", "R.S. Line", "Initiale Paris"],
        Peugeot: ["GT Line", "GT", "Peugeot Sport Engineered"],
        Toyota: ["GR Sport", "GR Performance", "Executive"],
        Volvo: ["R-Design", "Polestar Engineered", "Inscription"],
        Porsche: ["SportDesign", "GTS Interior", "Chrono Sport", "PASM"],
    };

    const renderBrandPackages = () => {
        const packages = brandPackages[brandSelect.value] || [];
        brandEquipmentOptions.replaceChildren();
        brandEquipmentGroup.hidden = packages.length === 0;
        if (!packages.length) return;

        brandEquipmentTitle.textContent = `Pachete și versiuni ${brandSelect.value}`;
        packages.forEach((packageName) => {
            const label = document.createElement("label");
            const input = document.createElement("input");
            input.type = "checkbox";
            input.name = "dotari";
            input.value = packageName;
            label.append(input, document.createTextNode(packageName));
            brandEquipmentOptions.appendChild(label);
        });
    };

    brandSelect.addEventListener("change", renderBrandPackages);
    renderBrandPackages();

    const updateTuningFields = () => {
        const enabled = hasTuning.value === "yes";
        tuningFields.hidden = !enabled;
        ["tuningStage", "tunedPower", "tuningDescription"].forEach((id) => {
            document.getElementById(id).required = enabled;
        });
    };
    hasTuning.addEventListener("change", updateTuningFields);
    updateTuningFields();

    const fillEditForm = () => {
        if (!editListingId) return;
        if (!editedListing) {
            window.location.replace("cont.html#anunturile-mele");
            return;
        }
        document.getElementById("publishHeroKicker").textContent = "EDITEAZĂ ANUNȚUL";
        document.getElementById("publishHeroTitle").textContent = "Actualizează informațiile mașinii tale.";
        publishButton.textContent = "Verifică și salvează modificările";
        const setValue = (id, value) => {
            const field = document.getElementById(id);
            if (field) field.value = value ?? "";
        };
        setValue("marca", editedListing.brand);
        brandSelect.dispatchEvent(new Event("change"));
        setValue("model", editedListing.model);
        setValue("an", editedListing.year);
        setValue("kilometraj", formatThousands(editedListing.mileage));
        setValue("combustibil", editedListing.fuel);
        setValue("cutie", editedListing.transmission);
        setValue("putere", editedListing.power);
        setValue("capacitateMotor", formatThousands(editedListing.engineCapacity ?? editedListing.capacitateMotor));
        setValue("normaPoluare", editedListing.emissionStandard ?? editedListing.normaPoluare);
        setValue("caroserie", editedListing.body);
        setValue("culoare", editedListing.color);
        setValue("vin", editedListing.vin);
        setValue("alteDotari", editedListing.otherEquipment);
        setValue("pretAnunt", formatThousands(editedListing.price));
        setValue("monedaAnunt", editedListing.currency);
        setValue("judetAnunt", editedListing.county);
        setValue("localitate", editedListing.city);
        setValue("titluAnunt", editedListing.title);
        document.getElementById("titleCount").textContent = editedListing.title?.length || 0;
        setValue("descriereAnunt", editedListing.description);
        setValue("telefonAnunt", editedListing.phone);
        setValue("emailAnunt", editedListing.email);
        document.getElementById("descriptionCount").textContent = editedListing.description?.length || 0;
        updateTextCounters();
        document.querySelectorAll('input[name="dotari"]').forEach((input) => {
            input.checked = (editedListing.equipment || []).includes(input.value);
        });
        if (editedListing.tuning) {
            setValue("hasTuning", "yes");
            updateTuningFields();
            setValue("tuningStage", editedListing.tuning.stage);
            setValue("tunedPower", editedListing.tuning.power);
            setValue("tuningShop", editedListing.tuning.shop);
            setValue("tuningDocuments", editedListing.tuning.documents);
            setValue("tuningApproved", editedListing.tuning.approved);
            setValue("tuningDescription", editedListing.tuning.description);
        }
        const editedPhotos = Array.isArray(editedListing.photos)
            ? editedListing.photos.filter((source) => typeof source === "string" && source.trim())
            : [];
        const savedMainPhoto = typeof editedListing.mainPhoto === "string"
            ? editedListing.mainPhoto.trim()
            : "";
        photos = savedMainPhoto
            ? [savedMainPhoto, ...editedPhotos.filter((source) => source !== savedMainPhoto)]
            : editedPhotos;
        renderPhotos();
    };

    if (yearInput) yearInput.max = String(new Date().getFullYear());
    document.getElementById("emailAnunt").value = profile.email;

    const MAX_PHOTO_FILE_SIZE = 15 * 1024 * 1024;
    const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

    const loadPhotoSource = async (file) => {
        if ("createImageBitmap" in window) {
            try {
                const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
                return {
                    width: bitmap.width,
                    height: bitmap.height,
                    draw: (context, x, y, width, height) => context.drawImage(bitmap, x, y, width, height),
                    close: () => bitmap.close()
                };
            } catch {
                // Unele browsere nu acceptă opțiunea imageOrientation; folosim fallback-ul de mai jos.
            }
        }

        return new Promise((resolve, reject) => {
            const objectUrl = URL.createObjectURL(file);
            const image = new Image();
            image.onload = () => resolve({
                width: image.naturalWidth,
                height: image.naturalHeight,
                draw: (context, x, y, width, height) => context.drawImage(image, x, y, width, height),
                close: () => URL.revokeObjectURL(objectUrl)
            });
            image.onerror = () => {
                URL.revokeObjectURL(objectUrl);
                reject(new Error("Fotografia nu a putut fi citită."));
            };
            image.src = objectUrl;
        });
    };

    const resizeImage = async (file) => {
        if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
            throw new Error("Format neacceptat. Folosește JPG, PNG sau WEBP.");
        }
        if (file.size > MAX_PHOTO_FILE_SIZE) {
            throw new Error("O fotografie depășește limita de 15 MB.");
        }

        const source = await loadPhotoSource(file);
        try {
            // Păstrăm fotografia exact în proporția originală. O redimensionăm doar pentru
            // încărcare rapidă și economie de spațiu, fără crop, benzi sau deformare.
            const maxLongEdge = 1600;
            const scale = Math.min(1, maxLongEdge / Math.max(source.width, source.height));
            const targetWidth = Math.max(1, Math.round(source.width * scale));
            const targetHeight = Math.max(1, Math.round(source.height * scale));
            const canvas = document.createElement("canvas");
            canvas.width = targetWidth;
            canvas.height = targetHeight;
            const context = canvas.getContext("2d", { alpha: false });
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = "high";
            context.fillStyle = "#090b0d";
            context.fillRect(0, 0, targetWidth, targetHeight);
            source.draw(context, 0, 0, targetWidth, targetHeight);

            const webp = canvas.toDataURL("image/webp", 0.8);
            const data = webp.startsWith("data:image/webp")
                ? webp
                : canvas.toDataURL("image/jpeg", 0.82);
            return {
                data,
                width: targetWidth,
                height: targetHeight,
                portrait: source.height > source.width
            };
        } finally {
            source.close?.();
        }
    };

    const renderPhotos = () => {
        reviewed = false;
        reviewPanel.hidden = true;
        publishButton.textContent = editedListing ? "Verifică și salvează modificările" : "Verifică și publică anunțul";
        photoPreview.replaceChildren();
        photos.forEach((source, index) => {
            const item = document.createElement("div");
            if (index === 0) item.classList.add("primary");
            const image = document.createElement("img");
            image.src = source;
            image.alt = `Fotografia ${index + 1}`;
            const badge = document.createElement("span");
            badge.textContent = index === 0 ? "Principală" : `${index + 1}`;
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "photo-remove-button";
            remove.textContent = "×";
            remove.setAttribute("aria-label", `Șterge fotografia ${index + 1}`);
            remove.addEventListener("click", () => {
                photos.splice(index, 1);
                renderPhotos();
            });

            item.append(image, badge);
            if (index > 0) {
                const makePrimary = document.createElement("button");
                makePrimary.type = "button";
                makePrimary.className = "photo-primary-button";
                makePrimary.textContent = "Setează principală";
                makePrimary.addEventListener("click", () => {
                    const [selectedPhoto] = photos.splice(index, 1);
                    photos.unshift(selectedPhoto);
                    renderPhotos();
                    photoFeedback.hidden = false;
                    photoFeedback.className = "publish-field-feedback success";
                    photoFeedback.textContent = "Fotografia principală a fost actualizată.";
                });
                item.appendChild(makePrimary);
            }
            item.appendChild(remove);
            photoPreview.appendChild(item);
        });
    };

    photoInput.addEventListener("change", async () => {
        const selected = [...photoInput.files];
        photoFeedback.hidden = false;
        if (photos.length + selected.length > 8) {
            photoFeedback.className = "publish-field-feedback error";
            photoFeedback.textContent = "Poți adăuga maximum 8 fotografii.";
            photoInput.value = "";
            return;
        }
        photoFeedback.className = "publish-field-feedback";
        photoFeedback.textContent = "Optimizăm fotografiile fără să le tăiem sau să le deformăm...";
        try {
            const optimized = await Promise.all(selected.map(resizeImage));
            const hadPhotos = photos.length > 0;
            photos.push(...optimized.map((item) => item.data));
            renderPhotos();
            const firstNewPhotoIsPortrait = !hadPhotos && optimized[0]?.portrait;
            const portraitCount = optimized.filter((item) => item.portrait).length;
            photoFeedback.className = firstNewPhotoIsPortrait
                ? "publish-field-feedback warning"
                : "publish-field-feedback success";
            photoFeedback.textContent = firstNewPhotoIsPortrait
                ? `${photos.length} fotografii adăugate. Prima este verticală; va fi afișată complet în anunț, însă pentru fotografia principală recomandăm una orizontală 4:3.`
                : `${photos.length} ${photos.length === 1 ? "fotografie optimizată" : "fotografii optimizate"}, păstrate în proporția originală${portraitCount ? `, inclusiv ${portraitCount} verticale` : ""}.`;
        } catch (error) {
            photoFeedback.className = "publish-field-feedback error";
            photoFeedback.textContent = error?.message || "Una dintre fotografii nu a putut fi citită.";
        }
        photoInput.value = "";
    });

    description.addEventListener("input", () => {
        updateTextCounters();
        description.style.height = "auto";
        description.style.height = `${description.scrollHeight}px`;
    });
    listingTitle.addEventListener("input", updateTextCounters);

    form.addEventListener("input", () => {
        if (!reviewed) return;
        reviewed = false;
        reviewPanel.hidden = true;
        publishButton.textContent = editedListing ? "Verifică și salvează modificările" : "Verifică și publică anunțul";
    });

    const automaticReview = () => {
        const value = (id) => document.getElementById(id).value.trim();
        const errors = [];
        const warnings = [];
        const passed = [];
        const price = numericValue("pretAnunt");
        const mileage = numericValue("kilometraj");
        const year = Number(value("an"));
        const vin = value("vin").replace(/\s/g, "").toUpperCase();
        const phoneDigits = value("telefonAnunt").replace(/\D/g, "");
        const normalizeModerationText = (text) => text
            .toLocaleLowerCase("ro")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/0/g, "o")
            .replace(/[1!]/g, "i")
            .replace(/3/g, "e")
            .replace(/4/g, "a")
            .replace(/5/g, "s")
            .replace(/7/g, "t");
        const blockedWords = new Set([
            "pula", "pulii", "pizda", "pizde", "muie", "futut", "fututa", "futu",
            "curva", "curve", "javra", "jegos", "handicapat", "retardat",
        ]);
        const moderationFields = [
            value("titluAnunt"),
            value("descriereAnunt"),
            value("alteDotari"),
            hasTuning.value === "yes" ? value("tuningDescription") : "",
        ];
        const containsOffensiveLanguage = moderationFields.some((text) =>
            normalizeModerationText(text)
                .split(/[^a-z]+/)
                .some((word) => blockedWords.has(word)));
        if (containsOffensiveLanguage) {
            errors.push("Elimină limbajul ofensator sau jignitor din textul anunțului.");
        }

        if (!photos.length) errors.push("Adaugă cel puțin o fotografie.");
        else if (photos.length < 3) warnings.push("Recomandăm minimum 3 fotografii pentru mai multă încredere.");
        else passed.push(`${photos.length} fotografii pregătite.`);

        if (value("titluAnunt").length < 5) errors.push("Titlul anunțului trebuie să aibă minimum 5 caractere.");
        else if (value("titluAnunt").length < 15) warnings.push("Titlul este scurt; adaugă modelul și un avantaj important.");
        else passed.push("Titlul este suficient de clar.");

        if (value("descriereAnunt").length < 100) warnings.push("Descrierea este scurtă; menționează istoricul, starea și eventualele defecte.");
        else passed.push("Descrierea oferă suficiente informații de bază.");

        if (price <= 0) errors.push("Introdu un preț mai mare decât 0.");
        else if (price < 500) warnings.push("Prețul introdus este neobișnuit de mic. Verifică suma și moneda.");
        else if (price > 1000000) warnings.push("Prețul introdus este neobișnuit de mare. Verifică suma și moneda.");
        else passed.push("Prețul se află într-un interval acceptat.");

        if (mileage > 2000000) {
            errors.push("Kilometrajul nu poate depăși 2.000.000 km.");
        } else if (mileage === 0 && year < new Date().getFullYear()) {
            warnings.push("Kilometrajul este 0 pentru o mașină care nu este din anul curent.");
        } else {
            passed.push("Kilometrajul și anul au fost completate.");
        }

        if (vin && (vin.length !== 17 || /[IOQ]/.test(vin))) {
            errors.push("Seria VIN trebuie să aibă 17 caractere și să nu conțină literele I, O sau Q.");
        } else if (vin) {
            passed.push("Formatul seriei VIN este valid.");
        }

        if (phoneDigits.length < 10) errors.push("Numărul de telefon pare incomplet.");
        else passed.push("Datele de contact sunt completate.");

        if (hasTuning.value === "yes" && value("tuningDocuments") === "Nu sunt disponibile") {
            warnings.push("Ai declarat modificări, dar nu există documente justificative.");
        }
        if (hasTuning.value === "yes" && ["Nu", "Nu știu"].includes(value("tuningApproved"))) {
            warnings.push("Verifică situația omologării modificărilor înainte de vânzare.");
        }

        // Titlul este conținut descriptiv, nu identificator. Două vehicule diferite
        // pot avea în mod legitim același titlu; identitatea anunțului este dată de ID.
        passed.push("Titlul anunțului este valid.");

        return { errors, warnings, passed };
    };

    const showReview = ({ errors, warnings, passed }) => {
        reviewChecks.replaceChildren();
        reviewScore.textContent = errors.length
            ? "CORECTEAZĂ"
            : warnings.length
                ? "RECOMANDĂRI"
                : "VERIFICAT";
        reviewScore.className = `publish-review-score ${errors.length ? "bad" : warnings.length ? "warning" : "good"}`;
        reviewTitle.textContent = errors.length ? "Anunțul necesită corecturi" : "Anunțul poate fi publicat";
        reviewSummary.textContent = errors.length
            ? `${errors.length} probleme trebuie rezolvate înainte de publicare.`
            : warnings.length
                ? `Verificarea a trecut, cu ${warnings.length} recomandări.`
                : "Toate verificările au fost trecute.";

        const reviewItems = [
            ...errors.map((text) => ({ text, type: "error", icon: "×" })),
            ...warnings.map((text) => ({ text, type: "warning", icon: "•" })),
        ];
        if (!reviewItems.length) {
            reviewItems.push({
                text: "Informațiile obligatorii au fost completate corect.",
                type: "success",
                icon: "✓"
            });
        }
        reviewItems.forEach((check) => {
            const item = document.createElement("li");
            item.className = check.type;
            const icon = document.createElement("b");
            icon.textContent = check.icon;
            item.append(icon, document.createTextNode(check.text));
            reviewChecks.appendChild(item);
        });
        reviewPanel.hidden = false;
        reviewPanel.scrollIntoView({ behavior: "smooth", block: "center" });
    };

    const requiredFieldNames = {
        marca: "Marca",
        model: "Modelul",
        an: "Anul fabricației",
        kilometraj: "Kilometrajul",
        combustibil: "Combustibilul",
        cutie: "Cutia de viteze",
        putere: "Puterea",
        caroserie: "Caroseria",
        pretAnunt: "Prețul",
        monedaAnunt: "Moneda",
        judetAnunt: "Județul",
        localitate: "Localitatea",
        titluAnunt: "Titlul anunțului",
        descriereAnunt: "Descrierea",
        telefonAnunt: "Telefonul",
        emailAnunt: "Adresa de email",
        tuningStage: "Nivelul modificărilor",
        tunedPower: "Puterea declarată după modificări",
        tuningDescription: "Descrierea modificărilor",
    };

    publishButton.addEventListener("click", (event) => {
        const invalidFields = [...form.elements].filter((field) =>
            typeof field.checkValidity === "function" && !field.checkValidity());
        if (!invalidFields.length) return;
        event.preventDefault();
        reviewed = false;
        const missingNames = [...new Set(invalidFields.map((field) =>
            requiredFieldNames[field.id] || field.name || "Un câmp obligatoriu"))];
        const errors = missingNames.map((name) => `Completează corect: ${name}.`);
        if (!photos.length) errors.unshift("Adaugă cel puțin o fotografie.");
        showReview({ errors, warnings: [], passed: [] });
        publishFeedback.hidden = false;
        publishFeedback.className = "publish-feedback error";
        publishFeedback.textContent =
            `Mai trebuie completate ${missingNames.length} ${missingNames.length === 1 ? "câmp" : "câmpuri"}. Verifică raportul de mai sus.`;
        publishButton.textContent = editedListing
            ? "Verifică și salvează modificările"
            : "Verifică și publică anunțul";
    });

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (publishing) return;
        publishFeedback.hidden = false;
        if (!reviewed) {
            const review = automaticReview();
            showReview(review);
            if (review.errors.length) {
                publishFeedback.className = "publish-feedback error";
                publishFeedback.textContent = "Corectează problemele din raport și verifică din nou anunțul.";
                return;
            }
            reviewed = true;
            publishFeedback.className = "publish-feedback success";
            publishFeedback.textContent = editedListing
                ? "Verificarea a fost finalizată. Se salvează modificările..."
                : "Verificarea a fost finalizată. Se publică anunțul...";
        }

        publishing = true;
        publishButton.disabled = true;
        publishButton.textContent = editedListing ? "Se salvează..." : "Se publică...";
        const value = (id) => document.getElementById(id).value.trim();
        const listing = {
            id: draftListingId,
            ownerEmail: profile.email,
            ownerName: `${profile.firstName} ${profile.lastName}`.trim(),
            title: value("titluAnunt"),
            brand: value("marca"),
            model: value("model"),
            year: Number(value("an")),
            mileage: numericValue("kilometraj"),
            fuel: value("combustibil"),
            transmission: value("cutie"),
            power: Number(value("putere")),
            engineCapacity: numericValue("capacitateMotor") || null,
            emissionStandard: value("normaPoluare"),
            body: value("caroserie"),
            color: value("culoare"),
            vin: value("vin"),
            equipment: [...document.querySelectorAll('input[name="dotari"]:checked')]
                .map((input) => input.value),
            otherEquipment: value("alteDotari"),
            tuning: hasTuning.value === "yes" ? {
                stage: value("tuningStage"),
                power: Number(value("tunedPower")),
                shop: value("tuningShop"),
                documents: value("tuningDocuments"),
                approved: value("tuningApproved"),
                description: value("tuningDescription"),
            } : null,
            price: numericValue("pretAnunt"),
            currency: value("monedaAnunt"),
            county: value("judetAnunt"),
            city: value("localitate"),
            description: value("descriereAnunt"),
            phone: value("telefonAnunt"),
            email: value("emailAnunt"),
            photos,
            // Prima fotografie din listă este cea aleasă ca principală.
            mainPhoto: photos[0] || "",
            mainPhotoIndex: 0,
            status: editedListing?.status || "Activ",
            createdAt: editedListing?.createdAt || new Date().toISOString(),
            expiresAt: editedListing?.expiresAt || new Date(Date.now() + LISTING_LIFETIME_MS).toISOString(),
            promotedUntil: editedListing?.promotedUntil || null,
            updatedAt: new Date().toISOString(),
        };

        try {
            const firebaseApi = window.RoCarvioFirebase || await new Promise((resolve, reject) => {
                const timeout = window.setTimeout(
                    () => reject(new Error("Conexiunea cu Firebase nu a fost inițializată.")),
                    10000
                );
                window.addEventListener("rocarviofirebasebridge", (bridgeEvent) => {
                    window.clearTimeout(timeout);
                    resolve(bridgeEvent.detail);
                }, { once: true });
            });
            const savedListing = await firebaseApi.saveListing(listing);
            listing.photos = savedListing.photos;
            listing.mainPhoto = savedListing.mainPhoto || savedListing.photos?.[0] || "";
            listing.mainPhotoIndex = 0;
            listing.ownerUid = savedListing.ownerUid;
            listing.updatedAt = savedListing.updatedAt;

            const listings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
            const listingForCache = { ...savedListing };
            // mainPhoto este deja în Firestore și este și prima intrare din photos;
            // nu o duplicăm în localStorage, unde spațiul este limitat.
            delete listingForCache.mainPhoto;
            if (editedListing) {
                const listingIndex = listings.findIndex((item) => item.id === editedListing.id);
                if (listingIndex !== -1) listings[listingIndex] = listingForCache;
            } else {
                listings.unshift(listingForCache);
            }
            try {
                localStorage.setItem("rocarvioLocalListings", JSON.stringify(listings));
            } catch (cacheError) {
                console.warn("RoCarvio cache local plin; anunțul rămâne disponibil în sesiunea curentă.", cacheError);
                try { localStorage.removeItem("rocarvioRecentlyViewedByUser"); } catch {}
            }
            try {
                localStorage.setItem("rocarvioLastPublishConfirmation", JSON.stringify({
                    listingId: listing.id,
                    ownerEmail: listing.ownerEmail,
                    title: listing.title,
                    email: listing.email,
                    createdAt: listing.createdAt,
                    emailSent: false,
                    action: editedListing ? "updated" : "published",
                }));
            } catch {}
            publishFeedback.className = "publish-feedback success";
            publishFeedback.textContent = editedListing
                ? "Modificările au fost salvate. Te trimitem la anunțurile tale..."
                : "Anunțul a fost publicat. Te trimitem la anunțurile tale...";
            window.setTimeout(() => window.location.href = "cont.html#anunturile-mele", 900);
        } catch (error) {
            console.error("RoCarvio publicare Firebase:", error);
            publishing = false;
            publishButton.disabled = false;
            publishButton.textContent = editedListing
                ? "Confirmă salvarea modificărilor"
                : "Confirmă publicarea";
            publishFeedback.className = "publish-feedback error";
            const message = String(error?.message || "").trim();
            publishFeedback.textContent = message
                ? `Anunțul nu a putut fi publicat: ${message}`
                : "Anunțul nu a putut fi publicat. Verifică internetul și încearcă din nou.";
        }
    });

    fillEditForm();
    updateTextCounters();
})();
