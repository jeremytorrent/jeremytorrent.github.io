import { useState, useEffect, type ReactNode, type SubmitEvent } from 'react';
import { ShieldCheck, Smartphone, KeyRound, X } from 'lucide-react';
import { OpenBook } from './Gate';
import * as db from './store';
import {
  forgetAllBrowsers,
  forgetBrowser,
  rememberBrowser,
  resumeBrowser,
  trustExpires,
} from './trust';

function Enrolment({ setup }: { setup: db.Setup }) {
  return (
    <div className="pairing">
      <p>
        Dans Google Authenticator ou une application compatible, touche + puis scanne ce QR code.
      </p>
      <img
        src={setup.qr}
        alt="QR code à scanner dans ton application"
        width="204"
        height="204"
        referrerPolicy="no-referrer"
      />
      <details>
        <summary>Sur le même téléphone ? Afficher la clé</summary>
        <p>
          Choisis « Saisir une clé de configuration », donne un nom au compte et sélectionne « Basée
          sur l’heure ».
        </p>
        <code dir="ltr">{setup.secret}</code>
      </details>
      <small>
        Cette clé permet de générer tes codes. Ne la partage jamais et ne conserve aucune capture
        d’écran.
      </small>
    </div>
  );
}
function OTP({
  submit,
  busy,
  label = 'Valider le code',
  children,
}: {
  submit: (code: string) => void;
  busy: boolean;
  label?: string;
  children?: ReactNode;
}) {
  function send(ev: SubmitEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (busy) return;
    const field = ev.currentTarget.elements.namedItem('otp');
    if (!(field instanceof HTMLInputElement)) return;
    const code = field.value.replace(/\s/g, '');
    field.value = '';
    submit(code);
  }
  return (
    <form onSubmit={send} className="otp-form">
      <fieldset disabled={busy}>
        <label>
          Code à 6 chiffres
          <input
            name="otp"
            inputMode="numeric"
            autoComplete="one-time-code"
            type="text"
            maxLength={7}
            pattern="[0-9]{3} ?[0-9]{3}"
            required
            placeholder="000 000"
            autoCapitalize="off"
            spellCheck={false}
          />
        </label>
        {children}
        <button className="gate-submit solid" type="submit">
          {busy ? 'Vérification…' : label}
        </button>
      </fieldset>
    </form>
  );
}
function DevicePicker({
  devices,
  selected,
  select,
  busy,
}: {
  devices: db.Device[];
  selected: string;
  select: (id: string) => void;
  busy: boolean;
}) {
  if (devices.length < 2) return null;
  return (
    <label>
      Appareil
      <select value={selected} onChange={(e) => select(e.target.value)} disabled={busy}>
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    </label>
  );
}
const wrong =
  'Code non validé. Attends le prochain code, vérifie l’heure de ton téléphone et réessaie.';
const unavailable =
  'Connexion au service interrompue. Actualise cette page pour vérifier ton accès.';
