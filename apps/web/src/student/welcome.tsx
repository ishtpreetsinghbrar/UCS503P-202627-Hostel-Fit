'use client';
import { useState } from 'react';
import * as c from '@hostelfit/contracts';
import { Brand, Form, valid, value } from './common';
import { mutate } from './api';
export function Welcome() {
  const [register, set] = useState(false);
  const [created, setCreated] = useState(false);
  return (
    <div className="welcome">
      <header>
        <Brand />
        <a className="quiet-link" href="/student/overview">
          Student workspace ↗
        </a>
      </header>
      <main id="main-content" tabIndex={-1} className="gate">
        <section className="poster">
          <div className="track" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <i key={i} style={{ inset: i * 11 }} />
            ))}
          </div>
          <div className="poster-copy">
            <p className="kicker">Student portal</p>
            <h1>Mess Calorie &amp; Workout Tracker</h1>
            <p>
              Plan around your mess menu. Keep your meals, training and progress
              together.
            </p>
          </div>
        </section>
        <section className="authbox">
          <h2>{register ? 'Create an account' : 'Welcome back.'}</h2>
          <p>
            {register
              ? 'Register for your private student workspace.'
              : created
                ? 'Account created. Sign in to continue.'
                : 'Sign in to your student workspace.'}
          </p>
          <Form
            key={String(register)}
            label={register ? 'Create student account' : 'Sign in'}
            submit={async (f) => {
              const body = valid(
                c.loginRequestSchema.safeParse({
                  email: value(f, 'email'),
                  password: f.get('password'),
                }),
                'Enter a valid email and a password of 15–128 characters.',
              );
              if (register) {
                await mutate(
                  '/auth/register',
                  'POST',
                  body,
                  c.sessionResponseSchema,
                );
                setCreated(true);
                set(false);
                return;
              }
              const { user } = await mutate(
                '/auth/login',
                'POST',
                body,
                c.sessionResponseSchema,
              );
              if (user.role !== 'STUDENT') {
                await mutate('/auth/logout', 'POST', {}, c.authSuccessSchema);
                throw Error('Use the administrator website for this account.');
              }
              location.assign('/student/overview');
            }}
          >
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                minLength={15}
                required
              />
            </label>
            {register && (
              <small>Use 15–128 characters. Sign in after registration.</small>
            )}
          </Form>
          <button className="textbtn" onClick={() => set(!register)}>
            {register
              ? 'Already registered? Sign in'
              : 'New to HostelFit? Create an account'}
          </button>
        </section>
      </main>
    </div>
  );
}
