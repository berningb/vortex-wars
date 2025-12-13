// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getFirestore, enableIndexedDbPersistence } from "firebase/firestore";
import { getAuth } from "firebase/auth";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDSsBl0evMql0kcZWyO05rvSLBRDAvBoyU",
  authDomain: "vortexwars-c1984.firebaseapp.com",
  projectId: "vortexwars-c1984",
  storageBucket: "vortexwars-c1984.firebasestorage.app",
  messagingSenderId: "539196563706",
  appId: "1:539196563706:web:16ba66aae19c33b5b96943"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firestore
const db = getFirestore(app);

// Enable offline persistence
try {
    enableIndexedDbPersistence(db).catch((err) => {
        if (err.code == 'failed-precondition') {
            console.warn('Multiple tabs open, persistence can only be enabled in one tab at a a time.');
        } else if (err.code == 'unimplemented') {
            console.warn('The current browser does not support all of the features required to enable persistence');
        }
    });
} catch (e) {
    console.warn("Could not enable persistence:", e);
}

// Helper to check connection status
export const isOnline = () => {
    return navigator.onLine;
};

const auth = getAuth(app);

export { app, db, auth };

