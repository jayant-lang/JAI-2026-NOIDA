# Product Requirements Document (PRD)

**Project Name:** Patch Agent & Fleet Update Management System (`RUST_AGENT`)  
**Document Version:** 1.0.0  
**Target Release:** v1.0 Production  
**Status:** Approved  
**Author:** Engineering & Product Architecture Team  
**Last Updated:** October 2026  

---

## 1. Executive Summary & Vision

### 1.1 Problem Statement
Modern Linux server environments running mission-critical workloads face a dangerous dilemma when applying package updates:
1. **Supply Chain & Tampering Risks:** Upstream package repositories or mirror caches can be compromised, leading to unverified or modified package binaries entering infrastructure.
2. **Brittle Update Processes:** System upgrades (`apt-get upgrade`) frequently introduce regressions, broken configurations, or incompatible shared libraries. Manual rollback across distributed nodes is slow, error-prone, and causes extended downtime.
3. **Lack of Centralized Audit & Verification:** Distributed nodes often operate with divergent patch levels without a single source of truth for validated release manifests.
4. **Disruptive Kernel/Systemd Updates:** Kernel and critical system library updates often require reboots, but operators lack clear visibility into which specific packages trigger reboot requirements.

### 1.2 Product Vision
`RUST_AGENT` is a lightweight, memory-efficient, automated Linux fleet patching and verification system. It pairs an on-host autonomous Rust agent with a central SaaS backend and an intuitive operator dashboard. The platform enables **zero-touch hash integrity verification**, **instant automated rollback on tampering/failure**, and **one-click fleet orchestration** with secure operator session validation.

---

## 2. Product Goals & Key Performance Indicators (KPIs)

| Objective | Metric / KPI | Target |
| :--- | :--- | :--- |
| **Tamper Resistance** | Verified package manifests against known official hashes | 100% of managed packages verified before final acceptance |
| **Self-Healing Recovery** | Mean Time to Recovery (MTTR) on hash mismatch or installation failure | < 30 seconds automated rollback |
| **Operational Visibility** | Host inventory discovery latency across thousands of installed packages | < 3 seconds per host scan |
| **System Footprint** | Host daemon memory and CPU utilization | < 25 MB RAM, < 1% idle CPU |
| **Operator Safety** | Prevent unauthorized or accidental update execution | 6-digit session verification code required for operator actions |

---

## 3. Target Audience & User Personas

### 3.1 Platform / DevOps Engineer (Persona: "DevOps Dave")
- **Role:** Responsible for server uptime, automated provisioning, and monthly patch cycles.
- **Needs:** Fast, automated vulnerability patching with guaranteed rollback if a package breaks application dependencies.
- **Pain Point:** Spending hours manually downgrading packages across staging and production when apt upgrades fail.

### 3.2 Security & Compliance Officer (Persona: "SecOps Sarah")
- **Role:** Ensures zero unauthorized binaries or compromised packages are deployed.
- **Needs:** Cryptographic manifest auditing of every binary installed on host filesystems against verified backend signatures.
- **Pain Point:** Lack of visibility into whether a host package came from a legitimate signed release or a compromised mirror.

### 3.3 IT Operations Administrator (Persona: "SysAdmin Sam")
- **Role:** Monitors daily alerts, scheduled reboots, and service health.
- **Needs:** A clean dashboard to view patch statuses, examine logs in real-time, inspect backup histories, and coordinate reboots safely.
- **Pain Point:** Unscheduled reboots caused by hidden kernel patch requirements.

---

## 4. User Journeys & Scenarios

