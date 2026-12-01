# ADR-001: Modular monolith

Date: 2026-09-08. Status: Accepted.

## Context

Three student engineers need a maintainable, privacy-sensitive application with
shared authentication, transactional fitness records and menu management. There
is no measured scaling, independent deployment, or organizational requirement
that justifies distributed services.

## Decision

Use one Fastify API deployment with explicit modules and one PostgreSQL database.
Keep transport, application, domain and persistence responsibilities separate.
Use a pnpm TypeScript workspace for the API and clients. The client-platform choice
is governed by ADR-002: separate student and administrator Next.js websites.

## Consequences

Transactions, local debugging, deployment and integration tests remain tractable.
Interfaces and import guardrails preserve boundaries as the code grows. Deploying
the API as one unit couples release timing and makes process isolation unavailable;
monitor actual bottlenecks before reconsidering. No Redis, queues, Kafka, Kubernetes,
or microservices are introduced. Extract a service only after demonstrating a need
and recording data ownership, consistency and operational costs in a new ADR.
