// Sign-in for the app. Loaded only when the Sign in screen opens.
// Uses the same Firebase SDK version and the same checks as the website's
// login page (pages/login.html), so the session it saves is the one the
// website's dashboards read.

import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import {
  getAuth, signInWithEmailAndPassword, signInAnonymously, signOut,
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { getFirestore, doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyD0XLC9q_H0R0oWbTntzB2uUv8Y8fog7LA',
  authDomain: 'unscripted-website.firebaseapp.com',
  projectId: 'unscripted-website',
  storageBucket: 'unscripted-website.firebasestorage.app',
  messagingSenderId: '519266456785',
  appId: '1:519266456785:web:385751f49948b38147a1f0',
  measurementId: 'G-YC1YKQRHMM',
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const MESSAGES = {
  'auth/wrong-password': 'Incorrect password.',
  'auth/user-not-found': 'No account found for this email.',
  'auth/too-many-requests': 'Too many attempts. Please wait and try again.',
  'auth/invalid-email': 'Invalid email format.',
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/user-disabled': 'This account has been disabled. Contact a core member.',
  'auth/network-request-failed': "You're offline. Connect to the internet and try again.",
};

function fail(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

/** Signs in a member or admin. Returns the dashboard address to open. */
export async function login(email, password, mode) {
  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, email, password);
  } catch (e) {
    throw fail(MESSAGES[e.code] || 'Login failed. Check your credentials.');
  }

  let snap;
  try {
    snap = await getDoc(doc(db, 'users', cred.user.uid));
  } catch (e) {
    await signOut(auth).catch(() => {});
    throw fail(e.code === 'unavailable' ? "You're offline. Connect to the internet and try again." : 'Login failed. Check your credentials.');
  }

  if (!snap.exists()) {
    await signOut(auth).catch(() => {});
    throw fail('Account not registered in Unscripted. Contact a core member.');
  }

  const isAdmin = ['admin', 'core'].includes(snap.data().role);
  if (mode === 'admin' && !isAdmin) {
    await signOut(auth).catch(() => {});
    throw fail('Access denied: you do not have admin privileges. Use the Member tab.');
  }

  return mode === 'admin' ? '/pages/admin-dashboard.html' : '/pages/dashboard.html';
}

/** Guest entry with the 6-digit code from an admin. Returns the guest dashboard address. */
export async function guestLogin(otp) {
  const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-functions.js');
  // Same region the website's Cloud Functions are deployed to.
  const functions = getFunctions(app, 'asia-south1');

  let signedIn = false;
  try {
    await signInAnonymously(auth);
    signedIn = true;

    let data;
    try {
      data = (await httpsCallable(functions, 'redeemGuestOtp')({ otp })).data;
    } catch (e) {
      await signOut(auth).catch(() => {});
      signedIn = false;
      throw fail(e.code === 'functions/resource-exhausted'
        ? 'Too many attempts. Please wait a few minutes and try again.'
        : 'Invalid or expired code. Please check with the admin.');
    }

    await auth.currentUser.getIdToken(true);
    localStorage.setItem('guestSession', JSON.stringify({
      tokenId: data.tokenId,
      guestName: data.guestName,
      eventId: data.eventId,
      eventTitle: data.eventTitle,
      expiresAt: new Date(data.expiresAt).toISOString(),
    }));
    return '/pages/guest-dashboard.html';
  } catch (e) {
    if (signedIn) await signOut(auth).catch(() => {});
    if (e && e.userMessage) throw e;
    throw fail('Login failed: please try again.');
  }
}
