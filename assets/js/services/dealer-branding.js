import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import { deleteField, doc, getDoc, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseAuth, firebaseDb } from "../firebase/config.js";
import { copyCanvas, encodeCanvasWithinLimit } from "./image-processing.js";
import { lockPageForModal, unlockPageForModal } from "../core/modal-scroll-lock.js";

const root = document.getElementById("dealerBranding");
if (root) {
  let currentUser = null;
  let remoteProfile = {};
  let editorState = null;
  let dragState = null;

  const fields = {
    logo: {
      url: "dealerLogoUrl",
      crop: "dealerLogoCrop",
      input: "dealerLogoInput",
      image: "dealerLogoPreview",
      empty: "dealerLogoEmpty",
      edit: "editDealerLogo",
      remove: "removeDealerLogo",
      uploadLabel: "dealerLogoUploadLabel",
      uploadText: "Încarcă logo",
      replaceText: "Înlocuiește logo-ul",
      width: 640,
      height: 640,
      quality: .84,
      maxLength: 240000,
      fit: "contain",
      background: "#11161a",
      originalMaxDimension: 1200,
      originalMaxLength: 260000
    },
    cover: {
      url: "dealerCoverUrl",
      crop: "dealerCoverCrop",
      input: "dealerCoverInput",
      image: "dealerCoverPreview",
      empty: "dealerCoverEmpty",
      edit: "editDealerCover",
      remove: "removeDealerCover",
      uploadLabel: "dealerCoverUploadLabel",
      uploadText: "Încarcă o copertă",
      replaceText: "Înlocuiește coperta",
      width: 1400,
      height: 490,
      quality: .82,
      maxLength: 360000,
      fit: "cover",
      background: "#0b0f12",
      originalMaxDimension: 1800,
      originalMaxLength: 480000
    }
  };

  const planNames = { Start: "RoCarvio Essential", Pro: "RoCarvio Performance", Business: "RoCarvio Signature" };
  const status = document.getElementById("dealerBrandingStatus");
  const editor = document.getElementById("dealerBrandingEditor");
  const editorTitle = document.getElementById("dealerBrandingEditorTitle");
  const editorHelp = document.getElementById("dealerBrandingEditorHelp");
  const editorFeedback = document.getElementById("dealerBrandingEditorFeedback");
  const imageDetails = document.getElementById("dealerBrandingImageDetails");
  const canvasShell = document.getElementById("dealerBrandingCanvasShell");
  const canvas = document.getElementById("dealerBrandingCanvas");
  const zoom = document.getElementById("dealerBrandingZoom");
  const positionX = document.getElementById("dealerBrandingPositionX");
  const positionY = document.getElementById("dealerBrandingPositionY");
  const zoomValue = document.getElementById("dealerBrandingZoomValue");
  const positionXValue = document.getElementById("dealerBrandingPositionXValue");
  const positionYValue = document.getElementById("dealerBrandingPositionYValue");
  const saveEditor = document.getElementById("saveDealerBrandingEditor");
  const zoomOutButton = document.getElementById("dealerBrandingZoomOut");
  const zoomInButton = document.getElementById("dealerBrandingZoomIn");
  const resetButton = document.getElementById("dealerBrandingReset");

  const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
  const formatBytes = (bytes) => {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
    return `${(value / 1024 / 1024).toFixed(1)} MB`;
  };
  const setStatus = (message, type = "") => {
    status.hidden = !message;
    status.textContent = message;
    status.className = `dealer-branding-status ${type}`.trim();
  };
  const setEditorFeedback = (message = "") => {
    editorFeedback.hidden = !message;
    editorFeedback.textContent = message;
  };
  const setBusy = (busy) => {
    root.querySelectorAll("input, button").forEach((control) => { control.disabled = busy; });
    saveEditor.disabled = busy;
    saveEditor.textContent = busy ? "Se salvează…" : "Salvează încadrarea";
  };
  const updateLocalProfile = (changes, removed = []) => {
    ["rocarvioLocalProfile", "rocarvioLocalProfiles"].forEach((key) => {
      try {
        const value = JSON.parse(localStorage.getItem(key) || "null");
        const update = (profile) => {
          if (!profile || (profile.uid !== currentUser.uid && String(profile.email || "").toLowerCase() !== String(currentUser.email || "").toLowerCase())) return;
          Object.assign(profile, changes);
          removed.forEach((field) => delete profile[field]);
        };
        if (Array.isArray(value)) value.forEach(update); else update(value);
        if (value) localStorage.setItem(key, JSON.stringify(value));
      } catch (error) {
        console.error("RoCarvio dealer branding local:", error);
      }
    });
  };

  const readOriginals = () => {
    try {
      return JSON.parse(localStorage.getItem("rocarvioDealerBrandingOriginals") || "{}");
    } catch {
      return {};
    }
  };
  const originalKey = (kind) => `${currentUser?.uid || currentUser?.email || "anon"}:${kind}`;
  const saveOriginal = (kind, data) => {
    try {
      const originals = readOriginals();
      if (data) originals[originalKey(kind)] = data;
      else delete originals[originalKey(kind)];
      localStorage.setItem("rocarvioDealerBrandingOriginals", JSON.stringify(originals));
    } catch (error) {
      console.warn("RoCarvio original branding local:", error);
    }
  };
  const getOriginal = (kind) => readOriginals()[originalKey(kind)] || "";

  const companyName = () => String(remoteProfile.companyName || remoteProfile.displayName || "Parcul tău auto").trim();
  const companyInitials = () => companyName().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "RC";
  const currentPlan = () => {
    const plan = remoteProfile.dealerSubscription?.plan || remoteProfile.dealerPlan || "Start";
    return planNames[plan] || planNames.Start;
  };

  const syncDealerHero = () => {
    if (remoteProfile.accountType !== "dealer") return;
    const heroImage = document.getElementById("profilePhoto");
    const heroInitials = document.getElementById("profileInitials");
    if (!heroImage || !heroInitials) return;
    const logoUrl = remoteProfile.dealerLogoUrl || "";

    let personalRecord = null;
    try {
      personalRecord = JSON.parse(localStorage.getItem("rocarvioProfilePhotos") || "{}")[currentUser?.email || ""] || null;
    } catch {
      personalRecord = null;
    }

    if (personalRecord?.data) {
      heroImage.alt = "Fotografia de profil";
      heroImage.src = personalRecord.data;
      heroImage.hidden = false;
      heroInitials.hidden = true;
      if (personalRecord.cropped) heroImage.removeAttribute("style");
      else {
        const settings = personalRecord.settings || { zoom: 1, x: 0, y: 0 };
        heroImage.style.transform = `translate(${-(Number(settings.x) || 0)}%, ${-(Number(settings.y) || 0)}%) scale(${Number(settings.zoom) || 1})`;
      }
    } else {
      heroImage.alt = "Logo-ul parcului auto";
      heroImage.removeAttribute("style");
      if (logoUrl) {
        heroImage.src = logoUrl;
        heroImage.hidden = false;
        heroInitials.hidden = true;
      } else {
        heroImage.hidden = true;
        heroImage.removeAttribute("src");
        heroInitials.hidden = false;
        heroInitials.textContent = companyInitials();
      }
    }

    window.dispatchEvent(new CustomEvent("rocarviodealerbrandingchange", {
      detail: { dealerLogoUrl: logoUrl, dealerCoverUrl: remoteProfile.dealerCoverUrl || "" }
    }));
  };

  const renderProfilePreview = () => {
    const cover = document.getElementById("dealerProfilePreviewCover");
    const coverEmpty = document.getElementById("dealerProfilePreviewCoverEmpty");
    const logo = document.getElementById("dealerProfilePreviewLogo");
    const initials = document.getElementById("dealerProfilePreviewInitials");
    const verified = document.getElementById("dealerProfilePreviewVerified");
    const verificationNote = document.getElementById("dealerProfilePreviewVerificationNote");
    const coverUrl = remoteProfile.dealerCoverUrl || "";
    const logoUrl = remoteProfile.dealerLogoUrl || "";
    cover.classList.toggle("has-image", Boolean(coverUrl));
    cover.style.backgroundImage = coverUrl
      ? `linear-gradient(180deg,rgba(5,7,8,.08),rgba(5,7,8,.58)),url("${coverUrl}")`
      : "";
    coverEmpty.hidden = Boolean(coverUrl);
    logo.hidden = !logoUrl;
    initials.hidden = Boolean(logoUrl);
    if (logoUrl) logo.src = logoUrl; else logo.removeAttribute("src");
    initials.textContent = companyInitials();
    document.getElementById("dealerProfilePreviewName").textContent = companyName();
    document.getElementById("dealerProfilePreviewMeta").textContent =
      ["Dealer auto", remoteProfile.companyAddress || ""].filter(Boolean).join(" · ");
    document.getElementById("dealerProfilePreviewPlan").textContent = `Plan · ${currentPlan()}`;
    const isVerified = remoteProfile.dealerVerified === true;
    verified.hidden = !isVerified;
    verificationNote.textContent = isVerified
      ? "Bifa aurie va apărea lângă numele companiei pe profil și în pagina fiecărui anunț."
      : "Bifa apare lângă numele companiei după verificarea contului de către administrator.";
  };

  const setLabelText = (label, text) => {
    const textNode = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
    if (textNode) textNode.nodeValue = text;
  };

  const render = () => {
    Object.values(fields).forEach((config) => {
      const image = document.getElementById(config.image);
      const empty = document.getElementById(config.empty);
      const edit = document.getElementById(config.edit);
      const removeButton = document.getElementById(config.remove);
      const label = document.getElementById(config.uploadLabel);
      const url = remoteProfile[config.url];
      image.hidden = !url;
      empty.hidden = Boolean(url);
      edit.hidden = !url;
      removeButton.hidden = !url;
      setLabelText(label, url ? config.replaceText : config.uploadText);
      if (url) image.src = url; else image.removeAttribute("src");
    });
    renderProfilePreview();
    syncDealerHero();
  };

  const loadImageElement = (source) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error("Imaginea nu este validă sau nu poate fi reeditată."));
    image.onload = () => resolve(image);
    if (typeof source === "string" && !source.startsWith("data:") && !source.startsWith("blob:")) {
      image.crossOrigin = "anonymous";
    }
    image.src = source;
  });

  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Imaginea nu a putut fi citită."));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });

  const readImage = async (source) => {
    if (source instanceof Blob) {
      if (!source.type.startsWith("image/")) throw new Error("Alege o imagine JPG, PNG sau WebP.");
      if (source.size > 25 * 1024 * 1024) throw new Error("Imaginea poate avea maximum 25 MB.");
      const dataUrl = await blobToDataUrl(source);
      const image = await loadImageElement(dataUrl);
      return {
        image,
        dataUrl,
        name: source.name || "fotografie",
        size: source.size || 0
      };
    }
    if (typeof source === "string" && source) {
      const image = await loadImageElement(source);
      return { image, dataUrl: source.startsWith("data:") ? source : "", name: "imagine salvată", size: 0 };
    }
    throw new Error("Imaginea nu a putut fi deschisă.");
  };


  const compressedOriginalDataUrl = (image, config) => {
    const maxDimension = config.originalMaxDimension;
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return encodeCanvasWithinLimit(canvas, { maxLength: config.originalMaxLength, initialQuality: .82 });
  };

  const drawCoverBackground = (context, image, config) => {
    if (config.fit !== "cover") return;
    const scale = Math.max(config.width / image.naturalWidth, config.height / image.naturalHeight) * 1.08;
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const x = (config.width - width) / 2;
    const y = (config.height - height) / 2;
    context.save();
    context.filter = "blur(22px) brightness(.48) saturate(.9)";
    context.globalAlpha = .9;
    context.drawImage(image, x, y, width, height);
    context.restore();
    context.fillStyle = "rgba(4,7,9,.22)";
    context.fillRect(0, 0, config.width, config.height);
  };

  const drawCrop = (targetCanvas, image, config) => {
    targetCanvas.width = config.width;
    targetCanvas.height = config.height;
    const context = targetCanvas.getContext("2d", { alpha: config.fit === "contain" });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.clearRect(0, 0, config.width, config.height);
    if (config.fit === "cover") {
      context.fillStyle = config.background;
      context.fillRect(0, 0, config.width, config.height);
      drawCoverBackground(context, image, config);
    }

    const magnification = Number(zoom.value) || 1;
    const baseScale = config.fit === "contain"
      ? Math.min(config.width / image.naturalWidth, config.height / image.naturalHeight)
      : Math.max(config.width / image.naturalWidth, config.height / image.naturalHeight);
    const scale = baseScale * magnification;
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    // 0 = imagine spre stânga/sus, 50 = centru, 100 = dreapta/jos.
    // Coordonatele reprezintă deplasarea imaginii, astfel încât aceasta urmează degetul.
    const rawHorizontal = Number(positionX.value);
    const rawVertical = Number(positionY.value);
    const horizontal = (clamp(Number.isFinite(rawHorizontal) ? rawHorizontal : 50, 0, 100) - 50) / 50;
    const vertical = (clamp(Number.isFinite(rawVertical) ? rawVertical : 50, 0, 100) - 50) / 50;
    const horizontalTravel = Math.abs(config.width - drawWidth) / 2;
    const verticalTravel = Math.abs(config.height - drawHeight) / 2;
    const offsetX = (config.width - drawWidth) / 2 + horizontal * horizontalTravel;
    const offsetY = (config.height - drawHeight) / 2 + vertical * verticalTravel;
    context.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
  };

  const positionLabel = (value, start, end) => {
    const number = Number(value);
    if (number <= 5) return start;
    if (number >= 95) return end;
    if (number >= 47 && number <= 53) return "Centru";
    return `${number}%`;
  };

  const updateEditorPreview = () => {
    if (!editorState) return;
    drawCrop(canvas, editorState.image, fields[editorState.kind]);
    zoomValue.textContent = `${Math.round(Number(zoom.value) * 100)}%`;
    positionXValue.textContent = positionLabel(positionX.value, "Stânga", "Dreapta");
    positionYValue.textContent = positionLabel(positionY.value, "Sus", "Jos");
  };

  const closeEditor = () => {
    if (editorState) document.getElementById(fields[editorState.kind].input).value = "";
    editorState = null;
    dragState = null;
    brandingPointers.clear();
    brandingGesture = null;
    editor.hidden = true;
    canvasShell.classList.remove("dragging");
    setEditorFeedback("");
    if (imageDetails) imageDetails.textContent = "";
    document.body.classList.remove("dealer-branding-editor-open");
    unlockPageForModal("dealer-branding-editor");
  };

  const openEditor = async (kind, source, reediting = false, settings = null) => {
    setStatus("");
    setEditorFeedback("");
    try {
      const loaded = await readImage(source);
      const config = fields[kind];
      let originalData = "";
      if (!reediting) {
        originalData = compressedOriginalDataUrl(loaded.image, config);
      } else if (typeof source === "string" && source.startsWith("data:")) {
        originalData = source;
      }
      editorState = { kind, image: loaded.image, reediting, originalData };
      const savedZoom = settings?.zoom == null ? 1 : Number(settings.zoom);
      const savedX = settings?.x == null ? 50 : Number(settings.x);
      const savedY = settings?.y == null ? 50 : Number(settings.y);
      const legacyCoordinates = settings?.coordinateVersion !== 2;
      const normalizedX = legacyCoordinates ? 100 - savedX : savedX;
      const normalizedY = legacyCoordinates ? 100 - savedY : savedY;
      zoom.value = String(clamp(Number.isFinite(savedZoom) ? savedZoom : 1, 1, 4));
      positionX.value = String(clamp(Number.isFinite(normalizedX) ? normalizedX : 50, 0, 100));
      positionY.value = String(clamp(Number.isFinite(normalizedY) ? normalizedY : 50, 0, 100));
      canvasShell.className = `dealer-branding-canvas-shell is-${kind}`;
      editorTitle.textContent = kind === "logo"
        ? (reediting ? "Editează și potrivește logo-ul" : "Încadrează logo-ul parcului")
        : (reediting ? "Editează și potrivește coperta" : "Încadrează fotografia de copertă");
      editorHelp.textContent = kind === "logo"
        ? "Trage emblema cu un deget. Folosește două degete sau butoanele +/− pentru mărire și micșorare."
        : "Trage coperta cu un deget. Folosește două degete sau butoanele +/− pentru mărire și micșorare.";
      if (imageDetails) {
        const target = `${config.width} × ${config.height} px`;
        const sourceSize = loaded.size ? ` · ${formatBytes(loaded.size)}` : "";
        imageDetails.textContent = `${loaded.name} · ${loaded.image.naturalWidth} × ${loaded.image.naturalHeight} px${sourceSize} · salvare finală ${target}`;
      }
      updateEditorPreview();
      editor.hidden = false;
      document.body.classList.add("dealer-branding-editor-open");
      lockPageForModal("dealer-branding-editor");
      document.getElementById("closeDealerBrandingEditor")?.focus({ preventScroll: true });
    } catch (error) {
      document.getElementById(fields[kind].input).value = "";
      setStatus(error.message || "Imaginea nu a putut fi deschisă.", "error");
    }
  };

  const croppedDataUrl = (kind) => {
    const config = fields[kind];
    const output = document.createElement("canvas");
    drawCrop(output, editorState.image, config);
    const dataUrl = encodeCanvasWithinLimit(output, { maxLength: config.maxLength, initialQuality: config.quality });
    if (!dataUrl) throw new Error("Imaginea nu a putut fi procesată.");
    return dataUrl;
  };

  const saveCroppedImage = async () => {
    if (!editorState || !currentUser) return;
    const { kind } = editorState;
    const config = fields[kind];
    setBusy(true);
    setEditorFeedback("");
    try {
      const dataUrl = croppedDataUrl(kind);
      const crop = {
        zoom: Number(zoom.value),
        x: Number(positionX.value),
        y: Number(positionY.value),
        coordinateVersion: 2
      };
      await setDoc(doc(firebaseDb, "dealerBranding", currentUser.uid), {
        uid: currentUser.uid,
        [config.url]: dataUrl,
        [config.crop]: crop,
        updatedAt: serverTimestamp()
      }, { merge: true });
      remoteProfile[config.url] = dataUrl;
      remoteProfile[config.crop] = crop;
      if (editorState.originalData) saveOriginal(kind, editorState.originalData);
      updateLocalProfile({ [config.url]: dataUrl, [config.crop]: crop });
      render();
      closeEditor();
      setStatus(kind === "logo"
        ? "Logo-ul parcului și noua încadrare au fost salvate."
        : "Coperta parcului și noua încadrare au fost salvate.", "success");
    } catch (error) {
      console.error("RoCarvio dealer branding upload:", error);
      const message = String(error?.message || "");
      setEditorFeedback(message.includes("permission") || message.includes("PERMISSION_DENIED")
        ? "Nu există permisiune de salvare pentru acest cont dealer. Publică și regulile Firestore din arhivă, apoi încearcă din nou."
        : (message || "Imaginea nu a putut fi salvată. Încearcă din nou."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (kind) => {
    const config = fields[kind];
    setBusy(true);
    setStatus("Se elimină imaginea…");
    try {
      await setDoc(doc(firebaseDb, "dealerBranding", currentUser.uid), {
        uid: currentUser.uid,
        [config.url]: deleteField(),
        [config.crop]: deleteField(),
        updatedAt: serverTimestamp()
      }, { merge: true });
      delete remoteProfile[config.url];
      delete remoteProfile[config.crop];
      saveOriginal(kind, "");
      updateLocalProfile({}, [config.url, config.crop]);
      render();
      setStatus("Imaginea a fost eliminată.", "success");
    } catch (error) {
      console.error("RoCarvio dealer branding remove:", error);
      setStatus("Imaginea nu a putut fi eliminată. Încearcă din nou.", "error");
    } finally {
      setBusy(false);
    }
  };

  Object.entries(fields).forEach(([kind, config]) => {
    document.getElementById(config.input).addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file && currentUser) openEditor(kind, file, false, null);
    });
    document.getElementById(config.edit).addEventListener("click", () => {
      const original = getOriginal(kind);
      const source = original || remoteProfile[config.url];
      const settings = original ? (remoteProfile[config.crop] || null) : null;
      if (source && currentUser) openEditor(kind, source, true, settings);
    });
    document.getElementById(config.remove).addEventListener("click", () => currentUser && remove(kind));
  });

  [zoom, positionX, positionY].forEach((control) => control.addEventListener("input", updateEditorPreview));

  const brandingPointers = new Map();
  let brandingGesture = null;
  const clampBrandingZoom = (value) => clamp(value, 1, 4);
  const brandingPointerDistance = (first, second) => Math.hypot(second.x - first.x, second.y - first.y);

  const beginBrandingGesture = () => {
    const pointers = [...brandingPointers.values()];
    if (pointers.length >= 2) {
      brandingGesture = {
        type: "pinch",
        distance: Math.max(1, brandingPointerDistance(pointers[0], pointers[1])),
        zoom: Number(zoom.value) || 1
      };
    } else if (pointers.length === 1) {
      brandingGesture = {
        type: "drag",
        startX: pointers[0].x,
        startY: pointers[0].y,
        positionX: Number.isFinite(Number(positionX.value)) ? Number(positionX.value) : 50,
        positionY: Number.isFinite(Number(positionY.value)) ? Number(positionY.value) : 50
      };
    } else {
      brandingGesture = null;
    }
  };

  canvasShell.addEventListener("pointerdown", (event) => {
    if (!editorState) return;
    brandingPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try { canvasShell.setPointerCapture(event.pointerId); } catch {}
    canvasShell.classList.add("dragging");
    beginBrandingGesture();
    event.preventDefault();
  });
  canvasShell.addEventListener("pointermove", (event) => {
    if (!brandingPointers.has(event.pointerId)) return;
    brandingPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pointers = [...brandingPointers.values()];
    if (pointers.length >= 2) {
      if (brandingGesture?.type !== "pinch") beginBrandingGesture();
      const distance = Math.max(1, brandingPointerDistance(pointers[0], pointers[1]));
      zoom.value = String(clampBrandingZoom(brandingGesture.zoom * distance / brandingGesture.distance).toFixed(2));
      updateEditorPreview();
      event.preventDefault();
      return;
    }
    if (pointers.length === 1) {
      if (brandingGesture?.type !== "drag") beginBrandingGesture();
      const rectangle = canvasShell.getBoundingClientRect();
      const deltaX = pointers[0].x - brandingGesture.startX;
      const deltaY = pointers[0].y - brandingGesture.startY;
      positionX.value = String(clamp(
        brandingGesture.positionX + (deltaX / Math.max(1, rectangle.width)) * 100,
        0,
        100
      ));
      positionY.value = String(clamp(
        brandingGesture.positionY + (deltaY / Math.max(1, rectangle.height)) * 100,
        0,
        100
      ));
      updateEditorPreview();
      event.preventDefault();
    }
  });
  const endBrandingPointer = (event) => {
    brandingPointers.delete(event.pointerId);
    if (!brandingPointers.size) canvasShell.classList.remove("dragging");
    beginBrandingGesture();
  };
  canvasShell.addEventListener("pointerup", endBrandingPointer);
  canvasShell.addEventListener("pointercancel", endBrandingPointer);
  canvasShell.addEventListener("lostpointercapture", endBrandingPointer);
  canvasShell.addEventListener("wheel", (event) => {
    if (!editorState) return;
    event.preventDefault();
    const direction = event.deltaY < 0 ? 1 : -1;
    zoom.value = String(clampBrandingZoom(Number(zoom.value) + direction * .12).toFixed(2));
    updateEditorPreview();
  }, { passive: false });

  const changeBrandingZoom = (amount) => {
    if (!editorState) return;
    zoom.value = String(clampBrandingZoom(Number(zoom.value) + amount).toFixed(2));
    updateEditorPreview();
  };
  zoomOutButton?.addEventListener("click", () => changeBrandingZoom(-.15));
  zoomInButton?.addEventListener("click", () => changeBrandingZoom(.15));
  resetButton?.addEventListener("click", () => {
    if (!editorState) return;
    zoom.value = "1";
    positionX.value = "50";
    positionY.value = "50";
    updateEditorPreview();
  });

  document.getElementById("closeDealerBrandingEditor").addEventListener("click", closeEditor);
  document.getElementById("cancelDealerBrandingEditor").addEventListener("click", closeEditor);
  saveEditor.addEventListener("click", saveCroppedImage);
  editor.addEventListener("click", (event) => { if (event.target === editor) closeEditor(); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !editor.hidden) closeEditor(); });

  onAuthStateChanged(firebaseAuth, async (user) => {
    if (!user) return;
    currentUser = user;
    document.getElementById("dealerBrandingProfileLink").href = `profil-vanzator.html?seller=${encodeURIComponent(user.email || "")}`;
    try {
      const [profileSnapshot, dataSnapshot, brandingSnapshot] = await Promise.all([
        getDoc(doc(firebaseDb, "users", user.uid)),
        getDoc(doc(firebaseDb, "userData", user.uid)),
        getDoc(doc(firebaseDb, "dealerBranding", user.uid))
      ]);
      remoteProfile = {
        ...(profileSnapshot.exists() ? profileSnapshot.data() : {}),
        ...(dataSnapshot.exists() ? dataSnapshot.data() : {}),
        ...(brandingSnapshot.exists() ? brandingSnapshot.data() : {})
      };
      root.hidden = remoteProfile.accountType !== "dealer";
      render();
    } catch (error) {
      console.error("RoCarvio dealer branding load:", error);
      setStatus("Identitatea vizuală nu a putut fi încărcată.", "error");
    }
  });
}
