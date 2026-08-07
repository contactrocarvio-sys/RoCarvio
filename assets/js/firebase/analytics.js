import {
    addDoc,
    collection,
    getDocs,
    onSnapshot,
    query,
    serverTimestamp,
    where
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { firebaseDb } from "./config.js";

const DEVICE_KEY = "rocarvioAnonymousDeviceId";
const SENT_KEY = "rocarvioAnalyticsSent";
const normalizeEmail = (value) => String(value || "").trim().toLowerCase();

const deviceId = () => {
    let value = localStorage.getItem(DEVICE_KEY);
    if (!value) {
        value = crypto.randomUUID?.() || `device-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        localStorage.setItem(DEVICE_KEY, value);
    }
    return value;
};

export const trackAnalyticsEvent = async ({ type, ownerEmail, listingId = "", profileEmail = "" }) => {
    if (!ownerEmail || !["listing_view", "phone_reveal", "profile_view"].includes(type)) return;
    try {
        const session = JSON.parse(localStorage.getItem("rocarvioLocalSession") || "null");
        if (normalizeEmail(session?.email) === normalizeEmail(ownerEmail)) return;
    } catch {
        // O sesiune locală deteriorată nu trebuie să blocheze statisticile vizitatorilor.
    }
    const day = new Date().toISOString().slice(0, 10);
    const target = listingId || profileEmail || ownerEmail;
    const guard = `${type}:${target}:${day}`;
    let sent = {};
    try {
        sent = JSON.parse(localStorage.getItem(SENT_KEY) || "{}");
    } catch {
        sent = {};
    }
    if (sent[guard]) return;
    sent[guard] = true;
    localStorage.setItem(SENT_KEY, JSON.stringify(sent));
    try {
        await addDoc(collection(firebaseDb, "analyticsEvents"), {
            type,
            ownerEmail,
            listingId,
            profileEmail,
            day,
            deviceId: deviceId(),
            createdAt: serverTimestamp()
        });
    } catch (error) {
        delete sent[guard];
        localStorage.setItem(SENT_KEY, JSON.stringify(sent));
        console.warn("RoCarvio analytics:", error);
    }
};

export const getAnalyticsForOwner = async (ownerEmail) => {
    const snapshot = await getDocs(query(
        collection(firebaseDb, "analyticsEvents"),
        where("ownerEmail", "==", ownerEmail)
    ));
    return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
};

export const observeAnalyticsForOwner = (ownerEmail, onChange, onError) =>
    onSnapshot(
        query(
            collection(firebaseDb, "analyticsEvents"),
            where("ownerEmail", "==", ownerEmail)
        ),
        (snapshot) => onChange(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))),
        onError
    );
