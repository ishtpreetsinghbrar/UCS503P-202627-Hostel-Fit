import { useEffect, useState, useRef, type ReactNode } from 'react';
import { get, message } from './api';
export type Parser<T> = { parse(value: unknown): T };
export function useData<T>(path: string, schema: Parser<T>, revision = 0) {
  const [result, set] = useState<{
    path: string;
    revision: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    let live = true;
    get(path, schema).then(
      (data) => {
        if (live) set({ path, revision, data });
      },
      (e) => {
        if (live) set({ path, revision, error: message(e) });
      },
    );
    return () => {
      live = false;
    };
  }, [path, schema, revision]);
  return result?.path === path && result.revision === revision
    ? result
    : undefined;
}
export function State({ error }: { error?: string | undefined }) {
  return <p role={error ? 'alert' : 'status'}>{error ?? 'Loading records…'}</p>;
}
export function Field({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}
export const val = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
export function Action({
  children,
  label,
  submit,
  secondary,
  reset = false,
}: {
  children?: ReactNode;
  label: string;
  secondary?: boolean;
  reset?: boolean;
  submit: (form: FormData) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false),
    [info, setInfo] = useState(''),
    [error, setError] = useState('');
  const locked = useRef(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (locked.current) return;
        locked.current = true;
        const form = e.currentTarget;
        setBusy(true);
        setInfo('');
        setError('');
        try {
          await submit(new FormData(form));
          if (reset) form.reset();
          setInfo('Change saved.');
        } catch (ex) {
          setError(message(ex));
        } finally {
          locked.current = false;
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy}>
        {children}
        <button className={secondary ? 'quiet' : ''}>
          {busy ? 'Saving…' : label}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {info && <small role="status">{info}</small>}
    </form>
  );
}
export function validate<T>(
  schema: {
    safeParse(v: unknown):
      | { success: true; data: T }
      | {
          success: false;
          error: { issues: readonly { path: readonly PropertyKey[] }[] };
        };
  },
  v: unknown,
) {
  const r = schema.safeParse(v);
  if (!r.success)
    throw Error(
      'Check ' +
        (r.error.issues
          .map((x) => x.path.join(' '))
          .filter(Boolean)
          .join(', ') || 'the form values') +
        '.',
    );
  return r.data;
}
export function usePage() {
  const [stack, set] = useState<string[]>([]);
  return {
    cursor: stack.at(-1) ?? '',
    controls: (next: string | null) => (
      <div className="pager">
        <button
          type="button"
          className="quiet"
          disabled={!stack.length}
          onClick={() => set((s) => s.slice(0, -1))}
        >
          Previous page
        </button>
        <span>Page {stack.length + 1}</span>
        <button
          type="button"
          className="quiet"
          disabled={!next}
          onClick={() => next && set((s) => [...s, next])}
        >
          Next page
        </button>
      </div>
    ),
  };
}
export function pagePath(path: string, cursor: string, limit = 20) {
  return (
    path +
    (path.includes('?') ? '&' : '?') +
    'limit=' +
    limit +
    (cursor ? '&cursor=' + encodeURIComponent(cursor) : '')
  );
}
export function Badge({ children }: { children: ReactNode }) {
  return (
    <span className={'badge ' + String(children).toLowerCase()}>
      {children}
    </span>
  );
}
