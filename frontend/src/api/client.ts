import { Platform } from 'react-native';
import { API_BASE_URL } from './config';

/** Shape of an error response from the backend: `{ error: { message, details? } }`. */
interface BackendErrorBody {
  error?: {
    message?: string;
    details?: unknown;
  };
}

/**
 * Current session token, if any. Set by `SessionContext` whenever the token
 * changes (on load, login, signup, logout) — kept here (rather than imported
 * from the session context) to avoid a circular import between the client
 * and the context that consumes it.
 */
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

/** Default time to wait for the backend before giving up. Without it, an
 * unreachable server (backend off, firewall) leaves fetch hanging forever —
 * e.g. the app stuck on its startup spinner while validating the session. */
const DEFAULT_TIMEOUT_MS = 10000;
/** Uploads carry a whole photo, so they get more time. */
const UPLOAD_TIMEOUT_MS = 60000;

async function request<T>(path: string, options: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        // FormData bodies must let fetch set the multipart boundary itself.
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(options.headers ?? {}),
      },
    });
  } catch (err) {
    // Fetch itself failed — e.g. backend not running, or the device can't
    // reach the resolved host. Never let this crash the app.
    console.warn('[api/client] Falha de rede ao chamar', path, err);
    clearTimeout(timeout);
    throw new Error(
      'Não foi possível conectar ao servidor. Verifique se o backend está rodando e se o dispositivo está na mesma rede.'
    );
  }

  let raw: string;
  try {
    raw = await response.text();
  } catch {
    throw new Error('A conexão com o servidor foi interrompida. Tente novamente.');
  } finally {
    clearTimeout(timeout);
  }
  let body: unknown;
  try {
    body = raw ? JSON.parse(raw) : undefined;
  } catch {
    body = undefined;
  }

  if (!response.ok) {
    const message = (body as BackendErrorBody)?.error?.message ?? 'Erro inesperado no servidor.';
    throw new Error(message);
  }

  return body as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path, { method: 'GET' });
}

export function apiPost<T>(path: string, data?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
}

export function apiPut<T>(path: string, data?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PUT',
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
}

export function apiPatch<T>(path: string, data?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PATCH',
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
}

/** POSTs a multipart/form-data body (file uploads). */
/**
 * POSTs a multipart/form-data body (file uploads).
 *
 * On Android/iOS this goes through React Native's XMLHttpRequest instead of
 * fetch: Expo replaces the global fetch with its own implementation, which
 * rejects React Native's file parts (`{ uri, name, type }`) with
 * "Unsupported FormDataPart implementation". RN's XHR reads the file from
 * the `uri` natively. On web, the form holds a real Blob, so fetch is fine.
 */
export function apiPostForm<T>(path: string, form: FormData): Promise<T> {
  if (Platform.OS === 'web') {
    return request<T>(path, { method: 'POST', body: form }, UPLOAD_TIMEOUT_MS);
  }

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    if (authToken) xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);

    xhr.onload = () => {
      let body: unknown;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : undefined;
      } catch {
        body = undefined;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as T);
      } else {
        reject(new Error((body as BackendErrorBody)?.error?.message ?? 'Erro inesperado no servidor.'));
      }
    };
    const networkError = () => {
      console.warn('[api/client] Falha de rede ao enviar', path);
      reject(
        new Error(
          'Não foi possível conectar ao servidor. Verifique se o backend está rodando e se o dispositivo está na mesma rede.'
        )
      );
    };
    xhr.onerror = networkError;
    xhr.ontimeout = networkError;

    // Don't set Content-Type: XHR adds the multipart boundary itself.
    xhr.send(form);
  });
}

export function apiDelete<T>(path: string): Promise<T> {
  return request<T>(path, { method: 'DELETE' });
}