```mermaid
journey
    title Operator Patch Management & Verification Journey
    section Inspection
      Open Web Dashboard: 5: SysAdmin
      Input 6-Digit Verification Code: 5: SysAdmin
      Scan Host Packages: 4: SysAdmin
      Review Outdated Packages: 4: SysAdmin
    section Execution
      Trigger Package Upgrade: 5: SysAdmin
      Auto-Capture Previous State: 5: Agent
      Download & Install Candidate: 4: Agent
    section Verification & Healing
      Compute Host Manifest SHA256: 5: Agent
      Verify against SaaS Hash: 5: Agent, SaaS Server
      Success (Hash Match): 5: Agent
      Fallback Auto-Rollback (Mismatch): 5: Agent
    section Lifecycle
      Reboot Countdown & Restart: 4: SysAdmin, Agent
```

### Scenario 1: Proactive Inventory Scanning
The operator accesses the dashboard, validates the session via the 6-digit code, and triggers **Scan Packages**. The agent interrogates the host Debian/Ubuntu package manager (`dpkg` and `apt`), categorizes packages as *up-to-date* or *update-available*, and returns version candidates.

### Scenario 2: Integrity-Verified Upgrade
The operator clicks **Upgrade** on a package (e.g., `openssl`). The agent:
1. Records the current version and transmits metadata backup to the central SaaS backend.
2. Performs the upgrade via `apt-get`.
3. Computes the composite SHA256 of all installed files.
4. Queries the SaaS backend for the official hash for that package and version.
5. Confirms integrity match and confirms the new version.

### Scenario 3: Automated Rollback on Tampering or Hash Mismatch
If a package is updated to a candidate whose composite file hash does not match the official backend signature (indicating corruption, mirror compromise, or unverified build):
1. The agent detects `hash_match == false`.
2. The agent automatically executes a downgrade command to reinstall the recorded `previous_version`.
3. The dashboard logs the incident and confirms system stability without manual human intervention.

---

## 5. Functional Requirements (FR)

### FR-1: Host Package Inventory & Status Discovery
- **FR-1.1:** The agent MUST discover all installed packages and versions using native system queries.
- **FR-1.2:** The agent MUST determine upgrade candidates by checking available repository versions (`apt list --upgradable`).
- **FR-1.3:** The agent MUST support package status filtering (`all`, `up-to-date`, `update-available`).
- **FR-1.4:** The dashboard MUST provide paginated browsing of inventory with search and status indicators.

### FR-2: Version Enumeration & Selection
- **FR-2.1:** The system MUST query repository archives (`apt-cache madison`) to present all available historical and candidate versions for any selected package.
- **FR-2.2:** Operators MUST be able to apply either the latest available release or a specifically selected version (including downgrades).

### FR-3: Pre-Upgrade State Capture & Backup Registration
- **FR-3.1:** Before any modification to an installed package, the agent MUST capture the exact currently installed package version.
- **FR-3.2:** The agent MUST persist backup metadata to the SaaS backend (`POST /api/backups`) including timestamp, package name, and backup strategy (`metadata-only`).
- **FR-3.3:** The agent MUST hydrate historical backup versions from the backend on startup and inventory scans so that previous versions persist across restarts.

### FR-4: Cryptographic Package Manifest Verification
- **FR-4.1:** Upon package installation, the agent MUST enumerate all installed files associated with the package (`dpkg -L`).
- **FR-4.2:** The agent MUST compute the composite SHA256 hash of all physical files belonging to the package.
- **FR-4.3:** The agent MUST query the SaaS backend (`GET /api/hash?package=...&version=...`) to retrieve the reference official SHA256 checksum.
- **FR-4.4:** If an official hash is configured, the system MUST compare the installed hash with the official hash.

### FR-5: Automated Self-Healing & Rollback
- **FR-5.1:** If the installed package SHA256 does not match the official backend hash, the agent MUST immediately trigger an automated rollback.
- **FR-5.2:** Rollback MUST invoke the package manager with `--allow-downgrades` targeting the previously captured version.
- **FR-5.3:** Rollback attempt details, status (`completed` or `failed`), and terminal output MUST be reported back in the API response and dashboard logs.

