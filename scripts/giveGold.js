import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDoc, setDoc, updateDoc, increment } from 'firebase/firestore';

// Usage:
//   node scripts/giveGold.js --userId UhDOv8lbfQXS6zzggtqujkVDUHn1 --amount 500
// Defaults to the requested userId in the prompt if not provided.

const firebaseConfig = {
  apiKey: "AIzaSyDSsBl0evMql0kcZWyO05rvSLBRDAvBoyU",
  authDomain: "vortexwars-c1984.firebaseapp.com",
  projectId: "vortexwars-c1984",
  storageBucket: "vortexwars-c1984.firebasestorage.app",
  messagingSenderId: "539196563706",
  appId: "1:539196563706:web:16ba66aae19c33b5b96943"
};

const DEFAULT_USER = 'UhDOv8lbfQXS6zzggtqujkVDUHn1';

const parseArgs = () => {
  const args = process.argv.slice(2);
  const map = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    const val = args[i + 1];
    if (!key || !val) continue;
    if (key === '--userId') map.userId = val;
    if (key === '--amount') map.amount = Number(val);
  }
  return map;
};

async function ensureProfile(db, userId) {
  const userRef = doc(db, 'users', userId);
  const snap = await getDoc(userRef);
  if (!snap.exists()) {
    await setDoc(userRef, {
      gold: 0,
      unlockedSkins: ['territory-default', 'race-default', 'nameplate-default'],
      selectedSkins: {
        territory: 'territory-default',
        race: 'race-default',
        nameplate: 'nameplate-default'
      },
      gamesPlayed: 0,
      gamesWon: 0,
      createdAt: new Date(),
      updatedAt: new Date()
    });
  }
  return userRef;
}

async function giveGold() {
  const { userId = DEFAULT_USER, amount = 0 } = parseArgs();
  if (!userId || !Number.isFinite(amount)) {
    console.error('Usage: node scripts/giveGold.js --userId <id> --amount <number>');
    process.exit(1);
  }
  if (amount === 0) {
    console.error('Amount must be non-zero.');
    process.exit(1);
  }

  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app);

  const userRef = await ensureProfile(db, userId);
  await updateDoc(userRef, {
    gold: increment(amount),
    updatedAt: new Date()
  });

  const snap = await getDoc(userRef);
  console.log(`Gave ${amount} gold to ${userId}. New balance: ${snap.data().gold}`);
}

giveGold().catch((err) => {
  console.error('Failed to give gold:', err);
  process.exit(1);
});

