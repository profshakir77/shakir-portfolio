// Certificates: the admin creates a record, and a public page shows it for printing.
//   POST   /api/certificates              (admin) create a record
//   GET    /api/certificates              (admin) list records
//   GET    /api/certificates?id=CODE      (public) the printable certificate page
//   DELETE /api/certificates?id=CODE      (admin) delete a record
import { readJsonBody, kvRequest, checkAdminAuth, setCors } from '../../lib/_util';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}
function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(d) {
  const dt = new Date(`${d}T00:00:00Z`);
  if (isNaN(dt)) return d;
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
function toRecord(fields) {
  const c = {};
  for (let i = 0; i < fields.length; i += 2) c[fields[i]] = fields[i + 1];
  return c;
}

function certificatePage(c) {
  const name = esc(c.studentName);
  const course = esc(c.course);
  const issuer = esc(c.issuer);
  const date = esc(fmtDate(c.date));
  const id = esc(c.id);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Certificate: ${name}</title>
<style>
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #eef2f7; font-family: Georgia, 'Times New Roman', serif; color: #0B1F3A; }
.sheet { width: 297mm; height: 210mm; margin: 24px auto; background: #fff; position: relative; padding: 18mm 24mm; box-shadow: 0 6px 30px rgba(11,31,58,.12); display: flex; flex-direction: column; justify-content: center; text-align: center; }
.sheet::before { content: ""; position: absolute; inset: 8mm; border: 1.5px solid #B8893B; pointer-events: none; }
.sheet::after { content: ""; position: absolute; inset: 11mm; border: .5px solid #B8893B; pointer-events: none; }
.kicker { font-size: 13px; letter-spacing: .3em; text-transform: uppercase; color: #B8893B; }
h1 { font-size: 46px; font-weight: 400; margin: 10px 0 6px; }
.lead { font-size: 16px; color: #5B6576; margin: 0; }
.name { font-size: 42px; font-style: italic; margin: 14px 0 12px; }
.course { font-size: 23px; margin: 6px 0 0; }
.meta { display: flex; justify-content: space-around; align-items: flex-end; margin-top: auto; padding-top: 28px; font-size: 14px; color: #5B6576; }
.meta div { min-width: 200px; }
.meta b { display: block; font-size: 16px; font-weight: 400; color: #0B1F3A; border-top: 1px solid #B8893B; padding-top: 6px; margin-bottom: 6px; }
.bar { position: fixed; top: 12px; right: 12px; }
button { font: 600 14px system-ui, sans-serif; background: #0B1F3A; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; cursor: pointer; }
@media print { html, body { background: #fff; } .sheet { margin: 0; box-shadow: none; } .bar { display: none; } }
</style>
</head>
<body>
<div class="bar"><button type="button" onclick="window.print()">Save as PDF</button></div>
<main class="sheet">
  <div class="kicker">Certificate of completion</div>
  <h1>Certificate</h1>
  <p class="lead">This certifies that</p>
  <div class="name">${name}</div>
  <p class="lead">has successfully completed</p>
  <div class="course">${course}</div>
  <div class="meta">
    <div><b>${issuer}</b>Issued by</div>
    <div><b>${date}</b>Date of issue</div>
    <div><b>${id}</b>Certificate ID</div>
  </div>
</main>
</body>
</html>`;
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Password');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const isAdmin = checkAdminAuth(req);
  const code = String(req.query.id || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);

  try {
    if (req.method === 'GET' && code) {
      const fields = await kvRequest(['HGETALL', `certificate:${code}`]).catch(() => null);
      if (!fields || !fields.length) return res.status(404).send('Certificate not found.');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(certificatePage(toRecord(fields)));
    }

    if (req.method === 'GET') {
      if (!isAdmin) return res.status(401).json({ error: 'Unauthorized' });
      const ids = await kvRequest(['ZREVRANGE', 'certificates', '0', '199']).catch(() => []);
      const records = await Promise.all((ids || []).map(async (cid) => {
        const fields = await kvRequest(['HGETALL', `certificate:${cid}`]).catch(() => null);
        return fields && fields.length ? toRecord(fields) : null;
      }));
      return res.status(200).json({ certificates: records.filter(Boolean) });
    }

    if (req.method === 'POST') {
      if (!isAdmin) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readJsonBody(req);
      const studentName = String(body.studentName || '').trim().slice(0, 100);
      const course = String(body.course || '').trim().slice(0, 150);
      const issuer = String(body.issuer || '').trim().slice(0, 100) || 'Shakir Hussain';
      const date = String(body.date || '').trim();
      if (studentName.length < 2) return res.status(400).json({ error: 'Enter the student name.' });
      if (course.length < 2) return res.status(400).json({ error: 'Enter the course or training name.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Choose the date of issue.' });

      let id = newCode();
      const taken = await kvRequest(['EXISTS', `certificate:${id}`]).catch(() => 0);
      if (taken) id = newCode();
      const createdAt = Date.now();
      await kvRequest(['HSET', `certificate:${id}`, 'id', id, 'studentName', studentName, 'course', course, 'issuer', issuer, 'date', date, 'createdAt', String(createdAt)]);
      await kvRequest(['ZADD', 'certificates', String(createdAt), id]);
      return res.status(201).json({ ok: true, id });
    }

    if (req.method === 'DELETE') {
      if (!isAdmin) return res.status(401).json({ error: 'Unauthorized' });
      if (!code) return res.status(400).json({ error: 'Certificate code required.' });
      await kvRequest(['DEL', `certificate:${code}`]);
      await kvRequest(['ZREM', 'certificates', code]);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    if (err.code === 'KV_NOT_CONFIGURED') return res.status(503).json({ error: 'Storage not configured.' });
    return res.status(500).json({ error: 'Could not complete the request.' });
  }
}
