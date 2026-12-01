'use client';
import { useEffect, useState } from 'react';
import * as c from '@hostelfit/contracts';
import { login, logout, message, restore } from './api';
import { Action, Field, val, validate } from './common';
import { MealRankLab } from './research-lab';
import { Catalogue } from './catalogue';
import { Menus } from './menus';
import { Audit, Overview } from './overview';
export const sections = {
  overview: 'Overview',
  hostels: 'Hostels',
  messes: 'Messes',
  foods: 'Food catalogue',
  menus: 'Menu studio',
  audit: 'Audit history',
  'ai-lab': 'AI Research Lab',
} as const;
export type Section = keyof typeof sections;
function Brand() {
  return (
    <div className="brand">
      <span className="mark" aria-hidden="true">
        H
      </span>
      HostelFit<span className="admin">Admin</span>
    </div>
  );
}
export function Entrance({ reason }: { reason?: string }) {
  return (
    <main id="main" className="entry">
      <Brand />
      <div className="entrygrid">
        <header>
          <div className="eyebrow">ADMINISTRATION</div>
          <h1>
            Mess operations<span>.</span>
          </h1>
          <p>
            Manage hostel dining, from catalogue revisions to published menus.
          </p>
          <div className="motif" aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => (
              <i
                key={i}
                style={{
                  height:
                    [
                      33, 41, 39, 52, 45, 62, 56, 70, 68, 82, 73, 90, 78, 94,
                      86, 100, 91, 100,
                    ][i] + '%',
                }}
              />
            ))}
          </div>
        </header>
        <section>
          <h2>Administrator sign in</h2>
          <p>Use your provisioned HostelFit account.</p>
          {reason && <p role="status">{reason}</p>}
          <Action
            label="Sign in"
            submit={async (f) => {
              const r = validate(c.loginRequestSchema, {
                email: val(f, 'email'),
                password: String(f.get('password')),
              });
              await login(r.email, r.password);
              location.assign('/workspace/overview');
            }}
          >
            <Field
              name="email"
              label="Email address"
              type="email"
              autoComplete="username"
              required
            />
            <Field
              name="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              required
            />
          </Action>
          <a className="resume" href="/workspace/overview">
            Continue existing session →
          </a>
        </section>
      </div>
    </main>
  );
}
export function Portal({ section }: { section: Section }) {
  const [user, setUser] = useState<c.AuthIdentity>(),
    [error, setError] = useState(''),
    [logoutError, setLogoutError] = useState('');
  useEffect(() => {
    let live = true;
    const ended = () => {
      live = false;
      setUser(undefined);
      setError('Sign in again to open the administrator workspace.');
    };
    window.addEventListener('admin-session-ended', ended);
    // A restored browser history entry may predate logout or account revocation.
    const revalidateHistory = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener('pageshow', revalidateHistory);
    const ch =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel('hostelfit-session');
    if (ch) ch.onmessage = ended;
    restore().then(
      (u) => {
        if (live) setUser(u);
      },
      (e) => {
        if (live) setError(message(e));
      },
    );
    return () => {
      live = false;
      ch?.close();
      window.removeEventListener('admin-session-ended', ended);
      window.removeEventListener('pageshow', revalidateHistory);
    };
  }, []);
  if (!user)
    return error ? (
      <Entrance reason={error} />
    ) : (
      <main className="entry" role="status">
        Restoring session…
      </main>
    );
  return (
    <div className="shell">
      <a href="#main" className="skip" tabIndex={0}>
        Skip navigation
      </a>
      <aside>
        <Brand />
        <div className="eyebrow">WORKSPACE</div>
        <nav aria-label="Administration">
          {(Object.entries(sections) as [Section, string][]).map(
            ([id, title]) => (
              <a
                key={id}
                href={'/workspace/' + id}
                aria-current={id === section ? 'page' : undefined}
              >
                {title}
              </a>
            ),
          )}
        </nav>
        <div className="identity">
          <small>Signed in as</small>
          <strong>{user.email}</strong>
          <button
            className="quiet"
            onClick={async () => {
              try {
                await logout();
                if (typeof BroadcastChannel !== 'undefined') {
                  const ch = new BroadcastChannel('hostelfit-session');
                  ch.postMessage('changed');
                  ch.close();
                }
                location.assign('/');
              } catch (e) {
                setLogoutError(message(e));
              }
            }}
          >
            Sign out
          </button>
          {logoutError && <p role="alert">{logoutError}</p>}
        </div>
      </aside>
      <main id="main" tabIndex={-1}>
        <header>
          <div className="eyebrow">HOSTELFIT / ADMINISTRATION</div>
          <h1>{sections[section]}</h1>
        </header>
        {section === 'overview' ? (
          <Overview />
        ) : section === 'ai-lab' ? (
          <MealRankLab />
        ) : section === 'menus' ? (
          <Menus />
        ) : section === 'audit' ? (
          <Audit />
        ) : (
          <Catalogue key={section} kind={section} />
        )}
      </main>
    </div>
  );
}
