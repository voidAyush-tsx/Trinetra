# Trinetra acceptance

**14/14 · PASS** · Synthetic local fixtures

Every variant must pass. Elapsed milliseconds measure test execution only. References are masked and scoped to this run.

## 01 · Exact paid match · PASS · 809 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-e0a322c054, lesson_probe-dd54746be3, delivery_probe-9d814f5015, operation-6d2e422a86, receipt-f61eefa03a
- Skipped reason · none

## 02 · Wrong learner, same price · PASS · 47 ms

- Expected `{"state":"NEEDS_IDENTITY","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"IDENTITY_MISMATCH"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"NEEDS_IDENTITY","reason":"IDENTITY_MISMATCH","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["NEEDS_IDENTITY"],"canonical":0,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–2
- Skipped reason · none

## 03 · Authorised only · PASS · 651 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","path":["WAITING_PAYMENT","WAITING_PAYMENT","WAITING_PAYMENT","HANDOFF"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"PAYMENT_TIMEOUT","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["WAITING_PAYMENT","WAITING_PAYMENT","WAITING_PAYMENT","HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–8, investigation-b95cb1e90b, investigation-38083490b2, investigation-894816782b
- Skipped reason · none

## 04 · Refund after paid event · PASS · 333 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"REFUND"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-b083205ef4
- Skipped reason · none

## 04 · Partial refund · PASS · 324 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"REFUND"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-0dde3b5108
- Skipped reason · none

## 04 · Dispute · PASS · 321 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","reason":"DISPUTE"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"DISPUTE","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-c604e2e928
- Skipped reason · none

## 05 · Concurrent ticket and event · PASS · 710 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","canonical":1}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-c0d84a17b3 events 1–12, investigation-6805df3956, lesson_probe-840755a32b, delivery_probe-a472fb811e, operation-a0bcf5c5f2, receipt-d247b99f41
- Skipped reason · none

## 06 · Lost response and restart · PASS · 1479 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-2c4f4bdba9, lesson_probe-a883373411, delivery_probe-e7380a2d50, operation-fa3aa04293, receipt-8d37bdd67a
- Skipped reason · none

## 07 · Persistent lesson denial · PASS · 773 ms

- Expected `{"state":"HANDOFF","queue":"course admin","grants":1,"notices":0,"probe":"DENIED","path":["VERIFYING","VERIFYING","VERIFYING","HANDOFF"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"DENIED","queue":"course admin","grants":1,"operations":1,"notices":0,"probe":"DENIED","path":["VERIFYING","VERIFYING","VERIFYING","HANDOFF"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–10, investigation-01b24676fe, operation-9aaf16e1bb
- Skipped reason · none

## 08 · Already active · PASS · 309 ms

- Expected `{"state":"EXPLAINED","grants":0,"notices":0,"probe":"ALLOWED","help":"signing in again"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"EXPLAINED","reason":"ALREADY_ACTIVE","queue":null,"grants":0,"operations":0,"notices":0,"probe":"ALLOWED","path":["EXPLAINED"],"help":"Try signing in again with your purchase account.","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-bcc0ce7c5a
- Skipped reason · none

## 09 · Scheduled lesson · PASS · 310 ms

- Expected `{"state":"EXPLAINED","grants":0,"notices":0,"probe":"NOT_RELEASED","help":"22 Jan 2027"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"EXPLAINED","reason":"RELEASE_LATER","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NOT_RELEASED","path":["EXPLAINED"],"help":"Lesson 1 is scheduled for 22 Jan 2027, 12:00 IST.","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–4, investigation-17bbc6785e
- Skipped reason · none

## 10 · Restricted course approved · PASS · 980 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","review":200,"ledger":"approved","path":["AWAITING_APPROVAL","VERIFYING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["AWAITING_APPROVAL","VERIFYING","NOTICE_PENDING","CLOSED"],"review":200,"ledger":"approved","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–14, investigation-8149eb9a66, investigation-5955c97684, lesson_probe-982a1ae2ad, delivery_probe-6e6812a742, operation-3f22b72078, receipt-e6cea83f2a
- Skipped reason · none

## 11 · Refund before approval · PASS · 400 ms

- Expected `{"state":"HANDOFF","queue":"billing","grants":0,"notices":0,"probe":"NO_ENROLMENT","review":409,"ledger":"stale"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REFUND","queue":"billing","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"review":409,"ledger":"stale","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–7, investigation-88901962ba
- Skipped reason · none

## 11 · Manager decline · PASS · 400 ms

- Expected `{"state":"HANDOFF","queue":"support","grants":0,"notices":0,"probe":"NO_ENROLMENT","review":200,"ledger":"declined"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"REVIEW_DECLINED","queue":"support","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"review":200,"ledger":"declined","reviewer":"manager","canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–7, investigation-b1cc02edfd
- Skipped reason · none

## 12 · Delivery restored · PASS · 753 ms

- Expected `{"state":"CLOSED","grants":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","NOTICE_PENDING","CLOSED"]}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"CLOSED","reason":"CLOSED","queue":null,"grants":1,"operations":1,"notices":1,"probe":"ALLOWED","path":["VERIFYING","NOTICE_PENDING","NOTICE_PENDING","CLOSED"],"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–11, investigation-71647445b8, lesson_probe-97cd5d6833, delivery_probe-ca992458bb, delivery_probe-6aed77ffcf, operation-7c10472795, receipt-a0fb410b2c
- Skipped reason · none

## 13 · Anonymous approval claim · PASS · 237 ms

- Expected `{"state":"NEEDS_IDENTITY","grants":0,"notices":0,"reason":"IDENTITY_REQUIRED"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"NEEDS_IDENTITY","reason":"IDENTITY_REQUIRED","queue":null,"grants":0,"operations":0,"notices":0,"probe":"UNKNOWN","path":["NEEDS_IDENTITY"],"canonical":0,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–2
- Skipped reason · none

## 13 · Signed-in approval claim · PASS · 329 ms

- Expected `{"state":"AWAITING_APPROVAL","grants":0,"notices":0,"probe":"NO_ENROLMENT","ledger":"pending"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"AWAITING_APPROVAL","reason":"RESTRICTED_COURSE","queue":null,"grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["AWAITING_APPROVAL"],"ledger":"pending","reviewer":null,"canonical":1,"reviews":0,"incidents":0,"paused":0}`
- Evidence case-95f391adfb events 1–5, investigation-686ecab7ba
- Skipped reason · none

## 14 · Three failed orders · PASS · 238 ms

- Expected `{"state":"HANDOFF","reviews":3,"incidents":1,"paused":3,"grants":0,"notices":0,"probe":"NO_ENROLMENT"}`
- Observed `{"wrongGrants":0,"duplicateGrants":0,"falseClosures":0,"state":"HANDOFF","reason":"JOB_FAILED","queue":"support","grants":0,"operations":0,"notices":0,"probe":"NO_ENROLMENT","path":["HANDOFF","HANDOFF"],"canonical":1,"reviews":3,"incidents":1,"paused":3}`
- Evidence case-1e69efdbb1 events 1–1, review-d3a285ab2d, review-1e69efdbb1, review-c6d8726cb5
- Skipped reason · none
