const BASE = '/api';
const TOKEN_KEY = 'documind_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function toError(res: Response): Promise<ApiError> {
  let message = 'Something went wrong. Please try again.';
  try {
    const body = await res.json();
    if (typeof body.detail === 'string') message = body.detail;
    else if (Array.isArray(body.detail) && body.detail[0]?.msg) message = String(body.detail[0].msg).replace(/^Value error, /, '');
  } catch { /* non-JSON error body */ }
  if (res.status === 429) message = 'Too many attempts. Wait a minute and try again.';
  return new ApiError(message, res.status);
}

function authHeaders(): Record<string, string> {
  const t = tokenStore.get();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers: { ...authHeaders(), ...(init.headers || {}) } });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection.', 0);
  }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) {
      tokenStore.clear();
      window.dispatchEvent(new Event('documind:logout'));
    }
    throw await toError(res);
  }
  return res;
}

export async function api<T>(path: string, opts: { method?: string; json?: unknown; form?: FormData } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method || (opts.json || opts.form ? 'POST' : 'GET') };
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers = { 'Content-Type': 'application/json' }; }
  if (opts.form) init.body = opts.form;
  const res = await send(path, init);
  return res.status === 204 ? (undefined as T) : res.json();
}

export async function download(path: string, fallbackName: string) {
  const res = await send(path);
  const cd = res.headers.get('Content-Disposition') || '';
  const name = /filename="?([^";]+)"?/.exec(cd)?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
