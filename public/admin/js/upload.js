import { sb, BUCKET } from './supa.js';

const LIMIT = 10 * 1024 * 1024;
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];

function toWebp(file, maxDim) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => resolve(b && b.size < file.size ? b : file), 'image/webp', 0.84);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

/** Compresses images to WebP (max side `maxDim`), uploads to the public bucket, returns the public URL. */
export async function uploadFile(file, { folder = 'misc', maxDim = 1600 } = {}) {
  if (!OK_TYPES.includes(file.type)) throw new Error('Unsupported file type. Use JPG, PNG, WebP, GIF or PDF.');
  if (file.size > LIMIT) throw new Error('File is larger than 10 MB.');
  const body = file.type.startsWith('image/') && file.type !== 'image/gif' ? await toWebp(file, maxDim) : file;
  const ext = body.type === 'image/webp' ? 'webp' : file.type === 'application/pdf' ? 'pdf' : file.type.split('/')[1].replace('jpeg', 'jpg');
  const base = file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'file';
  const path = `${folder}/${Date.now().toString(36)}-${base}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, body, { contentType: body.type, cacheControl: '31536000', upsert: false });
  if (error) throw new Error(error.message);
  return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Best effort: removes the object when the URL points into our bucket. */
export async function removeByUrl(url) {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const i = (url || '').indexOf(marker);
  if (i < 0) return;
  await sb.storage.from(BUCKET).remove([decodeURIComponent(url.slice(i + marker.length).split('?')[0])]);
}
