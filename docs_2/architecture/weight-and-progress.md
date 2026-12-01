# Phase 9 · weight history and progress

A student can record, correct and delete individual measurements. Profile weight remains an independent input to estimators. Progress reads the authoritative measurement rows, immutable meal and workout snapshots, and target activations in one student-scoped transaction. The student row lock coordinates with existing profile, goal and log writers. No new table, background job or inference dependency is required.

## Recording and correction

Weight uses canonical decimal kilograms, 0.001 through 9999.999, consistent with NUMERIC(7,3). These are storage bounds. Measurement time is a non-future UTC instant with millisecond precision. A profile with a valid timezone is required for creation. The service captures its timezone and derives the calendar day once. Timestamp corrections use the entry's stored timezone, including its historical daylight-saving rules. Recording a measurement never recalculates a target or workout. Corrections and deletions change subsequent history and progress reads.

One owner can record only one measurement per instant. Creation commits the row and an actor-scoped receipt together. The receipt fingerprints the normalized kilograms and instant. A matching retry within 24 hours returns the current representation of the same row. Conflicting payloads, expired retained receipts and deleted results yield conflict. Mutations serialize per owner. PATCH and DELETE require the quoted updatedAt version from the last read. A successful edit advances it by at least one millisecond, even within the same clock tick. Foreign and missing rows share one 404. Measurement deletion is a hard delete.

## Calendar and chart semantics

A weekly report covers Monday through Sunday containing the supplied date. A monthly report covers its entire calendar month. Meal, workout and weight chart points group by stored localDate. Every day appears, including days with no observations. Daily targets use Phase 8 activation semantics, including unavailable historical targets. Goals have UTC effective instants and no recorded goal timezone. The separate goals array returns complete intervals overlapping the report's UTC midnight bounds, ordered by effectiveAt. Start is inclusive and end exclusive. The report does not infer a local activation date, desired body weight or expected rate of change. More than 256 intersecting goal intervals produces an explicit range-limit error.

Each day includes a measurement count and its first and last observed points, with IDs, exact times, original timezones and kilograms. A PostgreSQL window query calculates daily extrema across **all** measurements, including middle points. It returns at most two rows per date to the API. Period first/latest order by actual measurement instant across the window, even across timezone changes. Use the paginated history endpoint for intermediate points. Each page is a live read. Corrections between page requests may move records, so refresh the range after a mutation.

With two or more observations, signed change is latest minus first. Absolute change is its magnitude. Percentage change divides signed change by the first measurement and rounds to two decimal places, half away from zero. Empty history has null endpoints and extrema. A single measurement supplies observed extrema but no change estimate. These describe recorded variation only. There is no interpolation, forecast or attribution to body composition.

## Intake and activity

Each day reuses the daily summary service. Period totals sum known snapshot values in integer hundredths. COMPLETE describes coverage of logged items or workouts only. PARTIAL means a mixture of known and missing values. UNAVAILABLE means there is no known value. Counts and daysWithLogs distinguish empty days, missing estimates and genuine recorded zeroes. Coverage of unlogged consumption or activity is unknowable. The comparison for each day is estimated target minus known logged intake with the existing availability/status rules. Partial comparisons retain their PARTIAL label. A target of 2400 and intake of 2000 yield 400 remaining with a separately displayed workout of 500. This comparison has no clinical interpretation.

See the [API contract](../api/API.md) and [validation report](../testing/VALIDATION-PHASE-9.md).
