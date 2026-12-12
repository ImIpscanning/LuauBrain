import { describe, expect, it } from 'vitest';
import { codeRef } from './HoverPreview';

const node = (id: string) => ({ id, project_id: 'p1', kind: 'code', label: 'x', weight: 1 }) as never;
describe('codeRef', () => {
  it('reads file and function ids', () => {
    expect(codeRef(node('file:p1:src/A.luau'))).toEqual({ path: 'src/A.luau', line: 1 });
    expect(codeRef(node('file:p1:src/A.luau#ping:42'))).toEqual({ path: 'src/A.luau', line: 42 });
    expect(codeRef(node('mem-123'))).toBeNull();
  });
});
