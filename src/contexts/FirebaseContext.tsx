import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  createGmailConnectProvider,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';

export interface UserPrivateProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  profile: UserPrivateProfile | null;
  signInWithGoogle: () => Promise<void>;
  authorizeGmailWithGoogle: () => Promise<{ accessToken: string; email: string | null }>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue | undefined>(undefined);

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserPrivateProfile | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
      }
    });
    return () => unsubscribe();
  }, []);

  // Sync and subscribe to private user profile only when auth is ready and user is signed in
  useEffect(() => {
    if (!authReady || !user) return;

    const profilePath = `users/${user.uid}/private/profile`;
    const profileRef = doc(db, 'users', user.uid, 'private', 'profile');

    const syncProfile = async () => {
      if (!user.email || !user.emailVerified) return;

      const displayName = (user.displayName || 'Visitor').trim().slice(0, 100);
      const email = user.email.trim().slice(0, 254);
      const photoURL = (user.photoURL || '').trim().slice(0, 500);

      try {
        const snapshot = await getDoc(profileRef);
        if (!snapshot.exists()) {
          await setDoc(profileRef, {
            uid: user.uid,
            displayName,
            email,
            photoURL,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(profileRef, {
            displayName,
            email,
            photoURL,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, profilePath);
      }
    };

    void syncProfile();

    const unsubscribeProfile = onSnapshot(
      profileRef,
      (snapshot) => {
        if (snapshot.exists()) {
          setProfile(snapshot.data() as UserPrivateProfile);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, profilePath);
      }
    );

    return () => unsubscribeProfile();
  }, [authReady, user]);

  const signInWithGoogle = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to complete Google sign-in.';
      setAuthError(message);
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const authorizeGmailWithGoogle = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, createGmailConnectProvider());
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error(
          'Google did not return a Gmail OAuth access token. Ensure popup permissions were granted and try again.'
        );
      }
      return {
        accessToken: credential.accessToken,
        email: result.user.email ?? null,
      };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to complete Gmail OAuth authorization.';
      setAuthError(message);
      throw new Error(message);
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
      setProfile(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to sign out right now.';
      setAuthError(message);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        isSigningIn,
        authError,
        profile,
        signInWithGoogle,
        authorizeGmailWithGoogle,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside a FirebaseProvider.');
  }
  return ctx;
}
