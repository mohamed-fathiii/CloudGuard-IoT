# M5 – Incident Response Demonstration Scenario

## 1. Document Control

| Field | Value |
|---|---|
| Project | CloudGuard IoT |
| Workstream | M5 – Incident Response |
| Document | Demo Scenario |
| Version | 1.0 |
| Date | 2026-12-05 |
| Demo mode | Simulation only |

## 2. Demonstration Objective

Demonstrate how CloudGuard IoT represents a detected risk as an incident, prepares response actions, applies approval/rejection controls, and performs a guarded simulated isolation for an eligible simulated device.

The demonstration must not isolate a real device, change a real AWS resource, or execute a destructive response.

## 3. Safety Rules

- Use a local or approved demo environment.
- Use only test records and simulated devices.
- Do not use real customer devices or production infrastructure.
- Do not expose `.env`, database credentials, AWS keys, tokens, or private keys.
- Keep response approval in `DRY_RUN` mode.
- Do not claim that the demo performs real-world containment.

## 4. Pre-Demo Checklist

1. Confirm the correct M5 feature branch is checked out.
2. Install dependencies using the repository's normal setup.
3. Confirm required environment variables are configured locally without displaying their values.
4. Confirm the database is an approved development/demo database if database-backed screens are used.
5. Run the automated test suite.
6. Run TypeScript type checking.
7. Run the production build.
8. Prepare a simulated device record with `isSimulated = true`.
9. Prepare a test incident/event and response action, or use the approved demo seed data.
10. Ensure no real response executor or production credentials are enabled.

## 5. Demo Flow

### Step 1 – Explain the incident lifecycle

Explain that an assessment can open an incident and associate it with the related event. The incident is initially created with status `OPEN`.

**Talking point:** “The incident is the central record used to track the security event and its response workflow.”

### Step 2 – Show response playbook actions

Show that response actions are prepared from the configured response playbook according to the assessment risk level. Newly generated manual actions begin in `PENDING` status.

**Talking point:** “The playbook proposes actions, but a pending action is not the same as an executed action.”

### Step 3 – Demonstrate approval in DRY_RUN

Select a pending response action and approve it using `DRY_RUN`.

Expected behavior:
- The service checks that the action exists and is pending.
- The action is conditionally updated to `COMPLETED`.
- The action records the demo performer and DRY_RUN context.
- The audit helper is called.

**Talking point:** “DRY_RUN records the approved simulated workflow. It does not execute a real device or cloud operation.”

### Step 4 – Demonstrate rejection

Use a separate pending action and reject it.

Expected behavior:
- The service checks that the action is pending.
- The action is conditionally updated to `CANCELLED`.
- The audit helper is called.

**Talking point:** “A rejected action is cancelled rather than marked as completed.”

### Step 5 – Demonstrate automatic simulated isolation guards

Use a simulated device and a finite risk score at or above `AUTO_ISOLATE_THRESHOLD` (currently 85).

Expected behavior:
- A device ID is required.
- The risk score must be finite and meet the threshold.
- The device must exist and be marked as simulated.
- The update is constrained to the selected device and `isSimulated = true`.
- If the update returns no row, the flow does not create the automated action or call the audit path.
- When all guards pass, the simulated device status is updated to `COMPROMISED`, and an automated completed `ISOLATE_DEVICE` action is recorded.

**Talking point:** “This is a controlled simulation of isolation. The code intentionally avoids applying this operation to a real device.”

### Step 6 – Explain incident closure

Explain the available closure statuses represented in the current implementation/schema: `RESOLVED`, `CLOSED`, and `FALSE_POSITIVE`.

Do not claim that all transition rules have been fully validated; the closure workflow still has review items documented in the defect log.

### Step 7 – Show test evidence

Run:

```powershell
npm test
npm run typecheck
npm run build
```

Expected recorded result:
- 5 test files passed.
- 30 tests passed.
- TypeScript typecheck passed.
- Production build passed.

Mention that these are local tests with mocked database dependencies, not live PostgreSQL integration tests.

## 6. Suggested Demo Narrative

“CloudGuard IoT receives a risk assessment and creates an incident to track it. Based on the risk level, the system prepares response actions. A responder can approve an action in DRY_RUN mode or reject it. For high-risk simulated devices, the automatic isolation path applies strict checks: the score must be valid and reach the threshold, and the device must explicitly be marked as simulated. This demonstrates the response workflow without taking action against real infrastructure.”

## 7. Expected Outcome

The audience should understand:
- How an incident is opened and tracked.
- How response actions are generated.
- The difference between pending, completed, and cancelled actions.
- Why DRY_RUN is used.
- Why simulated-device checks are mandatory.
- Which parts are tested and which integrations remain future work.
