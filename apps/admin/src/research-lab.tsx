import { useState, useEffect } from 'react';
import * as c from '@hostelfit/contracts';
import { State, useData } from './common';
import { OriginalDemo } from './mealrank';
import { Simulator } from './research-simulator';
import { Benchmark, Training, percent, type Kind } from './research-analytics';

const sections = {
  overview: 'Overview',
  simulator: 'Live simulator',
  benchmark: 'Benchmark analytics',
  training: 'Training analytics',
  architecture: 'Architecture and explainability',
  integrity: 'Integrity and reproducibility',
  original: 'Original v0.1 demo',
};
type Section = keyof typeof sections;
type Model = NonNullable<c.LabCatalogue['models'][number]['model']>;
function Explorer({
  model,
  result,
}: {
  model: Model;
  result: c.LabResult | null;
}) {
  const [index, setIndex] = useState(0),
    [unit, setUnit] = useState(0),
    [candidate, setCandidate] = useState(0);
  const details =
      result?.methods.find((m) => m.name === model.kind)?.details ?? [],
    d = details[candidate] ?? details[0];
  const layer = model.layers[index]!,
    names =
      model.kind === 'interaction'
        ? [...c.labFeatures, ...c.labInteractions]
        : c.labFeatures;
  const x = (column: number) =>
    18 + (364 * column) / (model.dimensions.length - 1);
  const y = (column: number, row: number) =>
    (160 * (row + 1)) / (model.dimensions[column]! + 1);
  return (
    <>
      <h2>Architecture and explainability</h2>
      <h3>
        {model.kind} · seed {model.seed}
      </h3>
      <svg
        viewBox="0 0 400 160"
        role="img"
        aria-label={
          model.kind +
          ' network, ' +
          model.dimensions.join(' to ') +
          '. Highlighted connections enter the selected neuron.'
        }
      >
        {model.layers.map((l, col) =>
          l.w.map((row, i) =>
            row.map((_, j) => (
              <line
                key={col + '-' + i + '-' + j}
                x1={x(col)}
                y1={y(col, i)}
                x2={x(col + 1)}
                y2={y(col + 1, j)}
                stroke={col === index && j === unit ? '#af9af1' : '#46515d'}
              />
            )),
          ),
        )}
        {model.dimensions.map((count, col) =>
          Array.from({ length: count }, (_, j) => (
            <circle
              key={col + '-' + j}
              cx={x(col)}
              cy={y(col, j)}
              r={col === index + 1 && j === unit ? 5 : 3}
              fill={col === index + 1 && j === unit ? '#b9a8ff' : '#9df2c8'}
            />
          )),
        )}
      </svg>
      <ol className="lab-network">
        {model.dimensions.map((n, i) => (
          <li key={i}>
            <strong>{n}</strong>{' '}
            {i === 0 ? 'inputs' : model.activations[i - 1] + ' units'}
          </li>
        ))}
      </ol>
      <p>
        The period indicators encode the current meal. Last grade and mean use
        explicit signed feedback. Count is capped at ten. Freshness is one
        divided by one plus days since the latest rating.
      </p>
      <div className="lab-controls">
        <label>
          Layer
          <select
            value={index}
            onChange={(e) => {
              setIndex(+e.target.value);
              setUnit(0);
            }}
          >
            {model.layers.map((_, i) => (
              <option key={i} value={i}>
                {i + 1} · {model.activations[i]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Neuron
          <select value={unit} onChange={(e) => setUnit(+e.target.value)}>
            {layer.b.map((_, j) => (
              <option key={j} value={j}>
                {j + 1}
              </option>
            ))}
          </select>
        </label>
        {details.length > 0 && (
          <label>
            Simulator candidate
            <select
              value={details.indexOf(d!)}
              onChange={(e) => setCandidate(+e.target.value)}
            >
              {details.map((v, i) => (
                <option key={v.id} value={i}>
                  Food {v.id}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p>
        Bias {layer.b[unit]!.toPrecision(6)}
        {d && ' · activation ' + d.activations[index]![unit]!.toPrecision(6)}
      </p>
      {model.kind === 'neural' ? (
        <p>
          These are actual weights and forward activations. A single activation
          does not establish a causal feature effect.
        </p>
      ) : (
        <p>
          Each signed contribution is its feature value multiplied by the
          learned coefficient. Add the bias to recover the score.
        </p>
      )}
      {!d && (
        <p>
          Run a rankable <a href="#simulator">synthetic scenario</a> to inspect
          input-dependent values.
        </p>
      )}
      <div className="lab-scroll">
        <table>
          <thead>
            <tr>
              <th>Input</th>
              <th>Weight</th>
              <th>Value</th>
              {model.kind !== 'neural' && <th>Contribution</th>}
            </tr>
          </thead>
          <tbody>
            {layer.w.map((weights, j) => (
              <tr key={j}>
                <th>{index === 0 ? names[j] : 'Previous neuron ' + (j + 1)}</th>
                <td>{weights[unit]!.toPrecision(6)}</td>
                <td>
                  {d
                    ? (index
                        ? d.activations[index - 1]![j]
                        : j < 9
                          ? d.features[j]
                          : j < 13
                            ? d.features[j - 9]! * d.features[4]!
                            : d.features[4]! * d.features[7]!
                      )?.toPrecision(6)
                    : '—'}
                </td>
                {model.kind !== 'neural' && (
                  <td>{d?.terms[j]?.toPrecision(6) ?? '—'}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {d && model.kind !== 'neural' && (
        <p>
          Sum including bias:{' '}
          {d.terms.reduce((s, v) => s + v, d.bias ?? 0).toPrecision(8)} · model
          score {d.activations.at(-1)![0]!.toPrecision(8)}
        </p>
      )}
    </>
  );
}
export function MealRankLab() {
  const response = useData('ai-lab/research', c.labCatalogue);
  const [section, setSection] = useState<Section>('overview'),
    [seed, setSeed] = useState<c.LabInput['seed']>(41),
    [kind, setKind] = useState<Kind>('linear'),
    [result, setResult] = useState<c.LabResult | null>(null);
  useEffect(() => {
    function sync() {
      const key = location.hash.slice(1);
      if (key === 'original') setResult(null);
      setSection(Object.hasOwn(sections, key) ? (key as Section) : 'overview');
    }
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const data = response?.data,
    report = data?.benchmark,
    run = report?.runs.find((r) => r.seed === seed),
    models = data?.models.filter((m) => m.seed === seed) ?? [],
    active = models.find((m) => m.kind === kind)?.model;
  return (
    <div className="research-lab">
      <header>
        <h2>MealRank research workspace</h2>
        <p>
          Local inference and held-out measurements from fictional food
          preferences.
        </p>
      </header>
      <nav aria-label="Research laboratory sections">
        {Object.entries(sections).map(([key, label]) => (
          <a
            key={key}
            href={'#' + key}
            aria-current={key === section ? 'page' : undefined}
          >
            {label}
          </a>
        ))}
      </nav>
      {section === 'original' ? (
        <OriginalDemo />
      ) : !data ? (
        <State error={response?.error} />
      ) : !report || !run ? (
        <p role="alert">
          The saved benchmark is unavailable or failed integrity verification.
          Experimental inference is unavailable.
        </p>
      ) : (
        <>
          <div className="lab-controls">
            <label>
              Training seed
              <select
                value={seed}
                onChange={(e) => {
                  setSeed(+e.target.value as typeof seed);
                  setResult(null);
                }}
              >
                {report.runs.map((r) => (
                  <option key={r.seed}>{r.seed}</option>
                ))}
              </select>
            </label>
            <label>
              Inspect architecture
              <select
                aria-label="Inspect architecture"
                value={kind}
                onChange={(e) => setKind(e.target.value as Kind)}
              >
                {c.labKinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          </div>
          {section === 'overview' && (
            <>
              <h2>Model overview</h2>
              <div className="lab-grid">
                {models.map(({ kind: k, model: m }) => {
                  const t = run.training[k]!,
                    metrics = run.test[k]!.overall;
                  return (
                    <article key={k}>
                      <h3>{k}</h3>
                      <p>
                        {report.selection.selected === k
                          ? 'Selected experimental candidate'
                          : 'Experimental challenger'}
                      </p>
                      <strong>
                        {m?.dimensions.join(' → ') ?? 'Unavailable'}
                      </strong>
                      <p>
                        {t.parameters} parameters · {t.bytes} bytes
                      </p>
                      <p>
                        {m?.version} · {m?.feature}
                      </p>
                      <p>
                        {m
                          ? 'Verified this API run'
                          : 'Verification unavailable'}{' '}
                        · synthetic training
                      </p>
                      <dl>
                        {Object.entries({
                          'Mean validation accuracy':
                            report.selection.validationMeans[k],
                          'Held-out accuracy': metrics.accuracy,
                          Coverage: metrics.coverage,
                          Fallback: metrics.fallback,
                        }).map(([l, v]) => (
                          <div key={l}>
                            <dt>{l}</dt>
                            <dd>{percent(v)}</dd>
                          </div>
                        ))}
                      </dl>
                    </article>
                  );
                })}
              </div>
              <p>
                Promotion required a{' '}
                {run.manifest.config.promotion_margin * 100}-point mean
                validation gain, no loss of coverage on any seed and no
                generating mechanism losing more than five points. Neither
                challenger qualified.
              </p>
              <h3>Research readiness</h3>
              <p>
                Draft pilot · institutional approval required. Pilot enrollment
                and comparison collection are disabled. Existing preference
                permissions do not enroll a student.
              </p>
              <p>
                All trained models use synthetic data. Participant accuracy is
                unknown. Future training requires a separate pilot opt-in,
                comparable choices from published menus, adequate independent
                participant coverage and a frozen evaluation cohort. This lab
                has no participant dataset or export control. Student-facing
                ranking remains disabled.
              </p>
              <p>
                The offline training rehearsal uses fictional exposure receipts
                to check consent, published food pairs and time-separated
                evaluation cohorts. Participant-derived training is blocked.
              </p>
            </>
          )}
          <div hidden={section !== 'simulator'}>
            <Simulator
              kind={kind}
              models={models}
              key={seed}
              seed={seed}
              result={result}
              onResult={setResult}
            />
          </div>
          {section === 'benchmark' && <Benchmark run={run} />}
          {section === 'training' && <Training run={run} kind={kind} />}
          {section === 'architecture' &&
            (active ? (
              <Explorer key={kind + seed} model={active} result={result} />
            ) : (
              <p role="alert">Artifact unavailable.</p>
            ))}
          {section === 'integrity' && (
            <>
              <h2>Integrity and reproducibility</h2>
              <p>
                The API checks the saved benchmark digest, then checks each
                artifact against the recorded SHA-256 and architecture schema.
                Verification applies to the in-memory copy for this API process.
              </p>
              {models.map(({ kind: k, model: m }) => (
                <article key={k}>
                  <h3>
                    {seed}/{k}.json
                  </h3>
                  <p>
                    {m
                      ? 'Verified during this API run'
                      : 'Failed or unavailable this run'}{' '}
                    · {run.training[k]!.parameters} parameters ·{' '}
                    {m?.dimensions.join(' → ')}
                  </p>
                  <p>
                    {m?.feature} · {m?.version}
                  </p>
                  <p>
                    Saved artifact SHA-256{' '}
                    <code>{run.training[k]!.sha256}</code>
                  </p>
                  <p>
                    Dataset manifest{' '}
                    <code>{m?.datasetManifestSha256 ?? 'Unavailable'}</code>
                  </p>
                </article>
              ))}
              <h3>Offline reproduction</h3>
              <pre>python ml/benchmark_v02.py{'\n'}python ml/verify_v02.py</pre>
            </>
          )}
        </>
      )}
    </div>
  );
}
