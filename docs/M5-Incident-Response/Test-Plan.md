# M5 – Incident Response Test Plan

## 1. Document Control

| Field | Value |
|---|---|
| Project | CloudGuard IoT |
| Workstream | M5 – Incident Response |
| Document | Test Plan |
| Version | 1.0 |
| Status | Prepared from the current M5 implementation and test results |
| Date | 2026-12-05 |
| Technology | Next.js, TypeScript, Drizzle ORM, PostgreSQL, Vitest |

## 2. Purpose

This document defines the scope, strategy, environment, and acceptance criteria for testing the M5 Incident Response implementation. The goal is to verify the incident-response service behavior and the safety restrictions applied to simulated response actions.

## 3. Scope

### In scope

- Creating incidents from assessment results.
- Creating response actions from the response playbook.
- Approval of pending response actions in `DRY_RUN` mode.
- Rejection of pending response actions.
- Simulated automatic device isolation when the risk score reaches the configured threshold.
- Preventing automatic isolation of real devices.
- Handling missing devices and invalid risk scores.
- Incident closure status constants and closure-related consistency checks represented by the current tests.
- TypeScript type checking and production build validation.

### Out of scope

- Real AWS, network, or IoT device isolation.
- Execution of destructive or production response actions.
- Full end-to-end browser testing.
- Live PostgreSQL integration testing.
- Authentication and authorization guarantees that depend on the M1 Auth.js/RBAC integration.
- Concurrent-request idempotency guarantees at the database level.
- Verification that audit records are durably persisted when the audit helper encounters a database error.

## 4. Test Strategy

The current M5 automated tests use Vitest and mocked database operations. This allows the service logic to be tested without making changes to a live database or device.

| Test level | Approach | Current status |
|---|---|---|
| Unit/service tests | Vitest with mocked DB and audit dependencies | Implemented |
| Type checking | `npm run typecheck` | Passed |
| Production build | `npm run build` | Passed |
| Diff hygiene | `git diff --check` | Passed |
| Database integration | Real PostgreSQL instance | Not performed |
| API integration | HTTP-level route tests | Not established by the recorded results |
| UI/E2E | Browser automation | Not performed |

## 5. Test Environment

- Runtime: Node.js v24.20.0
- Application framework: Next.js 15.5.29
- Language: TypeScript
- ORM: Drizzle ORM
- Database technology: PostgreSQL
- Test runner: Vitest 5.1.2
- Test configuration: `vitest.config.mts`
- Test discovery: `tests/**/*.test.ts`
- Test environment: Node

The local `.env` file is ignored by Git. Secrets and database credentials must not be included in test reports, commits, screenshots, or shared logs.

## 6. Test Cases and Coverage Areas

The current test suite contains 30 tests across five test files.

| Test file | Count | Coverage area |
|---|---:|---|
| `tests/incident-approval.test.ts` | 9 | Approval/rejection service behavior using mocked dependencies |
| `tests/auto-isolation.test.ts` | 8 | Automatic isolation guards and simulated-device behavior |
| `tests/incident-closure.test.ts` | 6 | Closure consistency helper behavior |
| `tests/response-action.test.ts` | 6 | Response-action status and time-related helper behavior |
| `tests/incident-lifecycle.test.ts` | 1 | Incident lifecycle status constants |
| **Total** | **30** | |

### Key scenarios

1. A response action can be approved only when it is pending.
2. The current M5 service supports `DRY_RUN` approval only.
3. Unsupported execution mode is rejected by the approval API route.
4. A response action can be rejected only when it is pending.
5. Automatic isolation requires a device identifier.
6. Automatic isolation requires a finite risk score at or above the configured threshold (`AUTO_ISOLATE_THRESHOLD = 85`).
7. A missing device must not be isolated.
8. A non-simulated/real device must not be automatically isolated.
9. A simulated device may be updated to `COMPROMISED` when the guards pass.
10. If the guarded device update returns no row, the service must not create the corresponding automated action or audit event.
11. Incident and response-action lifecycle constants remain consistent with the schema values represented by the tests.

**Coverage note:** Some test files validate locally defined helper logic or schema constants rather than invoking the complete production service. Test counts must not be interpreted as 30 end-to-end service or API tests.

## 7. Entry Criteria

- Dependencies are installed.
- The M5 branch and working tree are available.
- Vitest configuration and test files are present.
- Tests do not require production credentials or real device access.

## 8. Exit / Acceptance Criteria

- `npm test` completes successfully.
- All currently defined tests pass.
- `npm run typecheck` completes successfully.
- `npm run build` completes successfully.
- `git diff --check` reports no whitespace errors.
- No secrets or `.env` files are staged for commit.
- Any known limitations are recorded rather than represented as completed functionality.

## 9. Execution Commands

```powershell
npm test
npm run typecheck
npm run build
git diff --check
```

## 10. Risks and Constraints

- Database behavior is mocked; SQL behavior and schema constraints are not proven by this suite.
- The automatic isolation flow is simulation-only.
- There is no approved database uniqueness constraint for concurrent duplicate automated isolation requests.
- `audit()` may log and swallow database errors; successful service execution does not prove durable audit persistence.
- `performedBy` currently comes from request input until trusted identity is supplied by the M1 authentication integration.
- Incident creation and subsequent response-action creation are not guaranteed to be one atomic transaction in the current implementation.

## 11. Approval

This plan documents the current M5 test scope. Integration, security, and release approval should be completed with the owners of M1, M2, M3, and M4 before production deployment.
