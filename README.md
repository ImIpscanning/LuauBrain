<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:030303,45:0B0B14,75:3B1F7A,100:0A0A12&height=230&section=header&text=LuauBrain&fontSize=66&fontColor=EDEDED&animation=fadeIn&fontAlignY=38&desc=Memoria%20local%20para%20Luau%20%C2%B7%20Universo%203D%20%C2%B7%20MCP&descAlignY=60&descSize=18" alt="LuauBrain" />

<img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&size=18&duration=2600&pause=950&color=A78BFA&center=true&vCenter=true&width=860&height=45&lines=Indexa.+Recuerda.+Conecta.+Explora.;Tus+scripts+Luau+como+un+universo+3D.;Un+solo+.exe%3A+app+%2B+servidor+MCP+local.;Sin+nube.+Sin+cuentas.+Todo+en+tu+PC." alt="Indexa. Recuerda. Conecta. Explora." />

<p>
  <img src="https://img.shields.io/badge/Rust-Core-0B0B0F?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/Tauri_2-Desktop-0B0B0F?style=for-the-badge&logo=tauri&logoColor=FFC131" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/Luau-Roblox-0B0B0F?style=for-the-badge&logo=roblox&logoColor=white" alt="Luau" />
  <img src="https://img.shields.io/badge/MCP-Local_STDIO-3B1F7A?style=for-the-badge" alt="MCP local" />
  <img src="https://img.shields.io/github/v/release/ImIpscanning/LuauBrain?include_prereleases&style=for-the-badge&color=1A1A24&label=Release" alt="Release" />
</p>

**Memoria local para tus proyectos Luau/Roblox, con un agujero negro 3D para explorarla y un servidor MCP para Claude Desktop y Claude Code.**

