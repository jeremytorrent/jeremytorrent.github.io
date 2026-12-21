import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { readerStatus, setReader, type ReaderProvider } from './store';
import './gemini.css';

const names = { openai: 'OpenAI', gemini: 'Gemini' };

function KeyForm() {
  const field = useRef<HTMLInputElement>(null);
  const [provider, choose] = useState<ReaderProvider>('openai');
  const [active, setActive] = useState<ReaderProvider | null | undefined>(undefined);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [attempt, retry] = useState(0);
  const openai = provider === 'openai';

  useEffect(() => {
    let live = true;
    Promise.all([readerStatus('openai'), readerStatus('gemini')])
      .then(([gpt, gemini]) => {
        if (!live) return;
        const current = gpt ? 'openai' : gemini ? 'gemini' : null;
        setActive(current);
        choose(current ?? 'openai');
      })
      .catch(() => {
        if (live) setError('Impossible de vérifier le service actif.');
      });
    return () => { live = false; };
  }, [attempt]);

  async function change(remove: boolean) {
    if (busy || active === undefined || !field.current) return;
    if (remove && !window.confirm('Retirer la clé de la bibliothèque et conserver les fiches ?')) return;
    const value = remove ? null : field.current.value.trim();
    field.current.value = '';
    setError('');
    setMessage('');
    if (value !== null && (!value || openai !== value.startsWith('sk-'))) {
      setError('Vérifie que la clé correspond bien à ' + names[provider] + '.');
      return;
    }
    setBusy(remove ? 'remove' : 'save');
    try {
      const enabled = await setReader(provider, value);
      if (enabled === remove) throw Error();
      setActive(enabled ? provider : null);
      setMessage(
        enabled
          ? names[provider] + ' est activé pour tes prochains imports de DOI.'
          : 'Clé retirée. Pour la révoquer, supprime-la aussi chez ' + names[provider] + '.',
      );
    } catch {
      setError(
        remove
          ? 'Retrait non confirmé. Vérifie ta connexion.'
          : 'Activation non confirmée. Vérifie ta clé et l’accès du projet au modèle.',
      );
    } finally {
      setBusy(null);
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    void change(false);
  }

  if (active === undefined) {
    return error ? (
      <p role="alert">
        {error}{' '}
        <button className="basic" onClick={() => { setError(''); retry((i) => i + 1); }}>
          Réessayer
        </button>
      </p>
    ) : <p role="status">Vérification en cours…</p>;
  }
  return (
    <div id="gemini-panel" aria-busy={!!busy}>
      <p><strong>{active ? names[active] + ' activé' : 'Guide automatique sans clé API'}</strong></p>
      <div className="gemini-actions" role="group" aria-label="Service d’analyse">
        {(['openai', 'gemini'] as const).map((service) => (
          <button
            key={service}
            type="button"
            className={provider === service ? 'solid' : 'basic'}
            disabled={!!busy}
            aria-pressed={provider === service}
            onClick={() => {
              if (provider === service) return;
              if (field.current) field.current.value = '';
              choose(service);
              setError('');
              setMessage('');
            }}
          >
            {names[service]}
          </button>
        ))}
      </div>
      {openai ? (
        <p>
          <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">
            Créer une clé API OpenAI
          </a>{' '}
          pour GPT-5.4 mini. L’API utilise les crédits de ton projet OpenAI et peut générer
          des frais pour chaque DOI. Vérifie ton{' '}
          <a href="https://platform.openai.com/settings/organization/billing/overview" target="_blank" rel="noopener noreferrer">
            solde
          </a>{' '}
          avant un import groupé. Le modèle n’a pas accès à tes conversations ChatGPT.
        </p>
      ) : (
        <p>
          Crée une clé dans{' '}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">
            Google AI Studio
          </a>. Pour éviter les frais, utilise un projet sans facturation activée.
        </p>
      )}
      <p id="gemini-privacy">
        {names[provider]} reçoit le titre et le résumé ou le texte public disponible. Tes notes et tes
        PDF privés restent dans la bibliothèque. La clé est chiffrée sur le serveur. Ne la colle jamais
        dans le chat.
      </p>
      {active && active !== provider && <p>Activer {names[provider]} remplacera la clé {names[active]} enregistrée.</p>}
      <form autoComplete="off" method="post" onSubmit={submit}>
        <label htmlFor="gemini-secret">
          {active === provider ? 'Nouvelle clé API ' : 'Clé API '}{names[provider]}
        </label>
        <input
          key={provider}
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
            {busy === 'save' ? 'Vérification…' : active === provider ? 'Remplacer la clé' : 'Activer ' + names[provider]}
          </button>
          {active === provider && (
            <button type="button" className="basic" disabled={!!busy} onClick={() => void change(true)}>
              {busy === 'remove' ? 'Retrait…' : 'Retirer la clé'}
            </button>
          )}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </div>
  );
}

export default function ReaderSettings({ elevated }: { elevated: boolean }) {
  useEffect(() => {
    if (location.hash === '#analyse-doi') document.getElementById('analyse-doi')?.scrollIntoView();
  }, []);
  return (
    <section id="analyse-doi" className="gemini-settings" aria-labelledby="gemini-heading">
      <h2 id="gemini-heading">Analyse dès l’import</h2>
      <p>
        Chaque DOI est classé dès l’enregistrement. Active un service pour obtenir une analyse
        en français des prochaines références. Les imports déjà en cours restent inchangés.
        Sans clé, tu obtiens un guide si une source publique est disponible.
      </p>
      {elevated ? (
        <KeyForm />
      ) : (
        <p>
          <a href="#verify-security">Confirme ton identité avec un code</a> pour gérer ta clé OpenAI ou Gemini.
        </p>
      )}
    </section>
  );
}
