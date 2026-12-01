/** Internal fictional source for the offline dry run. No input or database adapter. */
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { eligiblePrompts, fixture, periods } from './pilot-quality.js';

const text = z.string().min(1),
  instant = z.iso.datetime(),
  pid = z.string().regex(/^[a-f0-9]{64}$/);
const entry = z.strictObject({
  owner: pid,
  pilot: text,
  adult: z.boolean(),
  activeStudent: z.boolean(),
  grant: instant,
  sharedNotice: z.int(),
  enrollment: instant,
  withdrawn: z.boolean(),
  notice: z.int(),
});
const menu = z.strictObject({
  day: text,
  date: z.iso.date(),
  period: z.enum(periods),
  published: z.boolean(),
  timezone: z.literal('Asia/Kolkata'),
  version: text,
  mess: text,
  items: z
    .array(z.strictObject({ food: text, scheduled: text, revision: text }))
    .min(2),
});
const prompt = z.strictObject({
  id: text,
  owner: pid,
  day: text,
  period: z.enum(periods),
  shown: instant,
  answered: instant.nullable(),
  pair: z.tuple([text, text]),
  choice: z.enum(['A', 'B', 'EQUAL', 'SKIP']).nullable(),
});
const grade = z.strictObject({
  receipt: text,
  food: text,
  value: z.enum(['LIKE', 'NEUTRAL', 'DISLIKE']),
  recorded: instant,
});
export const contract = z.strictObject({
  schema: z.literal('pilot-pair-v1'),
  source: z.literal('SYNTHETIC_TEST'),
  pilot: text,
  opens: instant,
  closes: instant,
  cutoff: instant,
  asOf: instant,
  entries: z.array(entry),
  menus: z.array(menu),
  prompts: z.array(prompt),
  grades: z.array(grade),
});
type Dataset = z.infer<typeof contract>;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export function fictionalDataset(): Dataset {
  const base = fixture(),
    day = (i: number) =>
      new Date(Date.UTC(2032, 0, 1 + i)).toISOString().slice(0, 10);
  const opens = day(0) + 'T00:00:00Z',
    closes = day(18) + 'T00:00:00Z';
  const entries = Array.from({ length: 30 }, (_, i) => ({
    ...base.entries[0]!,
    owner: hash('fictional-pilot-prep/' + i),
    grant: opens,
    enrollment: opens,
    withdrawn: i === 28,
    notice: i === 29 ? 0 : 1,
  }));
  const menus = Array.from({ length: 18 }, (_, d) => ({
    day: 'day-' + d,
    date: day(d),
    period: periods[d % 4]!,
    published: true,
    timezone: 'Asia/Kolkata' as const,
    version: 'rotation-1',
    mess: 'fictional-mess',
    items: Array.from({ length: d >= 15 ? 5 : 4 }, (_, f) => ({
      food: 'food-' + f,
      scheduled: 'item-' + d + '-' + f,
      revision: 'revision-' + f,
    })),
  }));
  const prompts: Dataset['prompts'] = [],
    grades: Dataset['grades'] = [];
  for (const [i, e] of entries.entries())
    for (const [d, m] of menus.entries()) {
      const first = (i + d) % 4,
        second = (first + 1 + ((i + d) % 3)) % 4;
      const indices = [first, d >= 15 && d % 2 === 1 ? 4 : second];
      if ((i + d) % 2) indices.reverse();
      const value = (f: number) => (i + 2 * f) % 3;
      const [a, b] = indices.map(value);
      const kind = (i + 3 * d) % 13;
      const choice =
        kind === 0
          ? null
          : kind === 1
            ? 'SKIP'
            : a === b
              ? 'EQUAL'
              : a! > b! !== (kind === 2)
                ? 'A'
                : 'B';
      const p = {
        id: 'receipt-' + i + '-' + d,
        owner: e.owner,
        day: m.day,
        period: m.period,
        shown: m.date + 'T07:00:00Z',
        answered: choice === null ? null : m.date + 'T07:01:00Z',
        pair: indices.map((f) => 'food-' + f) as [string, string],
        choice,
      } satisfies Dataset['prompts'][number];
      prompts.push(p);
      if (i % 6 !== 0 && (i + d) % 3 !== 0)
        for (const f of indices)
          grades.push({
            receipt: p.id,
            food: 'food-' + f,
            value: (['DISLIKE', 'NEUTRAL', 'LIKE'] as const)[value(f)]!,
            recorded: m.date + 'T07:03:00Z',
          });
    }
  prompts.push({ ...prompts[0]! }, { ...prompts[1]!, choice: 'SKIP' });
  prompts[2]!.pair = ['food-0', 'nonexistent'];
  prompts[3]!.answered = day(20) + 'T00:00:00Z';
  grades.push({
    receipt: prompts[5]!.id,
    food: prompts[5]!.pair[0],
    value: 'LIKE',
    recorded: day(25) + 'T00:00:00Z',
  });
  return {
    schema: 'pilot-pair-v1',
    source: 'SYNTHETIC_TEST',
    pilot: base.pilot,
    opens,
    closes,
    cutoff: new Date(day(12) + 'T00:00:00+05:30').toISOString(),
    asOf: closes,
    entries,
    menus,
    prompts,
    grades,
  };
}
export function prepare(input: unknown) {
  const d = contract.parse(input);
  const menus = new Map(d.menus.map((m) => [m.day, m]));
  if (
    menus.size !== d.menus.length ||
    new Set(d.entries.map((e) => e.owner)).size !== d.entries.length ||
    d.menus.some(
      (m) => new Set(m.items.map((i) => i.food)).size !== m.items.length,
    )
  )
    throw Error('Ambiguous snapshot');
  const assigned = d.entries
    .map((e) => e.owner)
    .sort()
    .map(
      (owner, i) =>
        [
          owner,
          i < 18 ? 'development' : i < 24 ? 'validation' : 'independent',
        ] as const,
    );
  const { kept, exclusions } = eligiblePrompts({
    ...d,
    schema: 1,
    menus: d.menus.map((m) => ({
      ...m,
      available: m.items.map((i) => i.food),
    })),
  });
  const byId = new Map(kept.map((p) => [p.id, p]));
  const eligibleOwners = new Set(kept.map((p) => p.owner));
  const counts: Record<string, number> = {};
  const keys = d.grades.map((g) => JSON.stringify([g.receipt, g.food]));
  const multiplicity = new Map<string, number>();
  for (const key of keys)
    multiplicity.set(key, (multiplicity.get(key) ?? 0) + 1);
  const grades = d.grades.flatMap((g, i) => {
    const p = byId.get(g.receipt);
    const reason = !p
      ? 'ineligibleReceipt'
      : !p.pair.includes(g.food)
        ? 'unshownFood'
        : Date.parse(g.recorded) < Date.parse(p.shown) ||
            Date.parse(g.recorded) >= Date.parse(d.closes) ||
            Date.parse(g.recorded) > Date.parse(d.asOf)
          ? 'invalidGradeTime'
          : multiplicity.get(keys[i]!) !== 1
            ? 'ambiguousGrade'
            : null;
    if (reason || !p) {
      const key = reason ?? 'ineligibleReceipt';
      counts[key] = (counts[key] ?? 0) + 1;
      return [];
    }
    return [{ ...g, owner: p.owner, date: menus.get(p.day)!.date }];
  });
  return {
    schema: d.schema,
    source: d.source,
    rawSha256: hash(JSON.stringify(d)),
    cutoff: d.cutoff,
    cohorts: Object.fromEntries(
      assigned.filter(([owner]) => eligibleOwners.has(owner)),
    ),
    counts: {
      raw: d.prompts.length,
      eligible: kept.length,
      exclusions,
      rawGrades: d.grades.length,
      eligibleGrades: grades.length,
      gradeExclusions: counts,
    },
    grades,
    rows: kept.map((p) => {
      const m = menus.get(p.day)!;
      return {
        ...p,
        date: m.date,
        publication: m.items
          .filter((f) => p.pair.includes(f.food))
          .map((f) => f.food),
      };
    }),
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.length !== 2)
    throw Error('Fictional generator accepts no inputs');
  process.stdout.write(JSON.stringify(prepare(fictionalDataset())));
}
