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

const COLLECTION_NAME = "blogs";
const blogsCollection = () => collection(db, COLLECTION_NAME);

/**
 * Fetch all blog posts once, ordered by createdAt descending.
 */
export async function getAllBlogs() {
  const q = query(blogsCollection(), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => ({
    ...docSnap.data(),
    id: docSnap.id,
  }));
}

/**
 * Fetch a single blog post by its Firestore document ID.
 */
export async function getBlogById(blogId) {
  const docRef = doc(db, COLLECTION_NAME, blogId);
  const docSnap = await getDoc(docRef);
  if (!docSnap.exists()) {
    return null;
  }
  return {
    ...docSnap.data(),
    id: docSnap.id,
  };
}

/**
 * Subscribe to real-time updates for all blog posts.
 * Returns an unsubscribe function.
 */
export function subscribeToBlogs(callback, onError) {
  const q = query(blogsCollection(), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      const posts = snapshot.docs.map((docSnap) => ({
        ...docSnap.data(),
        id: docSnap.id,
      }));
      callback(posts);
    },
    onError,
  );
}

/**
 * Create a new blog post with generated ID and createdAt timestamp.
 * Returns the newly created blog post object.
 */
export async function addBlog(blogData) {
  const docRef = doc(blogsCollection());
  const payload = {
    ...blogData,
    id: docRef.id,
    createdAt: serverTimestamp(),
  };
  await setDoc(docRef, payload);
  return payload;
}

/**
 * Update an existing blog post by ID and set updatedAt timestamp.
 */
export async function updateBlog(blogId, blogData) {
  const postRef = doc(db, COLLECTION_NAME, blogId);
  await updateDoc(postRef, {
    ...blogData,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Delete a blog post by ID.
 */
export async function deleteBlog(blogId) {
  await deleteDoc(doc(db, COLLECTION_NAME, blogId));
}
