import { useState, useEffect } from "react";
import { apiGet, apiUpload, apiDownloadBlob, invalidateCache, clearToken } from "../api";
import { Download, Upload } from "lucide-react";

export default function SettingsPage() {
  const [health, setHealth] = useState({ status: "checking…", llm_source: "checking…", storage: "checking…" });
  const [importMode, setImportMode] = useState("merge");
  const [backupStatus, setBackupStatus] = useState(null);
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
    setBackupStatus({ type: "info", text: "Preparing backup…" });
    try {
      const blob = await apiDownloadBlob("/api/backup/export");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `personal-assistant-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupStatus({ type: "success", text: "Backup downloaded." });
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

    if (importMode === "replace" && !confirm("Replace ALL existing data with this backup? This cannot be undone.")) {
      return;
    }

    setBusy(true);
    setBackupStatus({ type: "info", text: `Importing (${importMode})…` });
    try {
      const res = await apiUpload(`/api/backup/import?mode=${importMode}`, file);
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

      <div style={{ display: "grid", gap: 16, maxWidth: 560 }}>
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
          <p style={{ color: "var(--text-1)", fontSize: 13, marginBottom: 16 }}>
            Export all data (transactions, tasks, habits, notes, journal, vault, events) as a ZIP, or import to sync between local and online.
          </p>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
            <button className="btn btn-primary" onClick={handleExport} disabled={busy}>
              <Download size={14} /> Download Backup (.zip)
            </button>

            <label className="btn btn-outline" style={{ cursor: busy ? "not-allowed" : "pointer" }}>
              <Upload size={14} /> Import Backup
              <input type="file" accept=".zip" style={{ display: "none" }} onChange={handleImport} disabled={busy} />
            </label>

            <select
              className="input"
              value={importMode}
              onChange={(e) => setImportMode(e.target.value)}
              style={{ width: "auto", padding: "6px 10px", fontSize: 12 }}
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
