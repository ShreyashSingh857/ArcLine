export type User = { id: string; email: string };
export type Session = { accessToken: string; user: User };
export type Project = { id: string; name: string; description: string; updatedAt: string; revision: number };
export type BlueprintNode = { id: string; moduleVersionId: string; position: { x: number; y: number }; config: Record<string, unknown> };
export type BlueprintEdge = { id: string; source: string; target: string };
export type Blueprint = { schemaVersion?: 1; revision: number; nodes: BlueprintNode[]; edges: BlueprintEdge[] };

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
