import { useState, useEffect } from "react";
import { apiGet, apiPost, apiDelete } from "../api";
import { Lock, Shuffle, ChevronLeft, ChevronRight, Trash2, Plus } from "lucide-react";

const TAGS = [
  { id: "moment", label: "Moment", color: "var(--accent)" },
  { id: "win", label: "Win", color: "var(--green)" },
  { id: "people", label: "People", color: "var(--amber)" },
  { id: "lesson", label: "Lesson", color: "var(--text-1)" },
];

export default function HappyJar() {
  const [summary, setSummary] = useState(null);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [jarData, setJarData] = useState(null);
  const [content, setContent] = useState("");
  const [tag, setTag] = useState("moment");
  const [dropMsg, setDropMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const [readMode, setReadMode] = useState("one"); // "one" | "all"
  const [cardIdx, setCardIdx] = useState(0);
  const [randomChit, setRandomChit] = useState(null);
  const [randomEmpty, setRandomEmpty] = useState(false);

  const loadSummary = async () => {
    try {
      const data = await apiGet("/api/happy-jar/summary", { maxAge: 0 });
      setSummary(data);
    } catch {}
  };

  const loadYear = async (year) => {
    try {
      const data = await apiGet(`/api/happy-jar/chits?year=${year}`, { maxAge: 0 });
      setJarData(data);
      setCardIdx(0);
    } catch {}
  };

  useEffect(() => {
    loadSummary();
    loadYear(selectedYear);
  }, []);

  const selectYear = (year) => {
    setSelectedYear(year);
    loadYear(year);
  };

  const dropChit = async (e) => {
    e.preventDefault();
    if (!content.trim() || busy) return;
    setBusy(true);
    try {
      const res = await apiPost("/api/happy-jar/chits", { content: content.trim(), tag });
      setContent("");
      setDropMsg(`Sealed in ${res.year} jar · opens ${res.unlocks_on}`);
      setTimeout(() => setDropMsg(""), 3000);
      await loadSummary();
      if (selectedYear === res.year) await loadYear(res.year);
    } catch {
      setDropMsg("Could not save chit.");
    } finally {
      setBusy(false);
    }
  };

  const pullRandom = async () => {
    setRandomEmpty(false);
    try {
      const res = await apiGet("/api/happy-jar/random", { maxAge: 0 });
      if (res.chit) setRandomChit(res.chit);
      else setRandomEmpty(true);
    } catch {}
  };

  const deleteChit = async (id) => {
    if (!confirm("Delete this chit from the archive?")) return;
    try {
      await apiDelete(`/api/happy-jar/chits/${id}`);
      await loadSummary();
      await loadYear(selectedYear);
    } catch {}
  };

  const getTagMeta = (t) => TAGS.find((x) => x.id === t) || TAGS[0];

  const currentYear = summary?.current_year ?? new Date().getFullYear();
  const jars = summary?.jars ?? [];
  const chits = jarData?.chits ?? [];
  const activeChit = chits[cardIdx];

  return (
    <div className="fade-in">
      {/* Drop a chit into the current year's sealed jar */}
      <form className="card" onSubmit={dropChit} style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-0)" }}>
            Drop a chit for {currentYear}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-2)", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Lock size={12} />
            {summary?.current_count ?? 0} sealed · opens Jan 1, {currentYear + 1}
          </div>
        </div>

        <textarea
          className="input"
          rows={3}
          placeholder="One good thing worth remembering today…"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          style={{ width: "100%", marginBottom: 12, lineHeight: 1.5 }}
        />

        <div className="jar-drop-footer">
          <div className="todo-pill-row">
            {TAGS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`todo-opt-pill${tag === t.id ? " active" : ""}`}
                onClick={() => setTag(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {dropMsg && <span style={{ fontSize: 12, color: "var(--green)" }}>{dropMsg}</span>}
            <button type="submit" className="btn btn-primary" disabled={busy || !content.trim()}>
              <Plus size={14} /> Drop in Jar
            </button>
          </div>
        </div>
      </form>

      {/* Having a rough day — random chit from past unlocked years */}
      <div className="card jar-rough-day" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-0)" }}>Having a rough day?</div>
            <div style={{ fontSize: 12, color: "var(--text-2)" }}>
              Pull one random chit from a past year without spoiling {currentYear}.
            </div>
          </div>
          <button type="button" className="btn btn-ghost" onClick={pullRandom}>
            <Shuffle size={14} /> Pull Random
          </button>
        </div>

        {randomChit && (
          <div className="jar-chit-card fade-in" style={{ marginTop: 14, borderLeft: `3px solid ${getTagMeta(randomChit.tag).color}` }}>
            <div className="jar-chit-meta">
              <span>{randomChit.date}</span>
              <span style={{ color: getTagMeta(randomChit.tag).color }}>{getTagMeta(randomChit.tag).label}</span>
            </div>
            <p className="jar-chit-text">{randomChit.content}</p>
          </div>
        )}
        {randomEmpty && (
          <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 10 }}>
            No unlocked chits from past years yet — your {currentYear} jar unlocks Jan 1, {currentYear + 1}.
          </div>
        )}
      </div>

      {/* Year selector */}
      {jars.length > 0 && (
        <div className="todo-tag-filters" style={{ marginBottom: 14 }}>
          {jars.map((j) => (
            <button
              key={j.year}
              type="button"
              className={selectedYear === j.year ? "btn btn-primary" : "btn btn-ghost"}
              style={{ padding: "5px 12px", fontSize: 12 }}
              onClick={() => selectYear(j.year)}
            >
              {j.sealed && <Lock size={11} style={{ marginRight: 2 }} />}
              {j.year} ({j.count})
            </button>
          ))}
        </div>
      )}

      {/* Jar content */}
      {jarData?.sealed ? (
        <div className="card jar-sealed-box">
          <Lock size={22} color="var(--text-2)" />
          <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text-0)" }}>
            {jarData.year} Jar is Sealed
          </div>
          <div style={{ fontSize: 13, color: "var(--text-2)" }}>
            {jarData.count} {jarData.count === 1 ? "chit" : "chits"} tucked away · Unlocks {jarData.unlocks_on}
          </div>
        </div>
      ) : jarData ? (
        <div>
          {/* Summary bar */}
          <div className="jar-summary-bar">
            <strong>{jarData.count} chits</strong>
            {Object.entries(jarData.tag_counts || {}).map(([t, c]) => (
              <span key={t} style={{ color: getTagMeta(t).color }}>
                · {c} {t}
              </span>
            ))}
            <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              <button
                type="button"
                className={readMode === "one" ? "btn btn-primary" : "btn btn-ghost"}
                style={{ padding: "3px 10px", fontSize: 11 }}
                onClick={() => setReadMode("one")}
              >
                One by one
              </button>
              <button
                type="button"
                className={readMode === "all" ? "btn btn-primary" : "btn btn-ghost"}
                style={{ padding: "3px 10px", fontSize: 11 }}
                onClick={() => setReadMode("all")}
              >
                Read all
              </button>
            </div>
          </div>

          {chits.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--text-2)", fontSize: 13, padding: "28px 0" }}>
              No chits in the {jarData.year} jar.
            </div>
          ) : readMode === "one" && activeChit ? (
            <div className="card jar-chit-card fade-in" style={{ borderLeft: `3px solid ${getTagMeta(activeChit.tag).color}`, padding: 20 }}>
              <div className="jar-chit-meta">
                <span>{activeChit.date}</span>
                <span style={{ color: getTagMeta(activeChit.tag).color }}>{getTagMeta(activeChit.tag).label}</span>
              </div>
              <p className="jar-chit-text" style={{ fontSize: 15, margin: "10px 0 16px" }}>
                {activeChit.content}
              </p>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={cardIdx === 0}
                  onClick={() => setCardIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <span style={{ fontSize: 12, color: "var(--text-2)" }}>
                  {cardIdx + 1} / {chits.length}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={cardIdx >= chits.length - 1}
                  onClick={() => setCardIdx((i) => Math.min(chits.length - 1, i + 1))}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {chits.map((c) => {
                const tm = getTagMeta(c.tag);
                return (
                  <div key={c.id} className="card jar-chit-card" style={{ borderLeft: `3px solid ${tm.color}` }}>
                    <div className="jar-chit-meta">
                      <span>{c.date}</span>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ color: tm.color }}>{tm.label}</span>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: 3, border: "none", color: "var(--text-2)" }}
                          onClick={() => deleteChit(c.id)}
                          title="Delete chit"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    <p className="jar-chit-text">{c.content}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
