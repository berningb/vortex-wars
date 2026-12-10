import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyDSsBl0evMql0kcZWyO05rvSLBRDAvBoyU',
  authDomain: 'vortexwars-c1984.firebaseapp.com',
  projectId: 'vortexwars-c1984',
  storageBucket: 'vortexwars-c1984.firebasestorage.app',
  messagingSenderId: '539196563706',
  appId: '1:539196563706:web:16ba66aae19c33b5b96943'
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, provider);
  const user = result.user;
  return {
    id: 'google:' + user.uid,
    provider: 'google',
    name: user.displayName || user.email || 'Commander',
    email: user.email || '',
    picture: user.photoURL || ''
  };
}

export function signOutGoogle() {
  return signOut(auth).catch(() => {});
}
