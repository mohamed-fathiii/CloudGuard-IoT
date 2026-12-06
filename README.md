CloudGuard IoT
Intelligent IoT Security Monitoring & Incident Response

CloudGuard IoT is a cloud-oriented IoT security monitoring project designed to collect device telemetry, identify suspicious activity, assess risk, and help a security team investigate and respond to incidents through a centralized dashboard.
<p align="center">
  <a href="https://cloudguard.coreitgroup.org/dashboard"><strong>Open CloudGuard IoT Dashboard</strong></a>
</p>Project at a glance
CloudGuard IoT brings together IoT data collection, threat detection, incident management, and security monitoring in one workflow.

Core workflow

IoT Devices & Sensors → MQTT Gateway → Detection Engine → Risk Assessment → Incident Management → Response Workflow → Security Team Notification

The web dashboard provides visibility into devices, events, alerts, incidents, response actions, and audit activity.
Main capabilities
- Device monitoring: view registered IoT devices, their status, and related security information.
- Event monitoring: inspect security events, filter and sort records, and review event details.
- Threat assessment: organize detection results by severity and risk score.
- Incident management: review incidents, evidence, timelines, notes, and associated response actions.
- Response workflow: support approval/rejection and controlled response handling. Device isolation in the project workflow is a simulation and must not be interpreted as automatic real-world device isolation.
- Audit visibility: review security-related activity and administrative audit records.
- Role-aware dashboard: Administrator, Security Analyst, and Viewer experiences are represented in the frontend.
Architecture overview
Component	Responsibility
IoT Devices & Sensors	Produce telemetry and device activity
IoT Gateway / MQTT	Device-to-platform data ingestion
M4 Detection Engine on Amazon EC2	Threat detection, risk scoring, and event correlation
Amazon RDS PostgreSQL	Persistent storage for application and security data
CloudGuard IoT Dashboard	Web interface for monitoring and incident review
Incident Response	Incident handling and controlled response workflow
Amazon SES	Email notification channel for security alerts
Amazon CloudWatch	Monitoring and logs
AWS IAM	Access and permission management
Custom Domain + SSL/TLS + HTTPS	Secure web access to the dashboard


Architecture note: This table describes the project's logical architecture and the AWS components targeted or used by the deployment. It does not claim that every backend integration or AWS workflow is fully connected in the current repository. Confirm service deployment and configuration with the deployment team before treating any component as production-operational.

Technology stack
Frontend
- Next.js 15.5 (App Router)
- React 19
- TypeScript 5.8
- Tailwind CSS 3.4
Cloud and platform components
- Amazon EC2 — M4 Detection Engine
- Amazon RDS — PostgreSQL
- Amazon SES — email notifications
- Amazon CloudWatch — monitoring and logs
- AWS IAM — access control
- MQTT — IoT messaging
- Custom domain, SSL/TLS, and HTTPS for secure dashboard access
Live dashboard
The project dashboard is available at:

https://cloudguard.coreitgroup.org/dashboard

The frontend supports a demo-data mode. When demo fixtures are enabled, the interface displays a DEMO DATA indicator. Demo records and simulated actions should not be treated as live device telemetry or production response execution.
Repository structure
Directory	Purpose
01-System-Analysis/	System analysis and requirements
API-and-Testing/	API and testing documentation
Architecture-and-Deployment/	Architecture and deployment materials
Database-Design/	Database design materials
Frontend/	Next.js dashboard application
System-Behavior/	System behavior and workflow documentation
UI_UX/	UI/UX design reference materials


The frontend has a detailed guide in [README.md](Frontend/README.md), including routes, local setup, demo accounts, integration notes, and QA status.
Run the frontend locally
Requirements: Node.js 20+ and npm.
cd Frontend
npm install
npm run dev
Open http://localhost:3100.

Available scripts:
npm run dev        # Start the development server
npm run typecheck  # Run TypeScript checks
npm run build      # Create a production build
npm start          # Start the production server
For environment configuration and integration options, see [README.md](Frontend/README.md) and [.env.example](Frontend/.env.example).
Demo access
The frontend README documents seeded demo accounts for local demonstration. These are frontend demo credentials only; they are not production accounts and do not establish server-side authentication.

See [Frontend README — Demo sign-in](Frontend/README.md#demo-sign-in) before using the local demo.
Integration and current limitations
- The frontend defaults to mock/demo data unless configured to use a backend API.
- The API routes and payload contracts documented by the frontend are marked as proposed and require confirmation with the backend team.
- Authentication and server-side role-based access control must be enforced by the backend; frontend role-based UI visibility alone is not a security boundary.
- Some response and audit behavior in demo mode is in-memory only.
- Network discovery in demo mode uses simulated records and does not scan a real network.
- Incident response actions that affect devices are simulation-only in the current documented workflow.
- Production readiness requires end-to-end integration, security review, and verification of the actual AWS deployment.
For detailed handover and QA notes, consult [README.md](Frontend/README.md).
Security
- Do not commit .env files, passwords, API keys, database credentials, AWS access keys, certificates, or private keys.
- Use environment variables for configuration and keep real secrets in an approved secrets manager.
- Apply least-privilege IAM permissions.
- Enforce authentication and authorization on the server side.
- Use HTTPS for deployed dashboard access.
- Keep simulated response actions clearly separated from real device-control operations.
Project status
CloudGuard IoT is a collaborative project with separate work areas for system analysis, architecture, database design, frontend, APIs, and testing. Individual modules may be developed on separate branches; check the relevant branch and pull request before assuming a module has been merged into main.
CloudGuard IoT — Prevent. Detect. Respond. Recover.# Cloud
