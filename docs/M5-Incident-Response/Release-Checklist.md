# M5 – Incident Response Release Checklist

## 1. Document Control

| Field | Value |
|---|---|
| Project | CloudGuard IoT |
| Workstream | M5 – Incident Response |
| Document | Release Checklist |
| Version | 1.0 |
| Date | 2026-12-05 |
| Release scope | M5 feature branch / controlled demo |

## 2. Code and Repository

- [ ] Confirm the current branch is the intended M5 feature branch.
- [ ] Confirm changes are limited to M5-owned files and approved test/configuration files.
- [ ] Review the complete diff before staging.
- [ ] Confirm no unrelated files or generated artifacts are included.
- [ ] Confirm `.env`, credentials, tokens, private keys, and database URLs are not staged.
- [ ] Confirm `git diff --check` passes.
- [ ] Confirm package and lockfile changes are intentional and consistent.
- [ ] Obtain review before changing shared M1/M2/M3/M4 modules.
- [ ] Do not merge to the base/main branch without explicit team approval.

## 3. Automated Validation

- [ ] Run `npm test`.
- [ ] Confirm the expected current result: 5 test files and 30 tests passed.
- [ ] Run `npm run typecheck`.
- [ ] Run `npm run build`.
- [ ] Record command output and date in the release evidence.
- [ ] Clearly label mocked tests as unit/service tests, not live database integration tests.

## 4. Functional and Safety Review

- [ ] Confirm approval is restricted to `DRY_RUN` in the current MVP endpoint.
- [ ] Confirm unsupported `EXECUTED` mode is rejected.
- [ ] Confirm automatic isolation requires a finite risk score.
- [ ] Confirm the threshold is `AUTO_ISOLATE_THRESHOLD = 85`.
- [ ] Confirm automatic isolation only targets records explicitly marked `isSimulated = true`.
- [ ] Confirm the guarded update checks the returned row before recording the automated action.
- [ ] Confirm no real AWS or physical device action is enabled.
- [ ] Confirm the demo uses test data only.
- [ ] Confirm `performedBy` is not represented as a trusted authenticated identity until M1 integration is complete.
- [ ] Confirm audit persistence limitations are understood.

## 5. Cross-Team Integration

- [ ] M1: confirm Auth.js identity and RBAC behavior for incident/response endpoints.
- [ ] M1: confirm audit integration and failure-handling expectations.
- [ ] M2: confirm schema, migration, and database compatibility.
- [ ] M2: review transaction boundaries and duplicate automated-action/idempotency limitations.
- [ ] M3: verify frontend integration with actual M5 endpoint request/response shapes.
- [ ] M4: verify assessment/event/risk-level fields passed into incident creation.
- [ ] Record integration test evidence and unresolved contract mismatches.

## 6. Documentation and Demo

- [ ] Test Plan reviewed.
- [ ] Test Report reviewed.
- [ ] Defect Log reviewed.
- [ ] Demo Scenario rehearsed.
- [ ] This Release Checklist reviewed.
- [ ] Known limitations are disclosed during the demo.
- [ ] No credentials or sensitive values appear in screenshots or presentation material.

## 7. Release Decision

Current recorded local validation supports a **controlled development/demo handoff**, not an unconditional production release.

| Gate | Current assessment |
|---|---|
| Unit/service test suite | Passed (30 tests) |
| TypeScript typecheck | Passed |
| Production build | Passed |
| Git diff whitespace check | Passed |
| Live DB integration | Not established |
| Auth.js/RBAC integration | Pending cross-team confirmation |
| Frontend/API integration | Pending confirmation |
| Real-world response execution | Out of scope / disabled |

**Recommended status:** Ready for team review and controlled simulation demo after the checklist items applicable to the demo environment are verified. Production release remains blocked until security, database, authentication, and integration gates are approved.

## 8. Sign-off

| Role | Name | Decision | Date |
|---|---|---|---|
| M5 developer |  |  |  |
| M1 owner |  |  |  |
| M2 owner |  |  |  |
| M3 owner |  |  |  |
| M4 owner |  |  |  |
| Project supervisor |  |  |  |
