import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  MessageSquare,
  CheckSquare,
  Calendar,
  MoreHorizontal,
  Flame,
  BookOpen,
  BarChart3,
  StickyNote,
  Shield,
  Settings,
  X,
} from "lucide-react";

const PRIMARY_TABS = [
  { to: "/", icon: LayoutDashboard, label: "Home", end: true },
  { to: "/chat", icon: MessageSquare, label: "Chat" },
  { to: "/todos", icon: CheckSquare, label: "Tasks" },
  { to: "/calendar", icon: Calendar, label: "Calendar" },
];

const MORE_ITEMS = [
  { to: "/habits", icon: Flame, label: "Habits" },
  { to: "/journal", icon: BookOpen, label: "Journal" },
  { to: "/finance", icon: BarChart3, label: "Finance" },
  { to: "/notes", icon: StickyNote, label: "Notes" },
  { to: "/vault", icon: Shield, label: "Vault" },
  { to: "/settings", icon: Settings, label: "Settings" },
];

export default function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const isMoreActive = MORE_ITEMS.some((item) => location.pathname === item.to);

  return (
    <>
      {moreOpen && (
        <div className="more-sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="more-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="more-sheet-header">
              <span>More</span>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: 4, border: "none", minHeight: 0 }}
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
              >
                <X size={16} />
              </button>
            </div>
            <div className="more-sheet-grid">
              {MORE_ITEMS.map(({ to, icon: Icon, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    `more-sheet-item${isActive ? " active" : ""}`
                  }
                >
                  <Icon size={18} />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav className="bottom-nav" aria-label="Mobile navigation">
        {PRIMARY_TABS.map(({ to, icon: Icon, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setMoreOpen(false)}
            className={({ isActive }) =>
              `bottom-nav-item${isActive ? " active" : ""}`
            }
          >
            <Icon size={18} />
            <span>{label}</span>
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className={`bottom-nav-item${moreOpen || isMoreActive ? " active" : ""}`}
        >
          <MoreHorizontal size={18} />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
