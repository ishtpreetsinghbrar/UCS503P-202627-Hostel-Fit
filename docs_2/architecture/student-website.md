# Phase 10A · student website

## Navigation and ownership

The public entry at `/` offers registration and sign-in. Registration creates an account and prompts the student to sign in. The workspace link restores an existing cookie-backed session. Seven bookmarkable student pages share one navigation shell.

| Page under /student | Data and actions                                                                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| overview            | Daily target, known intake, remaining-to-target comparison and separate workout estimate; selected mess and published menu, recent records and weight overview                    |
| profile             | Profile inputs, timezone, current goal, target and recalculation, paginated active hostel and mess selection                                                                      |
| meals               | Date-specific published items and provenance, period-specific selection, confirmation and receipt-backed logging; daily intake, history, immutable details and confirmed deletion |
| workouts            | Active activity catalogue, completed workout start/duration, receipt-backed recording, daily expenditure, history and confirmed deletion                                          |
| weights             | Kilograms, measurement timestamp, receipt-backed creation, history, recorded trend, detail, correction with quoted If-Match and confirmed deletion                                |
| progress            | Calendar week or month, observed weight points, signed change, energy chart, historical goals and a daily data table                                                              |
| account             | Current-password change, sign out and sign out on all devices                                                                                                                     |

## Presentation and data flow

The Next.js App Router serves public markup and a loading state. Private data is fetched after hydration. The student source directory separates the transport, shared form/read helpers, welcome screen, workspace, profile, menu, records and overview/progress components. Read boundaries validate shared response schemas, display safe errors, offer retry and discard late results when a query changes. Forms disable submission while pending. The same in-memory idempotency key is reused for a retry with the same creation payload while the form remains mounted. After an ambiguous failure, review history before navigating away and resubmitting. A stale weight correction can be reloaded and reviewed before retrying.

The service owns energy calculations. The daily comparison displays the value and completeness supplied by Fastify. Gross workout expenditure has its own metric. Missing data is explicitly labeled. Observed weight points remain separate across missing days. Chart scales and locale formatting are presentation operations. The full daily table and expandable weight values provide text alternatives. Date filters use the profile timezone by default. Datetime inputs explicitly use the device timezone and transmit UTC instants. Meal eligibility and historical grouping remain authoritative on the server.

The dark theme uses graphite panels, mint primary controls, violet chart/focus accents and a CSS running-track motif. Desktop navigation becomes a disclosure below the tablet breakpoint. Forms have visible labels and feedback, the skip link targets the main landmark, confirmations use native modal dialogs, and wide data tables have a keyboard-focusable scroll container. Motion honors the reduced-motion preference. Native date/time controls follow the browser locale.

## Security and limitations

Only the validated NEXT_PUBLIC_API_URL origin is bundled. Requests use credentials, no-store, blocked redirects and no referrer. Session cookies remain HttpOnly. The CSRF token lives in the current document and mutations send JSON with the required headers. A 401 clears the protected view. Authentication changes notify other tabs on the student origin without sending identities or credentials. Fastify independently checks role, session, ownership, origin and CSRF. The frontend has no admin override, DB imports, third-party tracking, HTML injection or private browser storage. All catalogue strings render as React text. CSP and image-host restrictions are unchanged.

Student data never enters MealRank. No synthetic food IDs are mapped to real items. The site uses the existing active catalogue and published menus, which may be empty for a selected date. Recent history uses a seven-day window and cursor controls. Weight change describes recorded observations. No frontend prediction is generated. The existing full audit findings remain open under the [local-development decision](../security/PHASE-8-RISK-DECISION.md).

See [API contracts](../api/API.md) and [Phase 10A validation](../testing/VALIDATION-PHASE-10A.md).
