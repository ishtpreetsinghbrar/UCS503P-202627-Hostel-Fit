# Workout expenditure estimator v1

Phase 7 estimates **gross energy associated with logged workout intervals**. It
is not a metabolic measurement, wearable reading, exercise prescription or total
daily energy expenditure. Decimal display precision is not scientific accuracy.

## Method and references

The [Compendium definition](https://pacompendium.com/) expresses one standard MET
as approximately 1 kcal/kg/hour. HostelFit therefore uses the straightforward
standard-MET energy convention:

```text
estimated gross kcal = MET × weightKg × durationMinutes / 60
```

This is also the adult kcal conversion given in the Compendium authors' explanatory
[2024 article](https://pmc.ncbi.nlm.nih.gov/articles/PMC11336313/).
The [2024 Adult Compendium](https://pacompendium.com/adult-compendium/) supplies
activity-specific MET values for the 19–59 adult reference population.
The update is Herrmann et al., _2024 Adult Compendium of Physical Activities: A third
update of the energy costs of human activities_, Journal of Sport and Health Science,
[DOI 10.1016/j.jshs.2023.10.010](https://doi.org/10.1016/j.jshs.2023.10.010).

The alternative oxygen-based convention uses 3.5 mL/kg/min and a caloric equivalent
of oxygen; it is not numerically identical to treating 1 MET as 1 kcal/kg/hour.
HostelFit deliberately uses the latter throughout. No unexplained 1.05 multiplier,
resting-MET subtraction, sex coefficient or lifestyle multiplier is introduced.
Gross energy includes resting energy during the duration; it is not net energy
above rest. The algorithm does not claim individual physiological calibration.

## Manually curated reference catalogue

Only three development reference entries were manually checked against official
2024 pages. No bulk scraping, runtime external fetch, automatic import or fabricated
coefficient was used. Display labels paraphrase the controlled source activity.

| Local code                 | Source code |  MET | Meaning and reference                                                                                               |
| -------------------------- | ----------- | ---: | ------------------------------------------------------------------------------------------------------------------- |
| reference-walking-moderate | 17190       | 3.80 | Level firm-ground walking at 2.8–3.4 mph; [Walking](https://pacompendium.com/walking/)                              |
| reference-cycling-moderate | 01030       | 8.00 | Cycling at 12–13.9 mph; [Bicycling](https://pacompendium.com/bicycling/)                                            |
| reference-resistance       | 02054       | 3.50 | Varied-load resistance exercises, 8–15 repetitions; [Conditioning](https://pacompendium.com/conditioning-exercise/) |

These are source-backed reference coefficients installed by the development-only
seed, not synthetic nutrition and not a claim of clinical verification. Integration
tests separately use explicitly synthetic coefficients to test calculations and
changes. The original unspecific walking fixture remains inactive with unknown MET;
it is not silently reclassified. Repeated seed never overwrites catalogue edits.

Each ActivityDefinition holds active state, MET, source identity/URL and source code.
Intensity is conveyed by the precise activity variant. There is no free-form
intensity multiplier. Maintenance is a trusted database/deployment responsibility;
no public or ADMIN activity-mutation API is added. Updates must maintain correct
provenance for the new coefficient. Old workouts retain their own coefficient and
source snapshots even after definition edits or deactivation.

## Inputs and eligibility limitations

The estimator requires only activity MET, profile weight in kg and elapsed minutes.
Profile weight is trusted application state (still self-reported), never accepted
in workout requests. Missing weight yields PROFILE_INCOMPLETE with only weightKg.
Profile estimatorSex, activityLevel, height and goal are not part of this calculation.
No default weight is fabricated and no new sensitive health data is collected.

Standard adult METs are population reference estimates. They are not calibrated for
an individual's fitness, resting metabolism, technique, terrain, workload variation
or environment. No validated accuracy is claimed for this hostel population or for
people outside the reference age group, children, older adults, wheelchair users,
pregnancy or clinical populations. V1 does not collect extra screening data or gate
workout logging by age; this is a known limitation, not broader model validation.
It must not be presented as a medical or individualized training tool.

Duration accepts positive minutes to two decimal places, at most 1440. That limit
bounds one recorded session and resource use; it is not an exercise safety threshold.
MET accepts positive values to two decimal places at most 99.99, and weight matches
the existing positive NUMERIC(7,3) storage range, at most 9999.999 kg. These are
technical bounds, not biological plausibility claims or recommended values. The API
uses a small controlled reference catalogue rather than user-chosen coefficients.

## Version, precision and example

- Interface: ActivityExpenditureEstimator.
- Implementation: StandardMetExpenditureEstimator.
- Stored estimatorName: Standard MET gross.
- estimatorVersion: 1.0.0.
- assumptionsVersion: standard-met-gross-v1.

MET is scaled by 100, kg by 1000, and minutes by 100, all using bigint.
The product divided by 6,000,000 gives kcal hundredths. Keep this rational exact,
then round once to the nearest hundredth, half upward. No intermediate rounding
or binary floating-point calorie arithmetic is used. Database NUMERIC(10,2) and DTO
two-decimal strings preserve the result; daily sums add these already rounded
snapshots without recalculating or applying another rounding rule.

Reference example: MET 3.8 × 90 kg × 30/60 = 171.00 kcal. At 80 kg a new workout
is 152.00. For an exact half-cent test, MET 1 × 90 kg × 0.01/60 = 0.015, stored
as 0.02. Very small supported technical inputs can round to 0.00; hasLogs still
separates that result from no workout data. No claim of measurement precision follows.

## Historical snapshots

WorkoutRecord retains activity reference/name/code, MET, source/source code,
duration, calculation weight, result, estimator/version/assumptions and UTC/local
date/timezone. The database blocks UPDATE of workout history. Required v1 metadata
and the exact rounded equation are checked at insertion. Legacy nullable estimates
remain untouched; missing coefficients or expenditure are never invented.

The historical tests verify both 90 → 80 kg and coefficient 3.8 → 8: old results
remain 171.00 in history and daily expenditure, while future workouts use the new
inputs. Activity changes must never trigger retroactive recalculation.

## Phase 8 double-counting decision — deliberately unresolved

Phase 4 estimates resting expenditure with Mifflin–St Jeor, applies a habitual
lifestyle multiplier to estimate maintenance, then applies a goal adjustment.
That activity multiplier can already include habitual exercise.

Phase 7 sums gross energy during separately logged workout intervals, including
resting energy during those intervals. It is neither extra energy above the Phase 4
baseline nor total daily expenditure. Adding it mechanically to the activity-adjusted
target risks counting both habitual exercise and resting energy twice.

Phase 8 must explicitly define the baseline, gross-versus-net treatment, overlap
with habitual activity and meaning of its balance equation. Phase 7 neither chooses
that equation nor modifies the Phase 4 estimator. No target/intake/workout combination,
deficit/surplus output or recommendation to burn calories is implemented.
