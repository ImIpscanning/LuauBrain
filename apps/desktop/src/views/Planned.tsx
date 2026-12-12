import { Construction } from 'lucide-react';
import { EmptyState } from '../components/ui';

/** Honest placeholder for sections scheduled for a later phase: no fake controls. */
export function Planned({ title, phase, needs }: { title: string; phase: string; needs: string[] }) {
  return (
    <div className="page">
      <div className="page-narrow">
        <div className="page-head"><div><h2>{title}</h2><p>Planificado para {phase}.</p></div></div>
        <div className="card">
          <EmptyState icon={<Construction />} title="Todavía no implementado">
            Esta sección se construirá sobre datos reales del núcleo Rust. Depende de: {needs.join(', ')}.
          </EmptyState>
        </div>
      </div>
    </div>
  );
}
