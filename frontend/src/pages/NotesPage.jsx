import { useState, useEffect } from "react";
import { apiGet, apiPost, apiDelete } from "../api";
import { Plus, Trash2, Search, Pin, Copy, Check, Maximize2, Minimize2, Palette } from "lucide-react";

const META_KEY = "sticky_notes_grid_v2";
const ACCENTS = [
  { id: 0, name: "Blue", color: "#3b82f6" },
  { id: 1, name: "Green", color: "#22c55e" },
  { id: 2, name: "Amber", color: "#f59e0b" },
  { id: 3, name: "Purple", color: "#a78bfa" },
  { id: 4, name: "Teal", color: "#14b8a6" },
  { id: 5, name: "Pink", color: "#ec4899" },
];

// Size presets in CSS Grid: 1x1 (default), 2x1 (wide), 1x2 (tall), 2x2 (large)
const SIZE_CYCLE = ["1x1", "2x1", "1x2", "2x2"];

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
  const [draggedKey, setDraggedKey] = useState(null);
  const [dragOverKey, setDragOverKey] = useState(null);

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
    return meta[noteKey] || { color: index % 6, pinned: false, size: "1x1", order: index };
  };

  const updateNoteMeta = (noteKey, index, patch) => {
    setMeta((prev) => {
      const current = prev[noteKey] || { color: index % 6, pinned: false, size: "1x1", order: index };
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

  const cycleSize = (noteKey, index) => {
    const m = getNoteMeta(noteKey, index);
    const curIdx = SIZE_CYCLE.indexOf(m.size || "1x1");
    const nextSize = SIZE_CYCLE[(curIdx + 1) % SIZE_CYCLE.length];
    updateNoteMeta(noteKey, index, { size: nextSize });
  };

  const filteredNotes = notes.filter(
    (n) =>
      n.key.toLowerCase().includes(search.toLowerCase()) ||
      n.value.toLowerCase().includes(search.toLowerCase())
  );

  // Sort: pinned first, then saved order
  const sortedNotes = [...filteredNotes].sort((a, b) => {
    const pa = meta[a.key]?.pinned ? 1 : 0;
    const pb = meta[b.key]?.pinned ? 1 : 0;
    if (pb !== pa) return pb - pa;
    const oa = meta[a.key]?.order ?? 9999;
    const ob = meta[b.key]?.order ?? 9999;
    return oa - ob;
  });

  // Grid drag-and-drop reorder (snaps into grid, zero overlap)
  const handleDrop = (targetKey) => {
    setDragOverKey(null);
    if (!draggedKey || draggedKey === targetKey) {
      setDraggedKey(null);
      return;
    }
    const keys = sortedNotes.map((n) => n.key);
    const fromIdx = keys.indexOf(draggedKey);
    const toIdx = keys.indexOf(targetKey);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedKey(null);
      return;
    }
    keys.splice(fromIdx, 1);
    keys.splice(toIdx, 0, draggedKey);

    setMeta((prev) => {
      const next = { ...prev };
      keys.forEach((k, idx) => {
        const cur = next[k] || { color: idx % 6, pinned: false, size: "1x1" };
        next[k] = { ...cur, order: idx };
      });
      return next;
    });
    setDraggedKey(null);
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sticky Notes</h1>
          <p className="page-subtitle">Drag cards to reorder in the grid, resize, or double-click to edit</p>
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
            const size = m.size || "1x1";

            return (
              <div
                key={n.key}
                draggable={!isEditing}
                onDragStart={() => setDraggedKey(n.key)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverKey !== n.key) setDragOverKey(n.key);
                }}
                onDragLeave={() => setDragOverKey(null)}
                onDrop={() => handleDrop(n.key)}
                onDragEnd={() => {
                  setDraggedKey(null);
                  setDragOverKey(null);
                }}
                onDoubleClick={() => startEdit(n)}
                className={`sticky-card size-${size}${dragOverKey === n.key ? " drag-over" : ""} fade-in`}
                style={{
                  borderTop: `3px solid ${accent.color}`,
                }}
              >
                <div className="sticky-note-header">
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
                      className="sticky-icon-btn hide-mobile"
                      onClick={() => cycleSize(n.key, i)}
                      title={`Resize (${size})`}
                    >
                      {size === "1x1" ? <Maximize2 size={12} /> : <Minimize2 size={12} />}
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
                      {n.value}
                    </div>
                  )}
                </div>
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
