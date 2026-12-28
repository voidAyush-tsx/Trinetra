# Trinetra acceptance

**14/14 · PASS** · Synthetic local fixtures

Every variant must pass. Elapsed milliseconds measure test execution only. References are masked and scoped to this run.

## 01 · Exact paid match · PASS · 742 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-172b31e5d8, lesson_probe-d73bfdd256, delivery_probe-744ac46cb7, operation-528fbb038b, receipt-884136a530
- Skipped reason · none

## 02 · Wrong learner, same price · PASS · 34 ms

- Expected `{"state":"NEEDS_IDENTITY","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"IDENTITY_MISMATCH"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"NEEDS_IDENTITY","reason":"IDENTITY_MISMATCH","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["NEEDS_IDENTITY"],"canonical":0,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–2
- Skipped reason · none

## 03 · Authorised only · PASS · 746 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","path":["WAITING_PAYMENT","WAITING_PAYMENT","WAITING_PAYMENT","HANDOFF"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"PAYMENT_TIMEOUT","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["WAITING_PAYMENT","WAITING_PAYMENT","WAITING_PAYMENT","HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–8, investigation-db05f5188d, investigation-fb72384087, investigation-c4361a10a0
- Skipped reason · none

## 04 · Refund after paid event · PASS · 343 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"REFUND"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-d5edb1b801
- Skipped reason · none

## 04 · Partial refund · PASS · 382 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"REFUND"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-d8bb3d5890
- Skipped reason · none

## 04 · Dispute · PASS · 277 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"DISPUTE"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"DISPUTE","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-4ee76b5977
- Skipped reason · none

## 05 · Concurrent ticket and event · PASS · 559 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","canonical":1}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-c6cc27deac events 1–12, investigation-9b597c7367, lesson_probe-dd5a15b316, delivery_probe-fb2d45542e, operation-d718d17be3, receipt-1c41aeab70
- Skipped reason · none

## 06 · Lost response and restart · PASS · 1164 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-a837088c51, lesson_probe-dee17d086b, delivery_probe-deec41340b, operation-e57ef33d61, receipt-974d04c28d
- Skipped reason · none

## 07 · Persistent lesson denial · PASS · 669 ms

- Expected `{"state":"HANDOFF","queue":"course admin","grants":1,"notices":0,"probe":"DENIED","path":["VERIFYING","VERIFYING","VERIFYING","HANDOFF"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"DENIED","queue":"course admin","grants":1,"operations":1,"notices":0,"probe":"DENIED","path":["VERIFYING","VERIFYING","VERIFYING","HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-dbebf1367e, operation-4c13c4c341
- Skipped reason · none

## 08 · Already active · PASS · 289 ms

- Expected `{"state":"EXPLAINED","grants":0,"notices":0,"probe":"ALLOWED","help":"signing in again"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"EXPLAINED","reason":"ALREADY_ACTIVE","queue":null,"grants":0,"operations":0,"notices":0,"probe":"ALLOWED","path":["EXPLAINED"],"help":"Try signing in again with your purchase account.","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-ae03d88256
- Skipped reason · none

## 09 · Scheduled lesson · PASS · 361 ms

- Expected `{"state":"EXPLAINED","grants":0,"notices":0,"probe":"NOT_RELEASED","help":"22 Jan 2027"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"EXPLAINED","reason":"RELEASE_LATER","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NOT_RELEASED","path":["EXPLAINED"],"help":"Lesson 1 is scheduled for 22 Jan 2027, 12:00 IST.","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-3df0566a8d
- Skipped reason · none

## 10 · Restricted course approved · PASS · 786 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","review":200,"ledger":"approved","path":["AWAITING_APPROVAL","VERIFYING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["AWAITING_APPROVAL","VERIFYING","NOTICE_PENDING","CLOSED"],"review":200,"ledger":"approved","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–14, investigation-302dc3ebb1, investigation-66e383ccdf, lesson_probe-222a5806dc, delivery_probe-a30f433039, operation-08b5c2246e, receipt-412ca18ef0
- Skipped reason · none

## 11 · Refund before approval · PASS · 341 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","review":409,"ledger":"stale"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"review":409,"ledger":"stale","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–7, investigation-d3c49802bc
- Skipped reason · none

## 11 · Manager decline · PASS · 343 ms

- Expected `{"state":"HANDOFF","queue":"support","grants":0,"notices":0,"probe":"NO_ENROLMENT","review":200,"ledger":"declined"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REVIEW_DECLINED","queue":"support","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"review":200,"ledger":"declined","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–7, investigation-f64e9f494d
- Skipped reason · none

## 12 · Delivery restored · PASS · 644 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–11, investigation-be3ee6bf20, lesson_probe-73a0419779, delivery_probe-c0587b81a3, delivery_probe-3c91a7233a, operation-93af36a666, receipt-60cefd0aab
- Skipped reason · none

## 13 · Anonymous approval claim · PASS · 233 ms

- Expected `{"state":"NEEDS_IDENTITY","grants":0,"notices":0,"reason":"IDENTITY_REQUIRED"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"NEEDS_IDENTITY","reason":"IDENTITY_REQUIRED","queue":null,"grants":0,"operations":0,"notices":0,"probe":"UNKNOWN","path":["NEEDS_IDENTITY"],"canonical":0,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–2
- Skipped reason · none

## 13 · Signed-in approval claim · PASS · 319 ms

- Expected `{"state":"AWAITING_APPROVAL","grants":0,"notices":0,"probe":"NO_ENROLMENT","ledger":"pending"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"AWAITING_APPROVAL","reason":"RESTRICTED_COURSE","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"ledger":"pending","reviewer":null,"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–5, investigation-6989ba961f
- Skipped reason · none

## 14 · Three failed orders · PASS · 160 ms

- Expected `{"state":"HANDOFF","reviews":3,"incidents":1,"paused":3,"grants":0,"notices":0,"probe":"NO_ENROLMENT"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"JOB_FAILED","queue":"support","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF","HANDOFF"],"canonical":1,"reviews":3,"incidents":1,"paused":3}`
- Evidence case-58193f4c8c events 1–1, review-58193f4c8c, review-a00504631c, review-25f9ed5b4c
- Skipped reason · none
