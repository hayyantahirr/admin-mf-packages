import { db } from "@/config/firebase";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  where,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";

const COLLECTION_NAME = "orders";
const ordersCollection = () => collection(db, COLLECTION_NAME);

/**
 * Fetch all orders once, ordered by createdAt descending.
 */
export async function getAllOrders() {
  const q = query(ordersCollection(), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));
}

/**
 * Fetch a single order by its Firestore document ID.
 */
export async function getOrderById(orderId) {
  const docRef = doc(db, COLLECTION_NAME, orderId);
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
 * Subscribe to real-time updates for all orders (ordered by createdAt descending).
 * Returns an unsubscribe function.
 */
export function subscribeToOrders(callback, onError) {
  const q = query(ordersCollection(), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const orders = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      callback(orders);
    },
    onError,
  );
}

/**
 * Subscribe to the real-time count of pending orders.
 * Returns an unsubscribe function.
 */
export function subscribeToPendingOrdersCount(callback, onError) {
  const q = query(ordersCollection(), where("status", "==", "Pending"));
  return onSnapshot(
    q,
    (snapshot) => {
      callback(snapshot.size);
    },
    onError,
  );
}

/**
 * Subscribe to newly added orders after the initial snapshot loads.
 * Returns an unsubscribe function.
 */
export function subscribeToNewOrders(onNewOrder, onError) {
  let isInitialLoad = true;
  const q = query(ordersCollection(), orderBy("createdAt", "desc"));

  return onSnapshot(
    q,
    (snapshot) => {
      if (isInitialLoad) {
        isInitialLoad = false;
        return;
      }

      snapshot.docChanges().forEach((change) => {
        if (change.type === "added") {
          onNewOrder({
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
 * Update the status of an order.
 */
export async function updateOrderStatus(orderId, status) {
  const orderRef = doc(db, COLLECTION_NAME, orderId);
  await updateDoc(orderRef, { status });
}

/**
 * Permanently delete an order by ID.
 */
export async function deleteOrder(orderId) {
  await deleteDoc(doc(db, COLLECTION_NAME, orderId));
}
