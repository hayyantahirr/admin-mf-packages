import { db } from "@/config/firebase";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";

const COLLECTION_NAME = "contacts";
const inquiriesCollection = () => collection(db, COLLECTION_NAME);

/**
 * Fetch all customer inquiries once, ordered by createdAt descending.
 */
export async function getAllInquiries() {
  const q = query(inquiriesCollection(), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));
}

/**
 * Fetch a single customer inquiry by its Firestore document ID.
 */
export async function getInquiryById(inquiryId) {
  const docRef = doc(db, COLLECTION_NAME, inquiryId);
  const docSnap = await getDoc(docRef);
  if (!docSnap.exists()) {
    return null;
  }
  return {
    id: docSnap.id,
    ...docSnap.data(),
  };
}

/**
 * Subscribe to real-time updates for all inquiries (ordered by createdAt descending).
 * Returns an unsubscribe function.
 */
export function subscribeToInquiries(callback, onError) {
  const q = query(inquiriesCollection(), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const inquiries = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      callback(inquiries);
    },
    onError,
  );
}

/**
 * Subscribe to the real-time count of unseen inquiries.
 * Returns an unsubscribe function.
 */
export function subscribeToUnseenInquiriesCount(callback, onError) {
  const q = query(inquiriesCollection());
  return onSnapshot(
    q,
    (snapshot) => {
      const unseenCount = snapshot.docs.filter(
        (docSnap) => docSnap.data().isSeen !== true,
      ).length;
      callback(unseenCount);
    },
    onError,
  );
}

/**
 * Subscribe to newly added inquiries after the initial snapshot loads.
 * Returns an unsubscribe function.
 */
export function subscribeToNewInquiries(onNewInquiry, onError) {
  let isInitialLoad = true;
  const q = query(inquiriesCollection(), orderBy("createdAt", "desc"));

  return onSnapshot(
    q,
    (snapshot) => {
      if (isInitialLoad) {
        isInitialLoad = false;
        return;
      }

      snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
          onNewInquiry({
            id: change.doc.id,
            ...change.doc.data(),
          });
        }
      });
    },
    onError,
  );
}

/**
 * Update the seen/unseen status of an inquiry.
 */
export async function updateInquirySeenStatus(inquiryId, isSeen) {
  const inquiryRef = doc(db, COLLECTION_NAME, inquiryId);
  await updateDoc(inquiryRef, { isSeen });
}

/**
 * Delete an inquiry by ID.
 */
export async function deleteInquiry(inquiryId) {
  await deleteDoc(doc(db, COLLECTION_NAME, inquiryId));
}
