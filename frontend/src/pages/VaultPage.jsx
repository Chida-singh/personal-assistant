import { useState, useEffect } from "react";
import { apiGet, apiPost, vaultRequest } from "../api";
import {
  Trash2, Edit2, Eye, EyeOff, Copy, SortAsc, SortDesc, Clock, Lock, Unlock, ShieldCheck,
} from "lucide-react";

const VAULT_SESSION_KEY = "pa_vault_key";

const SORT_OPTIONS = [
  { value: "recent", label: "Recent", icon: Clock },
  { value: "az", label: "A → Z", icon: SortAsc },
  { value: "za", label: "Z → A", icon: SortDesc },
];

function getPasswordStrength(pw) {
  if (!pw) return null;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 2) return { label: "Weak", color: "var(--red)", pct: "33%" };
  if (score <= 3) return { label: "Fair", color: "var(--amber)", pct: "66%" };
  return { label: "Strong", color: "var(--green)", pct: "100%" };
}

export default function VaultPage() {
  const [initialized, setInitialized] = useState(null); // null = loading
  const [envUnlocked, setEnvUnlocked] = useState(false); // local-only .env auto-unlock
  const [vaultKey, setVaultKey] = useState(() => sessionStorage.getItem(VAULT_SESSION_KEY) || ""); // cleared on tab close or Lock
  const [masterInput, setMasterInput] = useState("");
  const [confirmInput, setConfirmInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [entries, setEntries] = useState([]);
  const [editingEntry, setEditingEntry] = useState(null);
  const [form, setForm] = useState({ service: "", username: "", password: "", url: "", notes: "", totp_secret: "" });
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [copied, setCopied] = useState(null);
  const [tick, setTick] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    if ((!vaultKey && !envUnlocked) || !entries.some((e) => e.totp_code)) return;
    const id = setInterval(() => {
      const nowSec = Math.floor(Date.now() / 1000);
      setTick(nowSec);
      if (nowSec % 30 === 0) {
        loadEntries(vaultKey);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [vaultKey, envUnlocked, entries.length]);

  useEffect(() => {
    apiGet("/api/vault/status", { maxAge: 0 })
      .then((res) => {
        const init = Boolean(res.initialized);
        const auto = Boolean(res.env_unlocked);
        setInitialized(init);
        setEnvUnlocked(auto);
        if (!init) {
          sessionStorage.removeItem(VAULT_SESSION_KEY);
          setVaultKey("");
        }
      })
      .catch(() => setAuthError("Failed to check vault status."));
  }, []);

  const loadEntries = async (key = vaultKey) => {
    try {
      const data = await vaultRequest("GET", "/api/vault", key);
      setEntries(data);
    } catch (err) {
      if (err?.status === 403 || String(err?.message).includes("403")) {
        sessionStorage.removeItem(VAULT_SESSION_KEY);
        setVaultKey("");
        setEnvUnlocked(false);
        setEntries([]);
      }
      console.error(err);
    }
  };

  useEffect(() => {
    if (initialized && (vaultKey || envUnlocked)) {
      loadEntries(vaultKey);
    }
  }, [initialized, vaultKey, envUnlocked]);

  const handleSetup = async (e) => {
    e.preventDefault();
    setAuthError("");
    if (masterInput.length < 4) return setAuthError("Use at least 4 characters.");
    if (masterInput !== confirmInput) return setAuthError("Passwords do not match.");

    setAuthBusy(true);
    try {
      await apiPost("/api/vault/setup", { master_password: masterInput });
      const key = masterInput;
      sessionStorage.setItem(VAULT_SESSION_KEY, key);
      setInitialized(true);
      setVaultKey(key);
      setMasterInput("");
      setConfirmInput("");
    } catch (err) {
      setAuthError(err.message || "Failed to set up vault.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUnlock = async (e) => {
    e.preventDefault();
    setAuthError("");
    if (!masterInput) return;

    setAuthBusy(true);
    try {
      await apiPost("/api/vault/unlock", { master_password: masterInput });
      const key = masterInput;
      sessionStorage.setItem(VAULT_SESSION_KEY, key);
      setVaultKey(key);
      setMasterInput("");
    } catch {
      setAuthError("Incorrect master password.");
    } finally {
      setAuthBusy(false);
    }
  };

  const lockVault = () => {
    sessionStorage.removeItem(VAULT_SESSION_KEY);
    setVaultKey("");
    setEntries([]);
    setVisiblePasswords({});
    setEditingEntry(null);
    setForm({ service: "", username: "", password: "", url: "", notes: "" });
    setSearch("");
  };

  const filteredEntries = entries
    .filter((e) =>
      e.service.toLowerCase().includes(search.toLowerCase()) ||
      (e.username || "").toLowerCase().includes(search.toLowerCase()) ||
      (e.notes || "").toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      if (sort === "az") return a.service.localeCompare(b.service);
      if (sort === "za") return b.service.localeCompare(a.service);
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return tb - ta;
    });

  const save = async () => {
    if (!form.service.trim() || !form.password.trim()) return;
    const isUpdate = !!editingEntry;
    const payload = { ...form };
    setEditingEntry(null);
    setForm({ service: "", username: "", password: "", url: "", notes: "", totp_secret: "" });

    try {
      if (isUpdate) {
        const resp = await vaultRequest("PUT", `/api/vault/${editingEntry.id}`, vaultKey, payload);
        setEntries((prev) => prev.map((e) => (e.id === editingEntry.id ? resp.entry : e)));
      } else {
        const resp = await vaultRequest("POST", "/api/vault", vaultKey, payload);
        setEntries((prev) => [resp.entry, ...prev]);
      }
    } catch {
      loadEntries();
    }
  };

  const del = async (id) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    try {
      await vaultRequest("DELETE", `/api/vault/${id}`, vaultKey);
    } catch {
      loadEntries();
    }
  };

  const edit = (entry) => {
    setEditingEntry(entry);
    setForm({
      service: entry.service,
      username: entry.username,
      password: entry.password,
      url: entry.url,
      notes: entry.notes,
      totp_secret: entry.totp_secret || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleVisibility = (id) => setVisiblePasswords((prev) => ({ ...prev, [id]: !prev[id] }));

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };

  // Loading state
  if (initialized === null) {
    return (
      <div className="page">
        <p className="page-subtitle">{authError || "Loading vault…"}</p>
      </div>
    );
  }

  // Setup or Unlock gate
  if (!initialized || (!vaultKey && !envUnlocked)) {
    return (
      <div className="page" style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "70vh" }}>
        <form
          className="card fade-in"
          onSubmit={initialized ? handleUnlock : handleSetup}
          style={{ width: "100%", maxWidth: 380, padding: 28 }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            {initialized ? <Lock size={20} color="var(--accent)" /> : <ShieldCheck size={20} color="var(--green)" />}
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
              {initialized ? "Unlock Vault" : "Set Master Password"}
            </h2>
          </div>
          <p style={{ fontSize: 13, color: "var(--text-1)", margin: "0 0 18px", lineHeight: 1.5 }}>
            {initialized
              ? "Enter your master password to decrypt your vault in memory."
              : "Encrypts your saved passwords at rest with Fernet. If you forget it, they cannot be recovered."}
          </p>

          <input
            autoFocus
            type="password"
            className="input"
            placeholder="Master password"
            value={masterInput}
            onChange={(e) => setMasterInput(e.target.value)}
            style={{ marginBottom: 10 }}
          />
          {!initialized && (
            <input
              type="password"
              className="input"
              placeholder="Confirm master password"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              style={{ marginBottom: 10 }}
            />
          )}

          {authError && (
            <div style={{ fontSize: 12, color: "var(--red)", marginBottom: 12 }}>{authError}</div>
          )}

          <button className="btn btn-primary" type="submit" disabled={authBusy} style={{ width: "100%", justifyContent: "center" }}>
            <Unlock size={14} /> {authBusy ? "Please wait…" : initialized ? "Unlock" : "Enable Encryption"}
          </button>
        </form>
      </div>
    );
  }

  const strength = getPasswordStrength(form.password);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Vault</h1>
          <p className="page-subtitle">
            {envUnlocked ? "Encrypted at rest · auto-unlocked via local .env" : "Encrypted at rest · unlocked in memory"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input className="input page-header-input" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
          {!envUnlocked && (
            <button className="btn btn-ghost" onClick={lockVault} title="Lock Vault">
              <Lock size={14} /> Lock
            </button>
          )}
        </div>
      </div>

      {/* Add/Edit Form */}
      <div className="card" style={{ padding: 20, marginBottom: 24 }}>
        <h3 style={{ margin: "0 0 14px", fontSize: 14, fontWeight: 600 }}>{editingEntry ? "Edit Password" : "Add Password"}</h3>
        <div className="responsive-grid-2" style={{ marginBottom: 10 }}>
          <input className="input" placeholder="Service (e.g. Gmail)" value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })} />
          <input className="input" placeholder="Username / Email" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          <div>
            <input className="input" placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} type="text" />
            {strength && (
              <div style={{ marginTop: 6 }}>
                <div style={{ height: 4, borderRadius: 4, background: "var(--bg-0)", overflow: "hidden" }}>
                  <div style={{ width: strength.pct, height: "100%", background: strength.color, transition: "width 150ms ease" }} />
                </div>
                <div style={{ fontSize: 11, color: strength.color, marginTop: 2 }}>{strength.label}</div>
              </div>
            )}
          </div>
          <input className="input" placeholder="URL (optional)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
        </div>
        <div className="responsive-grid-2" style={{ marginBottom: 10 }}>
          <input className="input" placeholder="Notes (optional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <input className="input" placeholder="2FA / TOTP Secret (optional, Base32)" value={form.totp_secret} onChange={(e) => setForm({ ...form, totp_secret: e.target.value })} />
        </div>
        <div className="page-header-actions">
          <button className="btn btn-primary" onClick={save}>{editingEntry ? "Update" : "Save"}</button>
          {editingEntry && (
            <button className="btn btn-ghost" onClick={() => { setEditingEntry(null); setForm({ service: "", username: "", password: "", url: "", notes: "", totp_secret: "" }); }}>
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Sort */}
      <div className="vault-sort-row">
        <span style={{ fontSize: 12, color: "var(--text-2)", marginRight: 2 }}>Sort:</span>
        {SORT_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = sort === opt.value;
          return (
            <button
              key={opt.value}
              onClick={() => setSort(opt.value)}
              className={active ? "btn btn-primary" : "btn btn-ghost"}
              style={{ padding: "4px 10px", fontSize: 12 }}
            >
              <Icon size={12} /> {opt.label}
            </button>
          );
        })}
        <span className="vault-sort-count">
          {filteredEntries.length} {filteredEntries.length === 1 ? "entry" : "entries"}
        </span>
      </div>

      {/* Entries */}
      {filteredEntries.length > 0 ? (
        <div className="vault-grid">
          {filteredEntries.map((entry) => (
            <div key={entry.id} className="card fade-in" style={{ padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15 }}>{entry.service}</div>
                  {entry.created_at && (
                    <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>
                      {new Date(entry.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: 4 }}>
                  <button className="btn btn-ghost" style={{ padding: 5, border: "none" }} onClick={() => edit(entry)}><Edit2 size={14} /></button>
                  <button className="btn btn-ghost" style={{ padding: 5, border: "none" }} onClick={() => del(entry.id)}><Trash2 size={14} /></button>
                </div>
              </div>

              {entry.username && <div style={{ fontSize: 13, color: "var(--text-1)", marginBottom: 6 }}>{entry.username}</div>}

              <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--bg-0)", padding: "6px 10px", borderRadius: 6, marginBottom: 8, border: "1px solid var(--border)" }}>
                <div style={{ flex: 1, fontFamily: "monospace", fontSize: 13, color: "var(--text-0)", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {visiblePasswords[entry.id] ? entry.password : "••••••••"}
                </div>
                <button className="btn btn-ghost" style={{ padding: 3, border: "none" }} onClick={() => toggleVisibility(entry.id)}>
                  {visiblePasswords[entry.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
                <button
                  className="btn btn-ghost"
                  style={{ padding: 3, border: "none", color: copied === entry.id ? "var(--green)" : undefined }}
                  onClick={() => copyToClipboard(entry.password, entry.id)}
                  title="Copy"
                >
                  <Copy size={14} />
                </button>
              </div>

              {entry.totp_code && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--bg-0)", padding: "6px 10px", borderRadius: 6, marginBottom: 8, border: "1px solid var(--border)" }}>
                  <span style={{ fontSize: 10, fontWeight: 600, color: "var(--text-2)", letterSpacing: 0.5 }}>2FA</span>
                  <div style={{ flex: 1, fontFamily: "monospace", fontSize: 14, fontWeight: 600, letterSpacing: 1.5, color: "var(--accent)" }}>
                    {entry.totp_code.slice(0, 3)} {entry.totp_code.slice(3)}
                  </div>
                  <span style={{ fontSize: 11, color: (30 - (tick % 30)) <= 5 ? "var(--red)" : "var(--text-2)", minWidth: 24, textAlign: "right" }}>
                    {30 - (tick % 30)}s
                  </span>
                  <button
                    className="btn btn-ghost"
                    style={{ padding: 3, border: "none", color: copied === `totp-${entry.id}` ? "var(--green)" : undefined }}
                    onClick={() => copyToClipboard(entry.totp_code, `totp-${entry.id}`)}
                    title="Copy 2FA code"
                  >
                    <Copy size={14} />
                  </button>
                </div>
              )}

              {entry.url && (
                <div style={{ fontSize: 12, marginBottom: 4 }}>
                  <a href={entry.url.startsWith("http") ? entry.url : `https://${entry.url}`} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", textDecoration: "none" }}>
                    {entry.url}
                  </a>
                </div>
              )}
              {entry.notes && <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 4 }}>{entry.notes}</div>}
            </div>
          ))}
        </div>
      ) : (
        <div className="chat-empty" style={{ marginTop: 60 }}>
          <div className="empty-mark" aria-hidden="true" />
          <div className="chat-empty-text">No passwords saved yet.</div>
        </div>
      )}
    </div>
  );
}
