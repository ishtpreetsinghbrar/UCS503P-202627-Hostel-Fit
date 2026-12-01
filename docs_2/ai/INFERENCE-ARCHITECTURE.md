# MealRank v0.1 local inference

The API workspace contains an offline scorer and a separate fixture runner. The Fastify app does not register either as a route. Opening the generated HTML requires no server. The approved weight file is the original HostelFit zero-initialized training output from the [synthetic experiment](PHASE-8.5B-VALIDATION.md).

The loader reads at most 65,537 bytes from a fixed local path, caps acceptance at 65,536 bytes and verifies SHA-256 before JSON parsing. It checks format 1, model 0.1, pair-v1, synthetic provenance, feature order, vocabulary, training configuration, dataset digest and 48 finite weights in [-16, 16]. See [artifact trust](INFERENCE-SECURITY.md).

The fixture adapter validates availability, candidate uniqueness, meal period and simulated history. The scorer accepts 48 finite features in [-8, 8]. The dot product ranks at most ten distinct candidates, descending. Exact ties retain supplied order. Pairwise comparison uses a sign-stable sigmoid of the score difference. The UI shows at most three contributions with the largest absolute weight times feature value above 1e-10, preserving their sign. They explain the arithmetic of this model and establish neither causal preference nor probability calibration.

The fixture runner retains original order for any unknown item, any candidate lacking history, empty or single-item menus, loading errors and inference failures. Invalid inputs fail validation before fallback. No permanent state is written by the scorer. See [compatibility](FEATURE-COMPATIBILITY.md), [demo instructions](UI-DEMO-SPECIFICATION.md) and [verification](PHASE-8.5C-VALIDATION.md).
