# Technical Requirements Document (TRD)

**Project Name:** Patch Agent & Fleet Update Management System (`RUST_AGENT`)  
**Document Version:** 1.0.0  
**Status:** Approved  
**Author:** Lead Systems Architect & Core Engineering Team  
**Last Updated:** October 2026  

---

## 1. System Architecture Overview

The `RUST_AGENT` system is a distributed patch management and integrity verification architecture composed of three decoupled components:

1. **Host Agent (`patch-agent`):** A native, multi-threaded Rust daemon listening on port `9090` that interfaces with the host Linux operating system's package subsystem (`dpkg`, `apt`, `sh`), executes updates, and performs file-level cryptographic hashing.
2. **SaaS Central Backend (`saas_server`):** A lightweight Rust web service on port `8080` managing persistent backup metadata records and canonical package release SHA256 hashes.
3. **Web Dashboard (`dashboard`):** An asynchronous Single Page Application (SPA) served via a lightweight HTTP server on port `5173` providing fleet control, real-time log streaming, and operator session validation.

```mermaid
graph TB
    subgraph Machine_A ["SaaS Server Node (CLI Machine)"]
        SS["saas_server (Rust)<br/>Port: 8080"]
        DB_B[("backups.json")]
        DB_H[("hashes.json")]
        SS --> DB_B
        SS --> DB_H
    end

    subgraph Machine_B ["Managed Node (GUI / Host)"]
        UI["Web Dashboard (SPA)<br/>Port: 5173"]
        AG["patch-agent (Rust)<br/>Port: 9090"]
        PKG["Debian/Ubuntu OS<br/>(dpkg / apt / systemd)"]

        UI -- "REST / JSON<br/>(Scan, Upgrade, Logs)" --> AG
        UI -- "Verify Endpoints<br/>(Config)" --> SS
        AG -- "1. Pre-update Backup<br/>POST /api/backups" --> SS
        AG -- "2. Hash Verification<br/>GET /api/hash" --> SS
        AG -- "Command Execution<br/>(apt-get, dpkg-query)" --> PKG
    end
```

---

## 2. Component Specifications

### 2.1 Host Agent (`patch-agent`)

- **Language / Runtime:** Rust (2021 Edition), compiled with release optimizations (`opt-level = "z"`, `lto = true`, `strip = true`).
- **Network Interface:** `std::net::TcpListener` bound to `127.0.0.1:9090` (or `0.0.0.0:9090`).
- **Concurrency Model:** Multi-threaded worker model using `std::thread::spawn` per incoming TCP connection. Shared state guarded by `Arc<Mutex<AgentState>>`.
- **In-Memory State (`AgentState`):**
  - `logs: VecDeque<LogEntry>` (Ring buffer capped at 100 entries).
  - `history: VecDeque<String>` (Command execution history capped at 100 entries).
  - `packages: Vec<PackageInfo>` (Cached package inventory with update availability).
  - `config: AgentConfig` (Runtime-configurable `backend_url`).
- **Host Execution Subsystem:**
  - Invokes `sh -c "<command>"` via `std::process::Command`.
  - Captures and splits standard output and standard error.
  - Sanitizes package strings with `shell_escape_single` to protect against command injection vulnerabilities.

### 2.2 Central SaaS Backend (`saas_server`)

- **Language / Runtime:** Rust (2021 Edition).
- **Network Interface:** `std::net::TcpListener` bound to `127.0.0.1:8080`.
- **Storage Subsystem:**
  - File-backed persistence in `dashboard/storage/`.
  - `backups.json`: JSON array storing chronological package backup metadata entries.
  - `hashes.json`: Key-value JSON map indexing packages by key `"{package}@{version}"` mapped to expected SHA256 string.
- **Thread Safety:** State stored in `Arc<Mutex<ServerState>>` with atomic synchronous disk writes upon any mutating POST operation.

### 2.3 Web Dashboard (`dashboard`)

- **Frontend Tech Stack:** Vanilla HTML5, Modern CSS custom properties (Design Tokens), Vanilla ES6+ JavaScript.
- **Server:** Served via Python HTTP module (`python3 -m http.server 5173`) or Nginx.
- **Interactive Verification Subsystem:**
  - **Top Banner:** Generates and presents a high-contrast 6-digit random code (`Math.floor(100000 + Math.random() * 900000)`), stored in `localStorage` across page reloads. Includes instant copy-to-clipboard functionality.
  - **Bottom Card:** Validates operator input against the active 6-digit session code, enforcing numeric-only 6-character constraints with instant feedback.
- **Log Streaming Engine:** Asynchronous background polling every 2,000 ms against `GET /logs` with terminal-style rendering.
- **Reboot Countdown System:** Polls `GET /reboot-required` and manages interactive modal overlays with automated countdown timers before dispatching reboot commands.

---

## 3. Cryptographic Verification & Rollback Engine

The integrity verification pipeline ensures no package binary is permanently applied if its checksum deviates from the SaaS authority.

