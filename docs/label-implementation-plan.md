# Plan de implementación — ML Labels

## Fases de desarrollo

### F0 — Auditoría e investigación ✅
- [x] Inspeccionar repositorio y arquitectura
- [x] Investigar API de Mercado Libre (OAuth, Orders, Shipments, Labels)
- [x] Documentar endpoints, formatos, restricciones
- [x] Crear documentación técnica (6 documentos)
- [x] Verificar estado de Git

### F1 — Diseño de arquitectura y Prisma
- [ ] Agregar modelos al schema.prisma (10 modelos nuevos)
- [ ] Validar schema con `prisma validate`
- [ ] Crear migración `add_ml_labels_module`
- [ ] Agregar utilidad de cifrado AES-256-GCM (`lib/ml-labels/crypto.ts`)
- [ ] Agregar cliente HTTP para ML API (`lib/ml-labels/ml-api-client.ts`)
- [ ] Tests: cifrado/descifrado, cliente API con mocks

### F2 — OAuth multicuenta
- [ ] Endpoint `GET /api/ml-labels/auth/[slot]` — iniciar OAuth
- [ ] Endpoint `GET /api/ml-labels/callback` — callback con verificación state/CSRF
- [ ] Endpoint `GET /api/ml-labels/accounts` — listar cuentas
- [ ] Endpoint `POST /api/ml-labels/accounts/[slot]/disconnect` — desconectar
- [ ] Endpoint `POST /api/ml-labels/accounts/[slot]/reconnect` — reconectar
- [ ] Renovación proactiva de tokens con lock atómico
- [ ] Tests: flujo OAuth completo, renovación, rotación de refresh token, race conditions
- [ ] UI: página `/ml-labels/accounts` con estado de cada cuenta

### F3 — Consulta de ventas y envíos
- [ ] Worker `ml-labels-sync` usando `runJobs()` de `job-runner.ts`
- [ ] Registrar en `/api/jobs` route como worker disponible
- [ ] Consulta incremental: orders de hoy + próximos días
- [ ] Detectar envíos con etiquetas disponibles
- [ ] Registrar `LabelSyncRun` por cada ejecución
- [ ] Manejar paginación de ML (limit=50, offset)
- [ ] Manejar rate limits (429 + retry-after)
- [ ] Tests: consulta con mocks, paginación, deduplicación, rate limit

### F4 — Descarga y gestión de etiquetas
- [ ] Descarga automática cuando envío pasa a `ready_to_ship`+
- [ ] Validación de PDF (magic bytes + pdf-lib parse)
- [ ] Almacenamiento en storage existente (local/spaces)
- [ ] Key pattern: `ml-labels/{accountSlot}/{shipmentId}/original.pdf`
- [ ] Registrar `MercadoLibreLabel` + `LabelDownload`
- [ ] Deduplicación por `[accountId, mlShipmentId]`
- [ ] Endpoints: listar labels, ver detalle, descargar, reintentar descarga
- [ ] Tests: descarga, validación PDF, duplicados, almacenamiento

### F5 — Procesamiento PDF
- [ ] Librería: `pdf-lib` (puro JS, sin binarios)
- [ ] Función: generar PDF 2-up con escala configurable
- [ ] Perfil de impresión: Brother DCP-T730DW defaults
- [ ] Validación de dimensiones y ajuste automático de escala
- [ ] Vista previa (opcional: generar PNG de primera página)
- [ ] Endpoints: preparar PDF, descargar PDF preparado
- [ ] Tests: layout 2-up, escala, márgenes, PDF corrupto

### F6 — Agente local Windows
- [ ] Crear proyecto `ml-labels-agent/` en la raíz del repo
- [ ] Stack: Node.js, TypeScript, pdf-lib, node-windows
- [ ] Autenticación por token (SHA-256 hash en BD)
- [ ] Polling loop configurable
- [ ] Detección de impresora Brother
- [ ] Envío a spooler Windows (SumatraPDF -print-to o WMIC)
- [ ] Reporte de resultado
- [ ] Heartbeat
- [ ] Instalación como servicio Windows
- [ ] README con instrucciones

