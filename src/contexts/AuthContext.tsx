import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from 'firebase/auth';
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { auth, googleProvider, loadFirestore } from '../lib/firebase';

export interface UserProfile {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  careerId?: string;
}

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  updateCareerId: (careerId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  loading: true,
  authError: null,
  clearAuthError: () => {},
  login: async () => {},
  logout: async () => {},
  updateCareerId: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = () => setAuthError(null);

  useEffect(() => {
    getRedirectResult(auth).catch((error) => {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      console.error('Error completing redirect sign-in:', error);
      setAuthError(
        'No se pudo iniciar sesión con Google. Si abriste el link desde WhatsApp o Instagram, probá abrirlo en Safari.'
      );
    });
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const { uid, email, displayName, photoURL } = currentUser;
          const { db, doc, getDoc, setDoc } = await loadFirestore();
          const userRef = doc(db, 'users', uid);

          // Leer datos existentes primero para no perder la carrera
          const userSnap = await getDoc(userRef);
          const existingData = (userSnap.exists() ? userSnap.data() : {}) as Partial<UserProfile>;

          const profileData: UserProfile = {
            uid,
            email,
            displayName,
            photoURL,
            careerId: existingData.careerId,
          };

          // Sólo guardamos en Firestore si ya tienen carrera y cambió algún dato básico del perfil
          if (
            existingData.careerId &&
            (existingData.email !== email ||
              existingData.displayName !== displayName ||
              existingData.photoURL !== photoURL)
          ) {
            await setDoc(userRef, profileData, { merge: true });
          }

          setUserProfile(profileData);
        } catch (error) {
          console.error("Error saving public profile:", error);
        }
      } else {
        setUserProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const login = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
        } catch (redirectError) {
          console.error('Error redirecting to Google login:', redirectError);
          setAuthError(
            'No se pudo iniciar sesión con Google. Si abriste el link desde WhatsApp o Instagram, probá abrirlo en Safari.'
          );
        }
        return;
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      console.error('Error logging in with Google:', error);
      setAuthError(
        'No se pudo iniciar sesión con Google. Si abriste el link desde WhatsApp o Instagram, probá abrirlo en Safari.'
      );
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Error logging out:', error);
    }
  };

  const updateCareerId = async (careerId: string) => {
    if (user && userProfile) {
      const { db, doc, setDoc } = await loadFirestore();
      const userRef = doc(db, 'users', user.uid);
      const updatedProfile = { ...userProfile, careerId };
      await setDoc(userRef, updatedProfile, { merge: true });
      setUserProfile(updatedProfile);
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, userProfile, loading, authError, clearAuthError, login, logout, updateCareerId }}
    >
      {children}
    </AuthContext.Provider>
  );
}
