'use client';
import { calories } from './presentation';
import * as c from '@hostelfit/contracts';
import { useState } from 'react';
import { ConfirmDelete, Form, More, Panel, Read, value, valid } from './common';
import { localInput, mutate, previousWeek, removed, title } from './api';
export type Kind = 'meals' | 'workouts' | 'weights';
type Weight = ReturnType<typeof c.weightResponse.parse>;
export function WeightForm({
  entry,
  done,
}: {
  entry?: Weight;
  done: () => void;
}) {
  return (
    <Form
      label={entry ? 'Save correction' : 'Record weight'}
      submit={async (f, key) => {
        const deviceTime = value(f, 'time');
        const measuredAt =
          entry && deviceTime === localInput(new Date(entry.measuredAt))
            ? entry.measuredAt
            : new Date(deviceTime).toISOString();
        const body = valid(
          c.weightCreate.safeParse({ weightKg: value(f, 'kg'), measuredAt }),
          'Enter positive kilograms with up to three decimal places and a valid measurement time.',
        );
        await mutate(
          entry ? '/weights/' + entry.id : '/weights',
          entry ? 'PATCH' : 'POST',
          body,
          c.weightResponse,
          entry
            ? { 'If-Match': '"' + entry.updatedAt + '"' }
            : { 'Idempotency-Key': key(body) },
        );
        done();
      }}
    >
      <label>
        Weight (kg)
        <input
          name="kg"
          inputMode="decimal"
          required
          pattern="(0|[1-9][0-9]{0,3})(\.[0-9]{1,3})?"
          defaultValue={entry?.weightKg}
        />
      </label>
      <label>
        Measurement time (device timezone)
        <input
          type="datetime-local"
          required
          name="time"
          defaultValue={localInput(
            entry ? new Date(entry.measuredAt) : new Date(),
          )}
        />
      </label>
    </Form>
  );
}
export function WorkoutForm({ done }: { done: () => void }) {
  const [started] = useState(() => localInput(new Date(Date.now() - 3600000)));
  const [cursor, set] = useState('');
  return (
    <Panel name="Record a workout">
      <Read
        path={'/activities?limit=100' + (cursor ? '&cursor=' + cursor : '')}
        schema={c.activityListResponseSchema}
      >
        {(a) => (
          <>
            {a.items.length ? (
              <Form
                label="Record workout"
                submit={async (f, key) => {
                  const body = valid(
                    c.workoutCreateRequestSchema.safeParse({
                      activityId: value(f, 'activity'),
                      durationMinutes: Number(value(f, 'minutes')),
                      occurredAt: new Date(value(f, 'time')).toISOString(),
                    }),
                    'Choose an activity, a start time and a duration of up to 1,440 minutes.',
                  );
                  await mutate(
                    '/workouts',
                    'POST',
                    body,
                    c.workoutResponseSchema,
                    { 'Idempotency-Key': key(body) },
                  );
                  done();
                }}
              >
                <label>
                  Activity
                  <select name="activity" required defaultValue="">
                    <option value="" disabled>
                      Choose an activity
                    </option>
                    {a.items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Duration (minutes)
                  <input
                    type="number"
                    name="minutes"
                    min=".01"
                    max="1440"
                    step=".01"
                    required
                  />
                </label>
                <label>
                  Started at (device timezone)
                  <input
                    type="datetime-local"
                    name="time"
                    required
                    defaultValue={started}
                  />
                </label>
                <small>
                  Log completed workouts. Gross expenditure is estimated using
                  your profile weight and activity type. It includes energy used
                  at rest during the session and is reported separately from
                  your target.
                </small>
              </Form>
            ) : (
              <p>No supported activities available.</p>
            )}
            <More
              cursor={a.nextCursor}
              next={set}
              {...(cursor ? { reset: () => set('') } : {})}
            />
          </>
        )}
      </Read>
    </Panel>
  );
}
function Detail({
  kind,
  id,
  done,
}: {
  kind: Kind;
  id: string;
  done: () => void;
}) {
  const path = '/' + kind + '/' + id;
  const [v, reload] = useState(0);
  return (
    <section className="detail" aria-label="Record detail" key={v}>
      {kind === 'meals' ? (
        <Read path={path} schema={c.mealResponseSchema}>
          {(m) => (
            <>
              <h3>{title(m.mealPeriod)} details</h3>
              <small>
                {m.occurredAt} · {m.timezone}
              </small>
              {m.items.map((i) => (
                <p key={i.id}>
                  <strong>{i.name}</strong> · {i.portionDescription} ·{' '}
                  {i.caloriesKcal === null
                    ? 'Nutrition unavailable'
                    : calories(i.caloriesKcal) + ' kcal'}
                  <br />
                  <small>{i.source}</small>
                </p>
              ))}
              <p>
                To correct a meal, delete it and log its eligible items again.
              </p>
              <ConfirmDelete
                remove={async () => {
                  await mutate(path, 'DELETE', {}, removed);
                  done();
                }}
              />
            </>
          )}
        </Read>
      ) : kind === 'workouts' ? (
        <Read path={path} schema={c.workoutResponseSchema}>
          {(w) => (
            <>
              <h3>{w.activity.name}</h3>
              <p>
                {w.durationMinutes} minutes ·{' '}
                {calories(w.estimatedCaloriesBurned, 'Unavailable')} estimated
                kcal
              </p>
              <small>
                {w.occurredAt} · {w.timezone}
              </small>
              <p>{w.notice}</p>
              <ConfirmDelete
                remove={async () => {
                  await mutate(path, 'DELETE', {}, removed);
                  done();
                }}
              />
            </>
          )}
        </Read>
      ) : (
        <Read path={path} schema={c.weightResponse}>
          {(w) => (
            <>
              <h3>Measurement details</h3>
              <p>
                {w.measuredAt} · {w.timezone}
              </p>
              <WeightForm entry={w} done={done} />
              <button onClick={() => reload((n) => n + 1)}>
                Reload measurement
              </button>
              <ConfirmDelete
                remove={async () => {
                  await mutate(path, 'DELETE', {}, removed, {
                    'If-Match': '"' + w.updatedAt + '"',
                  });
                  done();
                }}
              />
            </>
          )}
        </Read>
      )}
    </section>
  );
}
export function History({
  kind,
  day,
  done,
  compact = false,
}: {
  kind: Kind;
  day: string;
  done: () => void;
  compact?: boolean;
}) {
  const [cursor, set] = useState(''),
    [selected, select] = useState('');
  const path =
    '/' +
    kind +
    '?from=' +
    previousWeek(day) +
    '&to=' +
    day +
    '&limit=' +
    (compact ? 3 : 20) +
    (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
  function rows(
    items: { id: string; date: string; name: string; info: string }[],
    next: string | null,
  ) {
    return (
      <>
        {items.length ? (
          items.map((i) => (
            <div className="entry" key={i.id}>
              <div>
                <strong>{i.name}</strong>
                <small>
                  {i.date} · {i.info}
                </small>
              </div>
              {!compact && (
                <button
                  aria-label={'View ' + i.name}
                  onClick={() => select(i.id === selected ? '' : i.id)}
                >
                  Details
                </button>
              )}
            </div>
          ))
        ) : (
          <p>
            No {kind === 'weights' ? 'measurements' : kind} recorded in this
            seven-day window.
          </p>
        )}
        {compact ? (
          <a href={'/student/' + kind}>Open {kind} →</a>
        ) : (
          <More
            cursor={next}
            next={(n) => {
              set(n);
              select('');
            }}
            {...(cursor
              ? {
                  reset: () => {
                    set('');
                    select('');
                  },
                }
              : {})}
          />
        )}
      </>
    );
  }
  return (
    <Panel name={kind === 'weights' ? 'Measurement history' : 'Recent ' + kind}>
      <small>Seven days through {day}</small>
      {kind === 'weights' ? (
        <Read path={path} schema={c.weightList}>
          {(v) =>
            rows(
              v.items.map((i) => ({
                id: i.id,
                date: i.localDate,
                name: Number(i.weightKg) + ' kg',
                info: i.timezone,
              })),
              v.nextCursor,
            )
          }
        </Read>
      ) : kind === 'meals' ? (
        <Read path={path} schema={c.mealListResponseSchema}>
          {(v) =>
            rows(
              v.items.map((i) => ({
                id: i.id,
                date: i.localDate,
                name: title(i.mealPeriod),
                info:
                  calories(i.knownCalories, 'Unknown') +
                  ' kcal · ' +
                  title(i.calculationStatus),
              })),
              v.nextCursor,
            )
          }
        </Read>
      ) : (
        <Read path={path} schema={c.workoutListResponseSchema}>
          {(v) =>
            rows(
              v.items.map((i) => ({
                id: i.id,
                date: i.localDate,
                name: i.activity.name,
                info:
                  i.durationMinutes +
                  ' min · ' +
                  calories(i.estimatedCaloriesBurned, 'Unknown') +
                  ' kcal',
              })),
              v.nextCursor,
            )
          }
        </Read>
      )}
      {selected && (
        <Detail key={selected} kind={kind} id={selected} done={done} />
      )}
    </Panel>
  );
}