[Descargar](https://github.com/ImIpscanning/LuauBrain/releases/latest) · [Release 0.1.0](https://github.com/ImIpscanning/LuauBrain/releases/tag/v0.1.0) · [Issues](https://github.com/ImIpscanning/LuauBrain/issues)

</div>

---

## Resumen

**LuauBrain** guarda en tu PC lo que aprendes de tus proyectos Luau: decisiones, errores, soluciones, snippets y el índice de tus scripts. Cada script y cada función se convierte en una estrella orbitando un agujero negro; Claude puede leer y guardar esas memorias a través de MCP.

> **Versión de vista previa (0.1.0).** Funciona en Windows 10/11 x64. El instalador aún no está firmado y algunas partes (editor de archivos, Luau LSP) llegarán más adelante.

---

## Qué incluye

```txt
Universo 3D: lente gravitacional, disco de acreción, órbitas y cometas
Scripts .luau / .lua y sus funciones como nodos del mapa
Memorias: decisiones, errores, soluciones, snippets, sesiones
Búsqueda de texto completo (SQLite FTS5) y paleta Ctrl+K
Servidor MCP local con 19 herramientas, dentro del mismo LuauBrain.exe
Conexión con Claude Desktop y Claude Code desde la app
Gestor para añadir o quitar otros servidores MCP
Revisiones, archivo, copias de seguridad y exportación JSON
Vista 2D de respaldo y ajustes de calidad gráfica
```

## Enfoque

```diff
+ Todo local: base de datos en tu PC, sin cuentas ni nube
+ Un solo programa: la app y el MCP comparten LuauBrain.exe
+ Claude recuerda tus decisiones entre sesiones
+ Indexado incremental: solo reprocesa lo que cambió
+ Nunca ejecuta tus scripts
```

### Lo que LuauBrain no es

```diff
- Un ejecutor de scripts
- Un servicio en la nube o un servidor de red
- Un reemplazo de tus copias de seguridad
- Una versión final: es una vista previa
```

---

## Instalación

1. Descarga **`LuauBrain_0.1.0_x64-setup.exe`** desde [Releases](https://github.com/ImIpscanning/LuauBrain/releases/latest).
2. Si SmartScreen avisa (instalador sin firmar): **Más información → Ejecutar de todas formas**.
3. Abre **LuauBrain** desde el menú Inicio.

```txt
Projects → Añadir proyecto (carpeta con tus .luau)
              ↓
LuauBrain indexa scripts y funciones
              ↓
Aparecen como estrellas en el universo
              ↓
MCP Connections → Conectar LuauBrain
              ↓
Reinicia Claude y pídele que recuerde
```

## Conectar con Claude

El servidor MCP va dentro del programa: `LuauBrain.exe --mcp` (STDIO, sin red).

> **Claude Desktop de Microsoft Store:** ejecuta sus servidores MCP en un entorno aislado que redirige `%APPDATA%` y `%LOCALAPPDATA%`. Para que la app y Claude compartan los mismos datos, deja `LuauBrain.exe` y los datos fuera de `AppData` y fija la carpeta con `LUAUBRAIN_DATA_DIR`:
>
> ```json
> "luaubrain": {
>   "command": "C:\\Users\\TU_USUARIO\\Documents\\LuauBrain\\LuauBrain.exe",
>   "args": ["--mcp"],
>   "env": { "LUAUBRAIN_DATA_DIR": "C:\\Users\\TU_USUARIO\\Documents\\LuauBrain\\data" }
> }
> ```
>
> El archivo de configuración de esa versión está en `%LOCALAPPDATA%\Claude-Data\claude_*\claude_desktop_config.json`. Define también `LUAUBRAIN_DATA_DIR` como variable de entorno de usuario para que la app use la misma carpeta.

| Cliente | Cómo |
|---|---|
| Claude Desktop | **MCP Connections → Conectar LuauBrain** y reinicia Claude Desktop |
| Claude Code | El mismo botón, o el comando de abajo |

```powershell
claude mcp add --scope user luaubrain -- "$env:LOCALAPPDATA\LuauBrain\LuauBrain.exe" --mcp
claude mcp list
```

Añade `--project UUID` después de `--mcp` para limitar el acceso a un solo proyecto. Antes del primer cambio en la configuración de Claude se guarda una copia `.luaubrain.bak`.

---

## Arquitectura

| Componente | Rol |
|---|---|
| `crates/brain-core` | Tipos, errores y rutas de datos compartidos |
| `crates/brain-memory` | SQLite WAL + FTS5: memorias, revisiones, copias de seguridad |
| `crates/brain-luau` | Análisis de Luau: funciones, tipos, `require` |
| `crates/brain-indexer` | Indexado incremental y vigilancia de carpetas |
| `crates/brain-graph` | Grafo de memorias, scripts y funciones |
| `crates/brain-mcp` | Servidor MCP (19 herramientas) |
| `crates/brain-cli` | Línea de comandos `luaubrain` |
| `apps/desktop` | App Tauri 2 + React con el motor Black Hole |

Datos: `%LOCALAPPDATA%\LuauBrain\data\brain.sqlite3`. Desinstalar no los borra. `LUAUBRAIN_DATA_DIR` (ruta absoluta) usa otra carpeta.

---

## Compilar desde el código

Requisitos: Rust (rustup; la versión está fijada en el repo), Node 22+, [prerrequisitos de Tauri](https://v2.tauri.app/start/prerequisites/).

```powershell
cargo build --locked --release --workspace
cargo test --locked --workspace
cd apps/desktop
npm ci
npm run tauri -- dev      # desarrollo
npm run tauri -- build    # instalador en src-tauri/target/release/bundle/nsis
```

CLI:

```powershell
luaubrain project add "MiJuego" "C:\Proyectos\MiJuego"
luaubrain index PROJECT_UUID
luaubrain backup "C:\Backups\brain-nuevo.sqlite3"
luaubrain export PROJECT_UUID "C:\Backups\memorias.json"
```

---

## Documentación

[Contratos](docs/CONTRACTS.md) · [Arquitectura](docs/ARCHITECTURE.md) · [Estado](docs/STATUS.md) · [Mediciones](docs/BENCHMARKS.md) · [Notas de la 0.1.0](docs/releases/v0.1.0.md) · [Qué falta](docs/TODO.md)

## Créditos

Universo 3D basado en **Second Brain Black Hole 0.1.3** de williamwasen (MIT), conservado en `vendor/`. Ver [avisos de terceros](THIRD_PARTY_NOTICES.md).

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0A0A12,50:3B1F7A,100:030303&height=120&section=footer" alt="" />

</div>