```mermaid
sequenceDiagram
    autonumber
    actor Operator as Web Dashboard
    participant Agent as patch-agent (:9090)
    participant SaaS as saas_server (:8080)
    participant OS as Linux (apt/dpkg)

    Operator->>Agent: POST /packages/update { "name": "openssl" }
    Agent->>OS: dpkg-query -W -f='${Version}' "openssl"
    OS-->>Agent: Returns previous_version (e.g., 3.0.2-0ubuntu1.10)
    
    Agent->>SaaS: POST /api/backups { package, previous_version, strategy: "metadata-only" }
    SaaS-->>Agent: Backup registered (stored: true)
    
    Agent->>OS: DEBIAN_FRONTEND=noninteractive apt-get install -y --only-upgrade "openssl"
    OS-->>Agent: Installation output
    
    Agent->>OS: dpkg -L "openssl" | sha256sum | awk '{print $1}'
    OS-->>Agent: Returns installed_sha256
    
    Agent->>SaaS: GET /api/hash?package=openssl&version=3.0.2-0ubuntu1.20
    SaaS-->>Agent: Returns expected_sha256
    
    alt Hash Matches (expected == installed)
        Agent-->>Operator: 200 OK (status: "ok", rollback: { attempted: false })
    else Hash Mismatch OR Compromised Package
        Note over Agent,OS: AUTOMATED SELF-HEALING ROLLBACK TRIGGERED
        Agent->>OS: apt-get -o DPkg::Lock::Timeout=120 --allow-downgrades install -y "openssl=3.0.2-0ubuntu1.10"
        OS-->>Agent: Rollback output
        Agent-->>Operator: 200 OK (status: "ok", rollback: { attempted: true, status: "completed" })
    end
```

### 3.1 Manifest Hash Calculation Algorithm
The agent computes an overall hash of all installed physical files belonging to a package:
```bash
dpkg -L "<package>" 2>/dev/null | while read -r f; do [ -f "$f" ] && sha256sum "$f"; done | sort | sha256sum | awk '{print $1}'
```
1. `dpkg -L`: Lists all filesystem paths associated with the Debian package.
2. `[ -f "$f" ]`: Filters out directories, symlinks, and sockets, operating solely on regular physical files.
3. `sort`: Ensures deterministic ordering regardless of filesystem traversal order.
4. `sha256sum`: Produces a final composite SHA256 signature representing the exact package state.

---

## 4. API Specifications & Data Contracts

### 4.1 Host Agent Endpoints (`patch-agent` - Port 9090)

#### `GET /health`
- **Description:** Verifies agent process health.
- **Response (200 OK):**
```json
{
  "status": "ok",
  "service": "agent"
}
```

#### `POST /scan`
- **Description:** Scans host packages and updates cached inventory.
- **Response (200 OK):**
```json
{
  "status": "ok",
  "packages_scanned": 1284
}
```

#### `GET /packages`
- **Description:** Returns all scanned packages with installed, previous, and candidate versions.
- **Response (200 OK):**
```json
{
  "status": "ok",
  "packages": [
    {
      "name": "openssl",
      "version": "3.0.2-0ubuntu1.10",
      "previous_version": null,
      "candidate_version": "3.0.2-0ubuntu1.20",
      "update_available": true,
      "status": "update-available"
    }
  ]
}
```

#### `GET /package/versions?name={package}`
- **Description:** Queries `apt-cache madison` to discover all available versions in repositories.
- **Response (200 OK):**
```json
{
  "status": "ok",
  "package": "openssl",
  "installed_version": "3.0.2-0ubuntu1.10",
  "previous_version": null,
  "versions": [
    "3.0.2-0ubuntu1.10",
    "3.0.2-0ubuntu1.20",
    "3.0.2-0ubuntu1.2"
  ]
}
```

#### `POST /packages/update`
- **Description:** Triggers safe upgrade of a package with backup and hash verification.
- **Request Body:**
```json
{ "name": "openssl" }
```
- **Response (200 OK):**
```json
{
  "status": "ok",
  "action": "upgrade",
  "package": "openssl",
  "previous_version": "3.0.2-0ubuntu1.10",
  "current_version": "3.0.2-0ubuntu1.20",
  "backup": {
    "strategy": "metadata-only",
    "dashboard_store": "stored"
  },
  "verification": {
    "expected_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "installed_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "hash_match": true,
    "note": "official hash verification activates when backend provides package+version hash"
  },
  "rollback": {
    "attempted": false,
    "status": "not-needed"
  },
  "update_output": "Setting up openssl (3.0.2-0ubuntu1.20) ..."
}
```

#### `POST /packages/change-version`
- **Description:** Installs a specific target version (upgrade or downgrade) with `--allow-downgrades`.
- **Request Body:**
```json
{
  "name": "openssl",
  "version": "3.0.2-0ubuntu1.10",
  "action": "downgrade"
}
```

