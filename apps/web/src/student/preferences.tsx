'use client';
import { useState } from 'react';
import * as c from '@hostelfit/contracts';
import { Read, Form, Panel } from './common';
import { mutate, title } from './api';
type Rating = ReturnType<typeof c.ratingSchema.parse>;
async function saveRating(
  id: string,
  date: string,
  revision: number,
  previous: Rating | null,
  rating: Rating | null,
) {
  await mutate(
    '/preferences/items/' + id,
    'PUT',
    { date, revision, previous, rating },
    c.authSuccessSchema,
  );
}
export function PreferenceSettings() {
  const [revision, refresh] = useState(0),
    [notice, setNotice] = useState(''),
    [cursor, setCursor] = useState('');
  function done(message: string) {
    refresh((r) => r + 1);
    setCursor('');
    setNotice(message);
  }
  return (
    <Panel name="Food preferences">
      <p>
        Both uses are optional. Meal logging, workouts and weight tracking work
        with both switched off.
      </p>
      <p role="status">{notice}</p>
      <Read key={revision} path="/preferences/consent" schema={c.consentState}>
        {(state) => (
          <>
            <Form
              label="Save preference permissions"
              submit={async (f) => {
                await mutate(
                  '/preferences/consent',
                  'PUT',
                  {
                    version: 1,
                    revision: state.revision,
                    personal: f.has('personal'),
                    research: f.has('research'),
                  },
                  c.consentState,
                );
                done('Preference permissions saved.');
              }}
            >
              <label className="consent-choice">
                <input
                  type="checkbox"
                  name="personal"
                  defaultChecked={state.personal}
                />
                Use my explicit ratings to prepare experimental personal
                preference features.
              </label>
              <label className="consent-choice">
                <input
                  type="checkbox"
                  name="research"
                  defaultChecked={state.research}
                />
                Contribute new explicit ratings to local research and possible
                future shared model training.
              </label>
              <small>
                Research records use a coded participant ID and include your
                rating, time and menu context. They can still be identifying.
                Clear a purpose and save to withdraw. Withdrawing both deletes
                your feedback. Withdrawal excludes future use and does not undo
                earlier training.
              </small>
            </Form>
            <h3>My saved feedback</h3>
            <Read
              path={
                '/preferences/history' + (cursor ? '?cursor=' + cursor : '')
              }
              schema={c.preferenceHistory}
            >
              {(page) => (
                <>
                  {!page.items.length && <p>No saved feedback here.</p>}
                  {page.items.map((row) => (
                    <div key={row.menuItemId}>
                      <strong>{row.name}</strong>
                      <p>
                        {row.date} · {title(row.period)} · {title(row.rating)}
                      </p>
                      <Form
                        label={'Remove rating for ' + row.name}
                        submit={async () => {
                          await saveRating(
                            row.menuItemId,
                            row.date,
                            state.revision,
                            row.rating,
                            null,
                          );
                          done('Feedback removed.');
                        }}
                      />
                    </div>
                  ))}
                  {page.nextCursor && (
                    <button onClick={() => setCursor(page.nextCursor!)}>
                      Next ratings
                    </button>
                  )}
                  {cursor && (
                    <button onClick={() => setCursor('')}>First page</button>
                  )}
                </>
              )}
            </Read>
          </>
        )}
      </Read>
    </Panel>
  );
}
export function MenuFeedback({ date }: { date: string }) {
  const [open, setOpen] = useState(false),
    [period, setPeriod] = useState('BREAKFAST'),
    [revision, refresh] = useState(0),
    [notice, setNotice] = useState('');
  return (
    <div className="period">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Optional food feedback
      </button>
      {open && (
        <>
          <p>
            Rate items you have a preference about. Your menu stays in published
            order.
          </p>
          <label>
            Feedback meal period
            <select
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setNotice('');
              }}
            >
              {c.periodSchema.options.map((p) => (
                <option key={p} value={p}>
                  {title(p)}
                </option>
              ))}
            </select>
          </label>
          <p role="status">{notice}</p>
          <Read
            key={revision}
            path={'/preferences/candidates?date=' + date + '&period=' + period}
            schema={c.preferenceCandidates}
          >
            {(s) =>
              !s.consent.personal && !s.consent.research ? (
                <p>
                  To save ratings, choose a purpose in{' '}
                  <a href="/student/account">Account → Food preferences</a>.
                </p>
              ) : s.items.length ? (
                s.items.map((item) => (
                  <Form
                    key={item.menuItemId}
                    label={'Save rating for ' + item.name}
                    submit={async (f) => {
                      const value = f.get('rating');
                      const rating = value ? c.ratingSchema.parse(value) : null;
                      await saveRating(
                        item.menuItemId,
                        date,
                        s.consent.revision,
                        item.rating,
                        rating,
                      );
                      setNotice(
                        rating ? 'Feedback saved.' : 'Feedback removed.',
                      );
                      refresh((r) => r + 1);
                    }}
                  >
                    <label>
                      {item.name}
                      <select name="rating" defaultValue={item.rating ?? ''}>
                        <option value="">No saved rating</option>
                        {c.ratingSchema.options.map((r) => (
                          <option key={r} value={r}>
                            {title(r)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </Form>
                ))
              ) : (
                <p>No eligible published items for this period.</p>
              )
            }
          </Read>
        </>
      )}
    </div>
  );
}
