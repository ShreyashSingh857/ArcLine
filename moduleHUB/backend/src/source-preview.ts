import { NotFoundException } from '@nestjs/common';

export function sourcePreview(files: ReadonlyMap<string, Buffer>, path?: string) {
  if (path === undefined) {
    return { files: [...files.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([path, file]) => ({ path, bytes: file.length })) };
  }
  const file = files.get(path);
  if (!file) throw new NotFoundException('Source file not found');
  if (file.length > 256 * 1024) return { path, kind: 'large' };
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(file);
    if (!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return { path, kind: 'text', text };
  } catch { /* Binary files can be accessed through the archive download. */ }
  return { path, kind: 'binary' };
}
