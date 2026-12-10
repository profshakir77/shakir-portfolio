'use client';
import { useEffect, useState } from 'react';

// Live mentee counts per class, from the same public list as the mentorship page. Plain CSS bars.
export default function MenteeStats() {
  const [team, setTeam] = useState(null);
  useEffect(() => {
    let live = true;
    fetch('/api/team').then((r) => (r.ok ? r.json() : { team: [] })).then((d) => live && setTeam(d.team || [])).catch(() => live && setTeam([]));
    return () => { live = false; };
  }, []);
  if (!team) return <div className="card skel" style={{ height: 220 }} />;
  if (!team.length) return null;
  const byClass = new Map();
  team.forEach((m) => { const k = m.className || 'Other'; byClass.set(k, (byClass.get(k) || 0) + 1); });
  const rows = [...byClass.entries()].sort((a, b) => b[1] - a[1]);
  const max = rows[0][1];
  const projects = team.reduce((n, m) => n + (m.projects || 0), 0);
  return (
    <div className="card mstats">
      <div className="mstats-tot">
        <div><b>{team.length}</b><span>mentees</span></div>
        <div><b>{projects}</b><span>projects shipped</span></div>
        <div><b>{rows.length}</b><span>classes</span></div>
      </div>
      <ul className="mstats-bars">
        {rows.map(([k, n]) => (
          <li key={k}><span>{k}</span><span className="mstats-track"><i style={{ width: `${(n / max) * 100}%` }} /></span><b>{n}</b></li>
        ))}
      </ul>
    </div>
  );
}
