import {
    deleteDoc,
    doc,
    getDoc,
    serverTimestamp,
    setDoc
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseAuth, firebaseDb } from "../firebase/config.js";
import { confirmSiteAction } from "../core/site-dialog.js";

(() => {
    const container = document.getElementById("conversationsList");
    const workspace = document.getElementById("messagesWorkspace");
    const emptyState = document.getElementById("messagesEmpty");
    const placeholder = document.getElementById("conversationPlaceholder");
    const activePanel = document.getElementById("activeConversation");
    const searchInput = document.getElementById("conversationSearch");
    const count = document.getElementById("conversationCount");
    const replyForm = document.getElementById("conversationReplyForm");
    const replyText = document.getElementById("conversationReplyText");
    const reportButton = document.getElementById("reportConversation");
    const blockButton = document.getElementById("blockConversationUser");
    const deleteConversationButton = document.getElementById("deleteConversation");
    const reportModal = document.getElementById("conversationReportModal");
    const reportForm = document.getElementById("conversationReportForm");
    let session = null;
    let profile = null;
    let profiles = [];
    let localListings = [];
    let activeKey = "";
    let activePersonEmail = "";
    let activePersonName = "";
    let activePersonUid = "";
    let profilePhotos = {};
    let blockStateRequest = 0;

    try {
        session = JSON.parse(localStorage.getItem("rocarvioLocalSession") || "null");
        profiles = JSON.parse(localStorage.getItem("rocarvioLocalProfiles") || "[]");
        profile = profiles.find((item) => item.email === session?.email) ||
            JSON.parse(localStorage.getItem("rocarvioLocalProfile") || "null");
        localListings = JSON.parse(localStorage.getItem("rocarvioLocalListings") || "[]");
        profilePhotos = JSON.parse(localStorage.getItem("rocarvioProfilePhotos") || "{}");
    } catch {
        session = null;
        profile = null;
        profiles = [];
        localListings = [];
        profilePhotos = {};
    }
    if (!session?.email || !profile || profile.email !== session.email) {
        window.location.replace("login.html");
        return;
    }

    const readMessages = () => {
        try {
            const messages = JSON.parse(localStorage.getItem("rocarvioMessages") || "[]");
            return Array.isArray(messages) ? messages : [];
        } catch {
            return [];
        }
    };
    const writeMessages = (messages) =>
        localStorage.setItem("rocarvioMessages", JSON.stringify(messages));
    const readDeletedMessages = () => {
        try {
            const records = JSON.parse(localStorage.getItem("rocarvioDeletedMessagesByUser") || "{}");
            return new Set(records[session.email] || []);
        } catch {
            return new Set();
        }
    };
    const hideMessagesForCurrentUser = (messageIds) => {
        let records = {};
        try {
            records = JSON.parse(localStorage.getItem("rocarvioDeletedMessagesByUser") || "{}");
        } catch {
            records = {};
        }
        const deleted = new Set(records[session.email] || []);
        messageIds.forEach((id) => deleted.add(id));
        records[session.email] = [...deleted];
        localStorage.setItem("rocarvioDeletedMessagesByUser", JSON.stringify(records));
        window.dispatchEvent(new CustomEvent("messagesreadchange"));
    };
    const normalizeEmail = (value = "") => String(value).trim().toLowerCase();
    const uidCache = new Map();
    if (firebaseAuth.currentUser?.email && firebaseAuth.currentUser?.uid) {
        uidCache.set(normalizeEmail(firebaseAuth.currentUser.email), firebaseAuth.currentUser.uid);
    }
    profiles.forEach((item) => {
        if (item?.email && item?.uid) uidCache.set(normalizeEmail(item.email), item.uid);
    });
    readMessages().forEach((message) => {
        [
            [message.sellerEmail, message.sellerUid],
            [message.buyerEmail, message.buyerUid],
            [message.senderEmail, message.senderUid],
            [message.recipientEmail, message.recipientUid]
        ].forEach(([email, uid]) => {
            if (email && uid) uidCache.set(normalizeEmail(email), uid);
        });
    });

    const resolveUserUid = async (email) => {
        const normalized = normalizeEmail(email);
        if (!normalized) return "";
        return uidCache.get(normalized) || "";
    };

    const blockDocumentId = (blockerUid, blockedUid) => `${blockerUid}__${blockedUid}`;
    const readBlocked = () => {
        try { return JSON.parse(localStorage.getItem("rocarvioBlockedUsers") || "{}"); }
        catch { return {}; }
    };
    const blockedByMeLocally = (email) => {
        const records = readBlocked();
        const owner = normalizeEmail(session?.email);
        const ownerKey = Object.keys(records).find((key) => normalizeEmail(key) === owner) || owner;
        return (records[ownerKey] || []).map(normalizeEmail).includes(normalizeEmail(email));
    };
    const readRemoteBlockState = async (email) => {
        const currentUid = firebaseAuth.currentUser?.uid || "";
        const otherUid = await resolveUserUid(email);
        if (!currentUid || !otherUid) {
            return { blockedByMe: blockedByMeLocally(email), blockedMe: false, otherUid };
        }
        const [blockedByMeSnapshot, blockedMeSnapshot] = await Promise.all([
            getDoc(doc(firebaseDb, "blocks", blockDocumentId(currentUid, otherUid))),
            getDoc(doc(firebaseDb, "blocks", blockDocumentId(otherUid, currentUid)))
        ]);
        return {
            blockedByMe: blockedByMeSnapshot.exists() && blockedByMeSnapshot.data()?.active !== false,
            blockedMe: blockedMeSnapshot.exists() && blockedMeSnapshot.data()?.active !== false,
            otherUid
        };
    };
    const applyBlockedState = ({ blockedByMe, blockedMe }) => {
        const status = document.getElementById("conversationReplyStatus");
        blockButton.classList.toggle("active", blockedByMe);
        blockButton.textContent = blockedByMe ? "Deblochează" : "Blochează";
        const conversationBlocked = blockedByMe || blockedMe;
        replyText.disabled = conversationBlocked;
        replyForm.querySelector('button[type="submit"]').disabled = conversationBlocked;
        replyText.placeholder = blockedMe
            ? `Ai fost blocat(ă) de ${activePersonName || activePersonEmail}.`
            : blockedByMe
                ? `Deblochează ${activePersonName || activePersonEmail} pentru a trimite mesaje.`
                : "Scrie un mesaj...";
        if (status) {
            if (blockedMe) {
                status.textContent = `Ai fost blocat(ă) de ${activePersonName || activePersonEmail}. Nu îi mai poți trimite mesaje.`;
                status.className = "conversation-reply-status blocked";
            } else if (blockedByMe) {
                status.textContent = `Ai blocat contul ${activePersonName || activePersonEmail}. Mesajele sunt dezactivate până la deblocare.`;
                status.className = "conversation-reply-status blocked-by-me";
            } else {
                status.textContent = "Nu trimite date bancare și nu plăti în avans fără verificarea mașinii.";
                status.className = "conversation-reply-status";
            }
        }
    };
    const renderBlockedState = async () => {
        const requestId = ++blockStateRequest;
        applyBlockedState({
            blockedByMe: blockedByMeLocally(activePersonEmail),
            blockedMe: false
        });
        try {
            const state = await readRemoteBlockState(activePersonEmail);
            if (requestId !== blockStateRequest) return state;
            activePersonUid = state.otherUid || activePersonUid;
            applyBlockedState(state);
            return state;
        } catch (error) {
            console.error("RoCarvio block state:", error);
            return {
                blockedByMe: blockedByMeLocally(activePersonEmail),
                blockedMe: false,
                otherUid: activePersonUid
            };
        }
    };
    const readConversationReads = () => {
        try {
            return JSON.parse(localStorage.getItem("rocarvioConversationReads") || "{}");
        } catch {
            return {};
        }
    };
    const conversationKey = (message) =>
        `${message.carId}|${message.buyerEmail || ""}|${message.sellerEmail || ""}`;
    const conversationReadKey = (key) => `${session.email}|${key}`;
    const formatTime = (date) =>
        new Intl.DateTimeFormat("ro-RO", { hour: "2-digit", minute: "2-digit" }).format(new Date(date));
    const formatDay = (date) =>
        new Intl.DateTimeFormat("ro-RO", { day: "numeric", month: "short" }).format(new Date(date));
    const getPerson = (message) => {
        const currentEmail = session?.email;
        if (currentEmail === message.sellerEmail) {
            return {
                email: message.buyerEmail,
                name: message.buyerName || profiles.find((item) => item.email === message.buyerEmail)?.firstName || "Cumpărător",
            };
        }
        return {
            email: message.sellerEmail,
            name: message.sellerName || profiles.find((item) => item.email === message.sellerEmail)?.firstName || "Vânzător RoCarvio",
        };
    };
    const relevantMessages = () => {
        const all = readMessages();
        const deleted = readDeletedMessages();
        return all.filter((message) =>
            !deleted.has(message.id) &&
            (message.buyerEmail === session.email || message.sellerEmail === session.email));
    };
    const buildConversations = () => {
        const grouped = new Map();
        relevantMessages().forEach((message) => {
            const key = conversationKey(message);
            if (!grouped.has(key)) grouped.set(key, []);
            grouped.get(key).push(message);
        });
        return [...grouped.entries()]
            .map(([key, messages]) => ({
                key,
                messages: messages.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)),
            }))
            .sort((a, b) =>
                new Date(b.messages[b.messages.length - 1].createdAt) -
                new Date(a.messages[a.messages.length - 1].createdAt));
    };
    const isOutgoing = (message) =>
        message.senderEmail
            ? message.senderEmail === session?.email
            : message.buyerEmail === session?.email;

    const openConversation = (key) => {
        const conversation = buildConversations().find((item) => item.key === key);
        if (!conversation) return;
        activeKey = key;
        const readTimes = readConversationReads();
        readTimes[conversationReadKey(key)] = new Date().toISOString();
        localStorage.setItem("rocarvioConversationReads", JSON.stringify(readTimes));
        window.dispatchEvent(new CustomEvent("messagesreadchange"));
        const latest = conversation.messages[conversation.messages.length - 1];
        const person = getPerson(latest);
        activePersonEmail = normalizeEmail(person.email || "");
        activePersonName = person.name || activePersonEmail;
        activePersonUid = "";
        let existingReports = [];
        try { existingReports = JSON.parse(localStorage.getItem("rocarvioConversationReports") || "[]"); }
        catch { existingReports = []; }
        reportButton.textContent = existingReports.some((item) =>
            item.conversationKey === key && item.reportedBy === session?.email)
            ? "Raportată ✓"
            : "Raportează";
        const listing = localListings.find((item) => item.id === latest.carId) ||
            (window.rocarvioDemoListings || []).find((item) => item.id === latest.carId);
        document.getElementById("activeConversationImage").src =
            latest.carImage || listing?.photos?.[0] || "assets/img/Hero nou.webp";
        document.getElementById("activeConversationImage").alt = latest.carName;
        document.getElementById("activeConversationTitle").textContent = latest.carName;
        document.getElementById("activeConversationPerson").textContent =
            `Conversație cu ${person.name} · Ultima activitate: ${formatDay(latest.createdAt)}, ${formatTime(latest.createdAt)}`;
        document.getElementById("activeConversationListing").href =
            `anunt.html?id=${encodeURIComponent(latest.carId)}`;

        const messageList = document.getElementById("activeConversationMessages");
        messageList.replaceChildren();
        conversation.messages.forEach((message) => {
            const bubble = document.createElement("article");
            const outgoing = isOutgoing(message);
            bubble.className = `message-bubble ${outgoing ? "sent" : "received"}`;
            const text = document.createElement("p");
            text.textContent = message.text;
            const meta = document.createElement("span");
            const sender = outgoing ? "Tu" : (message.senderName || getPerson(message).name);
            meta.textContent = `${sender} · ${formatDay(message.createdAt)}, ${formatTime(message.createdAt)}`;
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "message-delete";
            remove.textContent = "Șterge";
            remove.setAttribute("aria-label", "Șterge mesajul din conversația ta");
            remove.addEventListener("click", () => {
                hideMessagesForCurrentUser([message.id]);
                const remainingConversation = buildConversations().find((item) => item.key === key);
                renderPreviews(searchInput.value);
                if (remainingConversation) {
                    openConversation(key);
                } else {
                    activeKey = "";
                    activePanel.hidden = true;
                    placeholder.hidden = false;
                }
            });
            bubble.append(text, meta, remove);
            messageList.appendChild(bubble);
        });
        activePanel.hidden = false;
        renderBlockedState();
        placeholder.hidden = true;
        container.querySelectorAll(".conversation-preview").forEach((button) =>
        {
            button.classList.toggle("active", button.dataset.key === key);
            if (button.dataset.key === key) {
                button.classList.remove("has-unread");
                button.querySelector(".conversation-unread-badge")?.remove();
            }
        });
        window.requestAnimationFrame(() => {
            messageList.scrollTop = messageList.scrollHeight;
        });
        if (window.innerWidth <= 760) activePanel.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    const renderPreviews = (query = "") => {
        const conversations = buildConversations();
        const normalizedQuery = query.trim().toLocaleLowerCase("ro");
        const filtered = conversations.filter(({ messages }) => {
            const latest = messages[messages.length - 1];
            const person = getPerson(latest);
            return `${latest.carName} ${person.name} ${latest.text}`
                .toLocaleLowerCase("ro").includes(normalizedQuery);
        });
        count.textContent = String(conversations.length);
        const readTimes = readConversationReads();
        container.replaceChildren();
        filtered.forEach(({ key, messages }) => {
            const latest = messages[messages.length - 1];
            const person = getPerson(latest);
            const listing = localListings.find((item) => item.id === latest.carId);
            const button = document.createElement("button");
            button.type = "button";
            button.className = "conversation-preview";
            const lastRead = new Date(readTimes[conversationReadKey(key)] || 0).getTime();
            const unread = !isOutgoing(latest) && new Date(latest.createdAt).getTime() > lastRead && key !== activeKey;
            if (unread) {
                button.classList.add("has-unread");
            }
            button.dataset.key = key;
            const avatar = document.createElement("span");
            avatar.className = "conversation-preview-avatar";
            const personProfile = profiles.find((item) => item.email === person.email);
            const savedPhoto = profilePhotos[person.email]?.data;
            if (savedPhoto) {
                const image = document.createElement("img");
                image.src = savedPhoto;
                image.alt = "";
                avatar.appendChild(image);
            } else {
                avatar.textContent =
                    `${personProfile?.firstName?.[0] || person.name?.[0] || "R"}${personProfile?.lastName?.[0] || ""}`.toUpperCase();
            }
            const content = document.createElement("span");
            const top = document.createElement("span");
            const name = document.createElement("strong");
            name.textContent = person.name;
            const time = document.createElement("small");
            time.textContent = formatDay(latest.createdAt);
            top.append(name, time);
            const car = document.createElement("b");
            car.textContent = latest.carName;
            const excerpt = document.createElement("span");
            excerpt.className = "conversation-preview-message";
            excerpt.textContent = `${isOutgoing(latest) ? "Tu: " : ""}${latest.text}`;
            const activity = document.createElement("span");
            activity.className = "conversation-preview-activity";
            activity.textContent = `Ultima activitate: ${formatDay(latest.createdAt)}, ${formatTime(latest.createdAt)}`;
            content.append(top, car, excerpt, activity);
            if (unread) {
                const badge = document.createElement("span");
                badge.className = "conversation-unread-badge";
                badge.textContent = "MESAJ NOU";
                content.appendChild(badge);
            }
            button.append(avatar, content);
            button.addEventListener("click", () => openConversation(key));
            container.appendChild(button);
        });
        if (!filtered.length && conversations.length) {
            const noResults = document.createElement("p");
            noResults.className = "conversation-no-results";
            noResults.textContent = "Nu am găsit conversații.";
            container.appendChild(noResults);
        }
        workspace.hidden = conversations.length === 0;
        emptyState.hidden = conversations.length !== 0;
        if (!activeKey && filtered[0] && window.innerWidth > 760) openConversation(filtered[0].key);
    };

    searchInput.addEventListener("input", () => renderPreviews(searchInput.value));
    blockButton.addEventListener("click", async () => {
        if (!session?.email || !activePersonEmail || !firebaseAuth.currentUser?.uid) return;
        blockButton.disabled = true;
        const shouldBlock = !blockedByMeLocally(activePersonEmail);
        try {
            const otherUid = activePersonUid || await resolveUserUid(activePersonEmail);
            if (!otherUid) throw new Error("Contul persoanei nu a putut fi identificat.");
            const reference = doc(
                firebaseDb,
                "blocks",
                blockDocumentId(firebaseAuth.currentUser.uid, otherUid)
            );
            if (shouldBlock) {
                await setDoc(reference, {
                    blockerUid: firebaseAuth.currentUser.uid,
                    blockedUid: otherUid,
                    blockerEmail: normalizeEmail(session.email),
                    blockedEmail: activePersonEmail,
                    blockerName: profile ? `${profile.firstName || ""} ${profile.lastName || ""}`.trim() : "Utilizator RoCarvio",
                    blockedName: activePersonName || activePersonEmail,
                    active: true,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp()
                }, { merge: true });
            } else {
                await deleteDoc(reference);
            }

            const records = readBlocked();
            const owner = normalizeEmail(session.email);
            const ownerKey = Object.keys(records).find((key) => normalizeEmail(key) === owner) || owner;
            const blocked = new Set((records[ownerKey] || []).map(normalizeEmail));
            if (shouldBlock) blocked.add(activePersonEmail);
            else blocked.delete(activePersonEmail);
            if (ownerKey !== owner) delete records[ownerKey];
            records[owner] = [...blocked];
            localStorage.setItem("rocarvioBlockedUsers", JSON.stringify(records));
            await renderBlockedState();
        } catch (error) {
            console.error("RoCarvio block user:", error);
            const status = document.getElementById("conversationReplyStatus");
            if (status) {
                status.textContent = "Blocarea nu a putut fi salvată. Încearcă din nou.";
                status.className = "conversation-reply-status blocked";
            }
        } finally {
            blockButton.disabled = false;
        }
    });
    deleteConversationButton.addEventListener("click", async () => {
        const conversation = buildConversations().find((item) => item.key === activeKey);
        if (!conversation) return;
        if (!await confirmSiteAction(
            "Ștergi această conversație numai din contul tău?",
            { title: "Ștergi conversația?", confirmLabel: "Șterge" }
        )) return;
        hideMessagesForCurrentUser(conversation.messages.map((message) => message.id));
        activeKey = "";
        activePersonEmail = "";
        activePanel.hidden = true;
        placeholder.hidden = false;
        renderPreviews(searchInput.value);
    });
    const closeReportModal = () => {
        reportModal.hidden = true;
        reportForm.reset();
    };
    reportButton.addEventListener("click", () => {
        if (!activeKey) return;
        reportModal.hidden = false;
    });
    document.getElementById("closeConversationReport").addEventListener("click", closeReportModal);
    document.getElementById("cancelConversationReport").addEventListener("click", closeReportModal);
    reportModal.addEventListener("click", (event) => {
        if (event.target === reportModal) closeReportModal();
    });
    reportForm.addEventListener("submit", (event) => {
        event.preventDefault();
        let reports = [];
        try { reports = JSON.parse(localStorage.getItem("rocarvioConversationReports") || "[]"); }
        catch { reports = []; }
        const report = {
            id: `report-${Date.now()}`,
            conversationKey: activeKey,
            reportedBy: session?.email,
            reportedUser: activePersonEmail,
            reason: document.getElementById("conversationReportReason").value,
            details: document.getElementById("conversationReportDetails").value.trim(),
            createdAt: new Date().toISOString(),
            status: "trimis"
        };
        reports.push(report);
        localStorage.setItem("rocarvioConversationReports", JSON.stringify(reports));
        window.RoCarvioEmail.notify({
            subject: `[RoCarvio] Raportare nouă: ${report.reason}`,
            category: "Raportare conversație",
            message: report.details,
            userEmail: report.reportedBy,
            details: {
                "Utilizator raportat": report.reportedUser,
                Conversație: report.conversationKey
            }
        }).catch((error) => console.error("RoCarvio report email:", error));
        closeReportModal();
        reportButton.textContent = "Raportată ✓";
    });
    replyForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const conversation = buildConversations().find((item) => item.key === activeKey);
        const latest = conversation?.messages[conversation.messages.length - 1];
        const text = replyText.value.trim();
        if (!latest || !text || !session?.email) return;

        const blockState = await renderBlockedState();
        if (blockState?.blockedMe || blockState?.blockedByMe) return;

        const currentUid = firebaseAuth.currentUser?.uid || "";
        const otherUid = blockState?.otherUid || activePersonUid || await resolveUserUid(activePersonEmail);
        const sellerIsCurrent = normalizeEmail(latest.sellerEmail) === normalizeEmail(session.email);
        const buyerIsCurrent = normalizeEmail(latest.buyerEmail) === normalizeEmail(session.email);
        const allMessages = readMessages();
        allMessages.push({
            id: `message-${Date.now()}`,
            carId: latest.carId,
            carName: latest.carName,
            carImage: latest.carImage,
            sellerEmail: normalizeEmail(latest.sellerEmail),
            sellerName: latest.sellerName,
            sellerUid: latest.sellerUid || (sellerIsCurrent ? currentUid : otherUid),
            buyerEmail: normalizeEmail(latest.buyerEmail),
            buyerName: latest.buyerName,
            buyerUid: latest.buyerUid || (buyerIsCurrent ? currentUid : otherUid),
            senderEmail: normalizeEmail(session.email),
            senderUid: currentUid,
            senderName: profile ? `${profile.firstName || ""} ${profile.lastName || ""}`.trim() : "Utilizator RoCarvio",
            recipientEmail: activePersonEmail,
            recipientUid: otherUid,
            text,
            createdAt: new Date().toISOString(),
        });
        writeMessages(allMessages);
        replyText.value = "";
        renderPreviews(searchInput.value);
        openConversation(activeKey);
    });
    replyText.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
        event.preventDefault();
        if (!replyText.value.trim() || replyText.disabled) return;
        replyForm.requestSubmit();
    });

    renderPreviews();
    const requestedConversation = new URLSearchParams(window.location.search).get("conversation");
    if (requestedConversation && buildConversations().some((conversation) => conversation.key === requestedConversation)) {
        openConversation(requestedConversation);
    }
})();
