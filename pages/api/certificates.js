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
  const father = esc(c.fatherName);
  const course = esc(c.course);
  const fromDate = c.fromDate ? esc(fmtDate(c.fromDate)) : '';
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
html, body { margin: 0; background: #E9EDF3; font-family: Georgia, 'Times New Roman', serif; color: #0B1F3A; }
.sheet {
  width: 297mm; height: 210mm; margin: 24px auto; position: relative; overflow: hidden;
  background: radial-gradient(ellipse at center, #FFFDF8 0%, #F7F1E3 100%);
  box-shadow: 0 10px 40px rgba(11,31,58,.18);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 26mm 30mm 18mm; text-align: center;
}
.frame-outer { position: absolute; inset: 7mm; border: 2.5px solid #B8893B; pointer-events: none; }
.frame-inner { position: absolute; inset: 10.5mm; border: .75px solid #B8893B; pointer-events: none; }
.corner { position: absolute; width: 22mm; height: 22mm; pointer-events: none; }
.corner::before, .corner::after { content: ""; position: absolute; background: #B8893B; }
.corner.tl { top: 5mm; left: 5mm; } .corner.tr { top: 5mm; right: 5mm; }
.corner.bl { bottom: 5mm; left: 5mm; } .corner.br { bottom: 5mm; right: 5mm; }
.corner::before { width: 100%; height: 2px; top: 0; left: 0; }
.corner::after { width: 2px; height: 100%; top: 0; left: 0; }
.corner.tr::before, .corner.tr::after { left: auto; right: 0; }
.corner.bl::before, .corner.bl::after { top: auto; bottom: 0; }
.corner.br::before, .corner.br::after { top: auto; bottom: 0; left: auto; right: 0; }
.corner.tr::after, .corner.br::after { right: 0; left: auto; }
.corner.bl::after { top: auto; bottom: 0; }
.seal { width: 62px; height: 62px; margin: 0 auto; }
.kicker { font-family: 'Trebuchet MS', Arial, sans-serif; font-size: 12px; letter-spacing: .34em; text-transform: uppercase; color: #8A6A2F; margin: 0; }
h1 { font-size: 50px; font-weight: 400; letter-spacing: .02em; margin: 6px 0 4px; line-height: 1.1; }
.divider { display: flex; align-items: center; gap: 12px; justify-content: center; margin: 6px 0 14px; }
.divider span { height: 1px; width: 90px; background: #B8893B; }
.divider i { width: 7px; height: 7px; background: #B8893B; transform: rotate(45deg); display: block; }
.lead { font-size: 16px; color: #4B5668; margin: 10px 0 0; font-style: italic; }
.line { display: flex; align-items: baseline; justify-content: center; gap: 10px; flex-wrap: wrap; margin: 12px 0 0; font-size: 17px; color: #2B3A52; }
.fill { display: inline-block; border-bottom: 1.5px dotted #8A6A2F; min-width: 60mm; padding: 0 8px 2px; text-align: center; color: #0B1F3A; font-size: 17px; }
.fill.name { font-size: 36px; font-style: italic; min-width: 130mm; padding-bottom: 4px; }
.fill.course { font-size: 26px; min-width: 150mm; font-weight: 700; padding-bottom: 4px; }
.fill.sm { min-width: 90mm; font-size: 20px; }
.foot { display: grid; grid-template-columns: 1fr 1fr 1fr; align-items: end; width: 100%; margin-top: 16px; font-size: 13px; color: #4B5668; }
.col { text-align: center; }
.col .val { font-size: 15px; color: #0B1F3A; border-top: 1px solid #B8893B; padding-top: 6px; display: inline-block; min-width: 55mm; }
.sig { height: 22mm; display: flex; align-items: flex-end; justify-content: center; margin-bottom: -4px; }
.sig img { max-height: 22mm; max-width: 60mm; object-fit: contain; }
.bar { position: fixed; top: 12px; right: 12px; }
button { font: 600 14px system-ui, sans-serif; background: #0B1F3A; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; cursor: pointer; }
@media print { html, body { background: #fff; } .sheet { margin: 0; box-shadow: none; } .bar { display: none; } }
</style>
</head>
<body>
<div class="bar"><button type="button" onclick="window.print()">Save as PDF</button></div>
<main class="sheet">
  <div class="frame-outer"></div>
  <div class="frame-inner"></div>
  <div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>

  <svg class="seal" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="29" fill="none" stroke="#B8893B" stroke-width="1.5"/>
    <circle cx="32" cy="32" r="23" fill="none" stroke="#B8893B" stroke-width=".75"/>
    <path d="M32 18l3.8 9.6 10.2.8-7.8 6.6 2.5 10-8.7-5.5-8.7 5.5 2.5-10-7.8-6.6 10.2-.8z" fill="#B8893B"/>
  </svg>

  <p class="kicker">Certificate of completion</p>
  <h1>Certificate</h1>
  <div class="divider"><span></span><i></i><span></span></div>

  <p class="lead">This is to certify that</p>
  <div class="line"><span class="fill name">${name}</span></div>
  <div class="line">
    <span>Son, daughter or wife of</span>
    <span class="fill sm">${father}</span>
  </div>
  <p class="lead">has successfully completed</p>
  <div class="line"><span class="fill course">${course}</span></div>
  ${fromDate ? `<div class="line"><span>during the period from</span><span class="fill sm">${fromDate}</span><span>to</span><span class="fill sm">${date}</span></div>` : ''}

  <div class="foot">
    <div class="col"><span class="val">${date}</span><br>Date of issue</div>
    <div class="col"><div class="sig"><img src="/signature.png" alt="Signature"></div><span class="val">${issuer}</span><br>Issued by</div>
    <div class="col"><span class="val">${id}</span><br>Certificate ID</div>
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
      const fatherName = String(body.fatherName || '').trim().slice(0, 100);
      if (fatherName.length < 2) return res.status(400).json({ error: 'Enter the father or husband name.' });
      const issuer = String(body.issuer || '').trim().slice(0, 100) || 'Shakir Hussain';
      const date = String(body.date || '').trim();
      if (studentName.length < 2) return res.status(400).json({ error: 'Enter the student name.' });
      if (course.length < 2) return res.status(400).json({ error: 'Enter the course or training name.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Choose the date of issue.' });
      const fromDate = String(body.fromDate || '').trim();
      if (fromDate && (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || fromDate > date)) return res.status(400).json({ error: 'The from date must be before the date of issue.' });

      let id = newCode();
      const taken = await kvRequest(['EXISTS', `certificate:${id}`]).catch(() => 0);
      if (taken) id = newCode();
      const createdAt = Date.now();
      await kvRequest(['HSET', `certificate:${id}`, 'id', id, 'studentName', studentName, 'fatherName', fatherName, 'course', course, 'issuer', issuer, 'date', date, 'fromDate', fromDate, 'createdAt', String(createdAt)]);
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
