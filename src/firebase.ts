import { initializeApp } from 'firebase/app';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const firebaseConfig = {
  apiKey: "AIzaSyCDk4wG-DQJpvrIpfqaEHbtawNa0hevjKQ",
  authDomain: "contractor-management-ff8bc.firebaseapp.com",
  projectId: "contractor-management-ff8bc",
  storageBucket: "contractor-management-ff8bc.firebasestorage.app",
  messagingSenderId: "551951671003",
  appId: "1:551951671003:web:8a60099251e8a54dd176fe"
};

export const app = initializeApp(firebaseConfig);

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
  ignoreUndefinedProperties: true,
});

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
