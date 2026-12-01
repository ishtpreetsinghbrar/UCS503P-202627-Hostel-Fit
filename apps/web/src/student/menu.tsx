'use client';
import { MenuFeedback } from './preferences';
import { calories } from './presentation';
import * as c from '@hostelfit/contracts';
import { useState } from 'react';
import { Read, Panel, Form, value } from './common';
import { mutate, title, localInput, localDay } from './api';
export function Menu({
  date,
  done,
  compact = false,
}: {
  date?: string;
  done: () => void;
  compact?: boolean;
}) {
  return (
    <Panel name={compact ? 'Mess menu' : 'Published menu'}>
      <Read path="/mess-selection" schema={c.messSelectionResponseSchema}>
        {({ mess, available }) =>
          !mess || !available ? (
            <p>
              Select an active mess in{' '}
              <a href="/student/profile">your profile</a> to see its menu.
            </p>
          ) : (
            <>
              <p className="sub">
                {mess.name} · {mess.timezone}
              </p>
              <Read
                path={
                  '/messes/' + mess.id + '/menu' + (date ? '?date=' + date : '')
                }
                schema={c.publishedMenuResponseSchema}
              >
                {(m) => (
                  <>
                    <p>
                      Menu date · <time dateTime={m.date}>{m.date}</time> (
                      {m.timezone})
                    </p>
                    {!compact && <MenuFeedback date={m.date} />}
                    {m.periods.map((p) => (
                      <Period
                        key={p.mealPeriod + m.date}
                        period={p.mealPeriod}
                        items={p.items}
                        date={m.date}
                        zone={m.timezone}
                        done={done}
                        compact={compact}
                      />
                    ))}
                  </>
                )}
              </Read>
            </>
          )
        }
      </Read>
    </Panel>
  );
}
type Item = ReturnType<typeof c.publishedMenuItemSchema.parse>;
function Period({
  period,
  items,
  date,
  zone,
  compact,
  done,
}: {
  period: 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK';
  items: Item[];
  date: string;
  zone: string;
  compact: boolean;
  done: () => void;
}) {
  const [selection, select] = useState<string[]>([]);
  const today = localDay(zone),
    days = (Date.parse(today) - Date.parse(date)) / 86400000;
  const eligible = !compact && days >= 0 && days <= 7;
  return (
    <div className="period">
      <h3>{title(period)}</h3>
      {!items.length ? (
        <small>No items published for this meal period.</small>
      ) : (
        <>
          {items.map((v) => (
            <div className="food" key={v.id}>
              <label>
                {eligible && (
                  <input
                    type="checkbox"
                    checked={selection.includes(v.id)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selection, v.id]
                          : selection.filter((i) => i !== v.id),
                      )
                    }
                  />
                )}
                <strong>{v.name}</strong>
              </label>
              <span>
                {v.caloriesKcal === null
                  ? 'Nutrition unavailable'
                  : (v.estimated ? 'Est. ' : '') +
                    calories(v.caloriesKcal) +
                    ' kcal'}
              </span>
              <small>
                {v.portionDescription} · {v.source}
              </small>
            </div>
          ))}
          {!compact && !eligible && (
            <p>
              Logging is available for today and the previous seven mess dates.
            </p>
          )}
          {eligible && selection.length > 0 && (
            <Form
              label={'Confirm meal · ' + selection.length + ' selected'}
              submit={async (f, key) => {
                const instant = new Date(value(f, 'time'));
                const body = {
                  date,
                  occurredAt: instant.toISOString(),
                  mealPeriod: period,
                  menuItemIds: selection,
                };
                await mutate('/meals', 'POST', body, c.mealResponseSchema, {
                  'Idempotency-Key': key(body),
                });
                done();
              }}
            >
              <label>
                Meal time (device timezone)
                <input
                  type="datetime-local"
                  name="time"
                  required
                  defaultValue={
                    date === today ? localInput(new Date()) : date + 'T12:00'
                  }
                />
              </label>
              <small>
                Only published items from your selected mess can be recorded.
              </small>
            </Form>
          )}
        </>
      )}
    </div>
  );
}
