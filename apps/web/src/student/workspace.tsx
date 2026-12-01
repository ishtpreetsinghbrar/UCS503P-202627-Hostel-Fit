'use client';
import { PreferenceSettings } from './preferences';
import { calories } from './presentation';
import * as c from '@hostelfit/contracts';
import { useEffect, useState } from 'react';
import { Brand, Calendar, Form, Panel, Read, valid } from './common';
import { localDay, mutate } from './api';
import { Dashboard, Progress } from './overview';
import { Menu } from './menu';
import { Profile } from './profile';
import { History, WeightForm, WorkoutForm } from './records';

export const sections = {
  overview: 'Overview',
  profile: 'Profile & goals',
  meals: 'Menu & meals',
  workouts: 'Workouts',
  weights: 'Weight journal',
  progress: 'Progress',
  account: 'Account',
} as const;
export type Section = keyof typeof sections;
const icons = ['◈', '◎', '≋', '↗', '◇', '▥', '⊙'];
function Account() {
  return (
    <div className="grid">
      <Panel name="Change password">
        <Form
          label="Change password"
          submit={async (f) => {
            const body = valid(
              c.changePasswordRequestSchema.safeParse({
                currentPassword: f.get('current'),
                newPassword: f.get('next'),
              }),
              'Use a password of 15–128 characters.',
            );
            await mutate(
              '/auth/change-password',
              'POST',
              body,
              c.authSuccessSchema,
            );
            location.replace('/');
          }}
        >
          <label>
            Current password
            <input
              autoComplete="current-password"
              type="password"
              name="current"
              required
            />
          </label>
          <label>
            New password
            <input
              autoComplete="new-password"
              type="password"
              name="next"
              minLength={15}
              required
            />
          </label>
          <small>Changing your password signs out every session.</small>
        </Form>
      </Panel>
      <PreferenceSettings />
      <Panel name="Sessions">
        <p>
          Sign out to end this browser session. Sign out everywhere also ends
          sessions on your other devices.
        </p>
        {['logout', 'logout-all'].map((action) => (
          <Form
            key={action}
            label={action === 'logout' ? 'Sign out' : 'Sign out everywhere'}
            submit={async () => {
              await mutate('/auth/' + action, 'POST', {}, c.authSuccessSchema);
              location.replace('/');
            }}
          />
        ))}
      </Panel>
    </div>
  );
}
export function Workspace({ section }: { section: Section }) {
  const [expired, expire] = useState(false);
  useEffect(() => {
    function clear() {
      expire(true);
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) location.reload();
    }
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel('hostelfit-session');
    if (channel) channel.onmessage = clear;
    window.addEventListener('session-expired', clear);
    window.addEventListener('pageshow', restore);
    return () => {
      channel?.close();
      window.removeEventListener('session-expired', clear);
      window.removeEventListener('pageshow', restore);
    };
  }, []);
  return expired ? (
    <main className="boundary" id="main-content" tabIndex={-1}>
      <Brand />
      <h1>Sign in to continue</h1>
      <p>Your session is unavailable or has expired.</p>
      <a href="/">Go to sign in →</a>
    </main>
  ) : (
    <Read path="/auth/session" schema={c.sessionResponseSchema}>
      {({ user }) =>
        user.role !== 'STUDENT' ? (
          <main id="main-content" tabIndex={-1} className="boundary">
            <h1>Student access required</h1>
            <a href="/">Return to sign in</a>
          </main>
        ) : (
          <Shell section={section} user={user} />
        )
      }
    </Read>
  );
}
function Shell({ section, user }: { section: Section; user: c.AuthIdentity }) {
  const [open, setOpen] = useState(false),
    [version, refresh] = useState(0),
    [notice, setNotice] = useState('');
  const [chosen, choose] = useState('');
  function done() {
    setNotice('Changes saved.');
    refresh((n) => n + 1);
  }
  return (
    <div className="workspace">
      <aside>
        <Brand />
        <button
          className="navtoggle"
          aria-expanded={open}
          aria-controls="nav"
          onClick={() => setOpen(!open)}
        >
          Navigation
        </button>
        <nav
          id="nav"
          className={open ? 'open' : ''}
          aria-label="Student workspace"
        >
          {(Object.keys(sections) as Section[]).map((s, i) => (
            <a
              key={s}
              href={'/student/' + s}
              aria-current={s === section ? 'page' : undefined}
            >
              <span aria-hidden="true">{icons[i]}</span>
              {sections[s]}
            </a>
          ))}
        </nav>
      </aside>
      <main id="main-content" tabIndex={-1} className="content">
        <header className="top">
          <span>Student workspace</span>
          <a href="/student/account">{user.email}</a>
        </header>
        <h1>{sections[section]}</h1>
        <span role="status">{notice}</span>
        {section === 'account' ? (
          <Account />
        ) : section === 'profile' ? (
          <Profile done={() => setNotice('Changes saved.')} />
        ) : (
          <Read key={version} path="/profile" schema={c.profileResponseSchema}>
            {({ profile }) => {
              const date = chosen || localDay(profile?.timezone);
              return (
                <>
                  <Calendar day={date} set={choose} />
                  <div key={date}>
                    {section === 'overview' && (
                      <>
                        {!profile && (
                          <p className="feedback">
                            New here?{' '}
                            <a href="/student/profile">
                              Set up your profile, goal and mess →
                            </a>
                          </p>
                        )}
                        <Dashboard
                          day={date}
                          name={profile?.displayName ?? null}
                          done={done}
                        />
                      </>
                    )}
                    {section === 'meals' && (
                      <div className="grid">
                        <Menu date={date} done={done} />
                        <div className="stack">
                          <Panel name="Daily intake">
                            <Read
                              path={'/meals/daily-intake?date=' + date}
                              schema={c.dailyIntakeResponseSchema}
                            >
                              {(d) => (
                                <p>
                                  {d.hasLogs
                                    ? calories(d.knownCalories, 'Unknown') +
                                      ' kcal · ' +
                                      d.calculationStatus
                                    : 'No meals logged.'}
                                </p>
                              )}
                            </Read>
                          </Panel>
                          <History kind="meals" day={date} done={done} />
                        </div>
                      </div>
                    )}
                    {section === 'workouts' && (
                      <div className="grid">
                        <WorkoutForm done={done} />
                        <div className="stack">
                          <Panel name="Logged expenditure">
                            <Read
                              path={'/workouts/daily-expenditure?date=' + date}
                              schema={c.dailyExpenditureResponseSchema}
                            >
                              {(d) => (
                                <>
                                  <p>
                                    {d.hasLogs
                                      ? calories(
                                          d.estimatedCaloriesBurned,
                                          'Unknown',
                                        ) +
                                        ' kcal · ' +
                                        d.calculationStatus
                                      : 'No workouts logged.'}
                                  </p>
                                  <small>
                                    Gross workout estimate. Other daily activity
                                    is outside this total.
                                  </small>
                                </>
                              )}
                            </Read>
                          </Panel>
                          <History kind="workouts" day={date} done={done} />
                        </div>
                      </div>
                    )}
                    {section === 'weights' && (
                      <div className="grid">
                        <div className="stack">
                          <Panel name="New measurement">
                            <p>
                              Record a measurement separately from your profile
                              weight.
                            </p>
                            <WeightForm done={done} />
                          </Panel>
                          <Progress compact day={date} />
                        </div>
                        <History kind="weights" day={date} done={done} />
                      </div>
                    )}
                    {section === 'progress' && <Progress day={date} />}
                  </div>
                </>
              );
            }}
          </Read>
        )}
      </main>
    </div>
  );
}
