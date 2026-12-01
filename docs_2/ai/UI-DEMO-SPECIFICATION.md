# Offline MealRank demonstration

From the repository root in a local PowerShell development session, run:

```powershell
$env:NODE_ENV = 'development'
$env:HOSTELFIT_MEALRANK_DEMO = '1'
New-Item -ItemType Directory -Force .cache | Out-Null
pnpm exec tsx apps/api/scripts/mealrank-demo.ts | Set-Content -Encoding utf8 .cache/mealrank-demo.html
```

Open the HTML file from disk. The flags govern generation. An already generated file is readable by anyone with filesystem access, so keep it in the ignored local cache and outside web roots. No Next.js route or HTTP service is needed.

Three responsive cards compare original order with ranked order for simulated feedback, first use and an unseen food. Only the first card shows model scores. Expand a food's contribution disclosure using Tab and Enter. The graphite layout uses mint headings, violet controls, visible focus indicators and no animation. Text identifies the synthetic dataset, model version, fallback reason and unavailable nutrition. The prototype makes no student or nutrition claims. Production design, feedback collection and user personalization require separate approval.

The Phase 10B showcase adds the original model architecture and held-out pairwise comparison with the published-order baseline. Counts and accuracy are taken from the checked-in synthetic evaluation report. Expand the first scenario to inspect the signed score contributions. The Cold-start and unseen-food scenarios retain menu order without confidence scores. The generated HTML stays offline. Phase 12 also provides an independently rendered admin view at `/workspace/ai-lab`. Its read-only Fastify endpoint uses the same fixed fixtures and verified inference and requires a live ADMIN session, a loopback development API and the explicit demo flag. See [administrator architecture](../architecture/administrator-website.md).
