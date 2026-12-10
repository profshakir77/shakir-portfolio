import { readJsonBody, kvRequest, checkAdminAuth, setCors } from '../../lib/_util';
import { deleteStudentAccount } from '../../lib/_accounts';
export default async function handler(req, res) {
  setCors(res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Password');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!checkAdminAuth(req)) return res.status(401).json({ error: 'Unauthorized' });
  const id = req.query.id;
  if (!id) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    try {
      const ids = await kvRequest(['ZREVRANGE', 'students', '0', '99']);
      if (!ids || !ids.length) return res.status(200).json({ students: [] });
      const students = await Promise.all(ids.map(async (sid) => {
        const fields = await kvRequest(['HGETALL', `student:${sid}`]).catch(() => null);
        if (!fields || !fields.length) return null;
        const s = {};
        for (let i = 0; i < fields.length; i += 2) s[fields[i]] = fields[i + 1];
        const [hasPhoto, hasIdCard] = await Promise.all([
          kvRequest(['EXISTS', `student:file:${sid}:photo`]).catch(() => 0),
          kvRequest(['EXISTS', `student:file:${sid}:idcard`]).catch(() => 0),
        ]);
        return {
          id: s.id, name: s.name, email: s.email, bio: s.bio, github: s.github, status: s.status, createdAt: Number(s.createdAt),
          studentId: s.studentId || '', session: s.session || 'Fall 2026', semester: s.semester || '', className: s.className || '', section: s.section || '',
          subjectName: s.subjectName || '', shift: s.shift || '', offeringId: s.offeringId || '',
          hasPhoto: !!hasPhoto, hasIdCard: !!hasIdCard,
        };
      }));
      return res.status(200).json({ students: students.filter(Boolean) });
    } catch (err) {
      if (err.code === 'KV_NOT_CONFIGURED') return res.status(200).json({ students: [], warning: 'Storage not configured.' });
      return res.status(500).json({ error: 'Could not load students.' });
    }
  }
  // Uploaded images: GET /api/students/:id?file=photo|idcard (admin only).
  if (req.method === 'GET') {
    const file = req.query.file;
    if (!['photo', 'idcard'].includes(file)) return res.status(400).json({ error: 'file must be photo or idcard.' });
    const data = await kvRequest(['GET', `student:file:${id}:${file}`]).catch(() => null);
    if (!data) return res.status(404).json({ error: 'No file uploaded.' });
    return res.status(200).json({ data });
  }

  if (req.method === 'PATCH') {
    const body = await readJsonBody(req);
    const action = body.action;

    // Put an existing student into a course: sets class, semester, subject and shift.
    // The section is kept as it is, so check it after the change.
    if (action === 'assign-course') {
      const offeringId = String(body.offeringId || '');
      const fields = offeringId ? await kvRequest(['HGETALL', `offering:${offeringId}`]).catch(() => null) : null;
      if (!fields || !fields.length) return res.status(400).json({ error: 'Choose a course to assign.' });
      const o = {};
      for (let i = 0; i < fields.length; i += 2) o[fields[i]] = fields[i + 1];
      let offeringSections = [];
      try { offeringSections = JSON.parse(o.sections || '[]'); } catch (e) { offeringSections = []; }
      // Keep the student's section if the course has it, use the section sent, or use the
      // course's only section. Otherwise leave it empty so the admin can choose.
      const current = String((await kvRequest(['HGET', `student:${id}`, 'section']).catch(() => '')) || '');
      const requested = String(body.section || '').trim().toUpperCase();
      let section = '';
      if (requested && offeringSections.includes(requested)) section = requested;
      else if (offeringSections.includes(current)) section = current;
      else if (offeringSections.length === 1) section = offeringSections[0];
      await kvRequest(['HSET', `student:${id}`,
        'className', o.className, 'subjectName', o.subject, 'semester', o.semester,
        'shift', o.shift, 'offeringId', offeringId, 'section', section,
      ]);
      return res.status(200).json({ ok: true, section });
    }

    if (!['approve', 'reject'].includes(action)) return res.status(400).json({ error: 'action must be approve or reject.' });
    const status = action === 'approve' ? 'approved' : 'rejected';
    await kvRequest(['HSET', `student:${id}`, 'status', status]);
    return res.status(200).json({ ok: true, status });
  }
  if (req.method === 'DELETE') {
    try {
      const exists = await kvRequest(['EXISTS', `student:${id}`]);
      if (!exists) return res.status(404).json({ error: 'Account not found.' });
      await deleteStudentAccount(id);
      return res.status(200).json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: 'Could not delete that account.' });
    }
  }
  return res.status(405).json({ error: 'Method not allowed' });
}
