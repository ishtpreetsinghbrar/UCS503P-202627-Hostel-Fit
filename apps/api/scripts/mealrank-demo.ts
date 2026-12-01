import results from '../../../ml/reference/v0.1/results.json' with { type: 'json' };
import { demo, fixtures, requireDemo } from '../src/modules/mealrank/demo.js';
requireDemo(process.env);
if (process.argv.length !== 2) throw new Error('Demo accepts no arguments');
function factorLabel(feature: string) {
  if (feature === 'net_prior') return 'Earlier simulated choices';
  if (feature === 'log_support') return 'Amount of simulated feedback';
  if (feature === 'has_history') return 'Presence of prior feedback';
  const [context, food] = feature.split(':');
  return context === 'food'
    ? 'Food ' + food + ' identity'
    : 'Food ' + food + ' at ' + context!.toLowerCase();
}

const sections = await Promise.all(
  Object.entries(fixtures).map(async ([scenario, items]) => {
    const result = await demo({
      source: 'SYNTHETIC_DATA',
      period: 'BREAKFAST',
      items: items.map((item) => ({ ...item, available: true })),
    });
    return `<section><h2>${scenario === 'history' ? 'Breakfast with simulated feedback' : scenario === 'cold' ? 'First breakfast' : 'New synthetic food'}</h2>
 <p>Available menu order: ${result.original.map((i) => 'Food ' + i).join(' → ')}</p>
 <h3>${result.reason ? 'Menu order · ' + result.reason : 'MealRank order'}</h3><ol>${result.rows.map((r) => `<li>Food ${r.id}${r.score === null ? '' : ` · preference score ${r.score.toFixed(3)}<details><summary>Largest score contributions</summary><ul>${r.factors.map((f) => `<li>${factorLabel(f.feature)}: ${f.value.toFixed(4)}</li>`).join('')}</ul></details>`}</li>`).join('')}</ol></section>`;
  }),
);
process.stdout
  .write(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>HostelFit | MealRank lab</title><style>
:root{color-scheme:dark;font:100%/1.6 system-ui;background:#191b21;color:#eff2f0}body{max-width:68rem;margin:auto;padding:clamp(1rem,4vw,3rem)}h1{font-size:clamp(2.6rem,6vw,5rem);letter-spacing:-.06em;line-height:1}section{border:1px solid #454251;margin-bottom:1rem}li{padding:.5rem 0}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:1rem}section{background:#242730;padding:1.25rem;border-radius:.8rem}h1{color:#9bf2c8}h3,summary{color:#d6bdff}summary{cursor:pointer}:focus-visible{outline:3px solid #9bf2c8}</style>
<h1>HostelFit Intelligence</h1><p>MealRank v0.1 · SYNTHETIC_DATA · offline demonstration</p><p>Evaluation used simulated choices only. Performance for real students is unknown. Scores describe simulated preference only. Contributions show how the model computed a score. Nutrition information is unavailable for these fixtures.</p><section><h2>Model and evaluation</h2><p>A pairwise linear ranker uses 48 features for food identity, meal period and simulated feedback. It orders available candidates by relative score. The original weights were learned from initialized parameters on simulated comparisons.</p><p>Held-out synthetic comparisons: ${results.evaluation.held_out.models.MealRank.n}. Pairwise accuracy: ${(results.evaluation.held_out.models.MealRank.accuracy * 100).toFixed(1)}% for MealRank and ${(results.evaluation.held_out.models.published.accuracy * 100).toFixed(1)}% for published order. These figures measure simulated choices only.</p></section><main>${sections.join('')}</main></html>`);
