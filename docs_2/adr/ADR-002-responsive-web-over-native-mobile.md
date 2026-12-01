# ADR-002: Responsive web over native mobile

Date: 2026-09-08. Status: Accepted.

## Context

The original Phase 1 scaffold included Expo/React Native because the approved
proposal allowed a mobile implementation. That client-platform choice is now
superseded. The backend, separate administrator website, shared packages and
PostgreSQL foundation remain valid.

## Decision

HostelFit v1 uses a responsive Next.js student website in apps/web. The separate
Next.js administrator website in apps/admin and Fastify API in apps/api remain.
The apps/mobile application and its Expo/React Native configuration, dependencies,
scripts and generated artifacts are removed. This is final for the current project.

Both browser clients will use backend-authoritative cookie sessions. No long-lived
authentication credentials belong in browser JavaScript storage. Authentication
implementation remains a later phase.

## Reasons

- Simpler implementation for a three-person Software Engineering team.
- A common browser frontend stack and simpler Windows development.
- Simpler deployment, browser E2E testing and professor demonstrations.
- Works across desktops, laptops, tablets, Android browsers and iPhone browsers.
- Core use cases do not need native hardware capabilities.
- API/domain separation preserves the option of adding another client later.

## Trade-offs

No native push notifications, native device integrations or native offline
capabilities initially. A native application could be added as another API client
only after a future decision; it is not part of v1.

The six DFD modules and D1–D5 conceptual stores are unchanged. Portal separation
does not grant authorization: Fastify must reject unauthorized administrative
requests, and menu permissions must not imply student fitness-data access.

## Migration cleanup audit

The inspected apps/mobile directory contained only its Phase 1 shell (App.tsx,
index.ts, app.json, package.json and tsconfig.json), public .env, .expo cache/logs,
dist exports and local node_modules links. All were removed. Its direct expo
57.0.20 and react-native 0.86.3 dependencies disappeared; React 19.2.3 and the
shared packages remain in the Next.js clients. The retired @types/react 19.2.4
declaration was replaced with the same 19.2.2 types used by the admin website.
The obsolete xcode > uuid override was removed with that dependency chain.

After reinstall, pnpm why expo and pnpm why react-native both exited 0 with no
dependency chains. Recursive why checks for @expo/cli and metro were also empty.
Lockfile importer/package inspection and project-local dependency-folder checks
confirmed no active Expo, React Native or Metro stack. Process inspection during
pnpm dev found no project Expo/Metro server and no listener on the former 8081 port.
Global pnpm caches were not pruned or erased.
