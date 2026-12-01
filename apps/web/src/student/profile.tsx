'use client';
import { calories } from './presentation';
import * as c from '@hostelfit/contracts';
import { useState } from 'react';
import { Form, Read, Panel, valid, value, More } from './common';
import { mutate, title } from './api';
const hostels = c.menuPageResponse(c.hostelResponseSchema),
  messes = c.menuPageResponse(c.messResponseSchema);
export function MessPicker({ done }: { done: () => void }) {
  const [hostel, setHostel] = useState(''),
    [hc, setHc] = useState(''),
    [mc, setMc] = useState('');
  return (
    <Panel name="Hostel & mess">
      <Read path="/mess-selection" schema={c.messSelectionResponseSchema}>
        {(s) => (
          <p>
            {s.mess
              ? s.mess.name + ' · ' + s.mess.timezone
              : 'No mess selected.'}
            {s.mess && !s.available ? ' · Currently unavailable' : ''}
          </p>
        )}
      </Read>
      <Read
        path={'/hostels?limit=100' + (hc ? '&cursor=' + hc : '')}
        schema={hostels}
      >
        {(h) => (
          <>
            <label>
              Browse hostels
              <select
                value={hostel}
                onChange={(e) => {
                  setHostel(e.target.value);
                  setMc('');
                }}
              >
                <option value="">Choose a hostel</option>
                {h.items.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            <More
              cursor={h.nextCursor}
              next={(s) => {
                setHc(s);
                setHostel('');
              }}
              {...(hc
                ? {
                    reset: () => {
                      setHc('');
                      setHostel('');
                    },
                  }
                : {})}
            />
          </>
        )}
      </Read>
      {hostel && (
        <Read
          path={
            '/hostels/' +
            hostel +
            '/messes?limit=100' +
            (mc ? '&cursor=' + mc : '')
          }
          schema={messes}
        >
          {(m) => (
            <>
              {m.items.length ? (
                <Form
                  label="Save mess"
                  submit={async (f) => {
                    await mutate(
                      '/mess-selection',
                      'PUT',
                      { messId: value(f, 'mess') },
                      c.messSelectionResponseSchema,
                    );
                    done();
                  }}
                >
                  <label>
                    Mess
                    <select name="mess" required>
                      {m.items.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} · {v.timezone}
                        </option>
                      ))}
                    </select>
                  </label>
                </Form>
              ) : (
                <p>No active messes for this hostel.</p>
              )}
              <More
                cursor={m.nextCursor}
                next={setMc}
                {...(mc ? { reset: () => setMc('') } : {})}
              />
            </>
          )}
        </Read>
      )}
    </Panel>
  );
}
export function Profile({ done }: { done: () => void }) {
  const [profileRev, refreshProfile] = useState(0),
    [goalRev, refreshGoal] = useState(0),
    [targetRev, refreshTarget] = useState(0),
    [messRev, refreshMess] = useState(0);
  return (
    <div className="grid">
      <Panel name="Student profile">
        <Read key={profileRev} path="/profile" schema={c.profileResponseSchema}>
          {({ profile: p }) => (
            <Form
              label="Save profile"
              submit={async (f) => {
                const body = valid(
                  c.profileUpdateRequestSchema.safeParse({
                    displayName: value(f, 'displayName') || null,
                    timezone: value(f, 'timezone'),
                    birthYear: value(f, 'birthYear')
                      ? Number(value(f, 'birthYear'))
                      : null,
                    heightCm: value(f, 'heightCm')
                      ? Number(value(f, 'heightCm'))
                      : null,
                    weightKg: value(f, 'weightKg')
                      ? Number(value(f, 'weightKg'))
                      : null,
                    activityLevel: value(f, 'activityLevel') || null,
                    estimatorSex: value(f, 'estimatorSex') || null,
                  }),
                  'Review your profile values and precision.',
                );
                await mutate(
                  '/profile',
                  'PATCH',
                  body,
                  c.profileResponseSchema,
                );
                refreshProfile((n) => n + 1);
                refreshTarget((n) => n + 1);
                done();
              }}
            >
              <label>
                Display name
                <input
                  name="displayName"
                  maxLength={80}
                  defaultValue={p?.displayName ?? ''}
                />
              </label>
              <label>
                Timezone
                <input
                  required
                  name="timezone"
                  defaultValue={
                    p?.timezone ??
                    Intl.DateTimeFormat().resolvedOptions().timeZone
                  }
                />
              </label>
              {(['birthYear', 'heightCm', 'weightKg'] as const).map(
                (key, i) => (
                  <label key={key}>
                    {['Birth year', 'Height (cm)', 'Profile weight (kg)'][i]}
                    <input
                      type="number"
                      step={[1, 0.01, 0.001][i]}
                      min={[1, 0.01, 0.001][i]}
                      name={key}
                      defaultValue={p?.[key] ?? ''}
                    />
                  </label>
                ),
              )}
              <small>
                The estimator coefficient selects the sex-specific constant in
                the energy equation. Activity level describes your usual week.
                You can leave these blank and use the journal without a calorie
                target.
              </small>
              {(['estimatorSex', 'activityLevel'] as const).map((key, i) => (
                <label key={key}>
                  {i ? 'Activity level' : 'Estimator coefficient'}
                  <select name={key} defaultValue={p?.[key] ?? ''}>
                    <option value="">Unspecified</option>
                    {(i
                      ? c.activityLevelSchema.options
                      : c.estimatorSexSchema.options
                    ).map((v) => (
                      <option key={v} value={v}>
                        {title(v)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </Form>
          )}
        </Read>
      </Panel>
      <div className="stack">
        <Panel name="Fitness goal">
          <Read
            key={goalRev}
            path="/goals/current"
            schema={c.currentGoalResponseSchema}
          >
            {({ goal }) => (
              <Form
                label="Save goal"
                submit={async (f) => {
                  await mutate(
                    '/goals',
                    'POST',
                    { kind: value(f, 'goal') },
                    c.fitnessGoalResponseSchema,
                  );
                  refreshGoal((n) => n + 1);
                  refreshTarget((n) => n + 1);
                  done();
                }}
              >
                <label>
                  Goal
                  <select name="goal" defaultValue={goal?.kind ?? ''} required>
                    <option value="">Select a goal</option>
                    {c.goalKindSchema.options.map((g) => (
                      <option key={g} value={g}>
                        {title(g)}
                      </option>
                    ))}
                  </select>
                </label>
              </Form>
            )}
          </Read>
        </Panel>
        <Panel name="Estimated daily target">
          <Read
            key={targetRev}
            path="/calorie-target"
            schema={c.calorieTargetResponseSchema}
          >
            {(t) => (
              <>
                <strong className="measure">
                  {calories(t.estimatedTargetKcal)} kcal
                </strong>
                <p>{t.assumptions.join(' ')}</p>
              </>
            )}
          </Read>
          <Form
            label="Recalculate estimate"
            submit={async () => {
              await mutate(
                '/calorie-target/recalculate',
                'POST',
                {},
                c.calorieTargetResponseSchema,
              );
              refreshTarget((n) => n + 1);
              done();
            }}
          />
        </Panel>
        <MessPicker
          key={messRev}
          done={() => {
            refreshMess((n) => n + 1);
            done();
          }}
        />
      </div>
    </div>
  );
}