### FR-6: Kernel & System Reboot Detection & Orchestration
- **FR-6.1:** The agent MUST detect if a reboot is required by inspecting `/var/run/reboot-required` and tracking updates to core system packages (`linux-image`, `systemd`, `libc6`, `openssl`, etc.).
- **FR-6.2:** When reboot conditions are detected, the dashboard MUST display a persistent notification with a visual countdown timer.
- **FR-6.3:** The operator MUST be able to either trigger an immediate system reboot (`sudo reboot`) or cancel the automated countdown.

### FR-7: SaaS Authority for Hashes & Audit Metadata
- **FR-7.1:** The SaaS backend MUST act as a centralized, persistent store for official release hashes (`hashes.json`).
- **FR-7.2:** Operators MUST be able to seed or update official hashes via standard REST endpoints (`POST /api/hash`).
- **FR-7.3:** The SaaS backend MUST maintain an append-only audit trail of backup records across all agents (`backups.json`).

### FR-8: Interactive Web Dashboard & 6-Digit Session Security
- **FR-8.1:** The dashboard MUST provide a 6-digit session verification code banner at the top of the interface with instant clipboard copying and dynamic regeneration.
- **FR-8.2:** The dashboard MUST provide a dedicated verification input section at the bottom where operators enter the 6-digit code.
- **FR-8.3:** The verification section MUST give instant visual feedback (matching success vs mismatch error) and support keyboard navigation (<kbd>Enter</kbd> submit).
- **FR-8.4:** The dashboard MUST offer real-time streaming logs with a 2-second polling interval and log clearance functionality.

---

## 6. Non-Functional Requirements (NFR)

### 6.1 Performance & Resource Efficiency
- **NFR-1.1:** The agent daemon must run as a single compiled binary without external runtime dependencies (Python/Node not required on agent node).
- **NFR-1.2:** Idle memory consumption of the agent must remain under **30 MB**.
- **NFR-1.3:** HTTP response time for local agent status endpoints must be under **50 ms**.

### 6.2 Security & Integrity
- **NFR-2.1:** All shell commands constructed by the agent must strictly sanitize and escape package names to prevent command injection.
- **NFR-2.2:** Communication between the agent and SaaS backend must support cross-origin isolation and configurable endpoints.
- **NFR-2.3:** Elevated package management commands must run non-interactively (`DEBIAN_FRONTEND=noninteractive`) with dpkg lock timeouts to prevent blocking.

### 6.3 Reliability & Availability
- **NFR-3.1:** The SaaS server must persist state to disk (`dashboard/storage/*.json`) upon every write mutation to guarantee recovery after process restarts.
- **NFR-3.2:** If the SaaS server is temporarily unreachable, the agent must continue local package scanning and execution, gracefully reporting verification unavailability.

### 6.4 Usability & Design
- **NFR-4.1:** Clean, modern visual hierarchy with dark/warm palette tokens, responsive grid layout, and terminal simulation for log inspection.

---

## 7. Assumptions, Dependencies & Constraints

1. **Target Operating System:** Debian-based distributions (Debian 11+, Ubuntu 20.04/22.04/24.04 LTS).
2. **Package Manager Prerequisites:** System tools `dpkg`, `dpkg-query`, `apt`, `apt-get`, `apt-cache`, and `sha256sum` must be present.
3. **Execution Privileges:** Package upgrade and downgrade operations require root or `sudo` capabilities.
4. **Network Topology:** Supports both single-machine local test mode and two-machine split deployment (Backend CLI machine + Agent/Dashboard machine).

---

## 8. Release & Acceptance Criteria

- [x] Host package inventory scanning with update-availability flags.
- [x] Pre-upgrade backup metadata persistence on SaaS server.
- [x] Post-upgrade composite manifest SHA256 computation.
- [x] Automatic downgrade/rollback execution on hash mismatch.
- [x] Real-time terminal log viewer and backup metadata inspector.
- [x] Reboot detection with automated countdown and trigger.
- [x] Top 6-digit session code generation with bottom verification section.
- [x] Single-host and multi-host deployment scripts and documentation.
