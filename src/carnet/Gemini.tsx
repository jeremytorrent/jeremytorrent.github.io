import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { readerStatus, setReader, ReaderSetupError, type ReaderProvider } from './store';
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
        if (live) setError('Couldn’t check which service is active.');
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  async function change(remove: boolean) {
    if (busy || active === undefined || !field.current) return;
    if (remove && !window.confirm('Remove the key from your library and keep your cards?')) return;
    const value = remove ? null : field.current.value.trim();
    setError('');
    setMessage('');
    if (
      value !== null &&
      (value.length < 25 || value.length > 512 || /[^a-zA-Z0-9_.-]|\.\.\./.test(value))
    ) {
      setError(
        'The key looks incomplete or invalid. Copy the entire key when you create it, before closing the window.',
      );
      return;
    }
    if (value !== null && (!value || openai !== value.startsWith('sk-'))) {
      setError('Make sure this is an API key for ' + names[provider] + '.');
      return;
    }
    setBusy(remove ? 'remove' : 'save');
    try {
      const enabled = await setReader(provider, value);
      if (enabled === remove) throw Error();
      if (field.current) field.current.value = '';
      setActive(enabled ? provider : null);
      setMessage(
        enabled
          ? names[provider] + ' is enabled for future DOI imports.'
          : 'Key removed. To revoke it, also delete it from ' + names[provider] + '.',
      );
    } catch (err) {
      if (err instanceof ReaderSetupError) {
        setError(err.message);
        return;
      }
      setError(
        remove
          ? 'Couldn’t confirm key removal. Check your connection.'
          : 'Couldn’t confirm activation. Check your connection and try again.',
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
        <button
          className="basic"
          onClick={() => {
            setError('');
            retry((i) => i + 1);
          }}
        >
          Try again
        </button>
      </p>
    ) : (
      <p role="status">Checking settings…</p>
    );
  }
  return (
    <div id="gemini-panel" aria-busy={!!busy}>
      <p>
        <strong>{active ? names[active] + ' enabled' : 'Automatic study guide (no API key)'}</strong>
      </p>
      <div className="gemini-actions" role="group" aria-label="Analysis provider">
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
        <>
          <p>
            On the{' '}
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">
              API Keys
            </a>{' '}
            page, click “Create new secret key,” then “Copy” before closing the window. If you can only
            see a masked key and didn’t save the full key, create a new one.
          </p>
          <p>
            GPT-5.4 mini uses your project’s API credits. Check whether your{' '}
            <a href="https://chatgpt.com/settings/billing" target="_blank" rel="noopener noreferrer">
              ChatGPT subscription
            </a>{' '}
            includes API credits, then check your{' '}
            <a
              href="https://platform.openai.com/settings/organization/billing/credit-grants"
              target="_blank"
              rel="noopener noreferrer"
            >
              credit grants
            </a>
            . Once you run out of credits, each analysis may incur charges.
          </p>
        </>
      ) : (
        <p>
          Create a key in{' '}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">
            Google AI Studio
          </a>
          . To avoid charges, use a project with billing turned off.
        </p>
      )}
      <p id="gemini-privacy">
        {names[provider]} receives the title and the abstract or publicly available text. Your notes and
        private PDFs stay in your library. The server encrypts your key. Never paste it into a chat.
      </p>
      {active && active !== provider && (
        <p>
          Enabling {names[provider]} will replace your saved {names[active]} key.
        </p>
      )}
      <form autoComplete="off" method="post" onSubmit={submit}>
        <label htmlFor="gemini-secret">
          {active === provider && 'New '}
          {names[provider]} API key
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
            {busy === 'save'
              ? 'Verifying…'
              : active === provider
                ? 'Replace key'
                : 'Enable ' + names[provider]}
          </button>
          {active === provider && (
            <button type="button" className="basic" disabled={!!busy} onClick={() => void change(true)}>
              {busy === 'remove' ? 'Removing…' : 'Remove key'}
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
    if (['#analyse-doi', '#doi-analysis'].includes(location.hash))
      document.getElementById('analyse-doi')?.scrollIntoView();
  }, []);
  return (
    <section id="analyse-doi" className="gemini-settings" aria-labelledby="gemini-heading">
      <h2 id="gemini-heading">Analyze on import</h2>
      <p>
        Your library automatically categorizes each DOI when you save it. Enable a provider to analyze
        new imports in American English. Adding credits won’t automatically reanalyze existing cards or
        imports queued before you enabled the provider. Without an API key, you’ll get a study guide when
        a public source is available.
      </p>
      {elevated ? (
        <KeyForm />
      ) : (
        <p>
          <a href="#verify-security">Verify your identity with a code</a> to manage your OpenAI or Gemini
          key.
        </p>
      )}
    </section>
  );
}
