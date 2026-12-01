# Calorie target estimator v1

Status: implemented in Phase 4. These are general fitness estimates, not medical
advice, prescribed intake, or predictions of weight loss or muscle gain.

## Equation and references

Mifflin et al., _A new predictive equation for resting energy expenditure in healthy
individuals_, American Journal of Clinical Nutrition 51(2), 241–247 (1990),
[original publication abstract](https://pubmed.ncbi.nlm.nih.gov/2305711/),
DOI 10.1093/ajcn/51.2.241, supplies the simplified equation:

```text
REE kcal/day = 10 × weightKg + 6.25 × heightCm − 5 × ageYears + coefficient
MALE_COEFFICIENT: +5
FEMALE_COEFFICIENT: −161
```

The study comprised 498 healthy adults aged 19–78. The estimate is resting energy
expenditure (REE), not a measurement of basal metabolism. No claim of validation
specifically in Indian university students is made. The two coefficients are
explicit equation choices, not a gender-identity classification. No invented
third coefficient or inferred coefficient is supplied; leaving it unset makes the
profile incomplete for calculation.

## Age and privacy

Only birth year is collected. `ageYears = current UTC year − birthYear − 1`
is the completed age guaranteed before the birthday in that year. Actual completed
age may be one year higher. The API supports a calendar-year difference of 20–78,
so both possible ages fall inside 19–78; in 2026 that means birth years 1948–2006.
This deliberately narrower estimator range is separate from the product's 18+
assumption. An 18-year-old is not assigned an adult equation extrapolation.
The pure engine accepts explicit integer ages 19–78; the profile adapter uses
19–77 because it does not know birthdays. Age advances at UTC New Year; an old
estimate remains historical until a protected recalculation or relevant mutation.

No birthday, diagnosis, medication, medical history, ethnicity or body-fat measure
is collected. Display name is optional and has no effect on calculation.

## Activity assumptions

[FAO/WHO/UNU Human Energy Requirements, chapter 5, table 5.3](https://www.fao.org/4/y5686e/y5686e07.htm)
defines habitual lifestyle PAL ranges. HostelFit chooses fixed representatives:

| Stored enum     | Approximate lifestyle                       | Multiplier | Reference range |
| --------------- | ------------------------------------------- | ---------- | --------------- |
| SEDENTARY_LIGHT | Predominantly sitting/light daily activity  | 1.55       | 1.40–1.69       |
| MODERATE        | Habitual moderately active lifestyle        | 1.75       | 1.70–1.99       |
| VIGOROUS        | Habitual strenuous work or leisure activity | 2.20       | 2.00–2.40       |

These are product representatives, not three individually validated Mifflin
multipliers. The report concerns BMR and population energy requirements; combining
its PAL categories with estimated individual REE is an explicit approximation.
Lifestyle covers work and discretionary activity, not a workout count alone.
No default activity level or arbitrary numeric multiplier is accepted.

## Goal assumptions and deterministic arithmetic

1. Compute REE with exact scaled integers (BigInt); cm allow two decimal places,
   kg allow three. Reject excess precision rather than silently rounding input.
2. Multiply by the selected factor and round maintenance to nearest whole kcal,
   half upward. No intermediate floating-point calorie arithmetic is used.
3. GENERAL_FITNESS adjustment is zero.
4. WEIGHT_LOSS adjustment is minus 10% of rounded maintenance, rounded half upward,
   capped at 250 kcal/day.
5. MUSCLE_GAIN adjustment is plus 5%, rounded half upward, capped at 150 kcal/day.
6. Final whole-kcal target equals rounded maintenance plus signed adjustment.

The 10%/5% and 250/150 caps are deliberately small **product assumptions**, not
coefficients from the Mifflin paper, a clinical protocol, or a guaranteed suitable
deficit/surplus. No exercise calories are added a second time.

Manual reference: age 25, 80 kg, 180 cm, MALE_COEFFICIENT gives REE 1805;
SEDENTARY_LIGHT gives maintenance 2797.75 → 2798. General fitness is 2798,
weight loss is 2548, muscle gain is 2938 kcal/day.

## Rejection rules and limitations

All inputs must be finite, positive measurements in canonical units. Decimal
capacity limits are 9999.99 cm and 9999.999 kg, engineering storage limits rather
than a medically plausible range. Unsupported ages, unknown enums, excess
precision, nonpositive REE and output outside storage capacity are rejected.
The application cannot establish clinical suitability from these few fields.

The [NIDDK Body Weight Planner](https://www.niddk.nih.gov/bwp.) rejects calorie
goals below 1000 kcal/day. HostelFit adopts that lower rejection boundary, never
clamps a lower result to 1000, and applies it to every goal. This is a minimum
product guard, **not proof that 1000 or any higher value is adequate for a person**.
Small/otherwise unsupported inputs return UNSUPPORTED_ESTIMATE. No diagnosis or
health classification is inferred from rejected input.

The estimator is not designed for pregnancy, breastfeeding, clinical nutrition,
or competitive endurance training. No screening data for these conditions is
collected. Future UI must display these limitations and the approximate nature
of the result before presenting targets. Calorie-only estimates cannot establish
nutritional adequacy. Self-reported measurements, lifestyle categories, birth-year
age, body composition and individual metabolism introduce uncertainty; v1 does
not fabricate a numeric confidence interval or claim universal accuracy.

## Versioning and reproducibility

Engine name: `Mifflin-St Jeor`; estimator version: `1.0.0`;
assumptions version: `hostelfit-adult-v1`.
Changing coefficients, rounding, age policy, activity mapping, adjustments or
rejection policy requires a new estimator/assumptions version. Retain documentation
and the assumption-text registry for past versions; never relabel old rows with
new assumptions. The database stores each required numeric/enum input, the goal
relation, maintenance, adjustment, target, versions, UTC instant and local day.
Legacy schema-only records keep missing snapshot fields NULL, not invented.

See [profile workflows](profile-and-goals.md) for reuse and transaction semantics.
