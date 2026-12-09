// Single handler for all auth routes:
//   POST /api/auth/register  -> create pending student account
//   POST /api/auth/login     -> verify credentials, return JWT
//   GET  /api/auth/me        -> return current student from JWT
import { randomBytes, createHash } from 'crypto';
import { readJsonBody, kvRequest, isValidEmail, setCors, sendEmail } from '../../../lib/_util';
import { verifyPassword, signJWT, hashPassword, verifyJWT, getTokenFromReq } from '../../../lib/_auth';
import { deleteStudentAccount } from '../../../lib/_accounts';

// Academic sessions students can register for. Older accounts without one show the default.
const SESSIONS = ['Fall 2026', 'Spring 2027', 'Fall 2027'];
const DEFAULT_SESSION = 'Fall 2026';

export default async function handler(req, res) {
  setCors(res);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Password');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const action = Array.isArray(req.query.action) ? req.query.action[0] : req.query.action;

  // ── register ─────────────────────────────────────────────────────────────
  if (action === 'register') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = await readJsonBody(req);
    const name = (body.name || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const bio = (body.bio || '').trim().slice(0, 400);
    const github = (body.github || '').trim().slice(0, 200);
    const linkedin = (body.linkedin || '').trim().slice(0, 200);
    const studentId = String(body.studentId || '').trim().slice(0, 30);
    const semester = String(body.semester || '').trim();
    const session = String(body.session || '').trim();
    const offeringId = String(body.offeringId || '').trim().slice(0, 60);
    const section = String(body.section || '').trim().toUpperCase().slice(0, 10);
    const photo = String(body.photo || '');
    const idCard = String(body.idCard || '');
    const imagePattern = /^data:image\/(jpeg|png|webp);base64,/;

    if (!name || name.length < 2) return res.status(400).json({ error: 'Name is required (min 2 chars).' });
    // Only Air University Islamabad student addresses can register, such as 2501251@students.au.edu.pk
    if (!/^\d{4,}@students\.au\.edu\.pk$/.test(email)) {
      return res.status(400).json({ error: 'Register with your Air University student email, such as 2501251@students.au.edu.pk.' });
    }
    if (!studentId) return res.status(400).json({ error: 'Student ID (roll number) is required.' });
    if (!/^[1-8]$/.test(semester)) return res.status(400).json({ error: 'Choose a semester from 1 to 8.' });
    if (!SESSIONS.includes(session)) return res.status(400).json({ error: 'Choose your session.' });
    if (!offeringId) return res.status(400).json({ error: 'Choose your course.' });
    if (!section) return res.status(400).json({ error: 'Choose your section.' });

    // Class, subject and shift come from the course the admin created, never from free text.
    const offFields = await kvRequest(['HGETALL', `offering:${offeringId}`]).catch(() => null);
    if (!offFields || !offFields.length) return res.status(400).json({ error: 'That course is no longer available. Refresh the page and choose again.' });
    const off = {};
    for (let i = 0; i < offFields.length; i += 2) off[offFields[i]] = offFields[i + 1];
    if (off.semester !== semester) return res.status(400).json({ error: 'That course is not offered in the semester you chose.' });
    let offSections = [];
    try { offSections = JSON.parse(off.sections || '[]'); } catch (e) { offSections = []; }
    if (!offSections.includes(section)) return res.status(400).json({ error: 'Choose a section offered for that course.' });
    const className = off.className || '';
    const subjectName = off.subject || '';
    const shift = off.shift || '';

    if (!imagePattern.test(photo)) return res.status(400).json({ error: 'Upload a profile photo (JPG, PNG or WebP).' });
    if (!imagePattern.test(idCard)) return res.status(400).json({ error: 'Upload a photo of your student ID card (JPG, PNG or WebP).' });
    if (photo.length > 300000) return res.status(400).json({ error: 'Profile photo is too large. Choose a smaller image.' });
    if (idCard.length > 700000) return res.status(400).json({ error: 'ID card photo is too large. Choose a smaller image.' });

    if (!isValidEmail(email)) return res.status(400).json({ error: 'A valid email is required.' });
    if (!password || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

    const existing = await kvRequest(['GET', `student:email:${email}`]).catch(() => null);
    if (existing) return res.status(409).json({ error: 'An account with that email already exists.' });

    const id = `st_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = Date.now();
    const passwordHash = hashPassword(password);

    await kvRequest(['HSET', `student:${id}`,
      'id', id, 'name', name, 'email', email, 'passwordHash', passwordHash,
      'bio', bio, 'github', github, 'linkedin', linkedin,
      'studentId', studentId, 'semester', semester, 'session', session, 'className', className,
      'section', section, 'subjectName', subjectName, 'shift', shift,
      'offeringId', offeringId,
      'status', 'pending', 'createdAt', String(createdAt),
    ]);
    // Images live under their own keys so the account record stays small.
    await kvRequest(['SET', `student:file:${id}:photo`, photo]);
    await kvRequest(['SET', `student:file:${id}:idcard`, idCard]);
    await kvRequest(['SET', `student:email:${email}`, id]);
    await kvRequest(['ZADD', 'students', String(createdAt), id]);

    return res.status(201).json({ ok: true, message: 'Registration submitted. You will be notified when your account is approved.' });
  }

  // ── login ─────────────────────────────────────────────────────────────────
  if (action === 'login') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = await readJsonBody(req);
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

    const studentId = await kvRequest(['GET', `student:email:${email}`]).catch(() => null);
    if (!studentId) return res.status(401).json({ error: 'Invalid email or password.' });

    const fields = await kvRequest(['HGETALL', `student:${studentId}`]).catch(() => null);
    if (!fields || !fields.length) return res.status(401).json({ error: 'Invalid email or password.' });

    const student = {};
    for (let i = 0; i < fields.length; i += 2) student[fields[i]] = fields[i + 1];

    if (student.status !== 'approved') {
      const msg = student.status === 'pending'
        ? 'Your account is pending approval. Please check back soon.'
        : 'Your account has been rejected. Contact the admin for more info.';
      return res.status(403).json({ error: msg });
    }

    if (!verifyPassword(password, student.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signJWT({ id: student.id, email: student.email, name: student.name });
    return res.status(200).json({
      ok: true, token,
      student: { id: student.id, name: student.name, email: student.email, bio: student.bio, github: student.github },
    });
  }

  // ── me ────────────────────────────────────────────────────────────────────
  if (action === 'me' && req.method === 'GET') {
    const token = getTokenFromReq(req);
    const payload = verifyJWT(token);
    if (!payload) return res.status(401).json({ error: 'Not authenticated.' });

    const fields = await kvRequest(['HGETALL', `student:${payload.id}`]).catch(() => null);
    if (!fields || !fields.length) return res.status(404).json({ error: 'Account not found.' });

    const student = {};
    for (let i = 0; i < fields.length; i += 2) student[fields[i]] = fields[i + 1];
    const hasIdCard = !!(await kvRequest(['EXISTS', `student:file:${payload.id}:idcard`]).catch(() => 0));

    return res.status(200).json({
      student: { id: student.id, name: student.name, email: student.email, bio: student.bio, github: student.github, linkedin: student.linkedin, status: student.status, studentId: student.studentId, className: student.className, semester: student.semester, section: student.section, shift: student.shift, subjectName: student.subjectName, session: student.session || DEFAULT_SESSION, hasIdCard },
    });
  }

  // ── delete my account ─────────────────────────────────────────────────────
  // A student removes their own account. The current password is required so
  // a stolen session token alone cannot delete the account.
  if (action === 'me' && req.method === 'DELETE') {
    const payload = verifyJWT(getTokenFromReq(req));
    if (!payload) return res.status(401).json({ error: 'Not authenticated.' });

    const body = await readJsonBody(req);
    const password = body.password || '';
    if (!password) return res.status(400).json({ error: 'Enter your password to confirm.' });

    const storedHash = await kvRequest(['HGET', `student:${payload.id}`, 'passwordHash']).catch(() => null);
    if (!storedHash) return res.status(404).json({ error: 'Account not found.' });
    if (!verifyPassword(password, storedHash)) return res.status(401).json({ error: 'That password is not correct.' });

    try {
      await deleteStudentAccount(payload.id);
    } catch (err) {
      return res.status(500).json({ error: 'Could not delete your account right now. Please try again.' });
    }
    return res.status(200).json({ ok: true, message: 'Your account and its projects have been deleted.' });
  }

  // ── change password ───────────────────────────────────────────────────────
  // A logged-in student changes their own password. The current password is
  // required, so a leftover session token alone cannot change it.
  if (action === 'password') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const payload = verifyJWT(getTokenFromReq(req));
    if (!payload) return res.status(401).json({ error: 'Not authenticated.' });

    const body = await readJsonBody(req);
    const currentPassword = body.currentPassword || '';
    const newPassword = body.newPassword || '';
    if (!currentPassword) return res.status(400).json({ error: 'Enter your current password.' });
    if (newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    if (newPassword === currentPassword) return res.status(400).json({ error: 'Choose a password different from your current one.' });

    const storedHash = await kvRequest(['HGET', `student:${payload.id}`, 'passwordHash']).catch(() => null);
    if (!storedHash) return res.status(404).json({ error: 'Account not found.' });
    if (!verifyPassword(currentPassword, storedHash)) return res.status(401).json({ error: 'Your current password is not correct.' });

    try {
      await kvRequest(['HSET', `student:${payload.id}`, 'passwordHash', hashPassword(newPassword)]);
    } catch (err) {
      return res.status(500).json({ error: 'Could not update your password. Please try again.' });
    }
    return res.status(200).json({ ok: true, message: 'Your password has been updated.' });
  }

  // ── forgot password: email a reset link (valid for one hour) ───────────────
  // Always answers the same way, so the form cannot be used to find out which emails have accounts.
  if (action === 'forgot') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = await readJsonBody(req);
    const email = (body.email || '').trim().toLowerCase();
    const reply = { ok: true, message: 'If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.' };
    if (!email || !isValidEmail(email)) return res.status(200).json(reply);

    const studentId = await kvRequest(['GET', `student:email:${email}`]).catch(() => null);
    if (!studentId) return res.status(200).json(reply);

    const token = randomBytes(32).toString('hex');
    const tokenKey = createHash('sha256').update(token).digest('hex');
    await kvRequest(['SET', `pwreset:${tokenKey}`, studentId, 'EX', '3600']);

    const base = `https://${req.headers.host}`;
    const link = `${base}/student-portal.html?reset=${token}`;
    try {
      await sendEmail({
        to: email,
        subject: 'Reset your student portal password',
        html: `<p>We received a request to reset your password for the student portal.</p><p><a href="${link}">Choose a new password</a></p><p>This link works for one hour. If you did not ask for this, you can ignore this email.</p>`,
      });
    } catch (err) {
      return res.status(500).json({ error: 'Could not send the reset email right now. Please try again later.' });
    }
    return res.status(200).json(reply);
  }

  // ── reset password with the emailed token ─────────────────────────────────
  if (action === 'reset') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = await readJsonBody(req);
    const token = String(body.token || '');
    const newPassword = body.newPassword || '';
    if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ error: 'This reset link is not valid. Request a new one.' });
    if (newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });

    const tokenKey = createHash('sha256').update(token).digest('hex');
    const studentId = await kvRequest(['GET', `pwreset:${tokenKey}`]).catch(() => null);
    if (!studentId) return res.status(400).json({ error: 'This reset link has expired or was already used. Request a new one.' });

    await kvRequest(['HSET', `student:${studentId}`, 'passwordHash', hashPassword(newPassword)]);
    await kvRequest(['DEL', `pwreset:${tokenKey}`]);
    return res.status(200).json({ ok: true, message: 'Your password has been reset. You can log in now.' });
  }

  // ── delete account from the login screen ─────────────────────────────────
  // Used by students who cannot log in (pending or rejected). Email and password
  // are both required; the password is checked here regardless of status.
  // ── upload my ID card ─────────────────────────────────────────────────────
  // A logged-in student adds or replaces their ID card photo. Used by students
  // who registered without one.
  if (action === 'idcard') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const payload = verifyJWT(getTokenFromReq(req));
    if (!payload) return res.status(401).json({ error: 'Not authenticated.' });

    const body = await readJsonBody(req);
    const idCard = String(body.idCard || '');
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(idCard)) return res.status(400).json({ error: 'Upload a photo of your student ID card (JPG, PNG or WebP).' });
    if (idCard.length > 700000) return res.status(400).json({ error: 'ID card photo is too large. Choose a smaller image.' });

    const exists = await kvRequest(['EXISTS', `student:${payload.id}`]).catch(() => 0);
    if (!exists) return res.status(404).json({ error: 'Account not found.' });
    await kvRequest(['SET', `student:file:${payload.id}:idcard`, idCard]);
    return res.status(200).json({ ok: true, message: 'ID card uploaded.' });
  }

  if (action === 'delete-account') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const body = await readJsonBody(req);
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    if (!email || !password) return res.status(400).json({ error: 'Enter your email and password to delete the account.' });

    const studentId = await kvRequest(['GET', `student:email:${email}`]).catch(() => null);
    if (!studentId) return res.status(401).json({ error: 'Invalid email or password.' });

    const storedHash = await kvRequest(['HGET', `student:${studentId}`, 'passwordHash']).catch(() => null);
    if (!storedHash || !verifyPassword(password, storedHash)) return res.status(401).json({ error: 'Invalid email or password.' });

    try {
      await deleteStudentAccount(studentId);
    } catch (err) {
      return res.status(500).json({ error: 'Could not delete your account right now. Please try again.' });
    }
    return res.status(200).json({ ok: true, message: 'Your account and its projects have been deleted.' });
  }

  if (action === 'me') return res.status(405).json({ error: 'Method not allowed' });
  return res.status(404).json({ error: 'Not found.' });
}
