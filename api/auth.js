import {
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { auth } from "@/config/firebase";

/**
 * Configure Firebase Auth persistence to browser local storage.
 */
export async function initializeAuthPersistence() {
  await setPersistence(auth, browserLocalPersistence);
}

/**
 * Subscribe to Firebase Auth state changes.
 * Returns an unsubscribe function.
 */
export function subscribeToAuthState(callback) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Sign in a user with email and password.
 */
export async function loginWithEmail(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

/**
 * Sign out the currently authenticated user.
 */
export async function logoutUser() {
  return signOut(auth);
}

/**
 * Retrieves the current authenticated Firebase user's ID token
 * for authenticating server-side admin API route requests.
 */
export async function getCurrentUserIdToken(forceRefresh = false) {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  return currentUser.getIdToken(forceRefresh);
}
