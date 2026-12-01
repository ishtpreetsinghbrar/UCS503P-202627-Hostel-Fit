'use client';
import { calories } from './presentation';
import * as c from '@hostelfit/contracts';
import { useState } from 'react';
import { Panel, Read } from './common';
import { title } from './api';
import { Menu } from './menu';
import { History } from './records';
type Day = ReturnType<typeof c.dailySummaryResponse.parse>;
type Report = ReturnType<typeof c.progressResponse.parse>;
export function Metrics({ day: d }: { day: Day }) {
  return (
    <div className="metrics">
      {[
        [
          'Estimated target',
          d.target.available ? d.target.estimatedTargetKcal : null,
          'Activity-adjusted',
        ],
        [
          'Known intake',
          d.intake.knownCaloriesKcal,
          d.intake.hasLogs ? title(d.intake.status) : 'No meals logged',
        ],
        [
          'Remaining to target',
          d.targetComparison.remainingToTargetKcal,
          title(d.targetComparison.status),
        ],
        [
          'Workout expenditure',
          d.workout.estimatedExpenditureKcal,
          d.workout.hasLogs
            ? 'Gross estimate · ' + title(d.workout.status)
            : 'No workouts logged',
        ],
      ].map(([name, amount, note]) => (
        <section className="metric" key={name}>
          <h2>{name}</h2>
          <strong>{calories(amount ?? null)}</strong>
          <small>
            {amount === null ? 'Unavailable' : 'kcal'} · {note}
          </small>
        </section>
      ))}
    </div>
  );
}
function EnergyChart({ report }: { report: Report }) {
  const scale = Math.max(
    1,
    ...report.days.flatMap((d) => [
      Number(d.intake.knownCaloriesKcal),
      Number(d.workout.estimatedExpenditureKcal),
      d.target.available ? Number(d.target.estimatedTargetKcal) : 0,
    ]),
  );
  return (
    <figure className="energy">
      <figcaption>Logged energy by day</figcaption>
      <div className="bars" aria-hidden="true">
        {report.days.map((d) => (
          <div key={d.localDate}>
            {d.intake.knownCaloriesKcal !== null && (
              <i
                style={{
                  height:
                    (100 * Number(d.intake.knownCaloriesKcal)) / scale + '%',
                }}
              />
            )}
            {d.workout.estimatedExpenditureKcal !== null && (
              <b
                style={{
                  height:
                    (100 * Number(d.workout.estimatedExpenditureKcal)) / scale +
                    '%',
                }}
              />
            )}
            {d.target.available && (
              <em
                style={{
                  bottom:
                    (100 * Number(d.target.estimatedTargetKcal)) / scale + '%',
                }}
              />
            )}
          </div>
        ))}
      </div>
      <small>
        Scale 0–{calories(scale)} kcal · {report.from} to {report.to}. Mint:
        known intake · Violet: workouts · Dash: estimated target. Exact values
        and completeness appear in the daily table.
      </small>
    </figure>
  );
}
function WeightChart({ report: r }: { report: Report }) {
  const max = Number(r.weight.maximumKg),
    min = Number(r.weight.minimumKg);
  return (
    <>
      <p className="measure">
        {r.weight.latest ? Number(r.weight.latest.weightKg) : '—'}{' '}
        <small>kg</small>
      </p>
      <p>
        {r.weight.count} {r.weight.count === 1 ? 'measurement' : 'measurements'}{' '}
        ·{' '}
        {r.weight.changeKg === null
          ? 'Change unavailable'
          : r.weight.changeKg +
            ' kg change (' +
            r.weight.percentageChange +
            '%)'}
      </p>
      {r.weight.count === 1 && (
        <p>
          One measurement in this period. A second measurement is needed to show
          change.
        </p>
      )}
      {r.weight.count > 0 && (
        <>
          <div className="plot" aria-hidden="true">
            {r.days.map((d) => (
              <div key={d.localDate}>
                {(d.weights.count === 1
                  ? [d.weights.first]
                  : [d.weights.first, d.weights.latest]
                ).map(
                  (w, i) =>
                    w && (
                      <i
                        key={i}
                        style={{
                          bottom:
                            (max === min
                              ? 50
                              : 5 +
                                (90 * (Number(w.weightKg) - min)) /
                                  (max - min)) + '%',
                        }}
                      />
                    ),
                )}
              </div>
            ))}
          </div>
          <small>
            Vertical range {min}–{max} kg · First and last observed weight per
            day · {r.from} – {r.to}
          </small>
          <details>
            <summary>Recorded values</summary>
            {r.days
              .filter((d) => d.weights.count)
              .map((d) => (
                <p key={d.localDate}>
                  {d.localDate} · {d.weights.count} recorded · first{' '}
                  {d.weights.first ? Number(d.weights.first.weightKg) : '—'} kg
                  · latest{' '}
                  {d.weights.latest ? Number(d.weights.latest.weightKg) : '—'}{' '}
                  kg
                </p>
              ))}
          </details>
        </>
      )}
    </>
  );
}
export function Progress({
  day,
  compact = false,
}: {
  day: string;
  compact?: boolean;
}) {
  const [period, set] = useState<'weekly' | 'monthly'>('weekly');
  return (
    <Panel name={compact ? 'Weight overview' : 'Progress report'}>
      {!compact && (
        <label>
          Report period
          <select
            value={period}
            onChange={(e) =>
              set(e.target.value === 'monthly' ? 'monthly' : 'weekly')
            }
          >
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
      )}
      <Read
        path={'/progress/' + period + '?date=' + day}
        schema={c.progressResponse}
      >
        {(r) => (
          <>
            <WeightChart report={r} />
            {compact ? (
              <a href="/student/progress">View progress →</a>
            ) : (
              <>
                <h3>Logged energy</h3>
                <p>
                  Intake {calories(r.intake.knownLoggedKcal, 'unknown')} kcal ·{' '}
                  {title(r.intake.status)} · {r.intake.daysWithLogs} days logged
                </p>
                <p>
                  Workout expenditure{' '}
                  {calories(r.workout.estimatedExpenditureKcal, 'unknown')} kcal
                  · {title(r.workout.status)} · {r.workout.workoutCount}{' '}
                  workouts
                </p>
                <EnergyChart report={r} />
                <h3>Goals during this period</h3>
                {r.goals.length ? (
                  r.goals.map((g) => (
                    <p key={g.id}>
                      {title(g.kind)} · {g.effectiveAt} –{' '}
                      {g.endedAt ?? 'ongoing'}
                    </p>
                  ))
                ) : (
                  <p>No recorded goal.</p>
                )}
                <div
                  className="tablewrap"
                  tabIndex={0}
                  role="region"
                  aria-label="Daily progress table"
                >
                  <table>
                    <caption>Daily records · kcal</caption>
                    <thead>
                      <tr>
                        {[
                          'Date',
                          'Target',
                          'Known intake',
                          'Intake status',
                          'Workouts',
                          'Expenditure',
                          'Estimate status',
                        ].map((s) => (
                          <th scope="col" key={s}>
                            {s}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {r.days.map((d) => (
                        <tr key={d.localDate}>
                          <th scope="row">{d.localDate}</th>
                          <td>
                            {d.target.available
                              ? calories(d.target.estimatedTargetKcal)
                              : '—'}
                          </td>
                          <td>{calories(d.intake.knownCaloriesKcal, '—')}</td>
                          <td>
                            {d.intake.hasLogs
                              ? title(d.intake.status)
                              : 'No logs'}
                          </td>
                          <td>{d.workout.workoutCount}</td>
                          <td>
                            {calories(d.workout.estimatedExpenditureKcal, '—')}
                          </td>
                          <td>
                            {d.workout.hasLogs
                              ? title(d.workout.status)
                              : 'No logs'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      </Read>
    </Panel>
  );
}
export function Dashboard({
  day,
  name,
  done,
}: {
  day: string;
  name: string | null;
  done: () => void;
}) {
  return (
    <>
      <div className="banner">
        <div className="mini-track" aria-hidden="true" />
        <p className="kicker">Daily overview</p>
        <h2>
          {name?.trim() && !/^profile[_-]\d+$/i.test(name.trim())
            ? 'Welcome back, ' + name.trim() + '.'
            : 'Welcome back'}
        </h2>
        <a href="/student/meals">Log a meal ↗</a>
      </div>
      <Read path={'/daily-summary?date=' + day} schema={c.dailySummaryResponse}>
        {(d) => <Metrics day={d} />}
      </Read>
      <div className="grid">
        <Menu compact date={day} done={done} />
        <Progress compact day={day} />
        <History compact kind="meals" day={day} done={done} />
        <History compact kind="workouts" day={day} done={done} />
      </div>
    </>
  );
}
