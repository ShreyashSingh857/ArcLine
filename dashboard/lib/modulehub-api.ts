export type HubModule = {
  id: string; name: string; description: string; versionId: string; version: string;
  visibility: 'public' | 'private'; ownerId: string; isDemo: boolean;
};
export type Reply = { id: string; body: string; authorId: string; createdAt: string };
export type Thread = Reply & { title: string; replies: Reply[] };

export async function hubRequest<T>(token: string, path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Bearer ' + token);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch('/hub-api' + path, { ...options, headers });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(typeof data.message === 'string' ? data.message : 'ModuleHub request failed (' + response.status + ')');
  }
  return response.json() as Promise<T>;
}

export function filterModules(modules: HubModule[], query: string, visibility: string): HubModule[] {
  const term = query.trim().toLowerCase();
  return modules.filter(item => (!visibility || item.visibility === visibility) &&
    (item.name + ' ' + item.description).toLowerCase().includes(term));
}
