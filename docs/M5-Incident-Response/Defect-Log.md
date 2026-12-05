# M5 – Incident Response Defect and Known-Limitations Log

## 1. Document Control

| Field | Value |
|---|---|
| Project | CloudGuard IoT |
| Workstream | M5 – Incident Response |
| Document | Defect Log |
| Version | 1.0 |
| Date | 2026-12-05 |

## 2. Purpose

This log records known implementation risks and limitations identified during the current M5 review. Items below are not all confirmed runtime defects. They are tracked so that the team does not mistake unverified behavior for a completed guarantee.

## 3. Open Items

| ID | Area | Description / Risk | Impact | Status | Owner / Dependency |
|---|---|---|---|---|---|
| M5-KL-01 | Automatic isolation | No database-level uniqueness constraint currently guarantees idempotency for concurrent duplicate automated `ISOLATE_DEVICE` actions for the same incident. | Concurrent requests may create duplicate automated actions. | Open – known limitation | M2 schema approval required |
| M5-KL-02 | Incident creation | Incident insertion, event linking, response-action creation, and auto-isolation are not confirmed to run in one database transaction. | A partial workflow may remain if a later database operation fails. | Open – review required | M2 coordination |
| M5-KL-03 | Audit persistence | The shared `audit()` helper catches/logs database errors rather than propagating them. | A caller may complete while an audit record was not durably stored. | Open – known behavior | M1/M2 coordination |
| M5-KL-04 | Actor identity | `performedBy` is currently accepted from request input in the M5 approval flow. | The value is not a trusted identity until server-side Auth.js identity integration is used. | Open – integration dependency | M1 |
| M5-KL-05 | Incident closure | Missing-row handling and allowed state-transition rules need confirmation in `closeIncident`. | Invalid or repeated closure requests may not be handled according to final business rules. | Open – review required | M5 with product/team agreement |
| M5-KL-06 | Response-action listing | The list route derives the displayed execution mode from a description-text regex. | Pending or automated actions may be labelled inaccurately if their description does not encode the mode consistently. | Open – review required | M5 |
| M5-KL-07 | Test depth | Current tests use mocked DB dependencies; some tests cover local helper logic/constants. | Real SQL, route wiring, and cross-module behavior remain unverified. | Open – test enhancement | M5/M2/M1/M3 |

## 4. Resolved During Current Work

| ID | Item | Resolution | Evidence |
|---|---|---|---|
| M5-FIX-01 | Automatic isolation could proceed based on a non-finite risk score. | Added finite-number validation before threshold evaluation. | `auto-isolation.test.ts` includes invalid score cases. |
| M5-FIX-02 | Device update needed a stronger simulation guard. | Update is constrained by device ID and `isSimulated = true`, and checks returned rows before creating the action/audit event. | `auto-isolation.test.ts` covers no-row update behavior. |
| M5-FIX-03 | Approval endpoint accepted a mode that the service does not support. | The API route rejects non-`DRY_RUN` mode for the MVP. | Route validation and successful typecheck/build. |
| M5-FIX-04 | Test runner/configuration was missing for the new test suite. | Added Vitest configuration and npm test scripts. | 5 test files / 30 tests passed. |

## 5. Priority Guidance

- **High:** trusted actor identity and authorization before exposing approval/response actions beyond a controlled demo.
- **High:** keep all response execution simulation-only until explicit security and operational approval exists.
- **Medium:** review transaction boundaries and duplicate-request handling with M2.
- **Medium:** add API-level and database integration tests.
- **Medium:** formalize incident closure transition rules and response-action display semantics.

Priority guidance is a review recommendation, not a claim that the team has approved a production change.

## 6. Change Control

Do not modify shared M1/M2 schema, authentication, audit, or database modules solely to close an item in this log. Agree on ownership and review the change with the responsible team first.
