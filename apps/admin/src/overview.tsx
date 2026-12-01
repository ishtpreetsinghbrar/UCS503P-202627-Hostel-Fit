import { useState } from 'react';
import * as c from '@hostelfit/contracts';
import { catalogPage, messPage } from './catalogue';
import { menusPage } from './menus';
import { Badge, Field, State, pagePath, useData, usePage } from './common';
const auditPage = c.menuPageResponse(c.auditEventResponseSchema);
type Event = ReturnType<typeof c.auditEventResponseSchema.parse>;
function Events({
  items,
  compact = false,
}: {
  items: Event[];
  compact?: boolean;
}) {
  return items.length ? (
    <div className="scroll" tabIndex={0} role="region" aria-label="Audit table">
      <table>
        <caption className="sr">Operational audit events</caption>
        <thead>
          <tr>
            {[
              'Action',
              'Target',
              'Time',
              ...(compact ? [] : ['Target identifier', 'Reason']),
            ].map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((r) => (
            <tr key={r.id}>
              <th scope="row">
                {r.action
                  .toLowerCase()
                  .replaceAll('_', ' ')
                  .replace(/^./, (x) => x.toUpperCase())}
                {!compact && (
                  <details>
                    <summary>Event details</summary>
                    <code>{r.action}</code>
                    <small>{r.id}</small>
                  </details>
                )}
              </th>
              <td>{r.targetType.toLowerCase()}</td>
              <td>
                <time dateTime={r.createdAt}>
                  {new Date(r.createdAt).toLocaleString()}
                </time>
              </td>
              {!compact && (
                <>
                  <td>{r.targetId}</td>
                  <td>{r.reasonCode ?? '—'}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>No audit events match this view.</p>
  );
}
export function Audit() {
  const [filter, setFilter] = useState(''),
    [filterError, setFilterError] = useState('');
  return (
    <section>
      <h2>Event history</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            r = c.auditQuerySchema.safeParse({
              targetType: f.get('type') || undefined,
              targetId: f.get('id') || undefined,
            });
          setFilterError(r.success ? '' : 'Enter a valid target identifier.');
          if (r.success) {
            const q = new URLSearchParams();
            if (r.data.targetType) q.set('targetType', r.data.targetType);
            if (r.data.targetId) q.set('targetId', r.data.targetId);
            setFilter(q.toString());
          }
        }}
      >
        <div className="fields">
          <label>
            Target type
            <select aria-label="Target type" name="type">
              <option value="">All targets</option>
              {['HOSTEL', 'MESS', 'FOOD', 'NUTRITION', 'MENU'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <Field
            label="Target identifier (optional)"
            name="id"
            pattern="[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}"
          />
        </div>
        <button>Apply filters</button>
      </form>
      {filterError && <p role="alert">{filterError}</p>}
      <AuditResults key={filter} filter={filter} />
    </section>
  );
}
function AuditResults({ filter }: { filter: string }) {
  const p = usePage(),
    res = useData(pagePath('audit-events?' + filter, p.cursor, 10), auditPage);
  return res?.data ? (
    <>
      <Events items={res.data.items} />
      {p.controls(res.data.nextCursor)}
    </>
  ) : (
    <State error={res?.error} />
  );
}
export function Overview() {
  const h = useData('hostels?limit=100', catalogPage),
    m = useData('messes?limit=100', messPage),
    f = useData('foods?limit=100', catalogPage),
    v = useData('menu-versions?limit=100', menusPage),
    a = useData('audit-events?limit=5', auditPage);
  const count = (r: typeof h) =>
    r?.data
      ? r.data.items.filter((x) => x.active).length +
        (r.data.nextCursor ? '+' : '')
      : r?.error
        ? 'Unavailable'
        : '…';
  return (
    <>
      <div className="metrics">
        {[
          [count(h), 'Active hostels', 'hostels'],
          [count(m), 'Active messes', 'messes'],
          [count(f), 'Active foods', 'foods'],
        ].map(([value, label, href]) => (
          <a key={href} href={'/workspace/' + href}>
            <small>{label}</small>
            <strong>{value}</strong>
            <span aria-hidden="true">↗</span>
          </a>
        ))}
      </div>
      <div className="columns">
        <section>
          <div className="sectionhead">
            <h2>Menu publication</h2>
            <a href="/workspace/menus">Manage menus ↗</a>
          </div>
          {v?.data ? (
            <>
              {['PUBLISHED', 'DRAFT', 'ARCHIVED'].map((s) => (
                <div className="stat" key={s}>
                  <Badge>{s}</Badge>
                  <meter
                    aria-label={s.toLowerCase() + ' share on this page'}
                    min={0}
                    max={Math.max(1, v.data!.items.length)}
                    value={v.data!.items.filter((x) => x.status === s).length}
                  />
                  <strong>
                    {v.data!.items.filter((x) => x.status === s).length}
                    {v.data!.nextCursor ? '+' : ''}
                  </strong>
                </div>
              ))}
              {v.data.nextCursor && (
                <small>Counts cover the first 100 versions.</small>
              )}
            </>
          ) : (
            <State error={v?.error} />
          )}
        </section>
        <section>
          <h2>Quick actions</h2>
          {[
            ['Draft a menu', 'menus'],
            ['Explore the AI Research Lab', 'ai-lab'],
            ['Manage nutrition revisions', 'foods'],
            ['Manage hostel messes', 'messes'],
          ].map(([label, path]) => (
            <a className="shortcut" key={path} href={'/workspace/' + path}>
              {label} <span>↗</span>
            </a>
          ))}
        </section>
      </div>
      <section>
        <div className="sectionhead">
          <h2>Recent activity</h2>
          <a href="/workspace/audit">View history ↗</a>
        </div>
        {a?.data ? (
          <Events items={a.data.items} compact />
        ) : (
          <State error={a?.error} />
        )}
      </section>
    </>
  );
}
