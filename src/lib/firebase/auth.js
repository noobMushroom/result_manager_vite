import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    onAuthStateChanged
} from 'firebase/auth';

import { browser } from '$app/environment';
import { app } from './config';

function getFirebaseAuth() {
    if (!browser) {
        throw new Error('Firebase Auth is only available in the browser');
    }

    return getAuth(app);
}

export function loginWithGoogle() {
    const auth = getFirebaseAuth();
    const provider = new GoogleAuthProvider();

    return signInWithPopup(auth, provider);
}

export function logout() {
    return signOut(getFirebaseAuth());
}

export function subscribeToAuth(callback) {
    return onAuthStateChanged(getFirebaseAuth(), callback);
}