function Idle({ seconds, children }: { seconds: number; children: ReactNode }) {
  const [warning, warn] = useState('');
  const [locked, lock] = useState(false);
  useEffect(() => {
    let last = Date.now(),
      sent = last,
      checked = last,
      max = last + seconds * 1000,
      inflight = false,
      ending = false;
    const stop = () => {
      if (ending) return;
      ending = true;
      lock(true);
      void db.logout();
    };
    function check(ev?: Event) {
      if (ending) return;
      const now = Date.now();
      if (now >= max || now - last >= 1800000 || now - checked >= 1800000) {
        stop();
        return;
      }
      if (
        ev &&
        ev.type !== 'visibilitychange' &&
        ev.isTrusted &&
        document.visibilityState === 'visible'
      )
        last = now;
      warn(
        max - now < 120000
          ? 'Fin de session dans moins de deux minutes. Enregistre tes modifications.'
          : now - last >= 1680000
            ? 'Verrouillage imminent. Touche l’écran ou appuie sur une touche pour continuer.'
            : '',
      );
      if (
        !inflight &&
        ((last > sent && now - sent > 45000) ||
          (last > checked && now - checked >= 1750000) ||
          (ev?.type === 'visibilitychange' && document.visibilityState === 'visible'))
      ) {
        inflight = true;
        sent = now;
        void db
          .touch()
          .then((s) => {
            if (s <= 0) {
              stop();
              return;
            }
            checked = now;
            max = Math.min(max, now + s * 1000);
          })
          .catch(() => {
            sent = now - 35000;
            if (now - checked > 120000)
              warn('Connexion perdue. Vérifie le réseau avant de modifier tes fiches.');
          })
          .finally(() => {
            inflight = false;
          });
      }
    }
    const events = ['keydown', 'pointerdown', 'input', 'wheel', 'touchmove', 'visibilitychange'];
    for (const ev of events) document.addEventListener(ev, check, { capture: true, passive: true });
    const clock = window.setInterval(check, 10000);
    return () => {
      ending = true;
      window.clearInterval(clock);
      for (const ev of events) document.removeEventListener(ev, check, true);
    };
  }, [seconds]);
  if (locked) return <p className="loading">Verrouillage…</p>;
  return (
    <>
      {warning && (
        <div className="lock-warning" role="status">
          {warning}
        </div>
      )}
      {children}
    </>
  );
}
export default function Security({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<db.Setup | null>(null);
  const [devices, setDevices] = useState<db.Device[] | null>(null);
  const [selected, select] = useState(''),
    [busy, wait] = useState(false),
    [error, alert] = useState('');
  const [seconds, allow] = useState(0);
  const [retry, refresh] = useState(0);
  const [remember, choose] = useState(false);
  const [failedToRemember, setFailedToRemember] = useState(false);
  useEffect(() => {
    let disposed = false;
    async function load() {
      try {
        const hasMfa = await db.elevated();
        if (disposed) return;
        if (hasMfa) {
          const remaining = await db.touch();
          if (disposed) return;
          if (!Number.isFinite(remaining) || remaining <= 0) {
            void db.logout();
            return;
          }
          allow(remaining);
          return;
        }
        // A saved browser is only a hint until the server validates this session.
        const remaining = await resumeBrowser().catch(() => 0);
        if (disposed) return;
        if (Number.isFinite(remaining) && remaining > 0) {
          allow(remaining);
          return;
        }
        const values = await db.devices();
        if (!disposed) {
          setDevices(values);
          select(values[0]?.id || '');
        }
      } catch {
        if (!disposed) alert(unavailable);
      }
    }
    void load();
    return () => {
      disposed = true;
    };
  }, [retry]);
  useEffect(() => {
    if (seconds) return;
    const t = window.setTimeout(() => void db.logout(), 600000);
    return () => window.clearTimeout(t);
  }, [seconds]);
  async function start() {
    wait(true);
    alert('');
    try {
      setPending(await db.beginSetup(false));
    } catch {
      alert('Impossible de préparer le QR code. Actualise la page ou réessaie dans une minute.');
    } finally {
      wait(false);
    }
  }
  async function submit(code: string) {
    wait(true);
    alert('');
    let verified = false;
    try {
      await db.verifyCode(pending?.id || selected, code);
      verified = true;
      setPending(null);
      setDevices(null);
      const s = await db.touch();
      if (!Number.isFinite(s) || s <= 0) {
        void db.logout();
        return;
      }
      if (remember) {
        try {
          await rememberBrowser();
        } catch {
          setFailedToRemember(true);
        }
      }
      allow(s);
    } catch {
      alert(verified ? unavailable : wrong);
    } finally {
      wait(false);
    }
  }
  if (seconds > 0)
    return (
      <Idle seconds={seconds}>
        {failedToRemember && (
          <div className="trust-notice" role="status">
            <span>
              Connexion réussie. Impossible de mémoriser ce navigateur. Le code pourra être demandé
              à ta prochaine connexion.
            </span>
            <button
              className="round"
              aria-label="Fermer le message"
              onClick={() => setFailedToRemember(false)}
            >
              <X size={18} />
            </button>
          </div>
        )}
        {children}
      </Idle>
    );
  if (!devices && !error) return <p className="loading">Vérification de la session…</p>;
  return (
    <main className="gate mfa">
      <div className="gate-panel">
        <div className="gate-cover">
          <div className="gate-signature">
            <ShieldCheck />
            Jeremy Torrent
          </div>
          <h1>Bibliothèque</h1>
          <OpenBook />
        </div>
        <div className="gate-form">
          <p className="gate-private">
            <KeyRound size={17} />
            Étape 2 sur 2
          </p>
          <h2>
            {!devices
              ? 'Accès protégé'
              : devices.length
                ? 'Code de sécurité'
                : 'Configurer la double authentification'}
          </h2>
          {devices && devices.length === 0 && !pending && (
            <>
              <p className="gate-intro">
                Prépare Google Authenticator ou une autre application de codes temporaires. Tu
                pourras ajouter un appareil de secours dans « Mon espace ».
              </p>
              <button className="gate-submit" disabled={busy} onClick={start}>
                <Smartphone size={18} />
                Configurer mon application
              </button>
            </>
          )}
          {pending && <Enrolment setup={pending} />}
          {devices && devices.length > 0 && (
            <p className="gate-intro">
              Saisis le code affiché dans ton application d’authentification.
            </p>
          )}
          {devices && (
            <DevicePicker devices={devices} selected={selected} select={select} busy={busy} />
          )}
          {pending || devices?.length ? (
            <OTP submit={submit} busy={busy}>
              <div className="trust-choice">
                <label>
                  <input
                    type="checkbox"
                    name="remember"
                    checked={remember}
                    onChange={(e) => choose(e.target.checked)}
                    aria-describedby="trust-help"
                  />
                  Faire confiance à ce navigateur pendant 30 jours
                </label>
                <small id="trust-help">
                  Uniquement sur ton appareil personnel. Ton mot de passe restera nécessaire.
                </small>
              </div>
            </OTP>
          ) : null}
          {error && <p role="alert">{error}</p>}
          {error && !devices && (
            <button
              className="gate-submit"
              onClick={() => {
                alert('');
                refresh((i) => i + 1);
              }}
            >
              Réessayer
            </button>
          )}
          <button className="gate-switch" disabled={busy} onClick={() => void db.logout()}>
            Retour à la connexion
          </button>
        </div>
      </div>
    </main>
  );
}

export function Devices({ onAssurance }: { onAssurance?: (elevated: boolean) => void }) {
  const [devices, list] = useState<db.Device[]>([]);
  const [elevated, setElevated] = useState<boolean | null>(null);
  const [selected, select] = useState('');
  const [expires, setExpires] = useState(0);
  const [pending, setup] = useState<db.Setup | null>(null);
  const [removing, remove] = useState('');
  const [message, tell] = useState(''),
    [busy, wait] = useState(false);
  const keep = devices.find((d) => d.id !== removing);
  useEffect(() => {
    let disposed = false;
    void Promise.all([db.devices(), db.elevated()])
      .then(([values, verified]) => {
        if (disposed) return;
        list(values);
        select(values[0]?.id || '');
        setElevated(verified);
        onAssurance?.(verified);
      })
      .catch(() => {
        if (!disposed) tell(unavailable);
      });
    void trustExpires()
      .then((until) => {
        if (!disposed && until > Date.now()) setExpires(until);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [onAssurance]);
  async function run(fn: () => Promise<void>, failure = unavailable) {
    if (busy) return;
    wait(true);
    tell('');
    try {
      await fn();
    } catch {
      tell(failure);
    } finally {
      wait(false);
    }
  }
  async function submit(code: string) {
    if (pending) {
      await db.verifyCode(pending.id, code);
      setup(null);
      list(await db.devices());
      tell(
        'Appareil de secours vérifié. Tu peux maintenant utiliser l’un ou l’autre pour te connecter.',
      );
    } else if (removing && keep) {
      await db.verifyCode(keep.id, code);
      await db.forget(removing);
      remove('');
      list(await db.devices());
      tell('Appareil retiré.');
    }
  }
  async function verifySecurity(code: string) {
    try {
      await db.verifyCode(selected, code);
    } catch {
      tell(wrong);
      return;
    }
    const seconds = await db.touch();
    if (!Number.isFinite(seconds) || seconds <= 0 || !(await db.elevated())) {
      void db.logout();
      return;
    }
    setElevated(true);
    onAssurance?.(true);
    tell('Code validé. Tu peux modifier tes réglages de sécurité.');
  }
  async function forget(all: boolean) {
    if (all) {
      if (!elevated || !window.confirm('Demander à nouveau le code sur tous les navigateurs ?'))
        return;
      await forgetAllBrowsers();
    } else {
      if (!elevated && !window.confirm('Oublier ce navigateur et te déconnecter maintenant ?'))
        return;
      await forgetBrowser();
    }
    setExpires(0);
    if (!elevated) {
      void db.logout();
      return;
    }
    tell(all ? 'Tous les navigateurs ont été oubliés.' : 'Ce navigateur a été oublié.');
  }
  return (
    <section className="security-devices">
      <h2>Double authentification</h2>
      <p>Session limitée à 12 h. Après 30 minutes sans activité, tu devras te reconnecter.</p>
      {elevated === false && devices.length > 0 && (
        <div className="trust-verify" id="verify-security">
          <p>
            Ce navigateur est reconnu. Confirme ton identité pour modifier ton mot de passe ou gérer
            les autres appareils.
          </p>
          <DevicePicker devices={devices} selected={selected} select={select} busy={busy} />
          <OTP
            busy={busy}
            submit={(code) => run(() => verifySecurity(code))}
            label="Vérifier mon identité"
          />
        </div>
      )}
      {devices.map((d) => (
        <div className="device" key={d.id}>
          <ShieldCheck />
          <span>{d.name}</span>
          {elevated && devices.length > 1 && !pending && !removing && (
            <button
              className="text-action"
              disabled={busy}
              onClick={() => {
                remove(d.id);
                tell('');
              }}
            >
              Retirer
            </button>
          )}
        </div>
      ))}
      {elevated && devices.length === 1 && !pending && (
        <>
          <p>
            Pour garder l’accès en cas de perte du téléphone, configure l’application
            d’authentification sur un deuxième appareil.
          </p>
          <button
            className="basic"
            disabled={busy}
            onClick={() => run(async () => setup(await db.beginSetup(true)))}
          >
            Ajouter un appareil de secours
          </button>
        </>
      )}
      {pending && <Enrolment setup={pending} />}
      {removing && keep && (
        <p>
          Pour retirer {devices.find((d) => d.id === removing)?.name}, saisis le code de l’appareil
          à conserver, {keep.name}.
        </p>
      )}
      {(pending || removing) && (
        <>
          <OTP
            busy={busy}
            submit={(c) => run(() => submit(c), wrong)}
            label={pending ? 'Valider le code' : 'Confirmer le retrait'}
          />
          <button
            className="text-action"
            disabled={busy}
            onClick={() =>
              run(async () => {
                if (pending) await db.forget(pending.id);
                setup(null);
                remove('');
              })
            }
          >
            Annuler
          </button>
        </>
      )}
      {!pending && !removing && elevated !== null && (
        <>
          <h2>Navigateurs de confiance</h2>
          <p>
            {expires > 0
              ? 'Même après déconnexion, ce navigateur pourra être reconnu jusqu’au ' +
                new Date(expires).toLocaleDateString('fr-CH', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }) +
                '.'
              : 'Pour mémoriser ce navigateur, coche « Faire confiance à ce navigateur » à ta prochaine connexion.'}
          </p>
          <div className="trust-actions">
            {expires > 0 && (
              <button className="basic" disabled={busy} onClick={() => run(() => forget(false))}>
                Oublier ce navigateur
              </button>
            )}
            {elevated && (
              <button className="basic" disabled={busy} onClick={() => run(() => forget(true))}>
                Oublier tous les navigateurs
              </button>
            )}
          </div>
          {elevated && (
            <>
              <p>
                En déconnectant les autres appareils, tu retires aussi ta confiance à leurs
                navigateurs.
              </p>
              <button
                className="basic"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await db.revokeOthers();
                    tell('Autres sessions déconnectées.');
                  })
                }
              >
                Déconnecter les autres appareils
              </button>
            </>
          )}
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
