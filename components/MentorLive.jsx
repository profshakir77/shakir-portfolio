'use client';
import { useEffect, useMemo, useState } from 'react';
import Tilt from './Tilt';

function useApi(url, key) {
  const [state, setState] = useState({ loading: true, items: [] });
  useEffect(() => {
    let live = true;
    fetch(url)
      .then((r) => (r.ok ? r.json() : { [key]: [] }))
      .then((d) => live && setState({ loading: false, items: d[key] || [] }))
      .catch(() => live && setState({ loading: false, items: [] }));
    return () => { live = false; };
  }, [url, key]);
  return state;
}

// Shows the project picture, or the initials if there is no picture or it fails to load.
function ProjectImage({ src, alt, fallback }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span>{fallback}</span>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />;
}

const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
function hue(str) { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360; return h; }

function Member({ m, i }) {
  const [flip, setFlip] = useState(false);
  const h = hue(m.name);
  const since = m.joined ? new Date(m.joined).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : null;
  return (
    <div className={'member' + (flip ? ' flipped' : '')} style={{ '--d': `${i * 70}ms` }}>
      <button type="button" className="member-in" onClick={() => setFlip(!flip)} aria-pressed={flip} aria-label={`${m.name}, show ${flip ? 'summary' : 'details'}`}>
        <span className="face front card">
          <span className="avatar" style={{ '--h1': `hsl(${h} 70% 55%)`, '--h2': `hsl(${(h + 50) % 360} 75% 45%)` }}>
            <span>{initials(m.name)}</span>
          </span>
          <b className="mname">{m.name}</b>
          <span className="mrole">Mentee{since ? ` since ${since}` : ''}</span>
          {m.regNo && <span className="mrole" style={{ fontSize: 12 }}>Registration # <b>{m.regNo}</b></span>}
          {(m.className || m.section || m.session) && (
            <span className="mrole" style={{ fontSize: 12 }}>{[m.className || m.section ? categoryOf(m) : '', m.session].filter(Boolean).join(' · ')}</span>
          )}
          <span className="mstat"><strong>{m.projects}</strong> {m.projects === 1 ? 'project' : 'projects'} shipped</span>
          <span className="mhint">Tap to flip</span>
        </span>
        <span className="face back card">
          <b className="mname">{m.name}</b>
          <span className="mbio">{m.bio || 'Building real projects with guidance on code quality, Git workflow and deployment.'}</span>
          <span className="mhint">Tap to flip back</span>
        </span>
      </button>
      {(m.github || m.linkedin) && (
        <div className="mlinks">
          {m.github && <a href={m.github} target="_blank" rel="noopener nofollow">GitHub ↗</a>}
          {m.linkedin && <a href={m.linkedin} target="_blank" rel="noopener nofollow">LinkedIn ↗</a>}
        </div>
      )}
    </div>
  );
}

// Group label for a student or project: class and section, or "Other" when neither is set.
function categoryOf(p) {
  if (!p.className && !p.section) return 'Other';
  return [p.className, p.section ? 'Section ' + p.section : ''].filter(Boolean).join(' · ');
}

export function Team() {
  const { loading, items } = useApi('/api/team', 'team');
  const groups = useMemo(() => {
    const map = new Map();
    items.forEach((m) => {
      const k = categoryOf(m);
      map.set(k, [...(map.get(k) || []), m]);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [items]);
  const [active, setActive] = useState('All');
  if (loading) return <div className="mgrid">{[0, 1, 2, 3].map((i) => <div key={i} className="card skel" />)}</div>;
  const current = active === 'All' || groups.some(([k]) => k === active) ? active : 'All';
  const shown = current === 'All' ? items : (groups.find(([k]) => k === current) || [null, []])[1];
  return (
    <>
      {groups.length > 1 && (
        <div className="proj-cats" role="tablist" aria-label="Mentee classes">
          <button type="button" role="tab" aria-selected={current === 'All'} className="proj-cat" onClick={() => setActive('All')}>
            All <span>{items.length}</span>
          </button>
          {groups.map(([k, list]) => (
            <button key={k} type="button" role="tab" aria-selected={k === current} className="proj-cat" onClick={() => setActive(k)}>
              {k} <span>{list.length}</span>
            </button>
          ))}
        </div>
      )}
      <div className="mgrid">
        {shown.map((m, i) => <Member key={m.id || m.name} m={m} i={i} />)}
        <a className="member join card" href="/student-portal.html">
          <span className="join-plus" aria-hidden="true">+</span>
          <b className="mname">Your name here</b>
          <span className="mrole">Join the team as a mentee and get your work on this page.</span>
          <span className="go">Join as a student →</span>
        </a>
      </div>
    </>
  );
}

export function StudentProjects() {
  const { loading, items } = useApi('/api/projects', 'projects');
  const groups = useMemo(() => {
    const map = new Map();
    items.forEach((p) => {
      const k = categoryOf(p);
      map.set(k, [...(map.get(k) || []), p]);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  }, [items]);
  const [active, setActive] = useState(null);
  const [limit, setLimit] = useState(9);
  if (loading) return <div className="pgrid">{[0, 1, 2].map((i) => <div key={i} className="card skel tall" />)}</div>;
  if (!items.length) {
    return (
      <div className="empty-3d card">
        <div className="cube" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
        <div>
          <h3>The showcase is warming up.</h3>
          <p>Approved mentee projects appear here automatically. Be the first to ship one.</p>
          <a href="/student-portal.html" className="btn primary">Submit your project</a>
        </div>
      </div>
    );
  }
  const current = groups.find(([k]) => k === active) ? active : groups[0][0];
  const all = (groups.find(([k]) => k === current) || [null, []])[1];
  const shown = all.slice(0, limit);
  return (
    <>
      {groups.length > 1 && (
        <div className="proj-cats" role="tablist" aria-label="Project groups">
          {groups.map(([k, list]) => (
            <button key={k} type="button" role="tab" aria-selected={k === current} className="proj-cat" onClick={() => { setActive(k); setLimit(9); }}>
              {k} <span>{list.length}</span>
            </button>
          ))}
        </div>
      )}
    <div className="pgrid">
      {shown.map((p) => (
        <Tilt key={p.id} className="card proj">
          <div className="ph mono">
            <ProjectImage src={p.imageUrl} alt={p.title} fallback={initials(p.title || 'P')} />
          </div>
          <div className="body lift">
            <span className="tag">by {p.studentName}</span>
            {(p.regNo || p.session) && <p style={{ fontSize: 13, opacity: 0.75, margin: '4px 0 0' }}>{[p.regNo && <span key="r">Registration # <b>{p.regNo}</b></span>, p.session && <span key="s">{p.session}</span>].filter(Boolean).reduce((a, b) => [a, ' · ', b])}</p>}
            <h3>{p.title}</h3>
            <p>{p.description}</p>
            {p.tech?.filter(Boolean).length > 0 && <div className="chips">{p.tech.filter(Boolean).map((t) => <span key={t}>{t.trim()}</span>)}</div>}
            {(p.githubUrl || p.liveUrl) && (
              <div className="go-row">
                {p.liveUrl && <a className="go" href={p.liveUrl} target="_blank" rel="noopener nofollow">Live site ↗</a>}
                {p.githubUrl && <a className="go" href={p.githubUrl} target="_blank" rel="noopener nofollow">GitHub ↗</a>}
              </div>
            )}
          </div>
        </Tilt>
      ))}
    </div>
    {all.length > limit && (
      <div style={{ textAlign: 'center', marginTop: 24 }}>
        <button type="button" className="btn" onClick={() => setLimit(limit + 9)}>Show more projects ({all.length - limit} left)</button>
      </div>
    )}
    </>
  );
}
