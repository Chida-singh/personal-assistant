import { useState, useEffect } from "react";
import { apiGet, apiPost, apiPut, apiDelete } from "../api";
import { Plus, Trash2, Check, SlidersHorizontal, Calendar, Tag } from "lucide-react";

const COLUMNS = [
  { id: "high", title: "High", colorClass: "high" },
  { id: "medium", title: "Medium", colorClass: "medium" },
  { id: "low", title: "Low", colorClass: "low" },
  { id: "done", title: "Done", colorClass: "done" },
];

export default function TodoPage() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [todos, setTodos] = useState([]);
  const [task, setTask] = useState("");
  const [priority, setPriority] = useState("medium");
  const [dueDate, setDueDate] = useState("");
  const [tags, setTags] = useState("");
  const [draggedTask, setDraggedTask] = useState(null);
  const [dragOverCol, setDragOverCol] = useState(null);
  const [dragOverTask, setDragOverTask] = useState(null); // { task, colId, pos: "before" | "after" }
  const [selectedTag, setSelectedTag] = useState("all");
  const [showOptions, setShowOptions] = useState(false);

  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowStr = tomorrowDate.toISOString().slice(0, 10);

  const load = async () => {
    try {
      const data = await apiGet("/api/todos");
      setTodos(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const add = async () => {
    if (!task.trim()) return;
    const newTask = task.trim();
    const newPriority = priority;
    const newDueDate = dueDate || null;
    const newTags = tags.trim();

    setTask("");
    setDueDate("");
    setTags("");

    const colItems = todos.filter((t) => !t.done && t.priority === newPriority);
    const nextOrder = colItems.reduce((m, t) => Math.max(m, t.order ?? 0), -1) + 1;

    setTodos((prev) => [
      ...prev,
      { task: newTask, done: false, priority: newPriority, due_date: newDueDate, tags: newTags, order: nextOrder },
    ]);
    await apiPost("/api/todos", { task: newTask, priority: newPriority, due_date: newDueDate, tags: newTags });
  };

  const del = async (t) => {
    setTodos((prev) => prev.filter((x) => x.task !== t));
    await apiDelete(`/api/todos/${encodeURIComponent(t)}`);
  };

  const moveTask = async (taskObj, targetCol) => {
    if ((taskObj.done && targetCol === "done") || (!taskObj.done && taskObj.priority === targetCol)) return;
    setTodos((prev) =>
      prev.map((t) => {
        if (t.task === taskObj.task) {
          if (targetCol === "done") return { ...t, done: true };
          return { ...t, done: false, priority: targetCol };
        }
        return t;
      })
    );
    await apiPut("/api/todos/move", { task: taskObj.task, target_key: targetCol });
  };

  const toggleDone = async (taskObj) => {
    const target = taskObj.done ? (taskObj.priority || "medium") : "done";
    await moveTask(taskObj, target);
  };

  const handleKey = (e) => {
    if (e.key === "Enter") add();
  };

  const handleDragStart = (e, taskObj) => {
    setDraggedTask(taskObj);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e, colId) => {
    e.preventDefault();
    if (dragOverCol !== colId) setDragOverCol(colId);
  };

  const handleCardDragOver = (e, colId, targetTask) => {
    e.preventDefault();
    e.stopPropagation();
    if (dragOverCol !== colId) setDragOverCol(colId);
    if (!draggedTask || draggedTask.task === targetTask.task) {
      setDragOverTask(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = e.clientY < rect.top + rect.height / 2 ? "before" : "after";
    if (!dragOverTask || dragOverTask.task !== targetTask.task || dragOverTask.pos !== pos) {
      setDragOverTask({ task: targetTask.task, colId, pos });
    }
  };

  const commitReorder = async (taskObj, colId, beforeTask = null, insertAfter = false) => {
    const colMatches = (t) => (colId === "done" ? t.done : !t.done && t.priority === colId);
    const colList = todos
      .filter((t) => colMatches(t) && t.task !== taskObj.task)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    let insertIdx = colList.length;
    if (beforeTask) {
      const idx = colList.findIndex((t) => t.task === beforeTask);
      if (idx !== -1) insertIdx = insertAfter ? idx + 1 : idx;
    }

    const updatedItem =
      colId === "done"
        ? { ...taskObj, done: true }
        : { ...taskObj, done: false, priority: colId };

    colList.splice(insertIdx, 0, updatedItem);
    const orderMap = new Map(colList.map((t, idx) => [t.task, idx]));
    const taskNames = colList.map((t) => t.task);

    setTodos((prev) =>
      prev
        .map((t) => {
          if (orderMap.has(t.task)) {
            return {
              ...t,
              done: colId === "done" ? true : false,
              priority: colId === "done" ? t.priority : colId,
              order: orderMap.get(t.task),
            };
          }
          return t;
        })
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    );

    await apiPut("/api/todos/reorder", { target_key: colId, tasks: taskNames });
  };

  const handleCardDrop = async (e, colId, targetTask) => {
    e.preventDefault();
    e.stopPropagation();
    const dropInfo = dragOverTask;
    setDragOverCol(null);
    setDragOverTask(null);
    if (!draggedTask || draggedTask.task === targetTask.task) {
      setDraggedTask(null);
      return;
    }
    const oldTask = draggedTask;
    setDraggedTask(null);
    await commitReorder(oldTask, colId, targetTask.task, dropInfo?.pos === "after");
  };

  const handleDrop = async (e, colId) => {
    e.preventDefault();
    setDragOverCol(null);
    setDragOverTask(null);
    if (!draggedTask) return;
    const oldTask = draggedTask;
    setDraggedTask(null);
    await commitReorder(oldTask, colId, null, false);
  };

  const clearDone = async () => {
    setTodos((prev) => prev.filter((t) => !t.done));
    await apiDelete("/api/todos/done");
  };
  const clearAll = async () => {
    setTodos([]);
    await apiDelete("/api/todos/all");
  };

  const allTags = Array.from(
    new Set(
      todos
        .flatMap((t) => (t.tags ? t.tags.split(",").map((x) => x.trim()) : []))
        .filter(Boolean)
    )
  );

  const filteredTodos = todos.filter((t) => {
    if (selectedTag === "all") return true;
    return t.tags && t.tags.split(",").map((x) => x.trim()).includes(selectedTag);
  });

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column" }}>
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Tasks</h1>
          <p className="page-subtitle" style={{ marginBottom: 0 }}>Organize, drag, or tap to mark done</p>
        </div>
        <div className="page-header-actions">
          <button className="btn btn-ghost" onClick={clearDone} style={{ fontSize: 12 }}>Clear done</button>
          <button className="btn btn-ghost" onClick={clearAll} style={{ fontSize: 12 }}>Delete all</button>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16, flexShrink: 0 }}>
        <div className="todo-quick-row">
          <input
            className="input todo-quick-input"
            placeholder="What needs to be done?"
            value={task}
            onChange={(e) => setTask(e.target.value)}
            onKeyDown={handleKey}
          />
          <button
            type="button"
            className="btn btn-primary todo-quick-add-btn"
            onClick={add}
            aria-label="Add task"
          >
            <Plus size={16} />
            <span className="hide-mobile">Add</span>
          </button>
        </div>

        <div className="todo-options-bar">
          <button
            type="button"
            className={`todo-options-toggle${showOptions ? " active" : ""}`}
            onClick={() => setShowOptions((v) => !v)}
          >
            <SlidersHorizontal size={12} />
            <span>Options</span>
            {(priority !== "medium" || dueDate || tags.trim()) && (
              <span className="todo-options-summary">
                {[
                  priority !== "medium" ? priority : null,
                  dueDate === todayStr ? "Today" : dueDate === tomorrowStr ? "Tomorrow" : dueDate || null,
                  tags.trim() ? tags.trim().split(",").map((x) => `#${x.trim()}`).filter(Boolean).join(" ") : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </button>
        </div>

        {showOptions && (
          <div className="todo-options-panel fade-in">
            <div className="todo-option-group">
              <span className="todo-option-label">Priority</span>
              <div className="todo-pill-row">
                {[
                  { id: "high", label: "High", cls: "high" },
                  { id: "medium", label: "Med", cls: "medium" },
                  { id: "low", label: "Low", cls: "low" },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`todo-opt-pill ${p.cls}${priority === p.id ? " active" : ""}`}
                    onClick={() => setPriority(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="todo-option-group">
              <span className="todo-option-label">
                <Calendar size={11} /> Due
              </span>
              <div className="todo-pill-row">
                <button
                  type="button"
                  className={`todo-opt-pill${dueDate === todayStr ? " active" : ""}`}
                  onClick={() => setDueDate(dueDate === todayStr ? "" : todayStr)}
                >
                  Today
                </button>
                <button
                  type="button"
                  className={`todo-opt-pill${dueDate === tomorrowStr ? " active" : ""}`}
                  onClick={() => setDueDate(dueDate === tomorrowStr ? "" : tomorrowStr)}
                >
                  Tomorrow
                </button>
                <input
                  type="date"
                  className="input todo-date-input"
                  title="Pick due date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </div>

            <div className="todo-option-group">
              <span className="todo-option-label">
                <Tag size={11} /> Tags
              </span>
              <input
                className="input todo-tags-input"
                placeholder="work, dev"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                onKeyDown={handleKey}
              />
            </div>
          </div>
        )}

        {allTags.length > 0 && (
          <div className="todo-tag-filters">
            <span style={{ fontSize: 11, color: "var(--text-2)" }}>Filter:</span>
            <button
              onClick={() => setSelectedTag("all")}
              className={selectedTag === "all" ? "btn btn-primary" : "btn btn-ghost"}
              style={{ padding: "2px 8px", fontSize: 11 }}
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => setSelectedTag(tag)}
                className={selectedTag === tag ? "btn btn-primary" : "btn btn-ghost"}
                style={{ padding: "2px 8px", fontSize: 11 }}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="kanban-board">
        {COLUMNS.map((col) => {
          const colTasks = filteredTodos
            .filter((t) => {
              if (col.id === "done") return t.done;
              return !t.done && t.priority === col.id;
            })
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          return (
            <div
              key={col.id}
              className={`kanban-col ${col.colorClass}${dragOverCol === col.id ? " drag-over" : ""}`}
              onDragOver={(e) => handleDragOver(e, col.id)}
              onDragLeave={() => setDragOverCol(null)}
              onDrop={(e) => handleDrop(e, col.id)}
            >
              <div className="kanban-col-header">
                <div className="kanban-col-title">{col.title}</div>
                <div className="kanban-badge">{colTasks.length}</div>
              </div>
              <div className="kanban-cards">
                {colTasks.map((t, i) => {
                  const isOverdue = t.due_date && t.due_date < todayStr && !t.done;
                  const isToday = t.due_date === todayStr && !t.done;
                  const tagList = t.tags ? t.tags.split(",").map((x) => x.trim()).filter(Boolean) : [];
                  const currentCol = t.done ? "done" : (t.priority || "medium");

                  const isDropBefore =
                    dragOverTask?.colId === col.id &&
                    dragOverTask?.task === t.task &&
                    dragOverTask?.pos === "before";
                  const isDropAfter =
                    dragOverTask?.colId === col.id &&
                    dragOverTask?.task === t.task &&
                    dragOverTask?.pos === "after";

                  return (
                    <div
                      key={`${col.id}-${t.task}-${i}`}
                      className={`kanban-card ${col.id === "done" ? "done-card done" : col.colorClass}${isDropBefore ? " drop-before" : ""}${isDropAfter ? " drop-after" : ""} fade-in`}
                      draggable
                      onDragStart={(e) => handleDragStart(e, t)}
                      onDragOver={(e) => handleCardDragOver(e, col.id, t)}
                      onDrop={(e) => handleCardDrop(e, col.id, t)}
                      onDragEnd={() => { setDraggedTask(null); setDragOverCol(null); setDragOverTask(null); }}
                    >
                      <button
                        type="button"
                        className={`kanban-check-btn${t.done ? " checked" : ""}`}
                        onClick={() => toggleDone(t)}
                        title={t.done ? "Mark incomplete" : "Mark complete"}
                        aria-label={t.done ? "Mark incomplete" : "Mark complete"}
                      >
                        {t.done && <Check size={12} />}
                      </button>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="kanban-card-text">{t.task}</div>
                        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                          {t.due_date && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 500,
                                padding: "1px 5px",
                                borderRadius: 3,
                                background: isOverdue ? "rgba(239,68,68,.15)" : isToday ? "rgba(245,158,11,.15)" : "var(--bg-3)",
                                color: isOverdue ? "var(--red)" : isToday ? "var(--amber)" : "var(--text-2)",
                              }}
                            >
                              {isOverdue ? "Overdue" : isToday ? "Due Today" : t.due_date}
                            </span>
                          )}
                          {tagList.map((tg, idx) => (
                            <span key={idx} style={{ fontSize: 10, color: "var(--text-2)" }}>
                              #{tg}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="kanban-card-actions">
                        <select
                          className="kanban-move-select"
                          value={currentCol}
                          onChange={(e) => moveTask(t, e.target.value)}
                          title="Move to column"
                          aria-label="Move task"
                        >
                          <option value="high">High</option>
                          <option value="medium">Med</option>
                          <option value="low">Low</option>
                          <option value="done">Done</option>
                        </select>
                        <button className="kanban-card-del" onClick={() => del(t.task)} aria-label="Delete task">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
