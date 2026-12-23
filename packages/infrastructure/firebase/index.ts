import { initializeApp, getApps, getApp } from 'firebase/app';
import firebaseConfigJson from '../../../firebase-applet-config.json';

const anyConfigJson = firebaseConfigJson as Record<string, any>;
export const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || anyConfigJson.apiKey,
  authDomain:
    (import.meta.env.PROD && ['academy', 'vlearn', 'training'].includes(import.meta.env.VITE_PRODUCT) && typeof window !== 'undefined'
      ? window.location.host
      : import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || anyConfigJson.authDomain),
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID || anyConfigJson.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || anyConfigJson.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    anyConfigJson.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || anyConfigJson.appId,
  firestoreDatabaseId:
    import.meta.env.VITE_PRODUCT === 'academy'
      ? 'academy'
      : anyConfigJson.firestoreDatabaseId || '(default)',
};

export const firebaseApp = !getApps().length ? initializeApp(config) : getApp();
