export type User = { id: string; email: string };
export type Profile = User & { displayName: string | null; bio: string; avatarUpdatedAt: string | null };
export type Session = { accessToken: string; user: User };
export type Project = { id: string; name: string; description: string; updatedAt: string; revision: number };
export type BlueprintNode = { id: string; moduleVersionId: string; position: { x: number; y: number }; config: Record<string, unknown> };
export type BlueprintEdge = { id: string; source: string; target: string; sourcePort?: string; targetPort?: string };
export type Blueprint = { name?: string; schemaVersion?: 1; revision: number; nodes: BlueprintNode[]; edges: BlueprintEdge[] };
export type BlueprintCompatibility = {
  revision: number;
  edges: { edgeId: string; status: 'unbound' | 'compatible' | 'needs-adapter' | 'incompatible'; reason: string }[];
  missing: { nodeId: string; portId: string }[];
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function request<T>(path: string, options: { method?: string; token?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch('/api' + path, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: { ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(options.token ? { Authorization: 'Bearer ' + options.token } : {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ApiError(response.status, typeof payload.message === 'string' ? payload.message : 'Request failed (' + response.status + ')');
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function uploadAvatar(token: string, file: File): Promise<Profile> {
  const body = new FormData();
  body.append('avatar', file);
  const response = await fetch('/api/profile/avatar', { method: 'PUT', headers: { Authorization: 'Bearer ' + token }, body });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ApiError(response.status, typeof payload.message === 'string' ? payload.message : 'Avatar upload failed');
  }
  return response.json();
}

export async function fetchAvatar(token: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch('/api/profile/avatar', { headers: { Authorization: 'Bearer ' + token }, signal });
  if (!response.ok) throw new ApiError(response.status, 'Avatar unavailable');
  return response.blob();
}
