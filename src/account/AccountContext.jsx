import { afterVictory, savedProgress } from '../maps/campaign';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { signOutGoogle } from '../firebase';
import { BACKGROUNDS, FREE_RACES, RACE_PRICES, SHAPES, TITLES } from './catalog';
import { HQ_ABILITIES, HQ_AIRDROP } from '../utils/hqAbilities';
import { TERRITORY_SKINS } from '../constants/skins';

const STORAGE_KEY = 'vw-accounts';
const SESSION_KEY = 'vw-session';
const PAID_KEY = 'vw-paid-wins';

const AccountContext = createContext(null);

const emptyOwned = () => ({
  titles: TITLES.filter(item => item.price === 0).map(item => item.id),
  shapes: SHAPES.filter(item => item.price === 0).map(item => item.id),
  backgrounds: BACKGROUNDS.filter(item => item.price === 0).map(item => item.id),
  races: [...FREE_RACES],
  avatars: ["default"],
  hqAbilities: HQ_ABILITIES.filter(item => item.price === 0).map(item => item.id),
  territories: TERRITORY_SKINS.filter(item => item.price === 0).map(item => item.id)
});

function createProfile(identity) {
  return {
    id: identity.id,
    provider: identity.provider,
    name: identity.name,
    tutorialOffered: false,
    email: identity.email || '',
    picture: identity.picture || '',
    gold: 0,
    campaignHexes: 0,
    unlockAll: identity.provider === 'google' || identity.id === 'guest',
    owned: emptyOwned(),
    equipped: {
      title: 'title-recruit',
      shape: 'shape-circle',
      background: 'bg-standard',
      territory: 'territory-default',
      avatar: "default",
      hqAbility: HQ_AIRDROP
    }
  };
}

function normalize(profile) {
  const fresh = emptyOwned();
  const owned = {
    titles: [...new Set([...(profile.owned?.titles || []), ...fresh.titles])],
    shapes: [...new Set([...(profile.owned?.shapes || []), ...fresh.shapes])],
    backgrounds: [...new Set([...(profile.owned?.backgrounds || []), ...fresh.backgrounds])],
    races: [...new Set([...(profile.owned?.races || []), ...fresh.races])],
    avatars: [...new Set(["default", ...(profile.owned?.avatars || [])])],
    hqAbilities: [...new Set([...(profile.owned?.hqAbilities || []), ...fresh.hqAbilities])],
    territories: [...new Set([...(profile.owned?.territories || []), ...fresh.territories])]
  };
  const unlockAll = profile.unlockAll === true || profile.provider === 'google' || profile.id === 'guest';
  const keep = (list, catalog, current, fallback) => (
    list.includes(current) || (unlockAll && catalog.some(item => item.id === current)) ? current : fallback
  );
  const equipped = {
    title: keep(owned.titles, TITLES, profile.equipped?.title, 'title-recruit'),
    shape: keep(owned.shapes, SHAPES, profile.equipped?.shape, 'shape-circle'),
    background: keep(owned.backgrounds, BACKGROUNDS, profile.equipped?.background, 'bg-standard'),
    territory: keep(owned.territories, TERRITORY_SKINS, profile.equipped?.territory, 'territory-default'),
    avatar: owned.avatars.includes(profile.equipped?.avatar) ? profile.equipped.avatar : "default",
    hqAbility: owned.hqAbilities.includes(profile.equipped?.hqAbility) ? profile.equipped.hqAbility : HQ_AIRDROP
  };
  return {
    ...profile,
    campaignHexes: savedProgress(profile),
    tutorialOffered: profile.tutorialOffered !== false,
    gold: Math.max(0, Number(profile.gold) || 0),
    unlockAll,
    owned,
    equipped
  };
}

function readAccounts() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeAccounts(accounts) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
}

export function decodeGoogleCredential(token) {
  const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const json = decodeURIComponent(atob(part).split('').map(char => (
    '%' + char.charCodeAt(0).toString(16).padStart(2, '0')
  )).join(''));
  const payload = JSON.parse(json);
  return {
    id: 'google:' + payload.sub,
    provider: 'google',
    name: payload.name || payload.email || 'Commander',
    email: payload.email || '',
    picture: payload.picture || ''
  };
}