#### `POST /config`
- **Description:** Reconfigures the agent's target SaaS backend URL.
- **Request Body:**
```json
{ "backend_url": "http://192.168.1.100:8080" }
```

#### `GET /reboot-required`
- **Description:** Checks `/var/run/reboot-required` and inspects installed packages against reboot-sensitive criteria.
- **Response (200 OK):**
```json
{
  "status": "ok",
  "reboot_required": true,
  "packages": [
    "linux-image-5.15.0-105-generic",
    "systemd"
  ]
}
```

#### `GET /logs`
- **Description:** Returns chronological ring buffer log entries.
- **Response (200 OK):**
```json
{
  "logs": [
    {
      "time": "14:22:01",
      "cmd": "scan",
      "out": "scanned 1284 packages"
    }
  ]
}
```

---

### 4.2 SaaS Backend Endpoints (`saas_server` - Port 8080)

#### `GET /api/backups` & `GET /api/backups?package={name}`
- **Description:** Retrieves all backup records or queries the latest backup for a specific package.
- **Response (200 OK):**
```json
{
  "package": "openssl",
  "backup": {
    "package": "openssl",
    "previous_version": "3.0.2-0ubuntu1.10",
    "captured_at": "14:20:10",
    "backup_strategy": "metadata-only",
    "stored_at": "1779991200"
  }
}
```

#### `POST /api/backups`
- **Description:** Registers pre-upgrade package state.
- **Request Body:**
```json
{
  "package": "openssl",
  "previous_version": "3.0.2-0ubuntu1.10",
  "captured_at": "14:20:10",
  "backup_strategy": "metadata-only"
}
```

#### `GET /api/hash?package={name}&version={version}`
- **Description:** Retrieves the official pre-seeded SHA256 for a given package and version.
- **Response (200 OK):**
```json
{
  "package": "openssl",
  "version": "3.0.2-0ubuntu1.20",
  "sha256": "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9"
}
```

#### `POST /api/hash`
- **Description:** Registers an authoritative release hash in the SaaS authority.
- **Request Body:**
```json
{
  "package": "openssl",
  "version": "3.0.2-0ubuntu1.20",
  "sha256": "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9"
}
```

---

## 5. Security Architecture & Threat Modeling

| Threat Vector | Mitigation Strategy Implemented |
| :--- | :--- |
| **Command Injection via Package Name** | Package names are escaped using `shell_escape_single()` replacing `"` with `\"`. Input parameters undergo whitespace trimming and strict string decomposition. |
| **Package Tampering / Mirror Spoofing** | Manifest file hashing computes physical disk contents and matches against immutable SaaS store. Discrepancies abort the upgrade and initiate instant rollback. |
| **Package Manager Deadlocks** | Non-interactive environment variables (`DEBIAN_FRONTEND=noninteractive`) and DPkg lock timeouts (`-o DPkg::Lock::Timeout=120`) prevent blocking on prompts or file locks. |
| **Unauthorized Operator Triggering** | Web Dashboard enforces a dual-control 6-digit session verification code workflow to confirm operator intent before sensitive actions. |
| **Cross-Origin Resource Sharing (CORS)** | Agent and Backend issue explicit CORS headers (`Access-Control-Allow-Origin: *`, `Methods: GET, POST, OPTIONS`) with dedicated HTTP `OPTIONS` pre-flight handlers. |

---

## 6. Deployment Topologies & Operational Runbooks

### 6.1 Topology 1: Single-Node All-In-One (Local / Staging)
All three services run on a single Linux machine.
- Orchestration script: `deploy/run_local.sh`
- Teardown script: `deploy/stop_local.sh`
- Endpoints:
  - SaaS Backend: `http://127.0.0.1:8080`
  - Patch Agent: `http://127.0.0.1:9090`
  - Dashboard: `http://127.0.0.1:5173/index.html`

### 6.2 Topology 2: Distributed Multi-Node (Production Fleet)
- **Machine A (Central Server):** Hosts `saas_server`. Only port `8080` is exposed to managed hosts.
- **Machine B...N (Managed Node):** Runs `patch-agent` as a `systemd` daemon.
  - Configure backend link via:
    ```bash
    curl -X POST http://127.0.0.1:9090/config \
      -H "Content-Type: application/json" \
      -d '{"backend_url":"http://<MACHINE_A_IP>:8080"}'
    ```

### 6.3 Systemd Service Configuration (Recommended Production Setup)
```ini
[Unit]
Description=Patch Agent Daemon
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/rust-agent
ExecStart=/opt/rust-agent/target/release/patch-agent
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

---

## 7. Storage & File Formats

### 7.1 `dashboard/storage/hashes.json`
```json
{
  "openssl@3.0.2-0ubuntu1.20": "b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9"
}
```

### 7.2 `dashboard/storage/backups.json`
```json
[
  {
    "package": "openssl",
    "previous_version": "3.0.2-0ubuntu1.10",
    "captured_at": "14:20:10",
    "backup_strategy": "metadata-only",
    "stored_at": "1779991200"
  }
]
```
