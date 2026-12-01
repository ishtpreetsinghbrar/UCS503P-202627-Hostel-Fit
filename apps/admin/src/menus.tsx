import { useState, useRef } from 'react';
import * as c from '@hostelfit/contracts';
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
} from './common';
import { Picker, catalogPage, messPage, nutritionPage } from './catalogue';
import { save } from './api';
export const menusPage = c.menuPageResponse(c.adminMenuResponseSchema);
const daysPage = c.menuPageResponse(c.adminDayResponseSchema),
  itemsPage = c.menuPageResponse(c.adminItemResponseSchema);
type Menu = ReturnType<typeof c.adminMenuResponseSchema.parse>;
type Item = ReturnType<typeof c.adminItemResponseSchema.parse>;
export function Menus() {
  const [rev, setRev] = useState(0),
    [id, setId] = useState('');
  const changed = () => setRev((r) => r + 1);
  const p = usePage(),
    res = useData(pagePath('menu-versions', p.cursor), menusPage, rev);
  return (
    <>
      <div className="columns">
        <section>
          <h2>Menu versions</h2>
          <p>
            Choose a version to review its dates and scheduled meals. Only
            drafts can be edited. Students see published versions.
          </p>
          {res?.data ? (
            <>
              <ul className="records">
                {res.data.items.map((r) => (
                  <li key={r.id}>
                    <button className="row" onClick={() => setId(r.id)}>
                      <span>
                        <strong>{r.title}</strong>
                        <small>
                          Version {r.version} · {r.startsOn} — {r.endsOn}
                        </small>
                      </span>
                      <Badge>{r.status}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
              {!res.data.items.length && <p>No menu versions yet.</p>}
              {p.controls(res.data.nextCursor)}
            </>
          ) : (
            <State error={res?.error} />
          )}
        </section>
        <section>
          <h2>Create a draft</h2>
          <Action
            label="Create draft"
            submit={async (f) => {
              const row = await save(
                'menu-versions',
                validate(c.menuVersionCreateSchema, {
                  messId: val(f, 'messId'),
                  title: val(f, 'title'),
                  startsOn: val(f, 'startsOn'),
                  endsOn: val(f, 'endsOn'),
                }),
                c.adminMenuResponseSchema,
              );
              setId(row.id);
              changed();
            }}
          >
            <Picker
              path="messes"
              schema={messPage}
              name="messId"
              label="Mess"
              display={(m) => m.name + ' · ' + m.timezone}
              eligible={(m) => m.active}
            />
            <Metadata />
          </Action>
        </section>
      </div>
      {id && <Editor key={id} id={id} rev={rev} changed={changed} />}
    </>
  );
}
function Metadata({ menu }: { menu?: Menu }) {
  return (
    <>
      <Field
        label="Menu title"
        name="title"
        required
        maxLength={160}
        defaultValue={menu?.title}
      />
      <div className="fields">
        <Field
          label="Starts on"
          name="startsOn"
          type="date"
          required
          defaultValue={menu?.startsOn}
        />
        <Field
          label="Ends on"
          name="endsOn"
          type="date"
          required
          defaultValue={menu?.endsOn}
        />
      </div>
    </>
  );
}
function Editor({
  id,
  rev,
  changed,
}: {
  id: string;
  rev: number;
  changed: () => void;
}) {
  const path = 'menu-versions/' + id,
    res = useData(path, c.adminMenuResponseSchema, rev),
    menu = res?.data;
  const [day, setDay] = useState(''),
    p = usePage(),
    days = useData(pagePath(path + '/days', p.cursor), daysPage, rev);
  const retry = useRef<{
    token: string;
    operation: string;
    key: string;
  } | null>(null);
  return (
    <section>
      <div className="sectionhead">
        <h2>Schedule preview</h2>
        <button className="quiet" onClick={changed}>
          Refresh menu
        </button>
      </div>
      {menu ? (
        <>
          <Badge>{menu.status}</Badge>
          <h3>{menu.title}</h3>
          <p>
            {menu.startsOn} — {menu.endsOn} · Version {menu.version}
          </p>
          {menu.status === 'DRAFT' && (
            <details>
              <summary>Edit draft metadata</summary>
              <Action
                label="Save draft"
                submit={async (f) => {
                  await save(
                    path,
                    validate(c.menuVersionUpdateSchema, {
                      title: val(f, 'title'),
                      startsOn: val(f, 'startsOn'),
                      endsOn: val(f, 'endsOn'),
                    }),
                    c.adminMenuResponseSchema,
                    menu.editToken,
                    'PATCH',
                  );
                  changed();
                }}
              >
                <Metadata menu={menu} />
              </Action>
            </details>
          )}
          <h3>Scheduled days</h3>
          {days?.data ? (
            <>
              <div className="chips">
                {[...days.data.items]
                  .sort((a, b) => a.date.localeCompare(b.date))
                  .map((d) => (
                    <button
                      className={d.id === day ? '' : 'quiet'}
                      key={d.id}
                      onClick={() => setDay(d.id)}
                    >
                      {d.date}
                    </button>
                  ))}
              </div>
              {!days.data.items.length && <p>No days scheduled.</p>}
              {days.data.nextCursor || p.cursor
                ? p.controls(days.data.nextCursor)
                : null}
            </>
          ) : (
            <State error={days?.error} />
          )}
          {menu.status === 'DRAFT' && (
            <Action
              label="Add scheduled day"
              submit={async (f) => {
                const row = await save(
                  path + '/days',
                  validate(c.menuDayCreateSchema, { date: val(f, 'date') }),
                  c.menuChildMutationResponseSchema,
                  menu.editToken,
                );
                setDay(row.id);
                changed();
              }}
            >
              <Field
                label="Schedule date"
                name="date"
                type="date"
                min={menu.startsOn}
                max={menu.endsOn}
                required
              />
            </Action>
          )}
          {day && (
            <Day key={day} id={day} menu={menu} rev={rev} changed={changed} />
          )}
          {menu.status !== 'ARCHIVED' && (
            <div className="transition">
              <h3>
                {menu.status === 'DRAFT'
                  ? 'Publish draft'
                  : 'Archive publication'}
              </h3>
              <p>
                {menu.status === 'DRAFT'
                  ? 'Publication makes this schedule visible to students and locks its content.'
                  : 'Archiving hides this version from students and preserves its history.'}{' '}
                Replacing a publication requires a separate archive and publish.
                Students may see a gap between them.
              </p>
              <Action
                label={
                  menu.status === 'DRAFT' ? 'Publish menu' : 'Archive menu'
                }
                submit={async () => {
                  const operation =
                    menu.status === 'DRAFT' ? 'publish' : 'archive';
                  if (
                    retry.current?.token !== menu.editToken ||
                    retry.current.operation !== operation
                  )
                    retry.current = {
                      operation,
                      token: menu.editToken,
                      key: crypto.randomUUID(),
                    };
                  await save(
                    path + '/' + operation,
                    {},
                    c.menuTransitionResponseSchema,
                    menu.editToken,
                    'POST',
                    retry.current.key,
                  );
                  retry.current = null;
                  changed();
                }}
              >
                <label className="check">
                  <input type="checkbox" required />I have reviewed this version
                  and its visibility.
                </label>
              </Action>
            </div>
          )}
        </>
      ) : (
        <State error={res?.error} />
      )}
    </section>
  );
}
function Day({
  id,
  menu,
  rev,
  changed,
}: {
  id: string;
  menu: Menu;
  rev: number;
  changed: () => void;
}) {
  const path = 'menu-days/' + id + '/items',
    p = usePage(),
    res = useData(pagePath(path, p.cursor), itemsPage, rev),
    [editing, setEdit] = useState<Item>();
  return (
    <div>
      <h3>Scheduled items</h3>
      {res?.data ? (
        <>
          {['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'].map((period) => (
            <article key={period}>
              <strong>{period.toLowerCase()}</strong>
              {res
                .data!.items.filter((i) => i.mealPeriod === period)
                .sort((a, b) => a.position - b.position)
                .map((i) => (
                  <div className="item" key={i.id}>
                    <strong>{i.nutrition.name}</strong> · Position {i.position}{' '}
                    · Revision {i.nutrition.revision}
                    <small>
                      {i.nutrition.portionDescription} ·{' '}
                      {i.nutrition.caloriesKcal === null
                        ? 'Nutrition unavailable'
                        : i.nutrition.caloriesKcal + ' kcal'}{' '}
                      · {i.nutrition.source}
                    </small>
                    {menu.status === 'DRAFT' && (
                      <button className="quiet" onClick={() => setEdit(i)}>
                        Edit item at {i.position}
                      </button>
                    )}
                  </div>
                ))}
              {!res.data!.items.some((i) => i.mealPeriod === period) && (
                <small>No items on this page</small>
              )}
            </article>
          ))}
          {p.controls(res.data.nextCursor)}
        </>
      ) : (
        <State error={res?.error} />
      )}
      {menu.status === 'DRAFT' && (
        <ItemForm
          key={editing?.id ?? 'new'}
          item={editing}
          cancel={() => setEdit(undefined)}
          submit={async (body) => {
            await save(
              editing ? 'menu-items/' + editing.id : path,
              body,
              c.menuChildMutationResponseSchema,
              menu.editToken,
              editing ? 'PATCH' : 'POST',
            );
            setEdit(undefined);
            changed();
          }}
        />
      )}
    </div>
  );
}
function ItemForm({
  item,
  cancel,
  submit,
}: {
  item?: Item | undefined;
  cancel: () => void;
  submit: (body: c.MenuItemCreate) => Promise<void>;
}) {
  const [food, setFood] = useState('');
  return (
    <>
      <h3>{item ? 'Edit scheduled item' : 'Add a meal item'}</h3>
      <Action
        label={item ? 'Save scheduled item' : 'Add item'}
        submit={async (f) =>
          submit(
            validate(c.menuItemCreateSchema, {
              mealPeriod: val(f, 'mealPeriod'),
              position: Number(val(f, 'position')),
              nutritionRevisionId:
                val(f, 'revision') || item?.nutritionRevisionId,
            }),
          )
        }
      >
        <label>
          Meal period
          <select
            aria-label="Meal period"
            name="mealPeriod"
            defaultValue={item?.mealPeriod}
          >
            {['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <Field
          label="Position"
          name="position"
          type="number"
          min="0"
          max="9999"
          defaultValue={item?.position ?? 0}
          required
        />
        {item && !food && <p>Current revision {item.nutritionRevisionId}</p>}
        <Picker
          path="foods"
          schema={catalogPage}
          label="Catalogue food"
          name="food"
          display={(r) => r.name}
          eligible={(r) => r.active}
          onPick={setFood}
          optional={!!item}
        />
        {food && (
          <Picker
            key={food}
            path={'foods/' + food + '/nutrition-revisions'}
            schema={nutritionPage}
            label="Nutrition revision"
            name="revision"
            display={(r) =>
              r.name +
              ' · r' +
              r.revision +
              ' · ' +
              (r.caloriesKcal === null
                ? 'Unknown nutrition'
                : r.caloriesKcal + ' kcal')
            }
          />
        )}
      </Action>
      {item && (
        <button className="quiet" onClick={cancel}>
          Cancel item edit
        </button>
      )}
    </>
  );
}
