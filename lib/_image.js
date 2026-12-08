// Turns the links mentees paste into direct image addresses the browser can show.
//   Google Drive file links  -> direct view link (the file must be shared "Anyone with the link")
//   ImgBB viewer pages       -> the image address on the page (i.ibb.co/...)
//   Google Drive folders     -> rejected, a folder is not an image
// Anything else is kept as typed.

const DRIVE_FILE = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/;
const DRIVE_FOLDER = /drive\.google\.com\/(?:drive\/)?folders\//;
const IMGBB_PAGE = /^https?:\/\/(?:www\.)?ibb\.co\/[\w-]+\/?$/;

export function driveDirectUrl(url) {
  const m = url.match(DRIVE_FILE);
  return m ? `https://drive.google.com/uc?export=view&id=${m[1]}` : null;
}

export function isDriveFolder(url) {
  return DRIVE_FOLDER.test(url);
}

async function imgbbDirectUrl(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    const found = m ? m[1].replace(/&amp;/g, '&') : null;
    return found && /^https:\/\/i\.ibb\.co\//.test(found) ? found : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Used when a project is submitted. Returns { url } or { error }.
export async function resolveImageUrl(raw) {
  const url = String(raw || '').trim();
  if (!url) return { url: '' };
  if (isDriveFolder(url)) {
    return { error: 'That is a Google Drive folder, not an image. Share the image file itself, or paste a direct image link.' };
  }
  const drive = driveDirectUrl(url);
  if (drive) return { url: drive };
  if (IMGBB_PAGE.test(url)) {
    const direct = await imgbbDirectUrl(url);
    if (direct) return { url: direct };
    return { error: 'Could not read the image from that ImgBB link. Copy the "Direct link" from ImgBB and paste it here.' };
  }
  return { url };
}

// Used when projects are listed, so links saved before this change still work.
export function displayImageUrl(raw) {
  const url = String(raw || '').trim();
  if (!url || isDriveFolder(url)) return '';
  return driveDirectUrl(url) || url;
}
