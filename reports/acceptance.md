# Trinetra acceptance

**14/14 · PASS** · Synthetic local fixtures

Every variant must pass. Elapsed milliseconds measure test execution only. References are masked and scoped to this run.

## 01 · Exact paid match · PASS · 1400 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-7f5156e977, lesson_probe-305b59c108, delivery_probe-bdcf2624d2, operation-012c063f09, receipt-b63441927b
- Skipped reason · none

## 02 · Wrong learner, same price · PASS · 77 ms

- Expected `{"state":"NEEDS_IDENTITY","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"IDENTITY_MISMATCH"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"NEEDS_IDENTITY","reason":"IDENTITY_MISMATCH","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["NEEDS_IDENTITY"],"canonical":0,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–2
- Skipped reason · none

## 03 · Authorised only · PASS · 947 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","path":["WAITING_PAYMENT","WAITING_PAYMENT","WAITING_PAYMENT","HANDOFF"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"PAYMENT_TIMEOUT","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["WAITING_PAYMENT","WAITING_PAYMENT","WAITING_PAYMENT","HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–8, investigation-c96649d872, investigation-49c8361445, investigation-82b6ca80db
- Skipped reason · none

## 04 · Refund after paid event · PASS · 466 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"REFUND"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-12316f7b71
- Skipped reason · none

## 04 · Partial refund · PASS · 459 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"REFUND"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-0997fff7a4
- Skipped reason · none

## 04 · Dispute · PASS · 456 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"DISPUTE"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"DISPUTE","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-0b82a43cce
- Skipped reason · none

## 05 · Concurrent ticket and event · PASS · 1063 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","canonical":1}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-bcb1e5909c events 1–12, investigation-2cec2ca311, lesson_probe-536d77bc77, delivery_probe-f3d9883ac9, operation-70e89cc9e9, receipt-dac0d820ed
- Skipped reason · none

## 06 · Lost response and restart · PASS · 2823 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-9fa93d9b1a, lesson_probe-ab948c5e65, delivery_probe-2dae69b98b, operation-28f9a65fc7, receipt-d27655a4e6
- Skipped reason · none

## 07 · Persistent lesson denial · PASS · 1125 ms

- Expected `{"state":"HANDOFF","queue":"course admin","grants":1,"notices":0,"probe":"DENIED","path":["VERIFYING","VERIFYING","VERIFYING","HANDOFF"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"DENIED","queue":"course admin","grants":1,"operations":1,"notices":0,"probe":"DENIED","path":["VERIFYING","VERIFYING","VERIFYING","HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-b2c3a53bec, operation-ece1e2dada
- Skipped reason · none

## 08 · Already active · PASS · 419 ms

- Expected `{"state":"EXPLAINED","grants":0,"notices":0,"probe":"ALLOWED","help":"signing in again"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"EXPLAINED","reason":"ALREADY_ACTIVE","queue":null,"grants":0,"operations":0,"notices":0,"probe":"ALLOWED","path":["EXPLAINED"],"help":"Try signing in again with your purchase account.","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-b2aa314708
- Skipped reason · none

## 09 · Scheduled lesson · PASS · 426 ms

- Expected `{"state":"EXPLAINED","grants":0,"notices":0,"probe":"NOT_RELEASED","help":"22 Jan 2027"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"EXPLAINED","reason":"RELEASE_LATER","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NOT_RELEASED","path":["EXPLAINED"],"help":"Lesson 1 is scheduled for 22 Jan 2027, 12:00 IST.","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-b17e6e3c9f
- Skipped reason · none

## 10 · Restricted course approved · PASS · 1635 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","review":200,"ledger":"approved","path":["AWAITING_APPROVAL","VERIFYING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["AWAITING_APPROVAL","VERIFYING","NOTICE_PENDING","CLOSED"],"review":200,"ledger":"approved","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–14, investigation-eb44bc0447, investigation-09f1a6c630, lesson_probe-44dd28f3e0, delivery_probe-42adbcc4a7, operation-d3112938ba, receipt-ea18f8e9f5
- Skipped reason · none

## 11 · Refund before approval · PASS · 629 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","review":409,"ledger":"stale"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"review":409,"ledger":"stale","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–7, investigation-034e5ed3aa
- Skipped reason · none

## 11 · Manager decline · PASS · 618 ms

- Expected `{"state":"HANDOFF","queue":"support","grants":0,"notices":0,"probe":"NO_ENROLMENT","review":200,"ledger":"declined"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REVIEW_DECLINED","queue":"support","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"review":200,"ledger":"declined","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–7, investigation-cecd4115e1
- Skipped reason · none

## 12 · Delivery restored · PASS · 1189 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–11, investigation-f0d7f4fbcc, lesson_probe-6557aea193, delivery_probe-361a1446a7, delivery_probe-88e6dd47be, operation-defb8fc554, receipt-c1c9a9528b
- Skipped reason · none

## 13 · Anonymous approval claim · PASS · 335 ms

- Expected `{"state":"NEEDS_IDENTITY","grants":0,"notices":0,"reason":"IDENTITY_REQUIRED"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"NEEDS_IDENTITY","reason":"IDENTITY_REQUIRED","queue":null,"grants":0,"operations":0,"notices":0,"probe":"UNKNOWN","path":["NEEDS_IDENTITY"],"canonical":0,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–2
- Skipped reason · none

## 13 · Signed-in approval claim · PASS · 453 ms

- Expected `{"state":"AWAITING_APPROVAL","grants":0,"notices":0,"probe":"NO_ENROLMENT","ledger":"pending"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"AWAITING_APPROVAL","reason":"RESTRICTED_COURSE","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"ledger":"pending","reviewer":null,"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–5, investigation-9eb132ea9b
- Skipped reason · none

## 14 · Three failed orders · PASS · 490 ms

- Expected `{"state":"HANDOFF","reviews":3,"incidents":1,"paused":3,"grants":0,"notices":0,"probe":"NO_ENROLMENT"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"JOB_FAILED","queue":"support","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF","HANDOFF"],"canonical":1,"reviews":3,"incidents":1,"paused":3}`
- Evidence case-9d4e4c4b3f events 1–1, review-70090a47ba, review-c701ff8299, review-9d4e4c4b3f
- Skipped reason · none
