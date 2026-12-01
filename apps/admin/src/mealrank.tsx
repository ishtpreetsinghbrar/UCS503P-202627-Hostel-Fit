import { fixed } from './format-score';
import { mealRankLabResponse } from '@hostelfit/contracts';
import { State, useData } from './common';
const titles = {
  history: 'Breakfast with simulated feedback',
  cold: 'First breakfast',
  unknown: 'New synthetic food',
};
export function OriginalDemo() {
  const report = useData('ai-lab', mealRankLabResponse);
  return (
    <>
      <section>
        <h2>MealRank v0.1</h2>
        <p>
          This experimental pairwise model learned from synthetic food choices.
          Higher scores rank available breakfast items earlier within the same
          comparison. Scores express relative preference, not probability or
          nutrition.
        </p>
        <p>
          Training and evaluation used simulated choices. Personalization for
          real students and integration with real mess menus remain unvalidated.
          Nutrition is unknown for all three examples.
        </p>
      </section>
      <section>
        <h2>Research readiness</h2>
        <p>
          The original held-out benchmark scored 48 of 72 comparisons correctly.
          Published order scored 29 of 72. This demonstration uses a different
          vocabulary and dataset from the v0.2 benchmark.
        </p>
      </section>
      {report?.data ? (
        report.data.scenarios.map((s) => (
          <section key={s.name}>
            <h2>{titles[s.name]}</h2>
            <p>
              Published order ·{' '}
              {s.original.map((id) => 'Food ' + id).join(' → ')}
            </p>
            <h3>{s.reason ? 'Published order retained' : 'Model ranking'}</h3>
            {s.reason && <p>{s.reason}</p>}
            <ol>
              {s.rows.map((r) => (
                <li key={r.id}>
                  Food {r.id}
                  {r.score !== null && (
                    <>
                      {' '}
                      · preference score {fixed(r.score, 3)}
                      <details>
                        <summary>Score contributions</summary>
                        <ul>
                          {r.factors.map((f) => (
                            <li key={f.feature}>
                              {f.feature} · {fixed(f.value, 4)}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </>
                  )}
                </li>
              ))}
            </ol>
          </section>
        ))
      ) : (
        <State error={report?.error} />
      )}
    </>
  );
}
