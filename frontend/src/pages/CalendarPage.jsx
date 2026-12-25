import { useState, useEffect } from "react";
import { apiGet, apiPost, apiDelete, apiPut } from "../api";
import { ChevronLeft, ChevronRight, RefreshCw, Calendar as CalIcon, Repeat } from "lucide-react";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getMonday(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

export default function CalendarPage() {
  const now = new Date();
  const [view, setView] = useState("month"); // "month" | "week"
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [weekStart, setWeekStart] = useState(() => getMonday(now));
  const [events, setEvents] = useState([]);
  const [selected, setSelected] = useState(now.getDate());
  const [dayEvents, setDayEvents] = useState("");
  const [form, setForm] = useState({ id: "", title: "", date: "", time: "", endTime: "", recurrence: "" });
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (view === "month") loadMonth();
    else loadWeek();
  }, [view, year, month, weekStart]);

  const loadMonth = async () => {
    try {
      const data = await apiGet(`/api/calendar/month?year=${year}&month=${month}`);
      setEvents(data.events || []);
      setDayEvents("");
    } catch (err) {
      setEvents([]);
      setDayEvents(`Error: ${err.message}`);
    }
  };

  const loadWeek = async () => {
    const startStr = toDateStr(weekStart);
    const endDate = new Date(weekStart);
    endDate.setDate(endDate.getDate() + 7);
    const endStr = toDateStr(endDate);
    try {
      const data = await apiGet(`/api/calendar/range?start=${startStr}&end=${endStr}`);
      setEvents(data.events || []);
      setDayEvents("");
    } catch (err) {
      setEvents([]);
      setDayEvents(`Error: ${err.message}`);
    }
  };

  const refresh = () => (view === "month" ? loadMonth() : loadWeek());

  const prev = () => {
    if (view === "month") {
      if (month === 1) { setMonth(12); setYear(year - 1); }
      else setMonth(month - 1);
    } else {
      const d = new Date(weekStart);
      d.setDate(d.getDate() - 7);
      setWeekStart(d);
    }
  };

  const next = () => {
    if (view === "month") {
      if (month === 12) { setMonth(1); setYear(year + 1); }
      else setMonth(month + 1);
    } else {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + 7);
      setWeekStart(d);
    }
  };

  const goToday = () => {
    const t = new Date();
    setYear(t.getFullYear());
    setMonth(t.getMonth() + 1);
    setSelected(t.getDate());
    setWeekStart(getMonday(t));
  };

  const firstDay = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const today = new Date();
  const todayStr = toDateStr(today);
  const isToday = (d) => d === today.getDate() && month === today.getMonth() + 1 && year === today.getFullYear();

  const eventsOnDateStr = (dateStr) =>
    events.filter((e) => {
      const start = typeof e.start === "string" ? e.start : (e.start?.dateTime || e.start?.date || "");
      return start.startsWith(dateStr);
    });

  const eventsOnDay = (d) => {
    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return eventsOnDateStr(dateStr);
  };

  const handleDayClick = (d) => {
    setSelected(d);
    if (window.innerWidth >= 641) {
      openNewEventModalForDate(`${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    }
  };

  const openNewEventModalForDate = (dateStr) => {
    setForm({ id: "", title: "", date: dateStr, time: "10:00", endTime: "11:00", recurrence: "" });
    setModalOpen(true);
  };

  const openNewEventModal = (d) => {
    const day = d || selected || 1;
    openNewEventModalForDate(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  };

  const formatEventTime = (evt) => {
    const startDT = typeof evt.start === "string" ? evt.start : (evt.start?.dateTime || evt.start?.date || "");
    if (!startDT.includes("T")) return "All day";
    const [hh, mm] = startDT.split("T")[1].substring(0, 5).split(":");
    const hour = Number(hh);
    const suffix = hour >= 12 ? "PM" : "AM";
    return `${hour % 12 || 12}:${mm} ${suffix}`;
  };

  const handleEventClick = (e, evt) => {
    e.stopPropagation();
    const startDT = typeof evt.start === "string" ? evt.start : (evt.start?.dateTime || evt.start?.date || "");
    const endDT = typeof evt.end === "string" ? evt.end : (evt.end?.dateTime || evt.end?.date || "");
    const date = startDT.split("T")[0] || startDT;
    const time = startDT.includes("T") ? startDT.split("T")[1].substring(0, 5) : "10:00";
    const endTime = endDT.includes("T") ? endDT.split("T")[1].substring(0, 5) : "11:00";
    setForm({ id: evt.id, title: evt.title || evt.summary || "Untitled", date, time, endTime, recurrence: "" });
    setModalOpen(true);
  };

  const saveEvent = async () => {
    if (!form.title.trim()) return;
    const startIso = `${form.date}T${form.time}:00`;
    const endIso = `${form.date}T${form.endTime}:00`;
    try {
      if (form.id) {
        await apiPut(`/api/calendar/update/${form.id}`, {
          title: form.title,
          start_datetime: startIso,
          end_datetime: endIso,
        });
      } else {
        await apiPost("/api/calendar/create", {
          title: form.title,
          datetime: startIso,
          end_datetime: endIso,
          recurrence: form.recurrence,
        });
      }
      setModalOpen(false);
      refresh();
    } catch {
      alert("Failed to save event");
    }
  };

  const deleteEvent = async () => {
    if (!form.id) return;
    try {
      await apiDelete(`/api/calendar/delete/${form.id}`);
      setModalOpen(false);
      refresh();
    } catch {
      alert("Failed to delete event");
    }
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return d;
  });

  const weekLabel = (() => {
    const end = weekDays[6];
    const startMonth = MONTHS[weekStart.getMonth()].slice(0, 3);
    const endMonth = MONTHS[end.getMonth()].slice(0, 3);
    if (weekStart.getMonth() === end.getMonth()) {
      return `${startMonth} ${weekStart.getDate()}–${end.getDate()}, ${end.getFullYear()}`;
    }
    return `${startMonth} ${weekStart.getDate()} – ${endMonth} ${end.getDate()}, ${end.getFullYear()}`;
  })();

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(<div key={`e-${i}`} className="calendar-day empty" />);
  for (let d = 1; d <= daysInMonth; d++) {
    const dayEvts = eventsOnDay(d);
    cells.push(
      <div
        key={d}
        className={`calendar-day${isToday(d) ? " today" : ""}${selected === d ? " selected" : ""}`}
        onClick={() => handleDayClick(d)}
      >
        <span className="calendar-day-number">{d}</span>
        {dayEvts.length > 0 && (
          <div className="calendar-event-dots">
            {dayEvts.slice(0, 3).map((_, idx) => (
              <span key={idx} className="calendar-event-dot" />
            ))}
          </div>
        )}
        {dayEvts.map((e, idx) => (
          <div key={idx} className="calendar-event-item" onClick={(ev) => handleEventClick(ev, e)}>
            {e.title || e.summary}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="page" style={{ display: "flex", flexDirection: "column" }}>
      <div>
        <h1 className="page-title">Calendar</h1>
        <p className="page-subtitle">Tap a day to add an event</p>
      </div>

      <div className="calendar-header">
        <div className="calendar-nav">
          <button className="calendar-nav-btn" onClick={prev}><ChevronLeft size={16} /></button>
          <span className="calendar-month-label">
            {view === "month" ? `${MONTHS[month - 1]} ${year}` : weekLabel}
          </span>
          <button className="calendar-nav-btn" onClick={next}><ChevronRight size={16} /></button>
          <button className="btn btn-ghost" style={{ marginLeft: 8, padding: 6 }} onClick={goToday} title="Today"><CalIcon size={14} /></button>
          <button className="btn btn-ghost" style={{ padding: 6 }} onClick={refresh} title="Refresh"><RefreshCw size={14} /></button>
        </div>

        <div className="calendar-view-toggle">
          <button
            type="button"
            className={`calendar-toggle-btn${view === "month" ? " active" : ""}`}
            onClick={() => setView("month")}
          >
            Month
          </button>
          <button
            type="button"
            className={`calendar-toggle-btn${view === "week" ? " active" : ""}`}
            onClick={() => setView("week")}
          >
            Week
          </button>
        </div>
      </div>

      {view === "month" ? (
        <>
          <div className="calendar-header-row">
            {DAYS.map((d) => <div key={d} className="calendar-day-header">{d}</div>)}
          </div>
          <div className="calendar-grid">{cells}</div>

          {selected && (
            <div className="calendar-mobile-agenda">
              <div className="calendar-agenda-header">
                <span className="calendar-agenda-title">
                  {MONTHS[month - 1]} {selected}, {year}
                </span>
                <button className="btn btn-primary" style={{ padding: "5px 12px", fontSize: 12 }} onClick={() => openNewEventModal(selected)}>
                  + Add
                </button>
              </div>
              {eventsOnDay(selected).length === 0 ? (
                <div className="calendar-agenda-empty">No events on this day</div>
              ) : (
                <div className="calendar-agenda-list">
                  {eventsOnDay(selected).map((e, idx) => (
                    <div key={idx} className="calendar-agenda-item" onClick={(ev) => handleEventClick(ev, e)}>
                      <span className="calendar-agenda-dot" />
                      <span className="calendar-agenda-event-title">{e.title || e.summary || "Untitled"}</span>
                      {e.recurring && <Repeat size={11} style={{ color: "var(--text-2)", flexShrink: 0 }} />}
                      <span className="calendar-agenda-time">{formatEventTime(e)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="calendar-week-grid">
          {weekDays.map((d, idx) => {
            const ds = toDateStr(d);
            const dayEvts = eventsOnDateStr(ds);
            const isCurr = ds === todayStr;
            return (
              <div key={ds} className={`calendar-week-col${isCurr ? " today" : ""}`}>
                <div className="calendar-week-col-head">
                  <div>
                    <div className="calendar-week-dayname">{DAYS[idx]}</div>
                    <div className="calendar-week-datenum">{d.getDate()}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "3px 8px", fontSize: 11, minHeight: 0 }}
                    onClick={() => openNewEventModalForDate(ds)}
                  >
                    + Add
                  </button>
                </div>
                <div className="calendar-week-events">
                  {dayEvts.length === 0 ? (
                    <div className="calendar-week-empty">No events</div>
                  ) : (
                    dayEvts.map((e, i) => (
                      <div key={i} className="calendar-week-event" onClick={(ev) => handleEventClick(ev, e)}>
                        <div className="calendar-week-event-time">
                          <span>{formatEventTime(e)}</span>
                          {e.recurring && <Repeat size={10} />}
                        </div>
                        <div className="calendar-week-event-title">{e.title || e.summary || "Untitled"}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {dayEvents && (
        <div className="card fade-in" style={{ marginTop: 16, whiteSpace: "pre-wrap", flexShrink: 0 }}>
          {dayEvents}
        </div>
      )}

      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal-content fade-in">
            <h3>{form.id ? "Edit Event" : "New Event"}</h3>
            <input className="input" placeholder="Event title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} style={{ marginBottom: 10 }} />
            <input className="input" type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} style={{ marginBottom: 10 }} />
            <div style={{ display: "flex", gap: 10, marginBottom: form.id ? 16 : 10 }}>
              <input className="input" type="time" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} />
              <input className="input" type="time" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })} />
            </div>
            {!form.id && (
              <select
                className="input"
                value={form.recurrence}
                onChange={e => setForm({ ...form, recurrence: e.target.value })}
                style={{ marginBottom: 16 }}
                aria-label="Repeat frequency"
              >
                <option value="">Does not repeat</option>
                <option value="daily">Repeats daily</option>
                <option value="weekly">Repeats weekly</option>
                <option value="monthly">Repeats monthly</option>
              </select>
            )}
            <div className="modal-actions">
              {form.id && <button className="btn" style={{ background: "rgba(239,68,68,.1)", color: "var(--red)", border: "1px solid rgba(239,68,68,.2)" }} onClick={deleteEvent}>Delete</button>}
              <button className="btn btn-ghost" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveEvent}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
