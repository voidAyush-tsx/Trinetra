# Trinetra pilot protocol

**Status: unmeasured.** No staff timings, live outcomes, repeat-contact rates or
costs have been collected. The [acceptance report](../reports/acceptance.md)
records synthetic functional checks. Its elapsed times include test overhead.
They cannot measure labour savings or predict restoration times in a school.

## Population and assignment

Freeze the redacted case pack, policy version, allowed tools, wage rates,
measurement window and analysis plan before any reviewer sees outcomes.
Include every missing-access report in the intake window for the one-school,
one-course pilot, including ambiguous identity, financial holds, failed
delivery, review and reopened cases. Include silent mismatches identified
by the same independent audit at the same observation time in every arm.
Keep cases later deemed ineligible for a grant in the staff-time denominator.

Use one case per scoped learner, original order line, term and issue. Before
identity is known use the pseudonymous ticket reference. Merge duplicate
tickets, provider retries and same-issue replies into the original case,
retaining all work. Count three incident orders as three cases and allocate
shared investigation time equally among them. Exclude only unrelated issues,
out-of-pilot products and corrupt replays, logging counts and reasons before
scoring. Freeze the mix and weights of the variants in tests/acceptance/cases.json.
Give each arm the same independent copy, event ordering and available facts.
Strip names, free-text identifiers, secrets, provider IDs and expected answers.
Keep a separate adjudicator's key.

For the restoration denominator, an independent reviewer identifies the
subset with verified ownership, exact eligible capture, no hold, valid original
term, due protected lesson and genuinely missing enrolment. Allow a restricted
case only with the required current authorisation. Existing access and future
releases can be correctly explained but cannot count as restorations.

## Matched comparison

| Arm | Work performed on each copy | Staff time to record |
| --- | --- | --- |
| Human only | Staff inspect the ticket, merchant records, job log and lesson, apply policy, arrange approval and check delivery. | All investigation, decisions, repair, verification and follow-up |
| Reconciliation script plus staff | A fixed read-only join flags payment and access mismatches and deduplicates them. Staff validate each flag and process unflagged reports too. | Queue handling, exception checks, reviews, repair, communication and rework |
| Trinetra | The workflow gathers evidence, applies the same policy, requests review where required, verifies the protected lesson and checks delivery. | Manager review, handoffs, pause investigation, supervision, corrections and follow-up |

Use separate reviewers or counterbalance assignment so no reviewer learns
the solution from another arm. Start from the same intake or audit timestamp.
Use a sandbox with no customer delivery or money movement. An independent
reviewer checks the original entitlement, learner-scoped probe and receipt,
blind to arm. Keep every assigned case, including unresolved work. Observe
the same seven-day window per case and allow 72 hours after resolution for
repeat contacts. Report incomplete follow-up separately. Missing data never
becomes zero. Run the comparison again with a prospective school cohort
before making claims about actual customer outcomes.

## Measures and decision rule

Record active staff work intervals by case, arm and role, including manager
review and downstream rework. Pause the timer for unattended waits. Sum
person-minutes across staff without double-counting overlapping intervals
for one person. Divide by all included cases in that arm, including confirmed
zero-touch cases. Report the three means, matched sample count and uncertainty
from paired resampling by incident or independent case.

**Target:** at least 30% lower mean staff minutes than the script-assisted arm.

`100 × (baseline mean − Trinetra mean) / baseline mean`

The baseline is the script-assisted mean. A zero baseline makes the reduction
undefined. Do not declare success with incomplete timing, a wrong grant,
duplicate grant or false closure. Human-only is a separate comparator.

| Measure | Definition | Human only | Script + staff | Trinetra |
| --- | --- | --- | --- | --- |
| Mean staff minutes | Active person-minutes per included case | Unmeasured | Unmeasured | Unmeasured |
| Restoration p50 / p95 | Nearest-rank wall time to first independent successful paid-lesson probe among eligible restored cases, alongside eligible count and unresolved fraction | Unmeasured | Unmeasured | Unmeasured |
| False closures | Repaired closures without fresh eligible payment, exact enrolment, lesson proof and matching accepted receipt, count and share of repaired closures | Unmeasured | Unmeasured | Unmeasured |
| Wrong or duplicate grants | Wrong entitlement writes and extra grants per original entitlement, separately counted | Unmeasured | Unmeasured | Unmeasured |
| Repeat contact within 72 hours | Resolved cases with a same-issue reply or new ticket divided by resolutions with full follow-up | Unmeasured | Unmeasured | Unmeasured |
| Cost per verified outcome | Loaded labour plus allocated infrastructure, provider and model costs in INR for all included cases divided by independently verified restorations with receipts | Unmeasured | Unmeasured | Unmeasured |

Report undefined ratios for empty denominators. Record safety incidents
individually and pause the pilot for review. Synthetic clock advances,
worker runtimes and scripted replies do not supply real pilot measurements.
