import { useState, useEffect } from "react";
import { apiGet, apiPost, apiDelete } from "../api";
import { Plus, Trash2, Search, Pin, Copy, Check, Palette } from "lucide-react";
import MarkdownText from "../components/MarkdownText";

const META_KEY = "sticky_notes_grid_v2";
const ACCENTS = [
  { id: 0, name: "Blue", color: "#3b82f6" },
  { id: 1, name: "Green", color: "#22c55e" },
  { id: 2, name: "Amber", color: "#f59e0b" },
  { id: 3, name: "Purple", color: "#a78bfa" },
  { id: 4, name: "Teal", color: "#14b8a6" },
  { id: 5, name: "Pink", color: "#ec4899" },
];

function loadMeta() {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveMeta(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {}
}

export default function NotesPage() {
  const [notes, setNotes] = useState([]);
  const [meta, setMeta] = useState(() => loadMeta());
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const [search, setSearch] = useState("");
  const [editingKey, setEditingKey] = useState(null);
  const [editingValue, setEditingValue] = useState("");
  const [colorMenuKey, setColorMenuKey] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);

  const load = async () => {
    try {
      const data = await apiGet("/api/notes");
      setNotes(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    saveMeta(meta);
  }, [meta]);

  const getNoteMeta = (noteKey, index) => {
    return meta[noteKey] || { color: index % 6, pinned: false, w: 270, h: 190 };
  };

  const updateNoteMeta = (noteKey, index, patch) => {
    setMeta((prev) => {
      const current = prev[noteKey] || { color: index % 6, pinned: false, w: 270, h: 190 };
      return { ...prev, [noteKey]: { ...current, ...patch } };
    });
  };

  const add = async () => {
    if (!key.trim() || !value.trim()) return;
    const k = key.trim();
    const v = value.trim();
    setKey("");
    setValue("");
    setNotes((prev) => {
      const existing = prev.find((n) => n.key.toLowerCase() === k.toLowerCase());
      if (existing) return prev.map((n) => (n.key.toLowerCase() === k.toLowerCase() ? { ...n, value: v } : n));
      return [...prev, { key: k, value: v }];
    });
    await apiPost("/api/notes", { key: k, value: v });
  };

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      add();
    }
  };

  const del = async (noteKey) => {
    setNotes((prev) => prev.filter((n) => n.key !== noteKey));
    setMeta((prev) => {
      const next = { ...prev };
      delete next[noteKey];
      return next;
    });
    await apiDelete(`/api/notes/${encodeURIComponent(noteKey)}`);
  };

  const startEdit = (n) => {
    setEditingKey(n.key);
    setEditingValue(n.value);
    setColorMenuKey(null);
  };

  const saveEdit = async (n) => {
    const v = editingValue.trim();
    setEditingKey(null);
    if (!v || v === n.value) return;
    setNotes((prev) => prev.map((note) => (note.key === n.key ? { ...note, value: v } : note)));
    await apiPost("/api/notes", { key: n.key, value: v });
  };

  const handleEditKey = (e, n) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      saveEdit(n);
    } else if (e.key === "Escape") {
      setEditingKey(null);
    }
  };

  const copyNote = (n) => {
    navigator.clipboard.writeText(`${n.key}: ${n.value}`);
    setCopiedKey(n.key);
    setTimeout(() => setCopiedKey(null), 1400);
  };

  const onResizePointerDown = (e, noteKey, index) => {
    if (window.innerWidth < 768) return;
    e.preventDefault();
    e.stopPropagation();
    const m = getNoteMeta(noteKey, index);
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = m.w || 270;
    const origH = m.h || 190;

    const onMove = (ev) => {
      updateNoteMeta(noteKey, index, {
        w: Math.max(200, Math.min(680, origW + (ev.clientX - startX))),
        h: Math.max(140, Math.min(540, origH + (ev.clientY - startY))),
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const filteredNotes = notes.filter(
    (n) =>
      n.key.toLowerCase().includes(search.toLowerCase()) ||
      n.value.toLowerCase().includes(search.toLowerCase())
  );

  const sortedNotes = [...filteredNotes].sort((a, b) => {
    const pa = meta[a.key]?.pinned ? 1 : 0;
    const pb = meta[b.key]?.pinned ? 1 : 0;
    return pb - pa;
  });

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sticky Notes</h1>
          <p className="page-subtitle">Drag corner to resize, double-click any note to edit</p>
        </div>
        <div className="finance-search-wrap page-header-input">
          <Search size={14} />
          <input
            className="input"
            placeholder="Search notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="notes-add-row">
        <input
          className="input"
          placeholder="Title (e.g. Shopping, Birthday)"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={handleKey}
        />
        <input
          className="input"
          placeholder="Note content…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKey}
        />
        <button className="btn btn-primary" onClick={add}>
          <Plus size={14} /> New Note
        </button>
      </div>

      {sortedNotes.length > 0 ? (
        <div className="sticky-grid">
          {sortedNotes.map((n, i) => {
            const m = getNoteMeta(n.key, i);
            const accent = ACCENTS[m.color ?? (i % 6)] || ACCENTS[0];
            const isEditing = editingKey === n.key;

            return (
              <div
                key={n.key}
                onDoubleClick={() => startEdit(n)}
                className="sticky-card fade-in"
                style={{
                  borderTop: `3px solid ${accent.color}`,
                  width: m.w || 270,
                  height: m.h || 190,
                }}
              >
                <div className="sticky-note-header" style={{ cursor: "default" }}>
                  <span className="sticky-note-title" title={n.key}>
                    {m.pinned && <Pin size={11} style={{ marginRight: 5, color: "var(--amber)", verticalAlign: "-1px" }} />}
                    {n.key}
                  </span>
                  <div className="sticky-note-actions">
                    <button
                      type="button"
                      className={`sticky-icon-btn${m.pinned ? " active" : ""}`}
                      onClick={() => updateNoteMeta(n.key, i, { pinned: !m.pinned })}
                      title={m.pinned ? "Unpin" : "Pin to top"}
                    >
                      <Pin size={12} />
                    </button>
                    <button
                      type="button"
                      className="sticky-icon-btn"
                      onClick={() => setColorMenuKey(colorMenuKey === n.key ? null : n.key)}
                      title="Change color"
                    >
                      <Palette size={12} style={{ color: accent.color }} />
                    </button>
                    <button
                      type="button"
                      className="sticky-icon-btn"
                      onClick={() => copyNote(n)}
                      title="Copy"
                    >
                      {copiedKey === n.key ? <Check size={12} color="var(--green)" /> : <Copy size={12} />}
                    </button>
                    <button
                      type="button"
                      className="sticky-icon-btn danger"
                      onClick={() => del(n.key)}
                      title="Delete"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {colorMenuKey === n.key && (
                  <div className="sticky-color-bar">
                    {ACCENTS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`sticky-color-dot${accent.id === c.id ? " active" : ""}`}
                        style={{ background: c.color }}
                        onClick={() => {
                          updateNoteMeta(n.key, i, { color: c.id });
                          setColorMenuKey(null);
                        }}
                        title={c.name}
                      />
                    ))}
                  </div>
                )}

                <div className="sticky-note-body">
                  {isEditing ? (
                    <textarea
                      autoFocus
                      className="sticky-note-textarea"
                      value={editingValue}
                      onChange={(e) => setEditingValue(e.target.value)}
                      onBlur={() => saveEdit(n)}
                      onKeyDown={(e) => handleEditKey(e, n)}
                      placeholder="Write your note… (Ctrl+Enter to save)"
                    />
                  ) : (
                    <div className="sticky-note-text" title="Double-click to edit">
                      <MarkdownText text={n.value} />
                    </div>
                  )}
                </div>

                <div
                  className="sticky-resize-handle hide-mobile"
                  onPointerDown={(e) => onResizePointerDown(e, n.key, i)}
                  title="Drag corner to resize"
                />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="chat-empty" style={{ marginTop: 60 }}>
          <div className="empty-mark" aria-hidden="true" />
          <div className="chat-empty-text">No sticky notes yet.</div>
        </div>
      )}
    </div>
  );
}
