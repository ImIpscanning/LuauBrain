// Files dropped anywhere on the window. The Shell stores them and opens Scripts; ScriptsView uploads them.
let pending: File[] = [];
const listeners = new Set<() => void>();
export const dropTypes = /\.(luau|lua|md|txt)$/i;
export function pushDrop(files: File[]) { pending = files; listeners.forEach(l => l()); }
export function takeDrop(): File[] { const f = pending; pending = []; return f; }
export function onDrop(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
