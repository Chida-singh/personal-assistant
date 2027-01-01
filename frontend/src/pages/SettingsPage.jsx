import { useState, useEffect } from "react";
import { apiGet, apiUpload, apiDownloadBlob, invalidateCache, clearToken } from "../api";
import { Download, Upload } from "lucide-react";

const BACKUP_MODULES = [
  { id: "finance", label: "Finance" },
  { id: "todos", label: "Tasks" },
  { id: "habits", label: "Habits" },
  { id: "notes", label: "Notes" },
  { id: "events", label: "Calendar" },
  { id: "journal", label: "Journal" },
  { id: "happy_jar", label: "Happy Jar" },
  { id: "reflections", label: "Reflections" },
  { id: "vault", label: "Vault" },
];

const DEFAULT_MODULES = BACKUP_MODULES.filter((m) => m.id !== "vault").map((m) => m.id);

export default function SettingsPage() {
  const [health, setHealth] = useState({ status: "checking…", llm_source: "checking…", storage: "checking…" });
  const [importMode, setImportMode] = useState("merge");
  const [selectedModules, setSelectedModules] = useState(DEFAULT_MODULES);
  const [backupStatus, setBackupStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  const toggleModule = (id) => {
    setSelectedModules((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  };

  const modulesQuery = selectedModules.join(",");

  useEffect(() => {
    async function checkHealth() {
      try {
        const data = await apiGet("/api/health");
        setHealth(data);
      } catch {
        setHealth({ status: "offline", llm_source: "offline", storage: "unknown" });
      }
    }
    checkHealth();
  }, []);

  const handleExport = async () => {
    if (!selectedModules.length) {
      setBackupStatus({ type: "error", text: "Select at least one module to export." });
      return;
    }
    setBusy(true);
    setBackupStatus({ type: "info", text: "Preparing backup…" });
    try {
      const blob = await apiDownloadBlob(`/api/backup/export?modules=${encodeURIComponent(modulesQuery)}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const suffix = selectedModules.length === 1 ? selectedModules[0] : "backup";
      a.download = `personal-assistant-${suffix}-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupStatus({ type: "success", text: `Downloaded: ${selectedModules.join(", ")}.` });
    } catch (err) {
      setBackupStatus({ type: "error", text: `Export failed: ${err.message}` });
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!selectedModules.length) {
      setBackupStatus({ type: "error", text: "Select at least one module to import." });
      return;
    }

    if (
      importMode === "replace" &&
      !confirm(`Replace ALL existing data for (${selectedModules.join(", ")}) with this backup? This cannot be undone.`)
    ) {
      return;
    }

    setBusy(true);
    setBackupStatus({ type: "info", text: `Importing (${importMode}: ${selectedModules.join(", ")})…` });
    try {
      const res = await apiUpload(
        `/api/backup/import?mode=${importMode}&modules=${encodeURIComponent(modulesQuery)}`,
        file
      );
      invalidateCache();
      const summary = Object.entries(res.imported || {})
        .filter(([, count]) => count > 0)
        .map(([k, count]) => `${count} ${k}`)
        .join(", ");
      setBackupStatus({
        type: "success",
        text: summary ? `Imported (${res.mode}): ${summary}` : `Backup processed (${res.mode}) — all existing items updated.`,
      });
    } catch (err) {
      setBackupStatus({ type: "error", text: `Import failed: ${err.message}` });
    } finally {
      setBusy(false);
    }
  };

  const statusColor = health.status === "ok" ? "var(--green)" : "var(--red)";
  const llmColor = health.llm_source === "llama.cpp" || health.llm_source === "ollama"
    ? "var(--green)"
    : health.llm_source === "gemini"
    ? "var(--accent)"
    : "var(--red)";

  return (
    <div className="page">
      <h1 className="page-title">Settings</h1>
      <p className="page-subtitle">System status, backup & sync</p>

      <div className="settings-grid">
        {/* System Status Card */}
        <div className="card" style={{ padding: 24 }}>
          <div style={{ marginBottom: 20 }}>
            <div style={{ color: "var(--text-2)", fontSize: 11, fontWeight: 600, marginBottom: 6, letterSpacing: ".03em", textTransform: "uppercase" }}>
              AI Engine
            </div>
            <div style={{ color: llmColor, fontSize: 15, fontWeight: 600, textTransform: "uppercase" }}>
              {health.llm_source}
            </div>
            <div style={{ color: "var(--text-2)", fontSize: 12, marginTop: 3 }}>
              {health.llm_source === "llama.cpp"
                ? "Running locally via llama.cpp (RTX 5060 Ti)"
                : health.llm_source === "ollama"
                ? "Running locally via Ollama"
                : health.llm_source === "gemini"
                ? "Google Gemini Flash API"
                : "Offline — start llama-server, Ollama, or set GEMINI_API_KEY"}
            </div>
          </div>

          <div style={{ height: 1, background: "var(--border)", margin: "0 0 20px" }} />

          <div style={{ marginBottom: 20 }}>
            <div style={{ color: "var(--text-2)", fontSize: 11, fontWeight: 600, marginBottom: 6, letterSpacing: ".03em", textTransform: "uppercase" }}>
              Backend
            </div>
            <div style={{ color: statusColor, fontSize: 15, fontWeight: 600 }}>
              FastAPI ({health.status}) · SQLite ({health.storage})
            </div>
            <div style={{ color: "var(--text-2)", fontSize: 12, marginTop: 3 }}>
              Single process · optimized for 1 GB RAM
            </div>
          </div>

          <div style={{ height: 1, background: "var(--border)", margin: "0 0 20px" }} />

          <div>
            <div style={{ color: "var(--text-2)", fontSize: 11, fontWeight: 600, marginBottom: 8, letterSpacing: ".03em", textTransform: "uppercase" }}>
              Session
            </div>
            <button onClick={() => clearToken()} className="btn" style={{
              background: "rgba(239,68,68,.1)",
              color: "var(--red)",
              border: "1px solid rgba(239,68,68,.2)",
            }}>
              Sign Out
            </button>
          </div>
        </div>

        {/* Backup & Sync Card */}
        <div className="card" style={{ padding: 24 }}>
          <div style={{ color: "var(--text-2)", fontSize: 11, fontWeight: 600, marginBottom: 6, letterSpacing: ".03em", textTransform: "uppercase" }}>
            Backup & Sync
          </div>
          <p style={{ color: "var(--text-1)", fontSize: 13, marginBottom: 14 }}>
            Pick which modules to export or import. Vault is unchecked by default so local and VM encryption salts stay separate.
          </p>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            <button
              type="button"
              className={selectedModules.length === 1 && selectedModules[0] === "finance" ? "btn btn-primary" : "btn btn-ghost"}
              style={{ padding: "3px 10px", fontSize: 11 }}
              onClick={() => setSelectedModules(["finance"])}
            >
              Finance Only
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: "3px 10px", fontSize: 11 }}
              onClick={() => setSelectedModules(DEFAULT_MODULES)}
            >
              All (no Vault)
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: "3px 10px", fontSize: 11 }}
              onClick={() => setSelectedModules(BACKUP_MODULES.map((m) => m.id))}
            >
              All
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(115px, 1fr))", gap: 8, marginBottom: 16 }}>
            {BACKUP_MODULES.map((m) => {
              const checked = selectedModules.includes(m.id);
              return (
                <label
                  key={m.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12.5,
                    color: checked ? "var(--text-0)" : "var(--text-2)",
                    background: checked ? "var(--bg-2)" : "var(--bg-0)",
                    border: `1px solid ${checked ? "var(--border-active)" : "var(--border)"}`,
                    borderRadius: 6,
                    padding: "6px 10px",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleModule(m.id)}
                  />
                  <span>{m.label}</span>
                </label>
              );
            })}
          </div>

          <div className="form-row" style={{ marginBottom: 14 }}>
            <button className="btn btn-primary" onClick={handleExport} disabled={busy || !selectedModules.length}>
              <Download size={14} /> Download ZIP
            </button>

            <label className="btn btn-outline" style={{ cursor: busy || !selectedModules.length ? "not-allowed" : "pointer" }}>
              <Upload size={14} /> Import ZIP
              <input type="file" accept=".zip" style={{ display: "none" }} onChange={handleImport} disabled={busy || !selectedModules.length} />
            </label>

            <select
              className="input"
              value={importMode}
              onChange={(e) => setImportMode(e.target.value)}
              style={{ padding: "10px 12px", fontSize: 13 }}
              title="Import mode"
            >
              <option value="merge">Merge (keep existing)</option>
              <option value="replace">Replace all</option>
            </select>
          </div>

          {backupStatus && (
            <div className={`status-msg ${backupStatus.type}`}>{backupStatus.text}</div>
          )}
        </div>
      </div>
    </div>
  );
}
