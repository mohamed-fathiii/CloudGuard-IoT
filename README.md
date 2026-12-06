
# 🛡️ CloudGuard IoT
### Intelligent IoT Security Monitoring & Incident Response

<p align="center">
  <strong>Prevent. Detect. Respond. Recover.</strong>
</p>

<p align="center">
  An AWS-based IoT security monitoring platform designed to detect threats, assess risks, manage security incidents, and support controlled incident response.
</p>

<p align="center">
  <a href="https://cloudguard.coreitgroup.org/dashboard">🌐 Live Dashboard</a>
</p>

---

## 📌 About The Project

**CloudGuard IoT** is an IoT security monitoring platform that helps organizations monitor connected devices, detect suspicious activities, assess security risks, and manage incidents through a centralized dashboard.

The platform combines IoT data collection, threat detection, risk assessment, incident management, and security notifications within a unified cloud-oriented solution.

## 🎯 Project Objectives

- Monitor IoT devices and their security status.
- Collect and analyze IoT security events.
- Detect suspicious activities and potential threats.
- Calculate risk scores and classify threat severity.
- Manage security incidents through a centralized dashboard.
- Support controlled incident response workflows.
- Notify the security team about important incidents.
- Maintain visibility into security activities and audit records.

## 🏗️ System Architecture

The main logical workflow of CloudGuard IoT:

```text
IoT Devices & Sensors
        |
        v
   MQTT Gateway
        |
        v
 M4 Detection Engine
    (Amazon EC2)
        |
        v
 Threat Detection
  Risk Assessment
 Event Correlation
        |
        v
 PostgreSQL Database
   (Amazon RDS)
        |
        v
 Incident Management
        |
        v
  Response Workflow
        |
        v
 Email Notifications
   (Amazon SES)
        |
        v
   Security Team
```

The Next.js dashboard provides a centralized interface for monitoring devices, events, incidents, and response actions.

## ☁️ AWS Services & Cloud Components

| Service / Component | Purpose |
|---|---|
| Amazon EC2 | Hosting the M4 Detection Engine |
| Amazon RDS | PostgreSQL database |
| Amazon SES | Email notifications and security alerts |
| Amazon CloudWatch | Monitoring and logs |
| AWS IAM | Identity and access management |
| MQTT | IoT device communication |
| Custom Domain | Public dashboard access |
| SSL/TLS | Secure communication |
| HTTPS | Encrypted web access |

> **Note:** The architecture describes the project's logical design and deployment components. Actual integration and operational status should be verified against the deployed environment.

## 🚀 Main Features

### 1. IoT Device Monitoring
- View registered devices.
- Monitor device status.
- Review device-related security information.
- Search and filter devices.

### 2. Threat Detection
- Analyze incoming security events.
- Identify suspicious activities.
- Assign risk scores.
- Classify events by severity.

### 3. Security Dashboard
- Security overview and KPI metrics.
- Event monitoring and filtering.
- Incident tracking.
- Device inventory.
- Response action monitoring.
- Audit logs.

### 4. Incident Response
- Create and manage security incidents.
- Review incident evidence and timelines.
- Approve or reject response actions.
- Track response status.
- Support simulated device isolation.

**Important:** Device isolation in the current MVP workflow is simulation-only. No real-world IoT device isolation or destructive AWS operation is performed.

### 5. Email Notifications
Amazon SES is included as the project's email notification component for security alerts.

### 6. Secure Access
The dashboard is accessed through a custom domain with SSL/TLS protection and HTTPS.

## 💻 Technology Stack

### Frontend
- Next.js 15
- React 19
- TypeScript
- Tailwind CSS

### Database
- PostgreSQL
- Drizzle ORM

### Cloud & Security
- Amazon EC2
- Amazon RDS
- Amazon SES
- Amazon CloudWatch
- AWS IAM
- MQTT
- SSL/TLS
- HTTPS

## 🌐 Live Application

Access the CloudGuard IoT dashboard:

**https://cloudguard.coreitgroup.org/dashboard**

The frontend supports demo mode with sample data. When demo fixtures are enabled, the interface displays a `DEMO DATA` indicator. Sample records should not be interpreted as live IoT telemetry.

## 📂 Repository Structure

```text
CloudGuard-IoT/
│
├── 01-System-Analysis/
│
├── API-and-Testing/
│
├── Architecture-and-Deployment/
│
├── Database-Design/
│
├── Frontend/
│
├── System-Behavior/
│
├── UI_UX/
│
└── README.md
```

For frontend-specific setup, routes, demo access, and integration details, see:

[`Frontend/README.md`](Frontend/README.md)

## ⚙️ Run Locally

### Requirements
- Node.js 20+
- npm

### Installation

```bash
git clone https://github.com/mohamed-fathiii/CloudGuard-IoT.git

cd CloudGuard-IoT/Frontend

npm install
```

### Start Development Server

```bash
npm run dev
```

Open:

```text
http://localhost:3100
```

### Available Commands

```bash
npm run dev
npm run typecheck
npm run build
npm start
```

## 🔐 Security Considerations

- Keep AWS credentials and database secrets outside source control.
- Never commit `.env` files or private keys.
- Apply least-privilege IAM permissions.
- Enforce authentication and authorization on the backend.
- Use HTTPS for secure dashboard communication.
- Keep simulated response actions separate from real device-control operations.

## 🧪 Testing & Quality

The project includes testing and validation activities across its modules.

The M5 Incident Response implementation includes:
- Automated tests using Vitest.
- Incident lifecycle tests.
- Response approval and rejection tests.
- Simulated response workflow tests.
- TypeScript type checking.
- Next.js production build validation.

## ⚠️ Current Limitations

- Some frontend functionality can operate using demo fixtures.
- Backend API contracts require confirmation during integration.
- Authentication and server-side RBAC require backend enforcement.
- Some demo response and audit behavior is maintained in memory.
- Device isolation is simulation-only.
- Full production readiness requires end-to-end integration and security validation.

## 👥 Project Team

CloudGuard IoT is developed collaboratively by a team working across:

- System Analysis
- Architecture & Deployment
- Database Design
- Frontend Development
- Backend APIs
- Testing & Incident Response

## 📜 Project Status

CloudGuard IoT is an ongoing academic cloud and IoT security project. Individual modules are developed and integrated through the project's GitHub repository.

---

<p align="center">
  <strong>CloudGuard IoT</strong><br/>
  Prevent. Detect. Respond. Recover.
</p>
