export type Build = {
  id: string;
  revision: number;
  status: 'pending' | 'running' | 'completed' | 'failed';
  error?: string;
  files?: { path: string; content: string }[];
};

export function isActiveBuild(build: Build | null): boolean {
  return build?.status === 'pending' || build?.status === 'running';
}
