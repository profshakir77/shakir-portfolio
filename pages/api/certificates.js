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
  const issuer = esc(c.issuer);
  const date = esc(fmtDate(c.date));
  const fromDate = c.fromDate ? esc(fmtDate(c.fromDate)) : '';
  const id = esc(c.id);
  const period = fromDate
    ? `<p class="period">during the period from <span class="ink">${fromDate}</span> to <span class="ink">${date}</span></p>`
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
html, body { margin: 0; background: #DCD6C8; color: #1B2A3F; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: Georgia, 'Times New Roman', serif; }
.sheet {
  width: 297mm; height: 210mm; margin: 24px auto; position: relative; overflow: hidden;
  background:
    radial-gradient(ellipse at 45% 35%, rgba(255,255,255,.55) 0%, rgba(255,255,255,0) 60%),
    radial-gradient(ellipse at 50% 50%, #FBF8EF 0%, #F1EAD6 75%, #E7DDC2 100%);
  box-shadow: 0 12px 34px rgba(30,26,18,.28), inset 0 0 60px rgba(120,95,40,.14);
  padding: 20mm 26mm 14mm;
  display: flex; flex-direction: column; align-items: center; text-align: center;
}
.rule-outer { position: absolute; inset: 7mm; border: 1.4px solid #2C3E5A; pointer-events: none; }
.rule-inner { position: absolute; inset: 9.5mm; border: .6px solid #2C3E5A; pointer-events: none; }
.ribbon { width: 300px; height: 92px; margin-top: -2mm; }
.title { font-size: 46px; font-weight: 400; margin: 2px 0 0; letter-spacing: .02em; color: #1B2A3F; }
.subtitle { font-style: italic; font-size: 17px; color: #4A5569; margin: 4px 0 0; }
.presented { font-size: 15px; color: #4A5569; margin: 16px 0 0; }
.name { font-family: 'Brush Script MT', 'Lucida Handwriting', 'Snell Roundhand', cursive; font-size: 58px; line-height: 1.1; color: #17263C; margin: 4px 0 2px; }
.nameline { width: 150mm; border-bottom: 1px solid #2C3E5A; margin: 0 auto; }
.small { font-size: 15px; color: #4A5569; margin: 10px 0 0; }
.fieldline { display: flex; align-items: flex-end; justify-content: center; gap: 8px; font-size: 15px; color: #4A5569; margin: 8px 0 0; }
.fieldline .ink { font-size: 20px; font-style: italic; color: #17263C; border-bottom: 1px solid #2C3E5A; min-width: 85mm; padding: 0 6px 2px; }
.course { font-size: 27px; font-weight: 700; color: #17263C; margin: 6px 0 0; }
.period { font-size: 15px; color: #4A5569; margin: 10px 0 0; }
.period .ink { color: #17263C; font-style: italic; }
.foot { position: absolute; left: 26mm; right: 26mm; bottom: 15mm; display: flex; justify-content: space-between; align-items: flex-end; }
.block { width: 62mm; text-align: center; font-size: 13px; color: #4A5569; }
.block .val { display: block; font-size: 16px; color: #17263C; border-bottom: 1px solid #2C3E5A; padding-bottom: 3px; margin-bottom: 4px; min-height: 22px; }
.sigwrap { position: relative; height: 24mm; }
.sigwrap img { position: absolute; left: 50%; bottom: 2px; transform: translateX(-50%) rotate(-3deg); max-height: 26mm; max-width: 58mm; }
.stamp { position: absolute; right: 36mm; bottom: 19mm; width: 118px; height: 118px; transform: rotate(-9deg); mix-blend-mode: multiply; opacity: .86; }
.idline { font-family: 'Courier New', monospace; font-size: 12px; color: #4A5569; letter-spacing: .08em; }
.bar { position: fixed; top: 12px; right: 12px; }
button { font: 600 14px system-ui, sans-serif; background: #1B2A3F; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; cursor: pointer; }
@media print { html, body { background: #fff; } .sheet { margin: 0; box-shadow: none; } .bar { display: none; } }
</style>
</head>
<body>
<div class="bar"><button type="button" onclick="window.print()">Save as PDF</button></div>
<main class="sheet">
  <div class="rule-outer"></div>
  <div class="rule-inner"></div>

  <svg class="ribbon" viewBox="0 0 300 92" aria-hidden="true">
    <defs>
      <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#E9CD86"/>
        <stop offset=".5" stop-color="#B8893B"/>
        <stop offset="1" stop-color="#8F6A26"/>
      </linearGradient>
    </defs>
    <path d="M0 14 L44 14 L44 66 L0 66 L14 40 Z" fill="#7A5A20"/>
    <path d="M300 14 L256 14 L256 66 L300 66 L286 40 Z" fill="#7A5A20"/>
    <path d="M44 66 L56 84 L66 66 Z" fill="#5C4216"/>
    <path d="M256 66 L244 84 L234 66 Z" fill="#5C4216"/>
    <rect x="30" y="6" width="240" height="60" fill="url(#gold)"/>
    <rect x="30" y="6" width="240" height="60" fill="none" stroke="#F6E7B8" stroke-width="1" opacity=".7"/>
    <text x="150" y="43" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="21" fill="#FFF8E4" letter-spacing="1.5">Certified Achievement</text>
  </svg>

  <h1 class="title">Certificate of Completion</h1>
  <p class="subtitle">This document confirms successful completion of the programme below.</p>

  <p class="presented">Presented to</p>
  <div class="name">${name}</div>
  <div class="nameline"></div>

  <div class="fieldline"><span>Son, daughter or wife of</span><span class="ink">${father}</span></div>

  <p class="small">for having successfully completed</p>
  <div class="course">${course}</div>
  ${period}

  <div class="foot">
    <div class="block"><span class="val">${date}</span>Date of issue</div>
    <div class="block">
      <div class="sigwrap"><img src="/signature.png" alt="Signature of ${issuer}"></div>
      <span class="val">${issuer}</span>Issued by
    </div>
    <div class="block"><span class="val idline">${id}</span>Certificate No.</div>
  </div>

  <svg class="stamp" viewBox="0 0 120 120" aria-hidden="true">
    <defs>
      <path id="ring" d="M 22,60 A 38,38 0 1,1 98,60 A 38,38 0 1,1 22,60"/>
      <filter id="rough"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="2.4"/></filter>
    </defs>
    <g filter="url(#rough)" fill="none" stroke="#1F3A63" stroke-width="2.2">
      <circle cx="60" cy="60" r="57"/>
      <circle cx="60" cy="60" r="44" stroke-width="1"/>
      <text font-family="Georgia, serif" font-size="9.5" letter-spacing="2.2" fill="#1F3A63" stroke="none"><textPath href="#ring">SHAKIR HUSSAIN - CERTIFIED - VERIFIED -</textPath></text>
      <text x="60" y="71" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="26" fill="#1F3A63" stroke="none">SH</text>
    </g>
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
