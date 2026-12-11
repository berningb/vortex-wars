import React, { useEffect, useRef } from 'react';
import './commander-guide.css';

export function shouldShowGuide() {
  try {
    return localStorage.getItem('vw-commander-guide-seen') !== 'yes';
  } catch {
    return true;
  }
}

export function rememberGuide() {
  try {
    localStorage.setItem('vw-commander-guide-seen', 'yes');
  } catch {
    // The guide remains usable when browser storage is unavailable.
  }
}

export default function CommanderGuide({ onClose, onPractice }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return (
    <dialog ref={dialogRef} className="commander-guide" aria-labelledby="commander-guide-title"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <div className="guide-illustration" aria-hidden="true">
        {['6', 'HQ', '3'].map((mark, i) => (
          <div key={i} className="guide-hex" data-position={i}><span>{mark}</span></div>
        ))}
      </div>
      <div className="guide-content">
        <p className="guide-kicker">First time here?</p>
        <h2 id="commander-guide-title">Welcome, commander!</h2>
        <p className="guide-intro">Your first battle is ready. Claim a foothold, lead an attack, and see what happens when you fight for a supply crate.</p>
        <footer className="guide-welcome-actions">
          <button className="front-button front-primary" onClick={onPractice}>Start guided practice</button>
          <button className="guide-skip" onClick={onClose}>Skip to menu</button>
        </footer>
      </div>
    </dialog>
  );
}
