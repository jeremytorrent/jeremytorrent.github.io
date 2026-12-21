'use client';

import { useState, type SubmitEvent } from 'react';

type Props = {
  login: (email: string, password: string) => Promise<void>;
  notice?: string;
};

export function OpenBook() {
  return (
    <svg
      className="gate-book"
      viewBox="0 0 396 250"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="237" cy="74" r="44" fill="#e6bd79" stroke="none" />
      <path d="M24 162h348M46 172h307M79 182h236" opacity=".28" />
      <path d="m198 226-166-60 16-18 150 54 150-54 16 18-166 60Z" fill="#17473b" />
      <path d="m198 218-159-58m159 58 159-58M198 211l-152-56m152 56 152-56" />
      {[false, true].map((right) => (
        <g key={String(right)} transform={right ? 'translate(396 0) scale(-1 1)' : undefined}>
          <path d="M198 204 39 146q53-49 159 33Z" fill="#17473b" />
          <path d="M198 204 48 132q80-39 150 51Z" fill="#17473b" />
          <path d="M198 204 62 115q80-20 136 71Z" fill="#17473b" />
          <path d="M198 204 80 97q78-7 118 92Z" fill="#17473b" />
          <path d="M198 204 102 76q59 7 96 113Z" fill="#17473b" />
          <path d="M198 204 129 58q48 16 69 131Z" fill="#17473b" />
          <path d="M198 204 159 43q37 40 39 146Z" fill="#17473b" />
        </g>
      ))}
      <path d="M198 188v37" />
    </svg>
  );
}

export default function Gate({ login, notice }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get('email') || '').trim();
    const password = String(data.get('password') || '');
    setBusy(true);
    try {
      await login(email, password);
      form.reset();
    } catch {
      setError('Connexion impossible. Vérifie tes identifiants et ta connexion internet.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="gate">
      <div className="gate-panel">
        <div className="gate-cover">
          <div className="gate-signature">
            <svg
              viewBox="0 0 34 30"
              width="31"
              height="28"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M17 27 2 21V6l15 6 15-6v15zm0-15v15M6 3l11 5 11-5" />
            </svg>
            Jeremy Torrent
          </div>
          <h1>Bibliothèque</h1>
          <OpenBook />
        </div>
        <div className="gate-form">
          <p className="gate-private">
            <svg
              width="15"
              height="16"
              viewBox="0 0 16 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <rect x="2" y="8" width="12" height="9" rx="2" />
              <path d="M4 8V5a4 4 0 0 1 8 0v3m-4 4v1" />
            </svg>{' '}
            Espace privé
          </p>
          <h2 id="gate-heading">Connexion</h2>
          <p className="gate-intro">
            La vérification en deux étapes protège tes fiches et tes documents.
          </p>
          {notice && (
            <p className="gate-notice" role="status">
              {notice}
            </p>
          )}
          <form onSubmit={submit} aria-labelledby="gate-heading" aria-busy={busy}>
            <fieldset disabled={busy}>
              <label>
                Identifiant (e-mail)
                <input
                  type="email"
                  inputMode="email"
                  name="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
              </label>
              <label>
                Mot de passe
                <input name="password" type="password" autoComplete="current-password" required />
              </label>
              {error && <p role="alert">{error}</p>}
              <button className="gate-submit" type="submit">
                {busy ? 'Connexion en cours…' : 'Se connecter'}
              </button>
            </fieldset>
          </form>
        </div>
      </div>
      <a className="gate-home" href="/">
        Retour au site de Jeremy Torrent
      </a>
    </main>
  );
}
