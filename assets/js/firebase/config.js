import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import { initializeFirestore } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyBnpF_gl6XGPfF19TBpk-nIoHUFfqOHaGE",
    authDomain: "rocarvio-ad569.firebaseapp.com",
    projectId: "rocarvio-ad569",
    storageBucket: "rocarvio-ad569.firebasestorage.app",
    messagingSenderId: "1069861997170",
    appId: "1:1069861997170:web:d5b1431e13ec53c28450eb",
    measurementId: "G-5M4S1YL1XQ"
};

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);
export const firebaseDb = initializeFirestore(firebaseApp, {
    experimentalAutoDetectLongPolling: true,
    useFetchStreams: false
});

