import { doc, getDoc, setDoc, updateDoc, increment, arrayUnion } from 'firebase/firestore';
import { db } from '../firebase';

export const userService = {
  /**
   * Gets user profile or creates one if it doesn't exist.
   */
  async getUserProfile(userId) {
    if (!userId) return null;
    try {
      const userRef = doc(db, "users", userId);
      // Try to get from cache first, then server
      let userSnap;
      try {
          userSnap = await getDoc(userRef); 
      } catch (e) {
         // If offline, this might fail immediately if not cached. 
         // But getDoc default behavior with persistence enabled should handle it.
         throw e;
      }

      if (userSnap.exists()) {
        const data = userSnap.data();

        // Ensure defaults are present for legacy profiles
        const defaults = ['territory-default', 'race-default', 'nameplate-default'];
        const unlocked = data.unlockedSkins || [];
        const missingDefaults = defaults.filter(id => !unlocked.includes(id));
        const needsSelected = !data.selectedSkins;

        if (missingDefaults.length > 0 || needsSelected) {
          const updates = {};
          if (missingDefaults.length > 0) {
            updates.unlockedSkins = arrayUnion(...missingDefaults);
            data.unlockedSkins = [...unlocked, ...missingDefaults];
          }
          if (needsSelected) {
            updates.selectedSkins = {
              territory: defaults[0],
              race: defaults[1],
              nameplate: defaults[2]
            };
            data.selectedSkins = updates.selectedSkins;
          }
          await updateDoc(userRef, { ...updates, updatedAt: new Date() });
        }

        return data;
      } else {
        // Create new profile - only works if online usually, 
        // but with persistence it might queue properly.
        const newProfile = {
          gold: 0,
          unlockedSkins: ['territory-default', 'race-default', 'nameplate-default'],
          selectedSkins: {
            territory: 'territory-default',
            race: 'race-default',
            nameplate: 'nameplate-default'
          },
          gamesPlayed: 0,
          gamesWon: 0
        };
        await setDoc(userRef, newProfile);
        return newProfile;
      }
    } catch (error) {
      console.error("Error fetching user profile:", error);
      if (error.code === 'unavailable' || error.message.includes('BLOCKED_BY_CLIENT')) {
          console.warn("Firestore access might be blocked by a browser extension (e.g., AdBlock, Privacy Badger).");
      }
      throw error;
    }
  },

  /**
   * Updates user profile data
   */
  async updateProfile(userId, data) {
    if (!userId) return;
    try {
      const userRef = doc(db, "users", userId);
      await updateDoc(userRef, {
        ...data,
        updatedAt: new Date()
      });
      return true;
    } catch (error) {
      console.error("Error updating user profile:", error);
      throw error;
    }
  },

  /**
   * Purchases a skin (deducts gold and unlocks the skin)
   */
  async purchaseSkin(userId, skinId, price) {
    if (!userId || !skinId || price === undefined) return;
    const userRef = doc(db, "users", userId);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await this.getUserProfile(userId);
      return this.purchaseSkin(userId, skinId, price);
    }
    const profile = snap.data();
    if (profile.unlockedSkins?.includes(skinId)) {
      return { success: true, alreadyOwned: true };
    }
    if ((profile.gold || 0) < price) {
      throw new Error('Not enough gold');
    }

    await updateDoc(userRef, {
      gold: (profile.gold || 0) - price,
      unlockedSkins: arrayUnion(skinId),
      updatedAt: new Date()
    });

    return { success: true };
  },

  /**
   * Sets selected skins
   */
  async setSelectedSkins(userId, selectedSkins) {
    if (!userId || !selectedSkins) return;
    const userRef = doc(db, "users", userId);
    await updateDoc(userRef, {
      selectedSkins: selectedSkins,
      updatedAt: new Date()
    });
    return true;
  },

  /**
   * Awards gold to the user.
   */
  async awardGold(userId, amount) {
    if (!userId) return;
    try {
      const userRef = doc(db, "users", userId);
      
      // Ensure document exists first (in case they won their first game immediately)
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
          await this.getUserProfile(userId);
      }

      await updateDoc(userRef, {
        gold: increment(amount)
      });
    } catch (error) {
       console.error("Error awarding gold:", error);
    }
  },

  /**
   * Records a game win.
   */
  async recordWin(userId) {
    if (!userId) return;
    try {
      const userRef = doc(db, "users", userId);
      await updateDoc(userRef, {
        gamesWon: increment(1),
        gamesPlayed: increment(1)
      });
    } catch (error) {
      console.error("Error recording win:", error);
    }
  },

  /**
   * Records a game played (loss/abort).
   */
  async recordGamePlayed(userId) {
    if (!userId) return;
    try {
      const userRef = doc(db, "users", userId);
      
      // Ensure doc exists
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
          await this.getUserProfile(userId);
      }

      await updateDoc(userRef, {
        gamesPlayed: increment(1)
      });
    } catch (error) {
      console.error("Error recording game played:", error);
    }
  }
};

