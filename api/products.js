import { db } from "@/config/firebase";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
} from "firebase/firestore";

import { revalidateStorefrontProducts } from "@/api/revalidate";

const COLLECTION_NAME = "products";
const productsCollection = () => collection(db, COLLECTION_NAME);

/**
 * Fetch all products once, ordered by name ascending.
 */
export async function getAllProducts() {
  const q = query(productsCollection(), orderBy("name", "asc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));
}

/**
 * Fetch a single product by its Firestore document ID.
 */
export async function getProductById(productId) {
  const docRef = doc(db, COLLECTION_NAME, productId);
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
 * Subscribe to real-time updates for all products (ordered by name ascending).
 * Returns an unsubscribe function.
 */
export function subscribeToProducts(callback, onError) {
  const q = query(productsCollection(), orderBy("name", "asc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const products = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      callback(products);
    },
    onError,
  );
}

/**
 * Subscribe to the real-time total count of products.
 * Returns an unsubscribe function.
 */
export function subscribeToProductsCount(callback, onError) {
  return onSnapshot(
    productsCollection(),
    (snapshot) => {
      callback(snapshot.size);
    },
    onError,
  );
}

/**
 * Add a new product to Firestore with generated ID and createdAt timestamp.
 * Returns the newly created product object.
 */
export async function addProduct(productData) {
  const docRef = doc(productsCollection());
  const payload = {
    ...productData,
    id: docRef.id,
    createdAt: serverTimestamp(),
  };
  await setDoc(docRef, payload);
  await revalidateStorefrontProducts({
    productId: docRef.id,
    productName: productData?.name,
  });
  return payload;
}

/**
 * Update an existing product by ID and set updatedAt timestamp.
 */
export async function updateProduct(productId, productData) {
  const productRef = doc(db, COLLECTION_NAME, productId);
  await updateDoc(productRef, {
    ...productData,
    updatedAt: serverTimestamp(),
  });
  await revalidateStorefrontProducts({
    productId,
    productName: productData?.name,
  });
}

/**
 * Delete a product by ID.
 */
export async function deleteProduct(productId, productName) {
  await deleteDoc(doc(db, COLLECTION_NAME, productId));
  await revalidateStorefrontProducts({
    productId,
    productName,
  });
}

/**
 * Duplicate an existing product with deep-copied nested maps/arrays.
 * Returns the newly created product object.
 */
export async function duplicateProduct(product) {
  const duplicateData = {
    ...product,
    name: `${product.name} (Copy)`,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    technicalSpecs: product.technicalSpecs ? { ...product.technicalSpecs } : {},
    capacitySpecs: product.capacitySpecs ? { ...product.capacitySpecs } : {},
    materialStructure: product.materialStructure
      ? { ...product.materialStructure }
      : {},
    tieredPrices: product.tieredPrices ? { ...product.tieredPrices } : null,
    extraImages: product.extraImages ? [...product.extraImages] : [],
  };

  delete duplicateData.id;

  const docRef = doc(productsCollection());
  const payload = {
    ...duplicateData,
    id: docRef.id,
  };
  await setDoc(docRef, payload);
  await revalidateStorefrontProducts({
    productId: docRef.id,
    productName: payload.name,
  });
  return payload;
}
