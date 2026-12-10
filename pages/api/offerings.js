// Course offerings: the subjects a class is taught, with its shift and sections.
//   GET    /api/offerings              public, used by the student registration form
//   POST   /api/offerings              admin: add an offering
//   PATCH  /api/offerings?id=...       admin: edit an offering
//   DELETE /api/offerings?id=...       admin: remove an offering
// Students never type their class, subject or section. They pick them from this list.
import { readJsonBody, kvRequest, checkAdminAuth, setCors } from '../../lib/_util';

const SHIFTS = ['morning', 'evening'];
const SESSION_TERMS = ['Summer', 'Fall'];

// Reads the session from the body: a season (Summer or Fall) and a four-digit year.
function parseSession(body) {
  const term = String(body.sessionTerm || '').trim();
  const year = String(body.sessionYear || '').trim();
  if (!SESSION_TERMS.includes(term)) return null;
  if (!/^20\d{2}$/.test(year)) return null;
  return { term, year, label: `${term} ${year}` };
}

function parseSections(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(/[,\s]+/);
  const out = [];
  for (const item of list) {
    const s = String(item || '').trim().toUpperCase();
    if (!s) continue;
    if (!/^[A-Z0-9]{1,10}$/.test(s)) return null;
    if (!out.includes(s)) out.push(s);
  }
  return out.length && out.length <= 10 ? out : null;
}

function rowToObject(fields) {
  const o = {};
  for (let i = 0; i < fields.length; i += 2) o[fields[i]] = fields[i + 1];
  return o;
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Password');
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    if (req.method === 'GET') {
      const ids = (await kvRequest(['ZRANGE', 'offerings', '0', '-1'])) || [];
      const items = await Promise.all(ids.map(async (id) => {
        const fields = await kvRequest(['HGETALL', `offering:${id}`]).catch(() => null);
        if (!fields || !fields.length) return null;
        const o = rowToObject(fields);
        let sections = [];
        try { sections = JSON.parse(o.sections || '[]'); } catch (e) { sections = []; }
        return { id, subject: o.subject, className: o.className, shift: o.shift, semester: o.semester, session: o.session || '', sections };
      }));
      const offerings = items.filter(Boolean).sort((a, b) =>
        Number(a.semester) - Number(b.semester) ||
        a.className.localeCompare(b.className, undefined, { numeric: true }) ||
        a.subject.localeCompare(b.subject)
      );
      return res.status(200).json({ offerings });
    }

    if (!checkAdminAuth(req)) return res.status(401).json({ error: 'Unauthorized' });

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const subject = String(body.subject || '').trim().slice(0, 100);
      const className = String(body.className || '').trim().slice(0, 40);
      const shift = String(body.shift || '').trim().toLowerCase();
      const semester = String(body.semester || '').trim();
      const sections = parseSections(body.sections);
      const session = parseSession(body);

      if (!subject) return res.status(400).json({ error: 'Subject name is required.' });
      if (!className) return res.status(400).json({ error: 'Class is required (e.g. BSCS-VII).' });
      if (!SHIFTS.includes(shift)) return res.status(400).json({ error: 'Shift must be morning or evening.' });
      if (!/^[1-8]$/.test(semester)) return res.status(400).json({ error: 'Semester must be 1 to 8.' });
      if (!sections) return res.status(400).json({ error: 'Enter up to 10 sections, such as A, B, C.' });
      if (!session) return res.status(400).json({ error: 'Choose a session season (Summer or Fall) and a year.' });

      const id = `of_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const createdAt = Date.now();
      await kvRequest(['HSET', `offering:${id}`,
        'id', id, 'subject', subject, 'className', className, 'shift', shift,
        'semester', semester, 'sections', JSON.stringify(sections), 'session', session.label, 'createdAt', String(createdAt),
      ]);
      await kvRequest(['ZADD', 'offerings', String(createdAt), id]);
      return res.status(201).json({ offering: { id, subject, className, shift, semester, session: session.label, sections } });
    }

    if (req.method === 'PATCH') {
      const id = String(req.query.id || '');
      if (!id) return res.status(400).json({ error: 'Offering id is required.' });
      const exists = await kvRequest(['EXISTS', `offering:${id}`]);
      if (!exists) return res.status(404).json({ error: 'Course not found.' });
      const body = await readJsonBody(req);
      const subject = String(body.subject || '').trim().slice(0, 100);
      const className = String(body.className || '').trim().slice(0, 40);
      const shift = String(body.shift || '').trim().toLowerCase();
      const semester = String(body.semester || '').trim();
      const sections = parseSections(body.sections);
      const session = parseSession(body);

      if (!subject) return res.status(400).json({ error: 'Subject name is required.' });
      if (!className) return res.status(400).json({ error: 'Class is required (e.g. BSCS-VII).' });
      if (!SHIFTS.includes(shift)) return res.status(400).json({ error: 'Shift must be morning or evening.' });
      if (!/^[1-8]$/.test(semester)) return res.status(400).json({ error: 'Semester must be 1 to 8.' });
      if (!sections) return res.status(400).json({ error: 'Enter up to 10 sections, such as A, B, C.' });
      if (!session) return res.status(400).json({ error: 'Choose a session season (Summer or Fall) and a year.' });

      await kvRequest(['HSET', `offering:${id}`,
        'subject', subject, 'className', className, 'shift', shift,
        'semester', semester, 'sections', JSON.stringify(sections), 'session', session.label,
      ]);
      return res.status(200).json({ offering: { id, subject, className, shift, semester, session: session.label, sections } });
    }

    if (req.method === 'DELETE') {
      const id = String(req.query.id || '');
      if (!id) return res.status(400).json({ error: 'Offering id is required.' });
      const exists = await kvRequest(['EXISTS', `offering:${id}`]);
      if (!exists) return res.status(404).json({ error: 'Course not found.' });
      await kvRequest(['DEL', `offering:${id}`]);
      await kvRequest(['ZREM', 'offerings', id]);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: 'Could not process the course list.' });
  }
}
