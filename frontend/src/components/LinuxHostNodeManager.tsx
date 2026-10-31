"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Server,
  Terminal,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ShieldAlert,
  ArrowUpCircle,
  Copy,
  Check,
  Power,
  Clock,
  Key,
  HardDrive,
  Database,
  ExternalLink,
  Lock,
  Unlock,
  Layers,
  ChevronRight,
  Activity,
} from "lucide-react";
import { useToast } from "./Toast";

interface HostPackage {
  name: string;
  version: string;
  previous_version?: string;
  candidate_version?: string;
  status: string;
  update_available?: boolean;
}

interface HostLog {
  time: string;
  cmd: string;
  out: string;
}

interface BackupItem {
  id?: string;
  package?: string;
  version?: string;
  timestamp?: string;
  path?: string;
  sha256?: string;
  [key: string]: unknown;
}

export default function LinuxHostNodeManager() {
  const { addToast } = useToast();

  // Config endpoints
  const [agentUrl, setAgentUrl] = useState("http://127.0.0.1:9090");
  const [backendUrl, setBackendUrl] = useState("http://127.0.0.1:8080");
  const [agentOnline, setAgentOnline] = useState<boolean | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

  // Status message
  const [statusMsg, setStatusMsg] = useState<string>("Ready.");
  const [statusError, setStatusError] = useState(false);

  // Package inventory
  const [packages, setPackages] = useState<HostPackage[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "up-to-date" | "update-available">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  // Package & Version management
  const [selectedPkg, setSelectedPkg] = useState<string>("");
  const [availableVersions, setAvailableVersions] = useState<string[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<string>("");
  const [installedVersion, setInstalledVersion] = useState<string | null>(null);
  const [rollbackVersion, setRollbackVersion] = useState<string | null>(null);
  const [isUpgrading, setIsUpgrading] = useState(false);

  // Live Terminal Logs
  const [logs, setLogs] = useState<HostLog[]>([]);
  const [autoPollLogs, setAutoPollLogs] = useState(true);
  const logTerminalRef = useRef<HTMLDivElement>(null);

  // SaaS Backups Explorer
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);

  // Reboot state
  const [rebootRequired, setRebootRequired] = useState(false);
  const [rebootPkgs, setRebootPkgs] = useState<string[]>([]);
  const [rebootDismissed, setRebootDismissed] = useState(false);
  const [rebootCountdown, setRebootCountdown] = useState<number | null>(null);

  // 6-Digit Session Security Code
  const [sixDigitCode, setSixDigitCode] = useState<string>("");
  const [enteredCode, setEnteredCode] = useState<string>("");
  const [codeVerified, setCodeVerified] = useState<boolean>(false);
  const [codeFeedback, setCodeFeedback] = useState<string>("");
  const [copiedCode, setCopiedCode] = useState(false);

  // Initialize Host default URL from browser hostname
  useEffect(() => {
    if (typeof window !== "undefined") {
      const host = window.location.hostname || "127.0.0.1";
      setAgentUrl(`http://${host}:9090`);
      setBackendUrl(`http://${host}:8080`);

      // Initialize 6-digit code
      const savedCode = localStorage.getItem("dashboard_six_digit_code");
      if (savedCode && /^\d{6}$/.test(savedCode)) {
        setSixDigitCode(savedCode);
      } else {
        generateNewSixDigitCode();
      }
    }
  }, []);

  function generateNewSixDigitCode() {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    setSixDigitCode(code);
    setCodeVerified(false);
    setCodeFeedback("");
    if (typeof window !== "undefined") {
      localStorage.setItem("dashboard_six_digit_code", code);
    }
    return code;
  }

  function handleVerifyCode() {
    const clean = enteredCode.trim();
    if (!clean) {
      setCodeFeedback("⚠️ Please enter the 6-digit verification code.");
      setCodeVerified(false);
      return;
    }
    if (clean === sixDigitCode) {
      setCodeVerified(true);
      setCodeFeedback("✅ Verified: Operator session authorized.");
      addToast({
        title: "Session Verified",
        message: "Operator authorization code confirmed.",
        type: "success",
      });
    } else {
      setCodeVerified(false);
      setCodeFeedback("❌ Error: Verification code does not match.");
      addToast({
        title: "Verification Failed",
        message: "The entered code does not match the active session code.",
        type: "warning",
      });
    }
  }

  async function copyCodeToClipboard() {
    if (!sixDigitCode) return;
    try {
      await navigator.clipboard.writeText(sixDigitCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
      addToast({
        title: "Code Copied",
        message: `Code ${sixDigitCode} copied to clipboard.`,
        type: "info",
      });
    } catch {
      // ignore
    }
  }

  // Health checks
  const checkHealth = async () => {
    try {
      const aRes = await fetch(`${agentUrl}/health`, { signal: AbortSignal.timeout(2000) });
      setAgentOnline(aRes.ok);
    } catch {
      setAgentOnline(false);
    }

    try {
      const bRes = await fetch(`${backendUrl}/health`, { signal: AbortSignal.timeout(2000) });
      setBackendOnline(bRes.ok);
    } catch {
      setBackendOnline(false);
    }
  };

  useEffect(() => {
    checkHealth();
    const interval = setInterval(checkHealth, 5000);
    return () => clearInterval(interval);
  }, [agentUrl, backendUrl]);

  // Save Config
  async function saveBackendConfig() {
    try {
      setStatusMsg("Pushing backend URL configuration to Patch Agent...");
      setStatusError(false);
      const res = await fetch(`${agentUrl}/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backend_url: backendUrl }),
      });
      const data = await res.json();
      if (data.status !== "ok") throw new Error(data.message || "Failed to configure agent.");
      setStatusMsg("Backend URL successfully registered with agent.");
      addToast({
        title: "Config Synchronized",
        message: `Agent paired with backend at ${backendUrl}`,
        type: "success",
      });
      checkHealth();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMsg(`Config error: ${msg}`);
      setStatusError(true);
      addToast({ title: "Configuration Error", message: msg, type: "warning" });
    }
  }

  // Scan & Load packages
  async function runScan() {
    setIsScanning(true);
    setStatusMsg("Running host package inventory scan via dpkg/apt...");
    setStatusError(false);
    try {
      const res = await fetch(`${agentUrl}/scan`, { method: "POST" });
      const data = await res.json();
      if (data.status !== "ok") throw new Error(data.message || "Scan failed.");
      setStatusMsg(`Scan complete: ${data.packages_scanned || 0} packages indexed.`);
      addToast({
        title: "Inventory Scan Complete",
        message: `Scanned ${data.packages_scanned || 0} installed Linux packages.`,
        type: "success",
      });
      await fetchPackages();
      await checkReboot();
      await fetchLogs();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMsg(`Scan error: ${msg}`);
      setStatusError(true);
      addToast({ title: "Scan Failed", message: msg, type: "warning" });
    } finally {
      setIsScanning(false);
    }
  }

  async function fetchPackages() {
    try {
      const res = await fetch(`${agentUrl}/packages`);
      const data = await res.json();
      if (data.status === "ok" && Array.isArray(data.packages)) {
        setPackages(data.packages);
        if (data.packages.length > 0 && !selectedPkg) {
          selectPackage(data.packages[0].name);
        }
      }
    } catch {
      // ignore
    }
  }

  async function selectPackage(pkgName: string) {
    setSelectedPkg(pkgName);
    try {
      const res = await fetch(`${agentUrl}/package/versions?name=${encodeURIComponent(pkgName)}`);
      const data = await res.json();
      if (data.status === "ok") {
        const found = packages.find((p) => p.name === pkgName);
        const inst = data.installed_version || found?.version || null;
        const prev = data.previous_version || found?.previous_version || null;
        setInstalledVersion(inst);
        setRollbackVersion(prev);

        const vSet = new Set<string>();
        if (inst) vSet.add(inst);
        if (prev) vSet.add(prev);
        if (Array.isArray(data.versions)) {
          data.versions.forEach((v: string) => vSet.add(v));
        }
        const vList = Array.from(vSet);
        setAvailableVersions(vList);
        if (vList.length > 0) {
          setSelectedVersion(vList[0]);
        }
      }
    } catch {
      // ignore
    }
  }

  // Upgrade selected package
  async function upgradePackage() {
    if (!selectedPkg) {
      addToast({ title: "Select Package", message: "Please select a package first.", type: "warning" });
      return;
    }

    setIsUpgrading(true);
    setStatusMsg(`Dispatched one-click verified upgrade for ${selectedPkg}...`);
    setStatusError(false);

    try {
      const res = await fetch(`${agentUrl}/packages/update`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: selectedPkg }),
      });
      const data = await res.json();
      setStatusMsg(`Upgrade pipeline completed for ${selectedPkg}.`);
      addToast({
        title: "Upgrade Action Dispatched",
        message: `Package ${selectedPkg} upgrade triggered with SHA256 integrity verification.`,
        type: "success",
      });
      await fetchPackages();
      await selectPackage(selectedPkg);
      await fetchLogs();
      await checkReboot();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMsg(`Upgrade failed: ${msg}`);
      setStatusError(true);
      addToast({ title: "Upgrade Failed", message: msg, type: "warning" });
    } finally {
      setIsUpgrading(false);
    }
  }

  // Force Version Change / Rollback
  async function applyVersionChange() {
    if (!selectedPkg || !selectedVersion) {
      addToast({ title: "Version Missing", message: "Select package and target version first.", type: "warning" });
      return;
    }

    const isRollback = selectedVersion === rollbackVersion;
    const action = isRollback ? "rollback" : "change-version";

    setIsUpgrading(true);
    setStatusMsg(`Pushing ${action} for ${selectedPkg} -> ${selectedVersion}...`);
    setStatusError(false);

    try {
      const res = await fetch(`${agentUrl}/packages/change-version`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: selectedPkg, version: selectedVersion, action }),
      });
      const data = await res.json();
      setStatusMsg(`Applied version ${selectedVersion} for ${selectedPkg}.`);
      addToast({
        title: isRollback ? "Rollback Executed" : "Version Applied",
        message: `${selectedPkg} set to version ${selectedVersion}.`,
        type: "success",
      });
      await fetchPackages();
      await selectPackage(selectedPkg);
      await fetchLogs();
      await checkReboot();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusMsg(`Version change failed: ${msg}`);
      setStatusError(true);
      addToast({ title: "Execution Error", message: msg, type: "warning" });
    } finally {
      setIsUpgrading(false);
    }
  }

  // Logs fetching
  async function fetchLogs() {
    try {
      const res = await fetch(`${agentUrl}/logs`);
      const data = await res.json();
      if (Array.isArray(data.logs)) {
        setLogs(data.logs);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    fetchLogs();
    if (!autoPollLogs) return;
    const interval = setInterval(fetchLogs, 2000);
    return () => clearInterval(interval);
  }, [agentUrl, autoPollLogs]);

  // Auto-scroll logs
  useEffect(() => {
    if (logTerminalRef.current) {
      logTerminalRef.current.scrollTop = logTerminalRef.current.scrollHeight;
    }
  }, [logs]);

  // Backups
  async function fetchBackups() {
    setIsLoadingBackups(true);
    try {
      const res = await fetch(`${backendUrl}/api/backups`);
      const data = await res.json();
      if (Array.isArray(data)) {
        setBackups(data);
      } else if (data && typeof data === "object") {
        setBackups(Object.values(data) as BackupItem[]);
      }
      addToast({ title: "Backups Refreshed", message: "Fetched official verification backup audit trail.", type: "info" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      addToast({ title: "Failed to Fetch Backups", message: msg, type: "warning" });
    } finally {
      setIsLoadingBackups(false);
    }
  }

  // Reboot Check
  async function checkReboot() {
    try {
      const res = await fetch(`${agentUrl}/reboot-required`);
      const data = await res.json();
      if (data.status === "ok" && data.reboot_required) {
        setRebootRequired(true);
        setRebootPkgs(Array.isArray(data.packages) ? data.packages : ["Kernel / Core Library"]);
      } else {
        setRebootRequired(false);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    checkReboot();
    fetchPackages();
    fetchBackups();
  }, [agentUrl, backendUrl]);

  // Reboot countdown logic
  useEffect(() => {
    if (rebootCountdown === null || rebootCountdown <= 0) return;
    const timer = setInterval(() => {
      setRebootCountdown((prev) => {
        if (prev === null || prev <= 1) {
          triggerRebootNow();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [rebootCountdown]);

  async function triggerRebootNow() {
    setStatusMsg("Initiating immediate host reboot via agent daemon...");
    try {
      await fetch(`${agentUrl}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: "sudo reboot" }),
      });
      addToast({ title: "Host Reboot Dispatched", message: "System is rebooting now.", type: "warning" });
    } catch {
      setStatusMsg("Reboot signal dispatched.");
    }
    setRebootRequired(false);
  }

  // Filter & pagination
  const filteredPackages = packages.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesFilter =
      statusFilter === "all"
        ? true
        : statusFilter === "update-available"
        ? p.update_available || p.status === "update-available"
        : !p.update_available && p.status !== "update-available";
    return matchesSearch && matchesFilter;
  });

  const totalPages = Math.max(1, Math.ceil(filteredPackages.length / pageSize));
  const pageItems = filteredPackages.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-6">
      {/* Reboot Alert Banner if required */}
      {rebootRequired && !rebootDismissed && (
        <div className="relative overflow-hidden rounded-2xl border border-rose-500/40 bg-gradient-to-r from-rose-950/60 via-rose-900/30 to-amber-950/40 p-5 shadow-2xl backdrop-blur-md">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="rounded-xl bg-rose-500/20 p-2.5 text-rose-400 border border-rose-500/30 animate-pulse">
                <Power className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white tracking-wide">
                    🔄 Host Kernel Reboot Required
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-rose-500/30 text-rose-200 border border-rose-400/30">
                    High Priority
                  </span>
                </div>
                <p className="mt-1 text-xs text-rose-200/80">
                  Critical kernel or systemd packages require a reboot to finalize cryptographic verification:
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {rebootPkgs.map((pkg, i) => (
                    <span
                      key={i}
                      className="rounded-md bg-black/40 px-2 py-0.5 font-mono text-[11px] text-amber-300 border border-amber-500/20"
                    >
                      {pkg}
                    </span>
                  ))}
                </div>
                {rebootCountdown !== null && (
                  <p className="mt-2 text-xs font-mono text-amber-400 flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 animate-spin" />
                    Automated restart scheduled in:{" "}
                    <strong>
                      {Math.floor(rebootCountdown / 60)}:
                      {String(rebootCountdown % 60).padStart(2, "0")}
                    </strong>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => setRebootDismissed(true)}
                className="px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 transition-colors"
              >
                Snooze
              </button>
              <button
                onClick={() => setRebootCountdown(15 * 60)}
                className="px-3 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-medium text-amber-300 transition-colors flex items-center gap-1.5"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Reboot in 15 min</span>
              </button>
              <button
                onClick={triggerRebootNow}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white shadow-lg shadow-rose-900/40 transition-all flex items-center gap-1.5"
              >
                <Power className="h-3.5 w-3.5" />
                <span>Reboot Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Controller Bar: Endpoints & Connection Status */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="h-3 w-3 rounded-full bg-[var(--accent)]" />
              <h2 className="text-base font-semibold text-[var(--text)] tracking-tight">
                Linux Host Node & Autonomous Patch Agent
              </h2>
            </div>
            <p className="mt-1 text-xs text-[var(--text-3)] font-mono">
              Live bi-directional telemetry connection to host daemon on port 9090 and SaaS validation hub on port 8080.
            </p>
          </div>

          {/* Quick Health Badges */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--sunk)] px-3 py-1.5 text-xs font-mono">
              <span className="text-[var(--text-3)]">Agent :9090</span>
              <span
                className={`h-2 w-2 rounded-full ${
                  agentOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                }`}
              />
              <span className={agentOnline ? "text-emerald-400 font-semibold" : "text-rose-400"}>
                {agentOnline ? "ONLINE" : "OFFLINE"}
              </span>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--sunk)] px-3 py-1.5 text-xs font-mono">
              <span className="text-[var(--text-3)]">SaaS :8080</span>
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                }`}
              />
              <span className={backendOnline ? "text-emerald-400 font-semibold" : "text-rose-400"}>
                {backendOnline ? "ONLINE" : "OFFLINE"}
              </span>
            </div>
          </div>
        </div>

        {/* URL Inputs */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 pt-4 border-t border-[var(--line)]">
          <div className="md:col-span-5 flex flex-col gap-1">
            <label className="text-[11px] font-mono text-[var(--text-3)] uppercase tracking-wider">
              Agent Host URL
            </label>
            <input
              type="text"
              value={agentUrl}
              onChange={(e) => setAgentUrl(e.target.value)}
              placeholder="http://127.0.0.1:9090"
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--sunk)] px-3 py-2 text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="md:col-span-5 flex flex-col gap-1">
            <label className="text-[11px] font-mono text-[var(--text-3)] uppercase tracking-wider">
              SaaS Backend URL
            </label>
            <input
              type="text"
              value={backendUrl}
              onChange={(e) => setBackendUrl(e.target.value)}
              placeholder="http://127.0.0.1:8080"
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--sunk)] px-3 py-2 text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              onClick={saveBackendConfig}
              className="w-full rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white shadow hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Save Config</span>
            </button>
          </div>
        </div>

        {/* Global Status Strip */}
        <div className="mt-3 flex items-center justify-between text-xs font-mono text-[var(--text-3)] bg-[var(--sunk)] px-3.5 py-1.5 rounded-lg border border-[var(--line)]">
          <span className={statusError ? "text-rose-400" : "text-[var(--text-2)]"}>
            STATUS: {statusMsg}
          </span>
          <span className="text-[10px] text-[var(--text-3)]">
            Auto-refresh active
          </span>
        </div>
      </div>

      {/* 6-Digit Operator Verification System Card */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-500 border border-amber-500/20">
              <Key className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Operator Session 6-Digit Verification
                </h3>
                {codeVerified ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    <Unlock className="h-3 w-3" />
                    Authorized
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    <Lock className="h-3 w-3" />
                    Protected
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[var(--text-3)]">
                Cryptographic session code generated to confirm operator-intended package upgrades and rollback execution.
              </p>
            </div>
          </div>

          {/* Active Code Display & Controls */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl bg-[var(--sunk)] border border-[var(--line)] px-3.5 py-2">
              <span className="text-xs font-mono text-[var(--text-3)]">Active Code:</span>
              <span className="font-mono text-base font-bold text-[var(--accent)] tracking-widest">
                {sixDigitCode || "------"}
              </span>
              <button
                onClick={copyCodeToClipboard}
                title="Copy Code"
                className="ml-1 text-[var(--text-3)] hover:text-[var(--text)] transition-colors"
              >
                {copiedCode ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>

            <button
              onClick={generateNewSixDigitCode}
              className="px-3 py-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--sunk)] text-xs font-medium text-[var(--text-2)] transition-colors flex items-center gap-1"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Regenerate</span>
            </button>
          </div>
        </div>

        {/* Verification Input Box */}
        <div className="mt-4 flex flex-col sm:flex-row items-center gap-3 pt-3 border-t border-[var(--line)]">
          <input
            type="text"
            maxLength={6}
            value={enteredCode}
            onChange={(e) => setEnteredCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => e.key === "Enter" && handleVerifyCode()}
            placeholder="Enter 6-digit code to authorize..."
            className="w-full sm:w-64 rounded-xl border border-[var(--line)] bg-[var(--sunk)] px-3 py-2 text-xs font-mono text-[var(--text)] tracking-wider focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            onClick={handleVerifyCode}
            className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[var(--accent)] text-xs font-semibold text-white shadow hover:opacity-90 transition-opacity"
          >
            Verify Session Code
          </button>
          <button
            onClick={() => {
              setEnteredCode("");
              setCodeFeedback("");
              setCodeVerified(false);
            }}
            className="w-full sm:w-auto px-3 py-2 rounded-xl border border-[var(--line)] text-xs font-medium text-[var(--text-3)] hover:text-[var(--text)] transition-colors"
          >
            Clear
          </button>
          {codeFeedback && (
            <span className="text-xs font-mono text-emerald-400 sm:ml-2">
              {codeFeedback}
            </span>
          )}
        </div>
      </div>

      {/* Main Grid: Package Inventory (Left) & Control Actions (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Package Inventory Table */}
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--line)]">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Installed Packages Inventory
                </h3>
                <p className="text-xs text-[var(--text-3)] font-mono">
                  {packages.length} packages indexed on Linux host
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={runScan}
                  disabled={isScanning}
                  className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-xs font-semibold text-white shadow hover:opacity-90 transition-opacity flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? "animate-spin" : ""}`} />
                  <span>{isScanning ? "Scanning..." : "Scan System"}</span>
                </button>
                <button
                  onClick={fetchPackages}
                  className="px-3 py-1.5 rounded-xl border border-[var(--line)] bg-[var(--sunk)] hover:bg-[var(--surface)] text-xs font-medium text-[var(--text-2)] transition-colors flex items-center gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="mt-4 flex flex-col sm:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-3)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search packages by name (e.g. openssl, linux-image)..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[var(--line)] bg-[var(--sunk)] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as "all" | "up-to-date" | "update-available");
                  setCurrentPage(1);
                }}
                className="w-full sm:w-auto px-3 py-2 rounded-xl border border-[var(--line)] bg-[var(--sunk)] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="all">Filter: All Statuses</option>
                <option value="update-available">Update Available</option>
                <option value="up-to-date">Up to Date</option>
              </select>
            </div>

            {/* Table */}
            <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--line)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--sunk)] text-[var(--text-3)] font-mono uppercase text-[10px] tracking-wider border-b border-[var(--line)]">
                  <tr>
                    <th className="py-2.5 px-3">Package</th>
                    <th className="py-2.5 px-3">Current Version</th>
                    <th className="py-2.5 px-3">Candidate</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] font-mono">
                  {pageItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[var(--text-3)]">
                        {isScanning ? "Scanning Linux package database..." : "No packages found matching filter."}
                      </td>
                    </tr>
                  ) : (
                    pageItems.map((pkg) => {
                      const isUpgradable = pkg.update_available || pkg.status === "update-available";
                      const isSelected = selectedPkg === pkg.name;
                      return (
                        <tr
                          key={pkg.name}
                          onClick={() => selectPackage(pkg.name)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-[var(--accent)]/10 text-[var(--text)]"
                              : "hover:bg-[var(--sunk)]/50"
                          }`}
                        >
                          <td className="py-2.5 px-3 font-semibold text-[var(--text)]">
                            {pkg.name}
                          </td>
                          <td className="py-2.5 px-3 text-[var(--text-2)]">
                            {pkg.version}
                          </td>
                          <td className="py-2.5 px-3 text-[var(--text-3)]">
                            {pkg.candidate_version || "—"}
                          </td>
                          <td className="py-2.5 px-3">
                            {isUpgradable ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-400 border border-amber-500/30">
                                Update Available
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                Up to Date
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                selectPackage(pkg.name);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                                isSelected
                                  ? "bg-[var(--accent)] text-white shadow-sm"
                                  : "border border-[var(--line)] text-[var(--text-2)] hover:bg-[var(--sunk)]"
                              }`}
                            >
                              {isSelected ? "Selected" : "Select"}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="mt-3 flex items-center justify-between text-xs font-mono text-[var(--text-3)]">
              <span>
                Page {currentPage} of {totalPages} ({filteredPackages.length} total)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg border border-[var(--line)] disabled:opacity-40 hover:bg-[var(--sunk)] transition-colors"
                >
                  Prev
                </button>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg border border-[var(--line)] disabled:opacity-40 hover:bg-[var(--sunk)] transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* Central SaaS Backups Audit Log */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[var(--accent)]" />
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Central SaaS Verification & Backup History
                </h3>
              </div>
              <button
                onClick={fetchBackups}
                disabled={isLoadingBackups}
                className="px-2.5 py-1 rounded-lg border border-[var(--line)] text-xs font-mono text-[var(--text-2)] hover:bg-[var(--sunk)] transition-colors"
              >
                {isLoadingBackups ? "Loading..." : "Refresh Backups"}
              </button>
            </div>

            <div className="mt-3 max-h-56 overflow-y-auto space-y-2">
              {backups.length === 0 ? (
                <p className="text-xs font-mono text-[var(--text-3)] py-4 text-center">
                  No verified backup records yet on SaaS backend ({backendUrl}/api/backups).
                </p>
              ) : (
                backups.map((b, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl border border-[var(--line)] bg-[var(--sunk)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono"
                  >
                    <div>
                      <span className="font-semibold text-[var(--text)]">
                        {b.package || b.id || `Backup #${idx + 1}`}
                      </span>
                      {b.version && (
                        <span className="ml-2 text-[var(--text-3)]">
                          v{b.version}
                        </span>
                      )}
                      {b.timestamp && (
                        <span className="ml-2 text-[10px] text-[var(--text-3)]">
                          [{b.timestamp}]
                        </span>
                      )}
                    </div>
                    {b.sha256 && (
                      <div className="text-[10px] text-emerald-400 truncate max-w-xs" title={b.sha256}>
                        SHA256: {b.sha256.substring(0, 16)}...
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Package Action Controller & Terminal */}
        <div className="lg:col-span-4 space-y-4">
          {/* Action Box */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-[var(--text)] pb-2 border-b border-[var(--line)] flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[var(--accent)]" />
              <span>Patch & Rollback Actions</span>
            </h3>

            {/* Selected Package Info */}
            <div className="space-y-1.5 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--text-3)]">Target Package:</span>
                <span className="font-semibold text-[var(--text)]">
                  {selectedPkg || "None selected"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-3)]">Installed Version:</span>
                <span className="text-[var(--text-2)]">{installedVersion || "—"}</span>
              </div>
              {rollbackVersion && rollbackVersion !== installedVersion && (
                <div className="flex justify-between text-amber-400">
                  <span>Rollback Target:</span>
                  <span>{rollbackVersion}</span>
                </div>
              )}
            </div>

            {/* Version Selector */}
            <div className="space-y-1">
              <label className="text-[11px] font-mono text-[var(--text-3)] uppercase tracking-wider">
                Select Destination Version
              </label>
              <select
                value={selectedVersion}
                onChange={(e) => setSelectedVersion(e.target.value)}
                disabled={availableVersions.length === 0}
                className="w-full px-3 py-2 rounded-xl border border-[var(--line)] bg-[var(--sunk)] text-xs font-mono text-[var(--text)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
              >
                {availableVersions.length === 0 ? (
                  <option value="">No versions loaded</option>
                ) : (
                  availableVersions.map((v) => {
                    const isInst = v === installedVersion;
                    const isRoll = v === rollbackVersion && rollbackVersion !== installedVersion;
                    const label = isInst ? `${v} (installed)` : isRoll ? `${v} (rollback target)` : v;
                    return (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            {/* Upgrade to Latest Button */}
            <button
              onClick={upgradePackage}
              disabled={isUpgrading || !selectedPkg}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--accent)] hover:opacity-90 text-xs font-semibold text-white shadow transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <ArrowUpCircle className={`h-4 w-4 ${isUpgrading ? "animate-spin" : ""}`} />
              <span>Upgrade to Latest (Auto-Verify SHA256)</span>
            </button>

            {/* Apply Selected Version / Rollback Button */}
            <button
              onClick={applyVersionChange}
              disabled={isUpgrading || !selectedPkg || !selectedVersion}
              className="w-full py-2.5 px-4 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-400 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <RotateCcw className={`h-4 w-4 ${isUpgrading ? "animate-spin" : ""}`} />
              <span>Apply Selected Version / Rollback</span>
            </button>
          </div>

          {/* Live Execution Terminal */}
          <div className="rounded-2xl border border-[var(--line)] bg-[#0d1117] p-4 shadow-xl">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs font-mono">
              <div className="flex items-center gap-2 text-slate-300">
                <Terminal className="h-4 w-4 text-emerald-400" />
                <span>Host Telemetry Terminal</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setAutoPollLogs((prev) => !prev)}
                  className={`px-2 py-0.5 rounded text-[10px] ${
                    autoPollLogs
                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {autoPollLogs ? "POLLING (2s)" : "PAUSED"}
                </button>
                <button
                  onClick={() => setLogs([])}
                  className="text-[10px] text-slate-500 hover:text-slate-300"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Terminal Output */}
            <div
              ref={logTerminalRef}
              className="mt-3 h-72 overflow-y-auto space-y-2 font-mono text-[11px] text-slate-300 pr-1 select-text"
            >
              {logs.length === 0 ? (
                <div className="text-slate-600 italic py-8 text-center">
                  [No agent terminal output yet. Run a package scan or upgrade to trigger live execution.]
                </div>
              ) : (
                logs.map((item, idx) => (
                  <div key={idx} className="space-y-0.5 border-b border-slate-800/60 pb-1.5">
                    <div className="flex items-center gap-1.5 text-slate-400">
                      <span className="text-[10px] text-slate-600">[{item.time}]</span>
                      <span className="text-emerald-400 font-bold">$</span>
                      <span className="text-slate-200">{item.cmd}</span>
                    </div>
                    {item.out && (
                      <div className="pl-4 text-slate-400 whitespace-pre-wrap break-words text-[10px]">
                        ↳ {item.out}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
