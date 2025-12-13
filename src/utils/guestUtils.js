/**
 * Utility functions for handling guest users
 */

const GUEST_ID_KEY = 'vortex_wars_guest_id';
const GUEST_NAME_KEY = 'vortex_wars_guest_name';

/**
 * Gets or creates a guest ID stored in localStorage
 */
export const getGuestId = () => {
  let guestId = localStorage.getItem(GUEST_ID_KEY);
  if (!guestId) {
    // Generate a unique guest ID
    guestId = `guest_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    localStorage.setItem(GUEST_ID_KEY, guestId);
  }
  return guestId;
};

/**
 * Gets or creates a guest display name
 */
export const getGuestName = () => {
  let guestName = localStorage.getItem(GUEST_NAME_KEY);
  if (!guestName) {
    // Generate a random guest name
    const adjectives = ['Swift', 'Bold', 'Clever', 'Fierce', 'Noble', 'Brave', 'Wise', 'Mighty'];
    const nouns = ['Warrior', 'Commander', 'Strategist', 'Champion', 'Hero', 'Leader', 'Guardian', 'Vanguard'];
    const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
    const noun = nouns[Math.floor(Math.random() * nouns.length)];
    guestName = `${adj} ${noun}`;
    localStorage.setItem(GUEST_NAME_KEY, guestName);
  }
  return guestName;
};

/**
 * Checks if an ID is a guest ID
 */
export const isGuestId = (userId) => {
  return userId && userId.startsWith('guest_');
};

