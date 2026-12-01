/** Synthetic reference assessment. No database, file reader, exporter or training imports. */
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

export const periods = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;
type Period = (typeof periods)[number];
type Choice = 'A' | 'B' | 'EQUAL' | 'SKIP' | null;
type Entry = {
  owner: string;
  pilot: string;
  adult: boolean;
  activeStudent: boolean;
  grant: string;
  sharedNotice: number;
  enrollment: string;
  withdrawn: boolean;
  notice: number;
};
type Exposure = {
  day: string;
  date: string;
  period: Period;
  published: boolean;
  available: readonly string[];
  timezone: string;
};
export type Prompt = {
  id: string;
  owner: string;
  day: string;
  period: Period;
  shown: string;
  answered: string | null;
  pair: [string, string];
  choice: Choice;
};
type Fixture = {
  source: 'SYNTHETIC_TEST';
  schema: 1;
  pilot: string;
  opens: string;
  closes: string;
  cutoff: string;
  asOf: string;
  entries: Entry[];
  menus: Exposure[];
  prompts: Prompt[];
};

export function fixture(): Fixture {
  const owners = Array.from({ length: 6 }, (_, i) => 'fixture-person-' + i);
  const dates = ['2030-02-01', '2030-02-08', '2030-02-15'];
  const menus = dates.map((date, i) => ({
    day: 'fixture-day-' + i,
    date,
    period: periods[i]!,
    published: true,
    available: ['fixture-rice', i === 2 ? 'fixture-new' : 'fixture-dal'],
    timezone: 'Asia/Kolkata',
  }));
  const pilot = 'fictional-feasibility-window';
  const entries = owners.map((owner) => ({
    owner,
    pilot,
    adult: true,
    activeStudent: true,
    sharedNotice: 1,
    grant: '2030-01-31T00:00:00Z',
    enrollment: '2030-02-01T00:00:00Z',
    withdrawn: false,
    notice: 1,
  }));
  const prompts = owners.flatMap((owner, i) =>
    menus.map((menu, j): Prompt => {
      const choice = (
        [
          ['A', 'EQUAL', 'B'],
          ['B', 'SKIP', null],
        ] as const
      )[i % 2]![j]!;
      return {
        id: 'fixture-prompt-' + i + '-' + j,
        owner,
        day: menu.day,
        period: menu.period,
        shown: menu.date + 'T06:00:00Z',
        answered: choice === null ? null : menu.date + 'T06:00:30Z',
        pair: [menu.available[0]!, menu.available[1]!],
        choice,
      };
    }),
  );
  return {
    source: 'SYNTHETIC_TEST',
    schema: 1,
    pilot,
    opens: '2030-02-01T00:00:00Z',
    closes: '2030-02-22T00:00:00Z',
    entries,
    menus,
    prompts,
    cutoff: '2030-02-10T00:00:00Z',
    asOf: '2030-03-01T00:00:00Z',
  };
}
function localDate(instant: number, timezone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}
export function eligiblePrompts(data: Fixture) {
  if (data.source !== 'SYNTHETIC_TEST' || data.schema !== 1)
    throw Error('Synthetic reference only');
  const byId = new Map<string, Prompt[]>();
  for (const p of data.prompts) {
    const rows = byId.get(p.id) ?? [];
    rows.push(p);
    byId.set(p.id, rows);
  }
  const exclusions: Record<string, number> = {};
  function exclude(reason: string, count = 1) {
    exclusions[reason] = (exclusions[reason] ?? 0) + count;
  }
  const byOwnerDay = new Map<string, Prompt[]>();
  for (const rows of byId.values()) {
    const p = rows[0]!;
    if (rows.some((r) => !isDeepStrictEqual(r, p))) {
      exclude('conflictingPrompt', rows.length);
      continue;
    }
    if (rows.length > 1) exclude('duplicateDelivery', rows.length - 1);
    const person = data.entries.find(
      (e) => e.owner === p.owner && e.pilot === data.pilot,
    );
    const shown = Date.parse(p.shown),
      answer = p.answered === null ? null : Date.parse(p.answered),
      asOf = Date.parse(data.asOf);
    if (
      !person?.adult ||
      !person.activeStudent ||
      person.withdrawn ||
      person.notice !== 1 ||
      person.sharedNotice !== 1 ||
      !(
        Date.parse(person.grant) <= shown &&
        Date.parse(person.enrollment) <= shown
      )
    ) {
      exclude('ineligibleConsent');
      continue;
    }
    const closes = Date.parse(data.closes);
    if (
      !(Date.parse(data.opens) <= shown && shown < closes && shown <= asOf) ||
      (p.choice === null) !== (answer === null) ||
      (answer !== null &&
        !(answer >= shown && answer <= asOf && answer < closes))
    ) {
      exclude('invalidTiming');
      continue;
    }
    const menu = data.menus.find(
      (m) => m.day === p.day && m.period === p.period,
    );
    if (
      !menu?.published ||
      menu.date !== localDate(shown, menu.timezone) ||
      p.pair[0] === p.pair[1] ||
      !p.pair.every((id) => menu.available.includes(id))
    ) {
      exclude('incomparableExposure');
      continue;
    }
    if (!(['A', 'B', 'EQUAL', 'SKIP', null] as const).includes(p.choice)) {
      exclude('invalidChoice');
      continue;
    }
    const key = JSON.stringify([p.owner, menu.date]);
    const daily = byOwnerDay.get(key) ?? [];
    daily.push(p);
    byOwnerDay.set(key, daily);
  }
  const kept: Prompt[] = [];
  for (const daily of byOwnerDay.values()) {
    if (daily.length === 1) kept.push(daily[0]!);
    else exclude('dailyPromptLimit', daily.length);
  }
  return { kept, exclusions };
}
export function assess(data: Fixture) {
  const { kept, exclusions } = eligiblePrompts(data);
  const owners = new Set(kept.map((p) => p.owner)),
    food = new Set(kept.flatMap((p) => p.pair));
  const directional = kept.filter((p) => p.choice === 'A' || p.choice === 'B');
  const cutoff = Date.parse(data.cutoff);
  const earlierFoods = new Set(
    kept.filter((p) => Date.parse(p.shown) < cutoff).flatMap((p) => p.pair),
  );
  const later = kept.filter((p) => Date.parse(p.shown) >= cutoff);
  const spans = [...owners].map((owner) => {
    const dates = kept
      .filter((p) => p.owner === owner)
      .map((p) =>
        Date.parse(
          data.menus.find((m) => m.day === p.day && m.period === p.period)!
            .date,
        ),
      );
    return 1 + (Math.max(...dates) - Math.min(...dates)) / 86400000;
  });
  const periodCounts = periods.map((period) => {
    const group = kept.filter((p) => p.period === period);
    return {
      period,
      participants: new Set(group.map((p) => p.owner)).size,
      exposures: group.length,
    };
  });
  const eligibleFeedback = kept.filter(
    (p) => p.choice !== null && p.choice !== 'SKIP',
  ).length;
  // Withhold the complete breakdown if a populated cell is small; this also
  // prevents subtraction from its total. These thresholds are for fixtures.
  if (owners.size < 5)
    return { source: data.source, status: 'SUPPRESSED' } as const;
  return {
    source: data.source,
    status: 'SYNTHETIC_REFERENCE_ONLY',
    raw: data.prompts.length,
    eligibleExposures: kept.length,
    eligibleFeedback,
    directional: directional.length,
    equal: kept.filter((p) => p.choice === 'EQUAL').length,
    skipped: kept.filter((p) => p.choice === 'SKIP').length,
    missing: kept.filter((p) => p.choice === null).length,
    excluded: data.prompts.length - kept.length,
    exclusions,
    participants: owners.size,
    uniqueFoods: food.size,
    periodCoverage: periodCounts.some(
      (p) => p.participants > 0 && p.participants < 5,
    )
      ? null
      : periodCounts,
    observationDays: { min: Math.min(...spans), max: Math.max(...spans) },
    coverageDates: new Set(
      kept.map(
        (p) =>
          data.menus.find((m) => m.day === p.day && m.period === p.period)!
            .date,
      ),
    ).size,
    laterExposures: later.length,
    laterWithUnseenFood: later.filter((p) =>
      p.pair.some((id) => !earlierFoods.has(id)),
    ).length,
    sparseAtCutoff: [...owners].filter(
      (owner) =>
        directional.filter(
          (p) => p.owner === owner && Date.parse(p.answered!) < cutoff,
        ).length < 2,
    ).length,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.length !== 2)
    throw Error('This reference command accepts no inputs');
  console.log(JSON.stringify(assess(fixture()), null, 2));
}
