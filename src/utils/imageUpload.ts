import { auth } from '../firebase.ts';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('تعذر قراءة ملف الصورة.'));
      }
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

function compressImageDataUrl(rawDataUrl: string, maxDim = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('تعذر معالجة الصورة في المتصفح.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const webpUrl = canvas.toDataURL('image/webp', 0.82);
      if (webpUrl.startsWith('data:image/webp')) {
        resolve(webpUrl);
      } else {
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      }
    };
    img.onerror = () => reject(new Error('الملف المحدد ليس صورة صالحة.'));
    img.src = rawDataUrl;
  });
}

export async function uploadSchoolPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح (JPG أو PNG أو WebP).');
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('يرجى تسجيل الدخول كمدير أولاً.');
  }
  const idToken = await user.getIdToken();
  const rawUrl = await readFileAsDataUrl(file);
  const compressed = await compressImageDataUrl(rawUrl);

  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ dataUrl: compressed }),
  });
  const data = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'تعذر رفع الصورة إلى الخادم.');
  }
  return data.url;
}

export async function deleteUploadedPhoto(photoUrl: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const filename = photoUrl.replace(/^\/uploads\//, '').trim();
  if (!filename || filename.includes('/')) return;
  try {
    const idToken = await user.getIdToken();
    await fetch(`/api/uploads/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
  } catch {
    // Non-blocking cleanup
  }
}
