import { fixed } from './format-score';
import { useState } from 'react';
import type { LabCatalogue } from '@hostelfit/contracts';
export type Run = NonNullable<LabCatalogue['benchmark']>['runs'][number];
export type Kind = 'linear' | 'interaction' | 'neural';
export const percent = (v: number | null | undefined) =>
  v == null ? 'Unavailable' : (100 * v).toFixed(2) + '%';
const metricNames = {
  accuracy: 'Pairwise accuracy',
  coverage: 'Ranking coverage',
  fallback: 'Fallback rate',
  ndcg3: 'NDCG@3',
  mrr: 'Mean reciprocal rank',
};
export function Benchmark({ run }: { run: Run }) {
  const [slice, setSlice] = useState('overall'),
    [metric, setMetric] = useState<keyof typeof metricNames>('accuracy'),
    [method, setMethod] = useState('all');
  const values = run.test;
  const methods = Object.keys(values);
  function read(group: Run['test'], name: string) {
    const entry = group[name]!;
    return slice === 'overall' ? entry.overall : entry.groups[slice]!;
  }
  const baseline = read(values, 'history')[metric];
  return (
    <>
      <h2>Benchmark analytics</h2>
      <p>
        Synthetic held-out results · seed {run.seed}. Fallback menus remain in
        pairwise accuracy. Graded NDCG and first-like reciprocal rank require
        fully judged menus with a defined denominator.
      </p>
      <div className="lab-controls">
        {[
          ['Method', method, ['all', ...methods], setMethod],
          [
            'Evaluation scenario',
            slice,
            ['overall', ...Object.keys(values.linear!.groups)],
            setSlice,
          ],
        ].map(([label, value, options, set]) => (
          <label key={String(label)}>
            {String(label)}
            <select
              value={String(value)}
              onChange={(e) => (set as (s: string) => void)(e.target.value)}
            >
              {(options as string[]).map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Metric
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as typeof metric)}
          >
            {Object.entries(metricNames).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="lab-scroll">
        <table>
          <caption>
            {metricNames[metric]} · {slice}
          </caption>
          <thead>
            <tr>
              {[
                'Method',
                'Validation',
                'Held out',
                'Δ vs last rating',
                'Test denominator',
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {methods
              .filter((m) => method === 'all' || method === m)
              .map((m) => {
                const row = read(values, m),
                  v = row[metric];
                return (
                  <tr key={m}>
                    <th>{m}</th>
                    <td>{percent(read(run.validation, m)[metric])}</td>
                    <td>
                      {percent(v)}{' '}
                      {v !== null && (
                        <meter
                          aria-label={m + ' held-out ' + metric}
                          value={v}
                          min={0}
                          max={1}
                        />
                      )}
                    </td>
                    <td>
                      {v === null || baseline === null
                        ? '—'
                        : fixed((v - baseline) * 100, 2) + ' pp'}
                    </td>
                    <td>
                      {metric === 'accuracy'
                        ? row.pairs + ' pairs'
                        : (metric === 'mrr'
                            ? row.mrrSlates
                            : metric === 'ndcg3'
                              ? row.ndcgSlates
                              : row.slates) + ' menus'}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      <p>
        Comparisons from one participant are correlated. The selected linear
        model’s small improvement over the explicit-history heuristic does not
        establish a participant benefit.
      </p>
    </>
  );
}
export function Training({ run, kind }: { run: Run; kind: Kind }) {
  const [compare, setCompare] = useState(false);
  return (
    <>
      <h2>Training analytics</h2>
      <label>
        <input
          type="checkbox"
          checked={compare}
          onChange={(e) => setCompare(e.target.checked)}
        />{' '}
        Compare all architectures
      </label>
      {(compare ? Object.keys(run.training) : [kind]).map((name) => {
        const t = run.training[name]!,
          cfg = run.manifest.config,
          min = Math.min(...t.trace.flat()),
          max = Math.max(...t.trace.flat());
        const x = (i: number) =>
            60 + (i * 515) / Math.max(1, t.trace.length - 1),
          y = (v: number) =>
            145 - ((v - min) * 130) / Math.max(max - min, 1e-10);
        return (
          <article key={name}>
            <h3>
              {name} · seed {run.seed}
            </h3>
            <p>
              Checkpoint epoch {t.bestEpoch} of {t.epochs} recorded ·{' '}
              {t.epochs < cfg.epochs ? 'early stopping' : 'epoch limit reached'}{' '}
              · patience {cfg.patience}.
            </p>
            <p>
              Learning rate {cfg.learning_rate} · L2 {cfg.l2} · batch{' '}
              {cfg.batch} · maximum {cfg.epochs} epochs · measured{' '}
              {t.seconds.toFixed(3)} s. Timings vary with CPU load.
            </p>
            <figure>
              <svg
                viewBox="0 0 600 180"
                role="img"
                aria-label={name + ' raw training and validation loss curves'}
              >
                <g fill="currentColor" fontSize="13">
                  <text x="4" y="15">
                    Loss
                  </text>
                  <text x="4" y="31">
                    {max.toFixed(3)}
                  </text>
                  <text x="4" y="145">
                    {min.toFixed(3)}
                  </text>
                  <text x="60" y="168">
                    1
                  </text>
                  <text x="300" y="168">
                    Epoch
                  </text>
                  <text x="575" y="168" textAnchor="end">
                    {t.epochs}
                  </text>
                </g>
                <path d="M60 15 V145 H575" stroke="currentColor" fill="none" />
                {[0, 1].map((j) => (
                  <polyline
                    key={j}
                    points={t.trace
                      .map((row, i) => x(i) + ',' + y(row[j]!))
                      .join(' ')}
                    fill="none"
                    stroke={j ? '#b9a8ff' : '#71e9b1'}
                    strokeDasharray={j ? '7 3' : undefined}
                    strokeWidth="3"
                  />
                ))}
                <line
                  x1={x(t.bestEpoch - 1)}
                  x2={x(t.bestEpoch - 1)}
                  y1="5"
                  y2="150"
                  stroke="currentColor"
                  strokeDasharray="2 3"
                />
              </svg>
              <figcaption>
                Epochs 1–{t.epochs}. Loss {min.toFixed(3)}–{max.toFixed(3)}.
                Solid line: training. Dashed: validation. Vertical marker:
                selected checkpoint.
              </figcaption>
            </figure>
            <details>
              <summary>Epoch loss table</summary>
              <table>
                <thead>
                  <tr>
                    <th>Epoch</th>
                    <th>Training</th>
                    <th>Validation</th>
                  </tr>
                </thead>
                <tbody>
                  {t.trace.map(([a, b], i) => (
                    <tr key={i}>
                      <th>
                        {i + 1}
                        {i + 1 === t.bestEpoch ? ' · selected' : ''}
                      </th>
                      <td>{a.toFixed(6)}</td>
                      <td>{b.toFixed(6)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </article>
        );
      })}
    </>
  );
}
