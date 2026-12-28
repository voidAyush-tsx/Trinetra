# Trinetra · Three minutes with Team Avid

**Presenter A — Ayush Ranjan** runs both learner windows. **Presenter B — Vidha Singh Chauhan** runs operations and manager review. Use [the local setup](README-DEMO.md) first. Reserve a fresh namespace for the live take. A smoke test consumes its learner.

## Before starting the timer

1. Use four separate browser profiles or Playwright contexts. Two private windows in the same profile can share cookies. Keep every window on 127.0.0.1:3200.
2. A opens the **Learner** URL printed by doctor. Choose **Open learner run-…**. This specific order has a simulated lost response armed. Leave SQL Basics locked.
3. B opens **Staff** and chooses **operator-A**. Keep the queue and the two printed **Pre-staged** URLs in three tabs in this profile. The denial and incident already ran locally. Label both as pre-staged when switching.
4. In a separate profile B selects **manager-A**, returns to /demo, selects **refund while waiting** and clicks **Start scenario**. Keep that tab open. Copy its learner link to A’s fourth profile. A chooses **Open learner run-…** there. This purchase alone requires review. Open /ops?filter=awaiting_approval in a second manager tab. Wait until the timed segment to submit this request.
5. Say “This is synthetic school data. Payments and model responses are simulated. The database, access checks and inbox run locally.” Show the fixed noon IST clock. Never show .env or session cookies.

## 0:00–0:45 · Find the break

**A** Show the order amount, term and **Lesson 1 is locked**. Click **Report missing access**, confirm SQL Basics, paste “I paid ₹2,499 yesterday, but Lesson 1 is still locked.” and click **Send request** once. Read the case suffix to B.

**B** Open that case from **Open** or **Closed** if the worker already finished. Show **At investigation**. “The capture matches this learner’s order. HTTP 200 proves delivery only. The linked enrolment job failed.” The timeline is recorded evidence. Don’t pretend the entries are arriving on cue.

## 0:45–1:45 · Prove recovery

**B** In **Case activity**, point to the highlighted **Lost-response recovery confirmed** card and the recorded grant + simulated timeout after commit event. “The response went missing. A new transaction found the same operation and enrolment.” Return to **View independent lesson check**. In **Repair receipt**, read the masked grant, active original term, Allowed, one grant, one accepted notice, receipt reference and CLOSED. If any proof is absent, stop the success claim.

**A** Click **View inbox**, show the single confirmation and use **Open Lesson 1**. Show the SELECT statement ending in `FROM library_books;`. “The learner can open the first paid lesson. We can show exactly which check passed.”

## 1:45–2:40 · Refuse a stale approval

**A** Switch to the second order. Submit the same complaint. Show **Waiting for a school manager**.

**B** Open the pending case in the manager queue. Show the restricted proposal, term and countdown. Type “Checked the original term and payment.” in **Decision reason**. Before clicking approve, switch to the original manager /demo tab and select **Simulate refund during review**. Wait for **Simulation applied**. Return to the proposal and click **Approve once**. Show **Stale**, **Billing queue**, the refund and **0 / 0**. “The server checked again and refused the old decision. No access or notice was issued.” The audit and handoff are saved.

**B** “Here is a separate, pre-staged denial.” Open the operator denial tab. Show one active enrolment, no accepted notice and the open course admin handoff. “The paid lesson still denied access after both retries. Inspect cohort C permissions before replying. Don’t grant again.”

## 2:40–3:00 · See the group

**B** “This incident is also pre-staged.” Open the incident tab. Show **Grants paused**, the named owner and three masked cases for distinct classmates. “Each order needs an individual review. No batch grant ran.” Leave the pause in place.

**A** “We’ll compare the same cases against the school’s existing script and measure how much staff time we save.”

If asked, 30% lower average staff minutes is a target. [Pilot results](PILOT.md) remain unmeasured. If services fail, switch explicitly to the [one-minute screenshot fallback](README-DEMO.md#one-minute-fallback).
