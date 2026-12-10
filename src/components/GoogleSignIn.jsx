import React, { useState } from 'react';
import { signInWithGoogle } from '../firebase';

function signInError(code) {
  switch (code) {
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
      <button type="button" className="google-sign-in" onClick={start} disabled={pending} aria-busy={pending}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.7-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-1.1 3.2-3.5 5.7-6.7 7.1l6.3 5.3C37.4 38.4 44 33 44 24c0-1.3-.1-2.7-.4-3.5z" />
        </svg>
        {pending ? 'Opening Google sign-in…' : 'Sign in with Google'}
      </button>
      {error && <p className="title-auth-note" role="status">{error}</p>}
    </>
  );
}
