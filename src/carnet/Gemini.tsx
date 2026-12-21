import { useRef, useState, type SubmitEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { geminiStatus, setGemini } from './store';
import './gemini.css';

function KeyForm() {
  const field = useRef<HTMLInputElement>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<'status' | 'save' | 'remove' | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [expanded, setExpanded] = useState(false);

  async function toggle() {
    if (busy) return;
    setError('');
    setMessage('');
    setConfigured(null);
    if (expanded) {
      if (field.current) field.current.value = '';
      setExpanded(false);
      return;
    }
    setExpanded(true);
    setBusy('status');
    try {
      setConfigured(await geminiStatus());
    } catch {
      setError('Impossible de vérifier si une clé est enregistrée. Referme cette section et réessaie.');
    } finally {
      setBusy(null);
    }
  }

  async function change(remove: boolean) {
    if (busy || configured === null || !field.current) return;
    if (
      remove &&
      !window.confirm('Retirer la clé de cette bibliothèque ? Les fiches existantes seront conservées.')
    )
      return;
    const value = remove ? null : field.current.value.trim();
    field.current.value = '';
    setError('');
    setMessage('');
    if (value === '') {
      setError('Colle ta clé Google AI Studio dans le champ prévu.');
      return;
    }
    setBusy(remove ? 'remove' : 'save');
    try {
      const active = await setGemini(value);
      setConfigured(active);
      if (active === remove) {
        setError(
          remove
            ? 'La clé est toujours enregistrée. Réessaie.'
            : 'La clé n’a pas été activée. Vérifie ton projet Google AI Studio.',
        );
        return;
      }
      setMessage(
        active
          ? 'Gemini est activé pour tes prochains imports de DOI.'
          : 'La clé a été retirée de ta bibliothèque.',
      );
    } catch {
      setError(
        remove
          ? 'Retrait non confirmé. Vérifie ta connexion et réessaie.'
          : 'Activation non confirmée. Vérifie la clé, l’accès du projet à Gemini et ta connexion.',
      );
    } finally {
      setBusy(null);
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    void change(false);
  }

  return (
    <>
      <button
        type="button"
        className="basic gemini-toggle"
        aria-expanded={expanded}
        aria-controls="gemini-panel"
        onClick={() => void toggle()}
        disabled={!!busy}
      >
        Gérer ma clé Gemini <ChevronDown aria-hidden="true" />
      </button>
      <div id="gemini-panel" hidden={!expanded} aria-busy={!!busy}>
        {busy === 'status' && <p role="status">Vérification en cours…</p>}
        {expanded && configured !== null && (
          <>
            <p>
              {configured ? 'Une clé est enregistrée. ' : ''}
              Pour éviter les frais, utilise uniquement une clé d’un projet{' '}
              <strong>sans facturation activée</strong> dans{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                Google AI Studio
              </a>
              . Les quotas gratuits de Google s’appliquent.
            </p>
            <p id="gemini-privacy">
              Gemini reçoit uniquement les sources publiques associées au DOI. Tes notes et tes PDF
              privés restent dans la bibliothèque. La clé est conservée sur le serveur. Ne la partage
              jamais dans le chat.
            </p>
            <form autoComplete="off" method="post" onSubmit={submit}>
              <label htmlFor="gemini-secret">
                {configured ? 'Nouvelle clé API Gemini' : 'Clé API Gemini'}
              </label>
              <input
                id="gemini-secret"
                type="password"
                ref={field}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                aria-describedby="gemini-privacy"
                required
                disabled={!!busy}
              />
              <div className="gemini-actions">
                <button className="solid" disabled={!!busy} type="submit">
                  {busy === 'save'
                    ? 'Vérification…'
                    : configured
                      ? 'Remplacer la clé'
                      : 'Activer Gemini'}
                </button>
                {configured && (
                  <button
                    type="button"
                    className="basic"
                    disabled={!!busy}
                    onClick={() => void change(true)}
                  >
                    {busy === 'remove' ? 'Retrait…' : 'Retirer la clé'}
                  </button>
                )}
              </div>
            </form>
            {configured && (
              <p className="gemini-hint">
                Pour révoquer la clé chez Google, supprime-la aussi dans Google AI Studio.
              </p>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </div>
    </>
  );
}

export default function Gemini({ elevated }: { elevated: boolean }) {
  return (
    <section className="gemini-settings" aria-labelledby="gemini-heading">
      <h2 id="gemini-heading">
        Gemini <span>Facultatif</span>
      </h2>
      <p>
        L’import d’un DOI crée immédiatement une fiche à partir des sources publiques disponibles, sans
        clé API. Tu peux activer Gemini pour obtenir une analyse plus approfondie en français lors de tes
        prochains imports.
      </p>
      {elevated ? (
        <KeyForm />
      ) : (
        <p>
          <a href="#verify-security">Confirme ton identité avec un code</a> pour gérer ta clé Gemini.
        </p>
      )}
    </section>
  );
}
