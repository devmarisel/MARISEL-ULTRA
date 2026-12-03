import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_ACCENTS = ['emerald', 'sky', 'violet', 'amber'] as const;
type AccentOption = (typeof VALID_ACCENTS)[number];

export interface FirestoreBookmarkItem {
  id: string;
  ownerId: string;
  title: string;
  targetTab: string;
  notes?: string;
  status: 'active' | 'archived';
}

export async function syncUserFirestoreProfile(
  uid: string,
  displayName: string,
  email: string | null,
  preferredAccent: string = 'emerald'
): Promise<void> {
  if (!uid || !VALID_ID_REGEX.test(uid) || uid.length > 128) return;
  const safeAccent: AccentOption = VALID_ACCENTS.includes(preferredAccent as AccentOption)
    ? (preferredAccent as AccentOption)
    : 'emerald';
  const safeName = (displayName || 'MARISEL User').trim().slice(0, 80) || 'MARISEL User';
  const publicPath = `users/${uid}`;

  try {
    const publicRef = doc(db, 'users', uid);
    const snap = await getDocFromServer(publicRef).catch(() => null);
    if (snap && snap.exists()) {
      await updateDoc(publicRef, {
        displayName: safeName,
        preferredAccent: safeAccent,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(publicRef, {
        uid,
        displayName: safeName,
        preferredAccent: safeAccent,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  if (email && email.trim().length >= 3) {
    const safeEmail = email.trim().slice(0, 160);
    const privatePath = `users/${uid}/private/info`;
    try {
      const privateRef = doc(db, 'users', uid, 'private', 'info');
      const snap = await getDocFromServer(privateRef).catch(() => null);
      if (snap && snap.exists()) {
        await updateDoc(privateRef, {
          email: safeEmail,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(privateRef, {
          ownerId: uid,
          email: safeEmail,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export function subscribeUserBookmarks(
  uid: string,
  onData: (items: FirestoreBookmarkItem[]) => void
): Unsubscribe {
  const path = 'bookmarks';
  const q = query(collection(db, path), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FirestoreBookmarkItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          title: String(data.title || ''),
          targetTab: String(data.targetTab || 'overview'),
          notes: typeof data.notes === 'string' ? data.notes : undefined,
          status: data.status === 'archived' ? 'archived' : 'active',
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addFirestoreBookmark(
  uid: string,
  title: string,
  targetTab: string,
  notes = ''
): Promise<string> {
  const path = 'bookmarks';
  const safeTitle = title.trim().slice(0, 120);
  const safeTab = targetTab.trim().slice(0, 64) || 'overview';
  const safeNotes = notes.trim().slice(0, 500);
  if (!safeTitle) {
    throw new Error('Bookmark title is required.');
  }
  try {
    const ref = await addDoc(collection(db, path), {
      ownerId: uid,
      title: safeTitle,
      targetTab: safeTab,
      ...(safeNotes ? { notes: safeNotes } : {}),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function archiveFirestoreBookmark(bookmarkId: string): Promise<void> {
  const path = `bookmarks/${bookmarkId}`;
  try {
    await updateDoc(doc(db, 'bookmarks', bookmarkId), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreBookmark(bookmarkId: string): Promise<void> {
  const path = `bookmarks/${bookmarkId}`;
  try {
    await deleteDoc(doc(db, 'bookmarks', bookmarkId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