export function AccountProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const accounts = readAccounts();
    let session;
    try { session = localStorage.getItem(SESSION_KEY); }
    catch { /* The login screen can still explain blocked storage. */ }
    if (session && accounts[session]) setAccount(normalize(accounts[session]));
    setReady(true);
  }, []);

  const persist = useCallback((next) => {
    const accounts = readAccounts();
    accounts[next.id] = next;
    writeAccounts(accounts);
    localStorage.setItem(SESSION_KEY, next.id);
    setAccount(next);
  }, []);

  const signIn = useCallback((identity) => {
    const accounts = readAccounts();
    const existing = accounts[identity.id] ? normalize(accounts[identity.id]) : createProfile(identity);
    if (identity.provider === 'google') {
      if (!existing.customName) existing.name = identity.name;
      existing.email = identity.email || '';
      existing.picture = identity.picture || '';
    }
    persist(existing);
  }, [persist]);

  const signOut = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    setAccount(null);
    signOutGoogle();
  }, []);

  const update = useCallback((mutator) => {
    setAccount(current => {
      if (!current) return current;
      const next = normalize(mutator(normalize(current)));
      const accounts = readAccounts();
      accounts[next.id] = next;
      writeAccounts(accounts);
      return next;
    });
  }, []);

  const setName = useCallback((name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    update(profile => ({ ...profile, name: trimmed, customName: true }));
  }, [update]);

  const markTutorialOffered = useCallback(() => {
    update(profile => profile.tutorialOffered ? profile : { ...profile, tutorialOffered: true });
  }, [update]);

  const setPracticeRace = useCallback((practiceRace) => {
    update(profile => ({ ...profile, practiceRace }));
  }, [update]);

  const buy = useCallback((item) => {
    let bought = false;
    update(profile => {
      const list = profile.owned[item.slot];
      if (!list || list.includes(item.id) || profile.gold < item.price) return profile;
      bought = true;
      const owned = { ...profile.owned, [item.slot]: [...list, item.id] };
      const equipped = { ...profile.equipped };
      if (item.slot === 'titles') equipped.title = item.id;
      if (item.slot === 'shapes') equipped.shape = item.id;
      if (item.slot === 'backgrounds') equipped.background = item.id;
      if (item.slot === 'territories') equipped.territory = item.id;
      if (item.slot === 'avatars') equipped.avatar = item.id;
      if (item.slot === 'hqAbilities') equipped.hqAbility = item.id;
      return { ...profile, gold: profile.gold - item.price, owned, equipped };
    });
    return bought;
  }, [update]);

  const equip = useCallback((item) => {
    update(profile => {
      if ((item.slot === 'hqAbilities' || item.slot === 'avatars' || !profile.unlockAll) && !profile.owned[item.slot]?.includes(item.id)) return profile;
      const equipped = { ...profile.equipped };
      if (item.slot === 'titles') equipped.title = item.id;
      if (item.slot === 'shapes') equipped.shape = item.id;
      if (item.slot === 'backgrounds') equipped.background = item.id;
      if (item.slot === 'territories') equipped.territory = item.id;
      if (item.slot === 'avatars') equipped.avatar = item.id;
      if (item.slot === 'hqAbilities') equipped.hqAbility = item.id;
      return { ...profile, equipped };
    });
  }, [update]);

  const awardVictory = useCallback((matchKey, amount, campaignIndex) => {
    if (!matchKey || amount <= 0) return 0;
    const paid = JSON.parse(sessionStorage.getItem(PAID_KEY) || '{}');
    if (paid[matchKey]) return Number(paid[matchKey]) || 0;
    paid[matchKey] = amount;
    sessionStorage.setItem(PAID_KEY, JSON.stringify(paid));
    update(profile => ({
      ...profile,
      gold: profile.gold + amount,
      campaignHexes: afterVictory(profile.campaignHexes, campaignIndex)
    }));
    return amount;
  }, [update]);

  const value = useMemo(() => ({
    account,
    ready,
    signIn,
    signOut,
    setName,
    markTutorialOffered,
    setPracticeRace,
    buy,
    equip,
    awardVictory,
    ownsRace: (raceId) => !!account?.unlockAll || !RACE_PRICES[raceId] || !!account?.owned.races.includes(raceId)
  }), [account, ready, signIn, signOut, setName, markTutorialOffered, setPracticeRace, buy, equip, awardVictory]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  const value = useContext(AccountContext);
  if (!value) throw new Error('useAccount must be used inside AccountProvider');
  return value;
}
