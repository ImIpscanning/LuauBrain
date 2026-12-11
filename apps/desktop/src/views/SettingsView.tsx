import { Download, RotateCcw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { normalizeError } from '../api/backend';
import { ErrorState, Segmented, Switch } from '../components/ui';
import { useApp } from '../state/app';
import { useSettings } from '../state/settings';

const SECTIONS = [
  ['general', 'General'], ['appearance', 'Apariencia'], ['editor', 'Editor'], ['blackhole', 'Black Hole'],
  ['performance', 'Rendimiento'], ['memory', 'Memoria'], ['mcp', 'MCP'], ['privacy', 'Privacidad'], ['backup', 'Copias'], ['about', 'Acerca de'],
] as const;
type Section = (typeof SECTIONS)[number][0];

function Row({ name, desc, children }: { name: string; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="setting-row">
      <div className="grow"><div className="name">{name}</div>{desc && <div className="desc">{desc}</div>}</div>
      {children}
    </div>
  );
}

function BackendOwned({ what }: { what: string }) {
  return <p className="muted">{what} los gestiona el núcleo Rust (base de datos compartida con el servidor MCP). Su configuración aparecerá aquí cuando el contrato correspondiente esté publicado en <span className="mono">docs/CONTRACTS.md</span>.</p>;
}

export function SettingsView() {
  const s = useSettings();
  const backend = useApp(st => st.backend);
  const [section, setSection] = useState<Section>('general');
  const [backup, setBackup] = useState<{ path?: string; error?: unknown; busy?: boolean }>({});

  return (
    <div className="page">
      <div className="page-narrow settings">
        <nav className="settings-nav" aria-label="Secciones de ajustes">
          {SECTIONS.map(([id, label]) => (
            <button key={id} className="nav-item" aria-current={section === id ? 'page' : undefined} onClick={() => setSection(id)}><span>{label}</span></button>
          ))}
        </nav>
        <div>
          <div className="page-head"><div><h2>{SECTIONS.find(x => x[0] === section)?.[1]}</h2></div></div>
          {section === 'general' && <>
            <Row name="Restablecer preferencias de interfaz" desc="Vuelve a los valores por defecto de apariencia, rendimiento y grafo. No afecta a tus datos.">
              <button className="btn" onClick={s.reset}><RotateCcw />Restablecer</button>
            </Row>
            <Row name="Atajos" desc={<>Ctrl+K paleta de comandos · Ctrl+1…9 secciones · Ctrl+B barra lateral · Ctrl+I inspector</>}><span /></Row>
          </>}
          {section === 'appearance' && <>
            <Row name="Movimiento" desc="Reducido desactiva animaciones de la interfaz y la rotación continua del universo.">
              <Segmented label="Movimiento" value={s.motion} onChange={v => s.set('motion', v)}
                options={[{ value: 'system', label: 'Sistema' }, { value: 'reduce', label: 'Reducido' }, { value: 'full', label: 'Completo' }]} />
            </Row>
            <Row name="Escala de la interfaz" desc="Se suma al escalado DPI de Windows.">
              <Segmented label="Escala" value={s.uiScale} onChange={v => s.set('uiScale', v)}
                options={[{ value: 0.9, label: '90%' }, { value: 1, label: '100%' }, { value: 1.1, label: '110%' }, { value: 1.25, label: '125%' }]} />
            </Row>
          </>}
          {section === 'editor' && <>
            <Row name="Tamaño de fuente del editor" desc="Se aplicará al editor Monaco (fase 3).">
              <Segmented label="Fuente" value={s.editorFontSize} onChange={v => s.set('editorFontSize', v)}
                options={[12, 13, 14, 15].map(n => ({ value: n, label: `${n}px` }))} />
            </Row>
            <p className="muted">El editor Luau con Monaco y Luau LSP llega en la fase 3. LuauBrain nunca ejecuta scripts.</p>
          </>}
          {section === 'blackhole' && <>
            <Row name="Vista" desc="Automática usa 3D si hay WebGL2 y cae a 2D si no.">
              <Segmented label="Vista" value={s.graphMode} onChange={v => s.set('graphMode', v)}
                options={[{ value: 'auto', label: 'Automática' }, { value: '3d', label: '3D' }, { value: '2d', label: '2D' }]} />
            </Row>
            <Row name="Nodos máximos visibles" desc="Subgrafo acotado: se muestran los nodos más conectados.">
              <Segmented label="Nodos" value={s.maxNodes} onChange={v => s.set('maxNodes', v)}
                options={[150, 400, 800, 1500].map(n => ({ value: n, label: String(n) }))} />
            </Row>
          </>}
          {section === 'performance' && <>
            <Row name="Calidad gráfica" desc="Alta: cielo WebGL, lente y disco de acreción completos. Media: sin cielo WebGL. Baja: lente a menor resolución y menos partículas (GPUs modestas).">
              <Segmented label="Calidad" value={s.quality} onChange={v => s.set('quality', v)}
                options={[{ value: 'low', label: 'Baja' }, { value: 'medium', label: 'Media' }, { value: 'high', label: 'Alta' }]} />
            </Row>
            <Row name="Límite de FPS" desc="Reduce consumo de GPU y batería.">
              <Segmented label="FPS" value={s.maxFps} onChange={v => s.set('maxFps', v)}
                options={[{ value: 30, label: '30' }, { value: 60, label: '60' }, { value: 0, label: 'Sin límite' }]} />
            </Row>
            <Row name="Mostrar FPS" desc="Contador medido por el propio renderizador.">
              <Switch label="Mostrar FPS" checked={s.showFps} onChange={v => s.set('showFps', v)} />
            </Row>
            <p className="muted">El renderizado se suspende cuando la ventana está oculta o el mapa no es visible.</p>
          </>}
          {section === 'memory' && <BackendOwned what="La retención, deduplicación y presupuesto de recuperación de memoria" />}
          {section === 'mcp' && <BackendOwned what="La ruta del ejecutable MCP y el directorio de datos" />}
          {section === 'privacy' && <>
            <p className="muted">LuauBrain es local: sin telemetría, sin sincronización y sin servidor remoto. Solo se indexan las carpetas que autorices; los secretos, binarios y archivos grandes se excluyen en el núcleo.</p>
            <BackendOwned what="Las rutas autorizadas y las exclusiones" />
          </>}
          {section === 'backup' && <>
            <Row name="Exportar copia de seguridad" desc="El núcleo genera una copia local completa de la base de datos y memorias.">
              <button className="btn" disabled={backup.busy || !backend || backend.kind === 'none'} onClick={async () => {
                if (!backend) return;
                setBackup({ busy: true });
                try { setBackup({ path: (await backend.exportBackup()).path }); } catch (e) { setBackup({ error: normalizeError(e) }); }
              }}>{backup.busy ? <span className="spinner" /> : <Download />}Exportar</button>
            </Row>
            {backup.path && <p>Copia creada en <span className="mono selectable">{backup.path}</span></p>}
            {backup.error != null && <ErrorState error={backup.error} what="la copia" />}
          </>}
          {section === 'about' && <>
            <p><strong>LuauBrain</strong> 0.1.0 · Segundo cerebro local para Luau y Claude Code.</p>
            <p className="muted">Núcleo: Rust · Escritorio: Tauri 2 · Interfaz: React + TypeScript.</p>
            <div className="card card-body" style={{ marginTop: 14 }}>
              <p className="section-title">Licencias de terceros</p>
              <p style={{ margin: 0 }}>El renderizador Black Hole deriva de <strong>second-brain-black-hole</strong> 0.1.3 — Copyright (c) 2026 williamwasen — licencia MIT.</p>
              <p className="muted" style={{ margin: '6px 0 0' }}>THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND. Texto completo en <span className="mono">apps/desktop/src/engine/blackhole/LICENSE</span>.</p>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
