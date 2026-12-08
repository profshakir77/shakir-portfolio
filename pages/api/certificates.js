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

const SIG_COLORS = { navy: '#1F3A63', blue: '#1D4ED8', gold: '#B8893B', black: '#111111' };

function certificatePage(c) {
  const name = esc(c.studentName);
  const father = esc(c.fatherName);
  const course = esc(c.course);
  const issuer = esc(c.issuer);
  const date = esc(fmtDate(c.date));
  const fromDate = c.fromDate ? esc(fmtDate(c.fromDate)) : '';
  const id = esc(c.id);
  const sigColor = SIG_COLORS[c.sigColor] || SIG_COLORS.navy;
  const period = fromDate
    ? `<p class="period">during the period from <b>${fromDate}</b> to <b>${date}</b></p>`
    : '';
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
html, body { margin: 0; background: #C9CFD9; color: #14233F; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: Arial, Helvetica, sans-serif; }
.sheet { width: 297mm; height: 210mm; margin: 24px auto; position: relative; overflow: hidden; background: #14233F; box-shadow: 0 12px 34px rgba(0,0,0,.35); }
.bg { position: absolute; inset: 0; width: 100%; height: 100%; }
.content { position: absolute; left: 62mm; right: 62mm; top: 22mm; bottom: 20mm; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.cap { width: 34px; height: 26px; margin-bottom: 2mm; }
h1 { font-family: 'Arial Black', 'Helvetica Neue', Arial, sans-serif; font-weight: 900; font-size: 50px; letter-spacing: .01em; margin: 0; line-height: 1; color: #0B0F18; }
.sub { font-size: 21px; letter-spacing: .08em; margin: 3mm 0 0; color: #0B0F18; }
.pres { font-family: Georgia, 'Times New Roman', serif; font-size: 17px; color: #26324A; margin: 6mm 0 0; }
.name { font-family: 'Brush Script MT', 'Lucida Handwriting', 'Snell Roundhand', cursive; font-size: 58px; line-height: 1.15; margin: 1mm 0 0; padding: 0 6mm;
  background: linear-gradient(90deg, #8F6A26 0%, #E3C172 45%, #B8893B 100%); -webkit-background-clip: text; background-clip: text; color: transparent; }
.rule { width: 118mm; height: 2px; background: linear-gradient(90deg, rgba(184,137,59,0), #B8893B 18%, #B8893B 82%, rgba(184,137,59,0)); margin: 0 auto; }
.fatherline { font-size: 14px; color: #26324A; margin: 3mm 0 0; }
.fatherline b { color: #0B0F18; }
.body { font-family: Georgia, 'Times New Roman', serif; font-size: 14px; color: #26324A; margin: 5mm 0 0; line-height: 1.5; }
.body b { color: #0B0F18; }
.period { font-family: Georgia, 'Times New Roman', serif; font-size: 13px; color: #26324A; margin: 2mm 0 0; }
.sigs { display: flex; justify-content: space-around; align-items: flex-end; width: 100%; margin-top: 8mm; }
.sigblock { width: 70mm; display: flex; flex-direction: column; align-items: center; }
.sigimg { width: 78mm; height: 30mm; margin-bottom: -15mm; background: var(--sig); -webkit-mask: url(/signature.png) center / contain no-repeat; mask: url(/signature.png) center / contain no-repeat; transform: rotate(-4deg); position: relative; z-index: 2; }
.val { display: block; font-size: 14px; font-weight: 700; color: #0B0F18; border-top: 1.2px solid #26324A; padding-top: 2mm; width: 70mm; }
.role { font-size: 12px; color: #4A5569; margin-top: 1mm; }
.badge { position: absolute; left: 22mm; top: 34mm; width: 40mm; height: 52mm; }
.serial { position: absolute; right: 26mm; top: 24mm; font-size: 13px; color: #26324A; letter-spacing: .06em; }
.serial b { color: #0B0F18; font-family: "Courier New", monospace; letter-spacing: .12em; }
.code { position: absolute; left: 26mm; bottom: 18mm; font-size: 11px; color: #4A5569; letter-spacing: .04em; margin: 0; }
.dots { position: absolute; right: 24mm; bottom: 20mm; width: 46mm; height: 30mm; }
.bar { position: fixed; top: 12px; right: 12px; }
button { font: 600 14px system-ui, sans-serif; background: #14233F; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; cursor: pointer; }
@media print { html, body { background: #fff; } .sheet { margin: 0; box-shadow: none; } .bar { display: none; } }
</style>
</head>
<body>
<div class="bar"><button type="button" onclick="window.print()">Save as PDF</button></div>
<main class="sheet">
  <svg class="bg" viewBox="0 0 297 210" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="silver" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#F7F9FC"/>
        <stop offset=".42" stop-color="#A9B2C0"/>
        <stop offset=".58" stop-color="#EEF2F7"/>
        <stop offset="1" stop-color="#7F8A9C"/>
      </linearGradient>
      <linearGradient id="goldline" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#F3DA94"/>
        <stop offset=".5" stop-color="#B8893B"/>
        <stop offset="1" stop-color="#F3DA94"/>
      </linearGradient>
    </defs>
    <rect width="297" height="210" fill="#14233F"/>
    <polygon points="0,0 70,0 0,130" fill="url(#silver)"/>
    <polygon points="0,0 62,0 0,112" fill="none" stroke="url(#goldline)" stroke-width="1.4"/>
    <polygon points="297,210 227,210 297,80" fill="url(#silver)"/>
    <polygon points="297,210 235,210 297,98" fill="none" stroke="url(#goldline)" stroke-width="1.4"/>
    <polygon points="297,0 262,0 297,46" fill="url(#silver)"/>
    <polygon points="0,210 34,210 0,172" fill="url(#silver)"/>
    <polygon points="22,12 275,12 285,22 285,188 275,198 22,198 12,188 12,22" fill="#FFFFFF"/>
    <polygon points="22,12 275,12 285,22 285,188 275,198 22,198 12,188 12,22" fill="none" stroke="#D5A94E" stroke-width=".7"/>
  </svg>

  <svg class="badge" viewBox="0 0 80 104" aria-hidden="true">
    <defs>
      <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#F3DA94"/><stop offset=".5" stop-color="#B8893B"/><stop offset="1" stop-color="#7A5A20"/>
      </linearGradient>
      <radialGradient id="core" cx=".4" cy=".35" r=".7">
        <stop offset="0" stop-color="#5C8BE0"/><stop offset=".55" stop-color="#1D4ED8"/><stop offset="1" stop-color="#0B2B73"/>
      </radialGradient>
    </defs>
    <path d="M24 60 L14 102 L28 94 L36 104 L44 66 Z" fill="#1F3A63"/>
    <path d="M56 60 L66 102 L52 94 L44 104 L36 66 Z" fill="#14233F"/>
    <polygon fill="url(#rim)" points="40,4 46,11 55,8 58,17 67,17 66,26 75,30 71,38 77,45 69,50 70,59 61,60 58,69 49,66 43,74 37,66 28,69 25,60 16,59 17,50 9,45 15,38 11,30 20,26 19,17 28,17 31,8 40,11"/>
    <circle cx="40" cy="38" r="22" fill="url(#rim)"/>
    <circle cx="40" cy="38" r="17" fill="url(#core)"/>
    <circle cx="40" cy="38" r="17" fill="none" stroke="#F3DA94" stroke-width=".8" opacity=".7"/>
  </svg>

  <div class="content">
    <svg class="cap" viewBox="0 0 34 26" aria-hidden="true">
      <polygon points="17,2 33,9 17,16 1,9" fill="#1F3A63"/>
      <path d="M8 13 L8 20 Q17 25 26 20 L26 13 L17 17 Z" fill="#1F3A63"/>
      <path d="M30 10 L30 19" stroke="#B8893B" stroke-width="1.4"/>
      <circle cx="30" cy="20" r="1.8" fill="#B8893B"/>
    </svg>
    <h1>CERTIFICATE</h1>
    <p class="sub">OF COMPLETION</p>
    <p class="pres">This certificate is presented to</p>
    <div class="name">${name}</div>
    <div class="rule"></div>
    <p class="fatherline">Son, daughter or wife of <b>${father}</b></p>
    <p class="body">for successfully completing the course <b>${course}</b>.</p>
    ${period}
    <div class="sigs">
      <div class="sigblock"><span class="val">${date}</span><span class="role">Date of issue</span></div>
      <div class="sigblock">
        <div class="sigimg" style="--sig:${sigColor}"></div>
        <span class="val">${issuer}</span>
        <span class="role">Issued by</span>
      </div>
    </div>
  </div>

  <div class="serial">Certificate ID <b>${id}</b></div>

  <svg class="dots" viewBox="0 0 46 30" aria-hidden="true">
    <defs><pattern id="dp" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.05" fill="#1F3A63"/></pattern></defs>
    <polygon points="46,0 46,30 0,30" fill="url(#dp)"/>
  </svg>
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

      const sigColor = ['navy', 'blue', 'gold', 'black'].includes(body.sigColor) ? body.sigColor : 'navy';
      const seq = await kvRequest(['INCR', 'certificate:counter']).catch(() => 0);
      const serial = seq ? String(seq).padStart(4, '0') : '';
      let id = newCode();
      const taken = await kvRequest(['EXISTS', `certificate:${id}`]).catch(() => 0);
      if (taken) id = newCode();
      const createdAt = Date.now();
      await kvRequest(['HSET', `certificate:${id}`, 'id', id, 'studentName', studentName, 'fatherName', fatherName, 'course', course, 'issuer', issuer, 'date', date, 'fromDate', fromDate, 'serial', serial, 'sigColor', sigColor, 'createdAt', String(createdAt)]);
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
