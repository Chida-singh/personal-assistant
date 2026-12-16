import { useState, useEffect, useRef } from "react";
import { apiGet, apiPost, apiDelete } from "../api";
import { Plus, Trash2, Search, Pin, Copy, Check, LayoutGrid, Palette } from "lucide-react";

const META_KEY = "sticky_notes_meta_v1";
const ACCENTS = [
  { id: 0, name: "Blue", color: "var(--accent)" },
  { id: 1, name: "Green", color: "var(--green)" },
  { id: 2, name: "Amber", color: "var(--amber)" },
  { id: 3, name: "Purple", color: "var(--purple)" },
  { id: 4, name: "Teal", color: "var(--teal)" },
  { id: 5, name: "Pink", color: "var(--pink)" },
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

function defaultPos(index) {
  const col = index % 4;
  const row = Math.floor(index / 4);
  return { x: col * 276, y: row * 210, w: 260, h: 190, color: index % 6, pinned: false, z: index + 1 };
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

  const dragRef = useRef(null);
  const topZRef = useRef(20);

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
    const m = meta[noteKey];
    if (m) return m;
    return defaultPos(index);
  };

  const updateNoteMeta = (noteKey, index, patch) => {
    setMeta((prev) => {
      const current = prev[noteKey] || defaultPos(index);
      return { ...prev, [noteKey]: { ...current, ...patch } };
    });
  };

  const bringToFront = (noteKey, index) => {
    topZRef.current += 1;
    updateNoteMeta(noteKey, index, { z: topZRef.current });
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

  const autoArrange = () => {
    setMeta((prev) => {
      const next = { ...prev };
      sortedNotes.forEach((n, idx) => {
        const pos = defaultPos(idx);
        const existing = next[n.key] || {};
        next[n.key] = { ...existing, x: pos.x, y: pos.y, w: 260, h: 190 };
      });
      return next;
    });
  };

  // Dragging handlers (mouse/pointer on note header)
  const onHeaderPointerDown = (e, noteKey, index) => {
    if (e.target.closest("button") || window.innerWidth < 768) return;
    e.preventDefault();
    bringToFront(noteKey, index);
    const m = getNoteMeta(noteKey, index);
    dragRef.current = {
      noteKey,
      index,
      startX: e.clientX,
      startY: e.clientY,
      origX: m.x,
      origY: m.y,
    };

    const onMove = (ev) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      updateNoteMeta(dragRef.current.noteKey, dragRef.current.index, {
        x: Math.max(0, dragRef.current.origX + dx),
        y: Math.max(0, dragRef.current.origY + dy),
      });
    };

    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Resize handler (bottom-right corner)
  const onResizePointerDown = (e, noteKey, index) => {
    if (window.innerWidth < 768) return;
    e.preventDefault();
    e.stopPropagation();
    bringToFront(noteKey, index);
    const m = getNoteMeta(noteKey, index);
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = m.w || 260;
    const origH = m.h || 190;

    const onMove = (ev) => {
      updateNoteMeta(noteKey, index, {
        w: Math.max(200, Math.min(640, origW + (ev.clientX - startX))),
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

  // Pinned notes first
  const sortedNotes = [...filteredNotes].sort((a, b) => {
    const pa = meta[a.key]?.pinned ? 1 : 0;
    const pb = meta[b.key]?.pinned ? 1 : 0;
    return pb - pa;
  });

  // Compute board height on desktop so scrollbar covers dragged notes
  const boardHeight = sortedNotes.reduce((maxH, n, i) => {
    const m = getNoteMeta(n.key, i);
    return Math.max(maxH, (m.y || 0) + (m.h || 190) + 40);
  }, 460);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sticky Notes</h1>
          <p className="page-subtitle">Drag to move, drag corner to resize, double-click to edit</p>
        </div>
        <div className="page-header-actions">
          <button className="btn btn-ghost hide-mobile" onClick={autoArrange} title="Snap notes to grid">
            <LayoutGrid size={14} /> Arrange
          </button>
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
        <div className="sticky-board" style={{ minHeight: boardHeight }}>
          {sortedNotes.map((n, i) => {
            const m = getNoteMeta(n.key, i);
            const accent = ACCENTS[m.color ?? (i % 6)] || ACCENTS[0];
            const isEditing = editingKey === n.key;

            return (
              <div
                key={n.key}
                className={`sticky-note note-accent-${accent.id} fade-in`}
                style={{
                  left: m.x,
                  top: m.y,
                  width: m.w,
                  height: m.h,
                  zIndex: m.z || 1,
                }}
                onPointerDown={() => bringToFront(n.key, i)}
                onDoubleClick={() => startEdit(n)}
              >
                {/* Draggable Title Bar */}
                <div
                  className="sticky-note-header"
                  onPointerDown={(e) => onHeaderPointerDown(e, n.key, i)}
                >
                  <span className="sticky-note-title" title={n.key}>{n.key}</span>
                  <div className="sticky-note-actions">
                    <button
                      type="button"
                      className={`sticky-icon-btn${m.pinned ? " active" : ""}`}
                      onClick={() => updateNoteMeta(n.key, i, { pinned: !m.pinned })}
                      title={m.pinned ? "Unpin" : "Pin"}
                    >
                      <Pin size={12} />
                    </button>
                    <button
                      type="button"
                      className="sticky-icon-btn"
                      onClick={() => setColorMenuKey(colorMenuKey === n.key ? null : n.key)}
                      title="Change color"
                    >
                      <Palette size={12} />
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

                {/* Color Picker Strip */}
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

                {/* Body (Double-click to edit multiline) */}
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

                {/* Bottom-Right Resize Handle (desktop) */}
                <div
                  className="sticky-resize-handle hide-mobile"
                  onPointerDown={(e) => onResizePointerDown(e, n.key, i)}
                  title="Drag to resize"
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
