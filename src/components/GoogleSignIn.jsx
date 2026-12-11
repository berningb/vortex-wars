import React, { useState } from 'react';
import { signInWithGoogle } from '../firebase';

function storageAvailable() {
  const key = 'vw-auth-check-' + Date.now();
  try {
    return [window.sessionStorage, window.localStorage].every(storage => {
      storage.setItem(key, '1');
      const saved = storage.getItem(key) === '1';
      storage.removeItem(key);
      return saved;
    });
  } catch {
    return false;
  }
}

function signInError(code) {
  switch (code) {
    case 'auth/web-storage-unsupported':
      return 'Google sign-in needs browser storage. Allow site data and try again.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Google sign-in is unavailable in this browser.';
    case 'auth/popup-blocked':
      return 'Allow pop-ups for this site, then try signing in again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in was canceled. You can try again.';
    case 'auth/unauthorized-domain':
      return 'This address is not authorized for Google sign-in.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is disabled in Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Could not reach Google sign-in. Check your connection and try again.';
    default:
      return 'Google sign-in could not finish. Try again.';
  }
}

export default function GoogleSignIn({ onCredential }) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [copyStatus, setCopyStatus] = useState('');
  const ua = navigator.userAgent;
  const apple = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const mobile = apple || /Android/i.test(ua);
  const embedded = /FBAN|FBAV|Instagram|Discord|; wv\)|Line\//i.test(ua)
    || (apple && /AppleWebKit/i.test(ua) && !/Safari|CriOS|FxiOS|EdgiOS/i.test(ua));
  const browser = apple ? 'Safari' : mobile ? 'Chrome' : 'your browser';
  const gameUrl = window.location.origin + window.location.pathname;
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(gameUrl);
      setCopyStatus('Link copied. Paste it into ' + browser + '.');
    } catch {
      setCopyStatus(gameUrl);
    }
  }
  const localUrl = new URL(window.location.href);
  if (import.meta.env.DEV && (localUrl.hostname === '127.0.0.1' || localUrl.hostname === '[::1]')) {
    localUrl.hostname = 'localhost';
    return (
      <>
        <a className="google-sign-in" href={localUrl.href}>Open localhost for Google sign-in</a>
        <p className="title-auth-note">Firebase authorizes Google sign-in on localhost.</p>
      </>
    );
  }

  const start = async () => {
    setError('');
    if (!storageAvailable()) {
      setError(signInError('auth/web-storage-unsupported'));
      return;
    }
    setPending(true);
    try {
      onCredential(await signInWithGoogle());
    } catch (failure) {
      setError(signInError(failure?.code));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      {embedded ? <button type="button" className="google-sign-in" onClick={copyLink}>
        Copy game link for {browser}
      </button> : <button type="button" className="google-sign-in" onClick={start} disabled={pending} aria-busy={pending}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-1.1 3.2-3.5 5.7-6.7 7.1l6.3 5.3C37.4 38.4 44 33 44 24c0-1.3-.1-2.7-.4-3.5z" />
        </svg>
        {pending ? 'Opening Google sign-in…' : 'Sign in with Google'}
      </button>}
      {error && <p className="title-auth-note" role="status">{error}</p>}
      {(mobile || embedded || error) && <div className="auth-browser-help">
        {embedded || error ? <>Open the game directly in {browser} to sign in with Google.</>
          : <>In an app? Open the game in {browser} before signing in.</>}
        {!embedded && <button type="button" onClick={copyLink}>Copy game link</button>}
        {copyStatus && <div role="status">{copyStatus}</div>}
      </div>}
    </>
  );
}
