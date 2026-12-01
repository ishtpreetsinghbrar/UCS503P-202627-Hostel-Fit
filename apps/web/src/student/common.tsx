'use client';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode, FormEvent } from 'react';
import { read, message } from './api';
import type { Schema } from './api';
export function Brand() {
  return (
    <a className="brand" href="/" aria-label="HostelFit home">
      <span className="mark" aria-hidden="true">
        ↗
      </span>
      <span>HostelFit</span>
    </a>
  );
}
export function Loading() {
  return (
    <p className="loading" role="status">
      Loading…
    </p>
  );
}
export function Read<T>({
  path,
  schema,
  children,
}: {
  path: string;
  schema: Schema<T>;
  children: (v: T) => ReactNode;
}) {
  const [attempt, retry] = useState(0);
  const [result, set] = useState<
    | { path: string; attempt: number; value: T }
    | { path: string; attempt: number; error: string }
  >();
  useEffect(() => {
    let active = true;
    read(path, schema).then(
      (value) => {
        if (active) set({ path, attempt, value });
      },
      (e) => {
        if (active) set({ path, attempt, error: message(e) });
      },
    );
    return () => {
      active = false;
    };
  }, [path, schema, attempt]);
  if (result?.path !== path || result.attempt !== attempt) return <Loading />;
  if ('error' in result)
    return (
      <div className="feedback" role="alert">
        {result.error}{' '}
        <button type="button" onClick={() => retry((n) => n + 1)}>
          Retry
        </button>
      </div>
    );
  return <>{children(result.value)}</>;
}
export function Panel({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <section className="card">
      <h2>{name}</h2>
      {children}
    </section>
  );
}
export function Form({
  children,
  submit,
  label,
  success = 'Saved.',
  danger = false,
}: {
  children?: ReactNode;
  submit: (data: FormData, key: (payload: unknown) => string) => Promise<void>;
  label: string;
  success?: string;
  danger?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [note, setNote] = useState(''),
    [failed, setFailed] = useState(false);
  const lock = useRef(false),
    receipt = useRef<{ payload: string; key: string } | null>(null);
  async function run(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNote('');
    setFailed(false);
    const data = new FormData(e.currentTarget);
    try {
      await submit(data, (p) => {
        const payload = JSON.stringify(p);
        if (receipt.current?.payload !== payload)
          receipt.current = { payload, key: crypto.randomUUID() };
        return receipt.current.key;
      });
      receipt.current = null;
      setNote(success);
    } catch (error) {
      setFailed(true);
      setNote(message(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form onSubmit={run}>
      <fieldset disabled={busy}>
        {children}
        <button className={danger ? 'danger' : 'primary'}>
          {busy ? 'Working…' : label}
        </button>
      </fieldset>
      <span role={failed ? 'alert' : 'status'} className="form-note">
        {note}
      </span>
    </form>
  );
}
export function Calendar({
  day,
  set,
}: {
  day: string;
  set: (s: string) => void;
}) {
  return (
    <label className="calendar">
      Calendar date
      <input
        type="date"
        value={day}
        onChange={(e) => {
          if (e.target.value) set(e.target.value);
        }}
      />
    </label>
  );
}
export function ConfirmDelete({ remove }: { remove: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="danger"
        type="button"
        onClick={() => dialog.current?.showModal()}
      >
        Delete record
      </button>
      <dialog ref={dialog} aria-label="Confirm deletion">
        <h2>Delete this record?</h2>
        <p>Your history and progress will reflect this change.</p>
        <button autoFocus onClick={() => dialog.current?.close()}>
          Keep record
        </button>
        <Form label="Confirm deletion" danger submit={remove} />
      </dialog>
    </>
  );
}
export function More({
  cursor,
  next,
  reset,
}: {
  cursor: string | null;
  next: (c: string) => void;
  reset?: () => void;
}) {
  return (
    <div className="actions">
      {reset && <button onClick={reset}>First page</button>}
      {cursor && <button onClick={() => next(cursor)}>Next page →</button>}
    </div>
  );
}
export const value = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
export function valid<T>(
  result: { success: true; data: T } | { success: false },
  hint: string,
) {
  if (!result.success) throw Error(hint);
  return result.data;
}
