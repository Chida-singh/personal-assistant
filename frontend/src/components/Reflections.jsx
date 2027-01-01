import { useState, useEffect } from "react";
import { apiGet, apiPost, apiDelete } from "../api";
import { Plus, Trash2, Search } from "lucide-react";

const STARTER_PROMPTS = [
  "What drained my energy recently?",
  "What gave me energy recently?",
  "What pattern am I repeating?",
  "What am I avoiding right now?",
  "What actually mattered this week?",
];

export default function Reflections() {
  const [reflections, setReflections] = useState([]);
  const [savedPrompts, setSavedPrompts] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [filterPrompt, setFilterPrompt] = useState("all");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (p = filterPrompt, q = search) => {
    try {
      const params = new URLSearchParams();
      if (p && p !== "all") params.set("prompt", p);
      if (q.trim()) params.set("search", q.trim());
      const data = await apiGet(`/api/reflections?${params}`, { maxAge: 0 });
      setReflections(data.reflections || []);
      setSavedPrompts(data.prompts || []);
    } catch {}
  };

  useEffect(() => {
    const timer = setTimeout(() => load(filterPrompt, search), 200);
    return () => clearTimeout(timer);
  }, [filterPrompt, search]);

  const save = async (e) => {
    e.preventDefault();
    if (!prompt.trim() || !content.trim() || busy) return;
    setBusy(true);
    try {
      await apiPost("/api/reflections", {
        prompt: prompt.trim(),
        content: content.trim(),
        date,
        tags: tags.trim(),
      });
      setContent("");
      setTags("");
      setStatus("Saved");
      setTimeout(() => setStatus(""), 2000);
      load(filterPrompt, search);
    } catch {
      setStatus("Error saving");
    } finally {
      setBusy(false);
    }
  };

  const del = async (id) => {
    if (!confirm("Delete this reflection?")) return;
    try {
      await apiDelete(`/api/reflections/${id}`);
      load(filterPrompt, search);
    } catch {}
  };

  const allPromptChips = Array.from(new Set([...STARTER_PROMPTS, ...savedPrompts]));

  return (
    <div className="fade-in">
      {/* Write a reflection */}
      <form className="card" onSubmit={save} style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-0)" }}>New Reflection</div>
          <input
            type="date"
            className="input"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            style={{ width: "auto", padding: "4px 8px", fontSize: 12 }}
          />
        </div>

        <input
          className="input"
          placeholder="Prompt or heading (e.g. What pattern am I repeating?)"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          style={{ width: "100%", marginBottom: 8 }}
        />

        {/* Quick starter/reused prompts */}
        <div className="todo-pill-row" style={{ marginBottom: 12 }}>
          {allPromptChips.slice(0, 6).map((p) => (
            <button
              key={p}
              type="button"
              className={`todo-opt-pill${prompt === p ? " active" : ""}`}
              style={{ fontSize: 11, padding: "4px 9px" }}
              onClick={() => setPrompt(p)}
            >
              {p}
            </button>
          ))}
        </div>

        <textarea
          className="input"
          rows={5}
          placeholder="Reflect honestly…"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          style={{ width: "100%", marginBottom: 12, lineHeight: 1.6, minHeight: 110 }}
        />

        <div className="journal-bottom-row">
          <input
            className="input"
            placeholder="Tags (comma-separated, e.g. focus, habits, stress)"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
          <div className="journal-save-row">
            {status && <span style={{ fontSize: 12, color: "var(--green)" }}>{status}</span>}
            <button type="submit" className="btn btn-primary" disabled={busy || !prompt.trim() || !content.trim()}>
              <Plus size={14} /> Save
            </button>
          </div>
        </div>
      </form>

      {/* Filter & search to spot patterns */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        <div className="finance-search-wrap" style={{ flex: "1 1 180px" }}>
          <Search size={14} />
          <input
            className="input"
            placeholder="Search reflections…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="input"
          style={{ flex: "0 1 260px" }}
          value={filterPrompt}
          onChange={(e) => setFilterPrompt(e.target.value)}
        >
          <option value="all">All prompts ({savedPrompts.length})</option>
          {savedPrompts.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </div>

      {/* Past reflections */}
      {reflections.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {reflections.map((r) => (
            <div key={r.id} className="card fade-in" style={{ padding: 16, borderLeft: "3px solid var(--accent)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 6 }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text-0)" }}>{r.prompt}</div>
                  <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 2 }}>{r.date}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: 4, border: "none", color: "var(--text-2)" }}
                  onClick={() => del(r.id)}
                  title="Delete reflection"
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <p style={{ fontSize: 13, color: "var(--text-1)", whiteSpace: "pre-wrap", margin: "0 0 8px", lineHeight: 1.55 }}>
                {r.content}
              </p>
              {r.tags && r.tags.length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {r.tags.map((t, idx) => (
                    <span key={idx} style={{ fontSize: 10, background: "var(--bg-3)", color: "var(--text-2)", padding: "1px 6px", borderRadius: 4 }}>
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="chat-empty" style={{ marginTop: 40 }}>
          <div className="empty-mark" />
          <div className="chat-empty-text">No reflections yet.</div>
          <div style={{ color: "var(--text-2)", fontSize: 12 }}>Pick a prompt above or write your own heading.</div>
        </div>
      )}
    </div>
  );
}
