import { useEffect, useRef, useState } from 'react';
import * as c from '@hostelfit/contracts';
import { save, message } from './api';
import { fixed } from './format-score';
type Item = c.LabInput['items'][number];
const presets = [
  'Stable preferences',
  'First visit',
  'Sparse history',
  'Unseen food',
  'Changed preferences',
  'Meal-period context',
  'Missing features',
] as const;
function preset(name: string): Item[] {
  return c.labFoods.slice(0, 4).map((food, i) => {
    const rating = ([-1, 1, 0, 1] as const)[i]!;
    const id = name === 'Unseen food' && i === 2 ? 'NEW' : food;
    const history: Item['history'] =
      name === 'Missing features' && i === 1
        ? null
        : name === 'First visit' ||
            (name === 'Sparse history' && i !== 1) ||
            id === 'NEW'
          ? []
          : [
              {
                day: 2,
                rating:
                  name === 'Changed preferences' && rating === 1 ? -1 : rating,
              },
              { day: 26 - i, rating },
            ];
    return { id, available: true, published: true, history };
  });
}
export function Simulator({
  seed,
  kind,
  models,
  result,
  onResult,
}: {
  seed: c.LabInput['seed'];
  kind: (typeof c.labKinds)[number];
  models: c.LabCatalogue['models'];
  result: c.LabResult | null;
  onResult: (r: c.LabResult | null) => void;
}) {
  const [scenario, setScenario] = useState<string>(presets[0]),
    [period, setPeriod] = useState<c.LabInput['period']>('BREAKFAST'),
    [items, setItems] = useState(() => preset(presets[0])),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  function reset(name: string) {
    setScenario(name);
    setItems(preset(name));
    setPeriod(name === 'Meal-period context' ? 'DINNER' : 'BREAKFAST');
    setError('');
    onResult(null);
  }
  function edit(i: number, change: Partial<Item>) {
    setItems(items.map((x, j) => (j === i ? { ...x, ...change } : x)));
    onResult(null);
  }
  return (
    <>
      <h2>Live simulator</h2>
      <p>
        Configure a fictional menu on day 30. Each preset is an interactive
        example. The held-out benchmark is evaluated separately.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          onResult(null);
          try {
            const answer = await save(
              'ai-lab/simulate',
              c.labInput.parse({ seed, period, items }),
              c.labResult,
            );
            if (live.current) onResult(answer);
          } catch (ex) {
            setError(message(ex));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <legend>Scenario inputs</legend>
          <div className="lab-controls">
            <label>
              Scenario
              <select value={scenario} onChange={(e) => reset(e.target.value)}>
                {presets.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Meal period
              <select
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value as typeof period);
                  onResult(null);
                }}
              >
                {c.labPeriods.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="lab-grid">
            {items.map((item, i) => (
              <fieldset key={i}>
                <legend>
                  Candidate {i + 1} · Food {item.id}
                </legend>
                <label>
                  Food identity
                  <select
                    value={item.id}
                    onChange={(e) =>
                      edit(i, { id: e.target.value as Item['id'] })
                    }
                  >
                    {c.labFoods
                      .filter(
                        (id) =>
                          id === item.id || !items.some((k) => k.id === id),
                      )
                      .map((id) => (
                        <option key={id}>{id}</option>
                      ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={item.available}
                    onChange={(e) => edit(i, { available: e.target.checked })}
                  />{' '}
                  Available
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={item.published}
                    onChange={(e) => edit(i, { published: e.target.checked })}
                  />{' '}
                  Published
                </label>
                <label>
                  Latest explicit rating
                  <select
                    value={
                      item.history === null
                        ? 'missing'
                        : (item.history.at(-1)?.rating ?? 'none')
                    }
                    onChange={(e) => {
                      const v = e.target.value;
                      edit(i, {
                        history:
                          v === 'missing'
                            ? null
                            : v === 'none'
                              ? []
                              : [
                                  ...(item.history ?? []).slice(0, -1),
                                  {
                                    day: item.history?.at(-1)?.day ?? 28,
                                    rating: Number(v) as -1 | 0 | 1,
                                  },
                                ],
                      });
                    }}
                  >
                    <option value="missing">Feature unavailable</option>
                    <option value="none">No prior rating</option>
                    <option value="-1">Dislike</option>
                    <option value="0">Neutral</option>
                    <option value="1">Like</option>
                  </select>
                </label>
                {!!item.history?.length && (
                  <label>
                    Days since latest rating
                    <input
                      type="number"
                      min={1}
                      max={29 - (item.history.at(-2)?.day ?? -1)}
                      required
                      value={30 - item.history.at(-1)!.day}
                      onChange={(e) => {
                        const h = item.history!;
                        edit(i, {
                          history: [
                            ...h.slice(0, -1),
                            { ...h.at(-1)!, day: 30 - Number(e.target.value) },
                          ],
                        });
                      }}
                    />
                  </label>
                )}
              </fieldset>
            ))}
          </div>
          <button type="submit">Run comparison</button>{' '}
          <button type="button" onClick={() => reset(scenario)}>
            Reset scenario
          </button>
        </fieldset>
      </form>
      {busy && <p role="status">Running local inference…</p>}
      {error && <p role="alert">{error}</p>}
      {result && (
        <section aria-label="Comparison results">
          <h3>
            Published order · {result.original.join(' → ') || 'Empty menu'}
          </h3>
          <p>
            Scores use each method’s own scale. Arrows show movement from
            published order. Equal scores retain their order.
          </p>
          <div className="lab-grid">
            {result.methods.map((m) => (
              <article key={m.name}>
                <h3>{m.name}</h3>
                {m.name === kind && (
                  <p>
                    <a href="#architecture">
                      Inspect this model’s computation →
                    </a>
                  </p>
                )}
                <p>
                  {c.labKinds.some((k) => k === m.name)
                    ? (models.find((row) => row.kind === m.name)?.model
                        ?.version ?? 'Artifact unavailable') +
                      ' · seed ' +
                      result.seed
                    : 'Deterministic baseline'}
                </p>
                {m.reason && (
                  <p role="status">Published order retained · {m.reason}</p>
                )}
                <ol>
                  {m.order.map((id, i) => {
                    const pos = result.original.indexOf(id),
                      score = m.scores[pos],
                      delta = pos - i;
                    return (
                      <li key={id}>
                        Food {id} ·{' '}
                        {delta > 0
                          ? '↑ ' + delta
                          : delta < 0
                            ? '↓ ' + -delta
                            : 'unchanged'}{' '}
                        {score !== undefined && (
                          <>
                            <b>{fixed(score, 5)}</b>
                            {m.scores.filter((s) => s === score).length > 1
                              ? ' · tie'
                              : ''}
                            <span className="lab-signed" aria-hidden="true">
                              <i
                                style={{
                                  width:
                                    (Math.abs(score) /
                                      Math.max(
                                        1e-12,
                                        ...m.scores.map(Math.abs),
                                      )) *
                                      50 +
                                    '%',
                                  ...(score < 0
                                    ? { right: '50%' }
                                    : { left: '50%' }),
                                }}
                              />
                            </span>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
