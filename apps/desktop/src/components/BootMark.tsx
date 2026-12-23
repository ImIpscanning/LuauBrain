/** Loading mark in the middle of the screen. index.html paints the same markup before any script runs. */
export function BootMark({ done = false }: { done?: boolean }) {
  return (
    <div className={`boot${done ? ' done' : ''}`} role="status" aria-label={done ? undefined : 'Cargando LuauBrain'} aria-hidden={done}>
      <i /><i /><img src="/logo.png" alt="" width={56} height={56} />
    </div>
  );
}
