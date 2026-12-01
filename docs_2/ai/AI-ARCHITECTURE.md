# HostelFit Intelligence — architecture proposal

**Design only.** MealRank answers “Which of these published options might I prefer?” The intent classifier selects a supported read operation. Fastify owns authorization, catalogue eligibility, measurements and all calorie arithmetic. The student and admin Next.js applications currently provide web shells. The admin role manages menus and has no training-export or private-profile privilege. See the [implemented API](../api/API.md), [authentication guards](../../apps/api/src/modules/auth/guards.ts) and [menu service](../../apps/api/src/modules/menu/service.ts).

## Proposed request flow

1. Student web requests suggestions for its current mess, day and meal period. Fastify authenticates a live ACTIVE STUDENT, resolves mess selection from the session owner, and asks the menu service for the published day in the mess timezone. Missing selection prompts selection. Missing menu returns its usual empty/error state.
2. Fastify intersects eligible offerings with verified constraints and the student's authorized preference history. Publication establishes scheduled availability only. If operational availability cannot be confirmed, label it “on the published menu”; a future sold-out feed must remove affected candidates. No model may add candidates.
3. A bounded, local CPU scorer receives numeric feature rows and ephemeral row indices. It has no database credentials, session cookie, user ID, network egress or administrator role. For these linear models a fixed evaluator inside Fastify is sufficient. Offline training can use Python independently of the TypeScript build.
4. Validate one finite score per input, reject extra/missing indices, stable-sort ties by published position then menu item ID. Recheck the eligible menu revision and consent before delivery. If either changes, discard the result. Return private no-store DTOs. Fetch names, portions, nutrition values and provenance from trusted revisions. Fallback is ordinary menu order.

## Artifacts and repository boundaries

Prefer bounded data-only JSON for v1: feature names/order, vocabulary, scaling, coefficients, intercepts, class labels and calibration parameters. Reject unknown schemas, duplicate keys, non-finite values, invalid dimensions, excessive file sizes and incompatible app/model versions before activation. Verify digest against a separately signed approved manifest using a pinned verification key. A hash beside an untrusted file cannot establish authorship. Golden-vector tests compare Python and TypeScript logits/ranks. Stage locally, validate, switch atomically and retain only an authorized rollback version. An unavailable or revoked artifact disables the scorer.

ONNX could suit a later neural model but would require operator allowlists, runtime isolation and limits. Pickle/joblib can execute code during loading and are excluded. See [model persistence guidance](https://scikit-learn.org/stable/model_persistence.html).

Proposed future `ml/` tree: README for reproducibility, configs for frozen experiments, datasets for schema/manifests describing approved sources, features for transforms, models for definitions, training and evaluation for separate entry points, tests for parity/leakage/privacy, artifacts for local staging. Commit only reviewed code, non-sensitive metadata and explicitly synthetic fixtures. Before first export configure ignored paths, an external encrypted dataset/artifact store and a CI check rejecting private samples, vocabularies, binaries and keys. No directories, runtime or packages are required for this design.

Start with [MealRank](MEALRANK-MODEL-DESIGN.md), then [intent classification](INTENT-MODEL-DESIGN.md). The [readiness decision](PHASE-8.5A-READINESS.md) indexes the supporting plans.