### F7 — Cola de impresión
- [ ] `GET /api/ml-labels/print-jobs` — listar cola con filtros
- [ ] `GET /api/ml-labels/print-jobs/pending` — para el agente
- [ ] `PATCH /api/ml-labels/print-jobs/[id]` — actualizar estado
- [ ] `GET /api/ml-labels/print-jobs/[id]/document` — descargar PDF
- [ ] `POST /api/ml-labels/print-jobs/[id]/reprint` — solicitar reimpresión
- [ ] `POST /api/ml-labels/agents` — registrar agente
- [ ] `POST /api/ml-labels/agents/heartbeat` — heartbeat
- [ ] Bloqueo con lease (claimedAt + timeout 5 min)
- [ ] Liberación automática de jobs huérfanos
- [ ] Tests: reclamar, imprimir, error, reintento, reimpresión, concurrencia

### F8 — Interfaz y dashboard
- [ ] Página `/ml-labels` — dashboard con resumen
- [ ] Página `/ml-labels/accounts` — gestión de 4 cuentas
- [ ] Página `/ml-labels/orders` — ventas (hoy, próximos días, filtros)
- [ ] Página `/ml-labels/labels` — etiquetas con vista previa
- [ ] Página `/ml-labels/print` — cola de impresión
- [ ] Página `/ml-labels/history` — historial completo
- [ ] Página `/ml-labels/settings` — configuración
- [ ] Agregar a sidebar.tsx + mobile-nav.tsx
- [ ] Agregar rutas a middleware.ts (ADMIN only inicialmente)

### F9 — Pruebas reales e integración
- [ ] Configurar app de ML en DevCenter (sandbox/test)
- [ ] Conectar cuenta real de prueba
- [ ] Verificar flujo OAuth completo
- [ ] Verificar consulta de órdenes reales
- [ ] Descargar etiqueta real
- [ ] Imprimir en Brother DCP-T730DW
- [ ] Verificar escala, layout, calidad
- [ ] Ajustar perfil de impresión si es necesario

### F10 — Despliegue y documentación
- [ ] Agregar variables de entorno a producción
- [ ] Aplicar migración en producción
- [ ] Desplegar con flujo existente (Docker → SCP → PM2)
- [ ] Instalar agente en Windows
- [ ] Verificar end-to-end en producción
- [ ] Actualizar CLAUDE.md, HANDOFF.md, AUTONOMOUS_WORKLOG.md

## Dependencias entre fases

```
F0 → F1 → F2 → F3 → F4 → F5 → F7 → F8
                                 ↓
                                F6 (paralelo con F5)
                                 ↓
                           F9 → F10
```

F6 (agente local) puede desarrollarse en paralelo con F5 (procesamiento PDF) porque comparten la librería pdf-lib pero son componentes independientes.

## Estimación de modelos y archivos nuevos

| Categoría | Cantidad |
|-----------|----------|
| Modelos Prisma | 10 |
| API routes | ~15 |
| Páginas UI | 7 |
| Lib modules | ~8 |
| Test files | ~10 |
| Agente Windows | ~8 archivos TS |

## Riesgos identificados

| Riesgo | Mitigación |
|--------|------------|
| Rate limits de ML bloquean consultas | Backoff exponencial + webhooks para complementar polling |
| Refresh token perdido por race condition | Lock atómico en BD + reintentos controlados |
| Formato de etiqueta cambia sin aviso | Validación de PDF + ajuste automático de escala |
| Spooler no confirma impresión física | UI muestra advertencia clara |
| Droplet 1GB RAM | No procesar PDFs pesados en server — el agente local hace el procesamiento |
| App ML no aprobada por ML | Usar modo test hasta aprobación |

## Variables de entorno nuevas

| Variable | Descripción |
|----------|-------------|
| `ML_APP_ID` | Client ID de la app Mercado Libre |
| `ML_APP_SECRET` | Client Secret |
| `ML_REDIRECT_URI` | URL de callback OAuth |
| `ML_TOKEN_ENCRYPTION_KEY` | Clave AES-256 para cifrar tokens (64 hex chars) |
