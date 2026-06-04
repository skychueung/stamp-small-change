import type { StampBackendCandidate, StampBackendResponse } from '@/types/stampBackend';

const BASE_URL =
  (import.meta.env.VITE_STAMP_BACKEND_URL as string | undefined) ?? 'http://127.0.0.1:8000';

const BACKEND_UNAVAILABLE_MSG =
  'STAMP backend is not available. Please start backend service on port 8000.';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<{ data: T | null; error?: string }> {
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init,
    });

    if (!response.ok) {
      let msg = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as StampBackendResponse<unknown>;
        if (body.message) msg = body.message;
      } catch {
        /* ignore parse error */
      }
      return { data: null, error: msg };
    }

    const body = (await response.json()) as StampBackendResponse<T>;
    if (body.code !== 200 && body.code !== 201) {
      return { data: null, error: body.message || `API error code ${body.code}` };
    }
    return { data: body.data };
  } catch (err) {
    const isNetwork =
      err instanceof TypeError &&
      (err.message.includes('fetch') ||
        err.message.includes('Failed to fetch') ||
        err.message.includes('NetworkError'));
    return {
      data: null,
      error: isNetwork ? BACKEND_UNAVAILABLE_MSG : err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

export async function fetchStampDemoOne(): Promise<{
  candidate: StampBackendCandidate | null;
  error?: string;
}> {
  const { data, error } = await apiFetch<StampBackendCandidate>('/api/v1/stamp/demo-one');
  return { candidate: data, error };
}

export async function buildStampCandidate(payload: {
  candidate_id: string;
  amp_name?: string | null;
}): Promise<{ candidate: StampBackendCandidate | null; error?: string }> {
  const body = JSON.stringify({
    candidate_id: payload.candidate_id,
    amp_name: payload.amp_name ?? null,
  });
  const { data, error } = await apiFetch<StampBackendCandidate>('/api/v1/stamp/build', {
    method: 'POST',
    body,
  });
  return { candidate: data, error };
}
