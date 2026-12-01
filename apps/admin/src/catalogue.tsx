import { useState } from 'react';
import * as c from '@hostelfit/contracts';
import { save } from './api';
import {
  Action,
  Badge,
  Field,
  State,
  pagePath,
  useData,
  usePage,
  val,
  validate,
  type Parser,
} from './common';
export const catalogPage = c.menuPageResponse(c.adminCatalogueResponseSchema),
  messPage = c.menuPageResponse(c.adminMessResponseSchema),
  nutritionPage = c.menuPageResponse(c.nutritionRevisionResponseSchema);
export type Entry = ReturnType<typeof c.adminCatalogueResponseSchema.parse>;
export type Collection = 'hostels' | 'messes' | 'foods';
export function Picker<T extends { id: string }>({
  path,
  schema,
  label,
  name,
  display,
  eligible = () => true,
  optional = false,
  onPick,
}: {
  path: string;
  schema: Parser<{ items: T[]; nextCursor: string | null }>;
  label: string;
  name: string;
  display: (r: T) => string;
  eligible?: (r: T) => boolean;
  optional?: boolean;
  onPick?: (id: string) => void;
}) {
  const p = usePage(),
    res = useData(pagePath(path, p.cursor), schema);
  return (
    <div className="picker">
      {res?.data ? (
        <>
          <label>
            {label}
            <select
              aria-label={label}
              key={p.cursor}
              required={!optional}
              name={name}
              defaultValue=""
              onChange={(e) => onPick?.(e.target.value)}
            >
              <option value="">Choose an option</option>
              {res.data.items.filter(eligible).map((r) => (
                <option key={r.id} value={r.id}>
                  {display(r)}
                </option>
              ))}
            </select>
          </label>
          {(p.cursor || res.data.nextCursor) && p.controls(res.data.nextCursor)}
        </>
      ) : (
        <State error={res?.error} />
      )}
    </div>
  );
}
export function Catalogue({ kind }: { kind: Collection }) {
  const [rev, refresh] = useState(0),
    [search, setSearch] = useState(''),
    [selected, select] = useState('');
  const p = usePage(),
    schema = kind === 'messes' ? messPage : catalogPage;
  const result = useData(pagePath(kind, p.cursor), schema, rev),
    data = result?.data;
  const noun = { foods: 'food', hostels: 'hostel', messes: 'mess' }[kind],
    changed = () => refresh((v) => v + 1);
  const row = data?.items.find((r) => r.id === selected);
  return (
    <>
      <div className="columns">
        <section>
          <div className="sectionhead">
            <h2>{kind === 'foods' ? 'Food directory' : 'Directory'}</h2>
            <button className="quiet" onClick={changed}>
              Refresh records
            </button>
          </div>
          <Field
            label="Search this page"
            placeholder="Filter by name or code"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {data ? (
            <>
              <ul className="records">
                {data.items
                  .filter((r) =>
                    (r.name + ' ' + r.code)
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((r) => (
                    <li key={r.id}>
                      <button className="row" onClick={() => select(r.id)}>
                        <span>
                          <strong>{r.name}</strong>
                          <small>
                            {r.code}
                            {r.code.startsWith('synthetic-') &&
                              ' · Synthetic fixture code'}
                            {'timezone' in r ? ' · ' + r.timezone : ''}
                          </small>
                        </span>
                        <Badge>{r.active ? 'Active' : 'Inactive'}</Badge>
                      </button>
                    </li>
                  ))}
              </ul>
              {!data.items.some((r) =>
                (r.name + ' ' + r.code)
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              ) && (
                <p>
                  {search
                    ? 'No matches on this page. Try another name or code.'
                    : 'No records on this page.'}
                </p>
              )}
              {p.controls(data.nextCursor)}
            </>
          ) : (
            <State error={result?.error} />
          )}
        </section>
        <section>
          <h2>Create {noun}</h2>
          <Action
            reset
            label={'Create ' + noun}
            submit={async (f) => {
              const base = { name: val(f, 'name'), code: val(f, 'code') };
              if (kind === 'messes')
                await save(
                  kind,
                  validate(c.messCreateSchema, {
                    ...base,
                    hostelId: val(f, 'hostelId'),
                    timezone: val(f, 'timezone'),
                  }),
                  c.adminMessResponseSchema,
                );
              else
                await save(
                  kind,
                  validate(c.catalogueCreateSchema, base),
                  c.adminCatalogueResponseSchema,
                );
              changed();
            }}
          >
            <Field label="Name" name="name" required maxLength={160} />
            <Field
              label="Code"
              name="code"
              required
              maxLength={80}
              pattern="[a-z0-9][a-z0-9_\x2d]*"
            />
            {kind === 'messes' && (
              <>
                <Picker
                  path="hostels"
                  schema={catalogPage}
                  label="Hostel"
                  name="hostelId"
                  display={(r) => r.name}
                  eligible={(r) => r.active}
                />
                <Field
                  label="Operational timezone"
                  name="timezone"
                  required
                  defaultValue="Asia/Kolkata"
                />
              </>
            )}
          </Action>
        </section>
      </div>
      {row && (
        <section key={row.id + row.editToken}>
          <h2>Edit {row.name}</h2>
          <Action
            label="Save catalogue changes"
            submit={async (f) => {
              const body = validate(c.catalogueUpdateSchema, {
                name: val(f, 'name'),
                active: f.has('active'),
              });
              if (kind === 'messes')
                await save(
                  kind + '/' + row.id,
                  body,
                  c.adminMessResponseSchema,
                  row.editToken,
                  'PATCH',
                );
              else
                await save(
                  kind + '/' + row.id,
                  body,
                  c.adminCatalogueResponseSchema,
                  row.editToken,
                  'PATCH',
                );
              changed();
            }}
          >
            <Field
              label="Display name"
              name="name"
              defaultValue={row.name}
              required
              maxLength={160}
            />
            <label className="check">
              <input
                type="checkbox"
                name="active"
                defaultChecked={row.active}
              />
              Active
            </label>
            <p className="hint">
              Deactivation limits future availability. Existing records and
              historical snapshots are preserved.
            </p>
          </Action>
          {kind === 'foods' && <Nutrition food={row} changed={changed} />}
        </section>
      )}
    </>
  );
}
function Nutrition({ food, changed }: { food: Entry; changed: () => void }) {
  const path = 'foods/' + food.id + '/nutrition-revisions',
    p = usePage(),
    res = useData(pagePath(path, p.cursor), nutritionPage);
  return (
    <>
      <h3>Nutrition revision history</h3>
      <p>
        Each revision keeps its own portion, source and calorie value.
        Previously logged meals keep their original nutrition.
      </p>
      {res?.data ? (
        <>
          {res.data.items.length === 0 && <p>No revisions yet.</p>}
          {res.data.items.map((r) => (
            <article key={r.id}>
              <strong>
                {r.name} · Revision {r.revision}
              </strong>
              <p>
                {r.caloriesKcal === null
                  ? 'Nutrition unavailable'
                  : r.caloriesKcal + ' kcal'}{' '}
                · {r.portionDescription} ({r.portionQuantity}{' '}
                {r.portionUnit.toLowerCase()})
              </p>
              <small>
                {r.estimated ? 'Estimated · ' : ''}
                {r.source} ·{' '}
                {r.sourceUpdatedAt?.slice(0, 10) ?? 'Source date unavailable'}
              </small>
              {r.notes && <p>{r.notes}</p>}
            </article>
          ))}
          {p.controls(res.data.nextCursor)}
        </>
      ) : (
        <State error={res?.error} />
      )}
      <h3>Add nutrition revision</h3>
      <Action
        label="Add revision"
        submit={async (f) => {
          const calories = val(f, 'calories'),
            date = val(f, 'date');
          await save(
            path,
            validate(c.nutritionRevisionCreateSchema, {
              name: val(f, 'name'),
              caloriesKcal: calories === '' ? null : Number(calories),
              portionQuantity: Number(val(f, 'quantity')),
              portionUnit: val(f, 'unit'),
              portionDescription: val(f, 'description'),
              source: val(f, 'source'),
              estimated: f.has('estimated'),
              sourceUpdatedAt: date
                ? new Date(date + 'T00:00:00Z').toISOString()
                : null,
              notes: val(f, 'notes') || null,
            }),
            c.nutritionMutationResponseSchema,
            food.editToken,
          );
          changed();
        }}
      >
        <Field
          label="Revision name"
          name="name"
          required
          defaultValue={food.name}
          maxLength={160}
        />
        <div className="fields">
          <Field
            label="Portion description"
            name="description"
            required
            maxLength={240}
          />
          <Field
            label="Quantity"
            name="quantity"
            type="number"
            min=".001"
            step=".001"
            required
          />
          <label>
            Portion unit
            <select aria-label="Portion unit" name="unit">
              {['SERVING', 'GRAM', 'MILLILITRE', 'PIECE'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <Field
            label="Calories (blank if unknown)"
            name="calories"
            type="number"
            step=".01"
            min="0"
          />
        </div>
        <Field
          label="Nutrition source"
          name="source"
          required
          maxLength={240}
        />
        <Field label="Source updated" name="date" type="date" />
        <Field label="Revision notes" name="notes" maxLength={500} />
        <label className="check">
          <input type="checkbox" name="estimated" />
          Estimated nutrition
        </label>
      </Action>
    </>
  );
}
