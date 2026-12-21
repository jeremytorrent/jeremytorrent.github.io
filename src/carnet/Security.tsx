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
        Open Google Authenticator or a compatible app, tap +, and scan this QR code.
      </p>
      <img
        src={setup.qr}
        alt="QR code for your authenticator app"
        width="204"
        height="204"
        referrerPolicy="no-referrer"
      />
      <details>
        <summary>On the same phone? Show setup key</summary>
        <p>
          Choose “Enter a setup key,” name the account, and select “Time based.”
        </p>
        <code dir="ltr">{setup.secret}</code>
      </details>
      <small>
        This key generates your codes. Never share it or save a screenshot.
      </small>
    </div>
  );
}
function OTP({
  submit,
  busy,
  label = 'Verify code',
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
          6-digit code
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
          {busy ? 'Verifying…' : label}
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
      Device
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
  'The code didn’t work. Check the time on your phone and try again with the next code.';
const unavailable =
  'Connection lost. Refresh this page to verify your access.';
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
          ? 'Your session ends in less than two minutes. Save your changes.'
          : now - last >= 1680000
            ? 'Your library will lock soon. Tap the screen or press a key to continue.'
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
              warn('Connection lost. Check your network before editing any cards.');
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
  if (locked) return <p className="loading">Locking your library…</p>;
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
      alert('Couldn’t generate the QR code. Refresh the page or try again in a minute.');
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
              You’re signed in. We couldn’t remember this browser, so you may need a code
              next time you sign in.
            </span>
            <button
              className="round"
              aria-label="Dismiss message"
              onClick={() => setFailedToRemember(false)}
            >
              <X size={18} />
            </button>
          </div>
        )}
        {children}
      </Idle>
    );
  if (!devices && !error) return <p className="loading">Checking your session…</p>;
  return (
    <main className="gate mfa">
      <div className="gate-panel">
        <div className="gate-cover">
          <div className="gate-signature">
            <ShieldCheck />
            Jeremy Torrent
          </div>
          <h1>Library</h1>
          <OpenBook />
        </div>
        <div className="gate-form">
          <p className="gate-private">
            <KeyRound size={17} />
            Step 2 of 2
          </p>
          <h2>
            {!devices
              ? 'Protected access'
              : devices.length
                ? 'Security code'
                : 'Set up two-step verification'}
          </h2>
          {devices && devices.length === 0 && !pending && (
            <>
              <p className="gate-intro">
                Have Google Authenticator or another authenticator app ready.
                You can add a backup device later in your account settings.
              </p>
              <button className="gate-submit" disabled={busy} onClick={start}>
                <Smartphone size={18} />
                Set up authenticator app
              </button>
            </>
          )}
          {pending && <Enrolment setup={pending} />}
          {devices && devices.length > 0 && (
            <p className="gate-intro">
              Enter the code from your authenticator app.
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
                  Trust this browser for 30 days
                </label>
                <small id="trust-help">
                  Only do this on your own device. You’ll still need your password.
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
              Try again
            </button>
          )}
          <button className="gate-switch" disabled={busy} onClick={() => void db.logout()}>
            Back to sign-in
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
        'Backup device verified. You can now sign in with either device.',
      );
    } else if (removing && keep) {
      await db.verifyCode(keep.id, code);
      await db.forget(removing);
      remove('');
      list(await db.devices());
      tell('Device removed.');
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
    tell('Code verified. You can now change your security settings.');
  }
  async function forget(all: boolean) {
    if (all) {
      if (!elevated || !window.confirm('Require a code again in all browsers?'))
        return;
      await forgetAllBrowsers();
    } else {
      if (!elevated && !window.confirm('Forget this browser and sign out now?'))
        return;
      await forgetBrowser();
    }
    setExpires(0);
    if (!elevated) {
      void db.logout();
      return;
    }
    tell(all ? 'All browsers removed from your trusted list.' : 'This browser is no longer trusted.');
  }
  return (
    <section className="security-devices">
      <h2>Two-step verification</h2>
      <p>Sessions last up to 12 hours. After 30 minutes of inactivity, you’ll need to sign in again.</p>
      {elevated === false && devices.length > 0 && (
        <div className="trust-verify" id="verify-security">
          <p>
            This browser is trusted. Verify your identity to change your password or
            manage your other devices.
          </p>
          <DevicePicker devices={devices} selected={selected} select={select} busy={busy} />
          <OTP
            busy={busy}
            submit={(code) => run(() => verifySecurity(code))}
            label="Verify my identity"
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
              Remove
            </button>
          )}
        </div>
      ))}
      {elevated && devices.length === 1 && !pending && (
        <>
          <p>
            Set up an authenticator app on a second device so you can still sign in
            if you lose your phone.
          </p>
          <button
            className="basic"
            disabled={busy}
            onClick={() => run(async () => setup(await db.beginSetup(true)))}
          >
            Add a backup device
          </button>
        </>
      )}
      {pending && <Enrolment setup={pending} />}
      {removing && keep && (
        <p>
          To remove {devices.find((d) => d.id === removing)?.name}, enter the code from
          the device you’re keeping, {keep.name}.
        </p>
      )}
      {(pending || removing) && (
        <>
          <OTP
            busy={busy}
            submit={(c) => run(() => submit(c), wrong)}
            label={pending ? 'Verify code' : 'Confirm removal'}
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
            Cancel
          </button>
        </>
      )}
      {!pending && !removing && elevated !== null && (
        <>
          <h2>Trusted browsers</h2>
          <p>
            {expires > 0
              ? 'Even after you sign out, this browser can stay trusted until ' +
                new Date(expires).toLocaleDateString('en-US', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }) +
                '.'
              : 'To remember this browser, select “Trust this browser for 30 days” the next time you sign in.'}
          </p>
          <div className="trust-actions">
            {expires > 0 && (
              <button className="basic" disabled={busy} onClick={() => run(() => forget(false))}>
                Forget this browser
              </button>
            )}
            {elevated && (
              <button className="basic" disabled={busy} onClick={() => run(() => forget(true))}>
                Forget all browsers
              </button>
            )}
          </div>
          {elevated && (
            <>
              <p>
                Signing out of your other devices also removes their browsers from your trusted list.
              </p>
              <button
                className="basic"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await db.revokeOthers();
                    tell('Signed out of all other sessions.');
                  })
                }
              >
                Sign out of other devices
              </button>
            </>
          )}
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
