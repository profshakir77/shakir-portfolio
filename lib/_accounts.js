// Shared account-deletion logic, used by the admin route (pages/api/students.js)
// and by the student's own "delete my account" option (pages/api/auth/[action].js).
//
// Removing an account also removes every project that account submitted, so
// no project stays public under a name whose login no longer exists.
import { kvRequest } from './_util';

export async function deleteStudentAccount(id) {
  const email = await kvRequest(['HGET', `student:${id}`, 'email']).catch(() => null);

  // Remove this student's projects first (they are keyed by project id, with
  // the owner stored on each project hash).
  const projectIds = await kvRequest(['ZRANGE', 'projects', '0', '-1']).catch(() => []);
  for (const pid of projectIds || []) {
    const ownerId = await kvRequest(['HGET', `project:${pid}`, 'studentId']).catch(() => null);
    if (ownerId === id) {
      await kvRequest(['DEL', `project:${pid}`]);
      await kvRequest(['ZREM', 'projects', pid]);
    }
  }

  await kvRequest(['DEL', `student:${id}`]);
  await kvRequest(['DEL', `student:file:${id}:photo`, `student:file:${id}:idcard`]);
  await kvRequest(['ZREM', 'students', id]);

  // Only drop the email index if it still points at this account, so a
  // stale index can never remove someone else's login.
  if (email) {
    const indexedId = await kvRequest(['GET', `student:email:${email}`]).catch(() => null);
    if (indexedId === id) await kvRequest(['DEL', `student:email:${email}`]);
  }
}
