export function apiFetch(
  input: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<Response> {
  const { token, headers, ...rest } = options;
  const nextHeaders = new Headers(headers || {});
  nextHeaders.set('X-Requested-With', 'SHIGARAK-WEB');
  if (token && token !== 'cookie-session' && !nextHeaders.has('Authorization')) {
    nextHeaders.set('Authorization', `Bearer ${token}`);
  }
  return fetch(input, {
    ...rest,
    headers: nextHeaders,
    credentials: 'include',
  });
}

export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Erro ao ler ficheiro.'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageFile(file: File, maxDim = 1280, quality = 0.82): Promise<{
  base64: string;
  mimeType: string;
}> {
  const fallbackBase64 = await fileToBase64(file);
  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return { base64: fallbackBase64, mimeType: file.type || 'image/jpeg' };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width <= maxDim && height <= maxDim && file.size < 450 * 1024) {
          resolve({ base64: fallbackBase64, mimeType: file.type || 'image/jpeg' });
          return;
        }
        const ratio = Math.min(maxDim / width, maxDim / height, 1);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ base64: fallbackBase64, mimeType: file.type || 'image/jpeg' });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve({ base64: compressed, mimeType: 'image/jpeg' });
      } catch {
        resolve({ base64: fallbackBase64, mimeType: file.type || 'image/jpeg' });
      }
    };
    img.onerror = () => resolve({ base64: fallbackBase64, mimeType: file.type || 'image/jpeg' });
    img.src = fallbackBase64;
  });
}

export async function copyTextReliable(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to textarea selection copy when iframe Permissions-Policy blocks navigator.clipboard
  }
  try {
    if (typeof document === 'undefined') return false;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

