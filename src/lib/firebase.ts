import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

let firestoreModulePromise: Promise<typeof import('firebase/firestore')> | null = null;
let dbInstance: import('firebase/firestore').Firestore | null = null;

export async function loadFirestore() {
  firestoreModulePromise ??= import('firebase/firestore');
  const mod = await firestoreModulePromise;
  dbInstance ??= mod.getFirestore(app);
  return { db: dbInstance, ...mod };
}

// Cargar Analytics de forma diferida y solo si el navegador lo soporta
if (typeof window !== 'undefined' && firebaseConfig.measurementId) {
  const initAnalytics = () => {
    import('firebase/analytics')
      .then(async ({ getAnalytics, isSupported }) => {
        if (await isSupported()) {
          getAnalytics(app);
        }
      })
      .catch(() => {
        // Ignorar errores de analytics (ej. bloqueadores de anuncios)
      });
  };

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(initAnalytics);
  } else {
    setTimeout(initAnalytics, 2000);
  }
}
