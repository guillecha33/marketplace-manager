# ML Labels Local Agent — Agente de impresión Windows

## Propósito

Agente Node.js/TypeScript para Windows que conecta Manager (DigitalOcean) con la impresora Brother DCP-T730DW. Manager no puede imprimir directamente porque la impresora está en la red local.

## Arquitectura

```
Manager (DigitalOcean)              Agente Local (Windows)
┌────────────────────┐              ┌────────────────────────┐
│                    │              │                        │
│  Print Queue API   │◄─── HTTPS ──│  Polling Service       │
│  (jobs pendientes) │    saliente  │  (cada 30s)            │
│                    │              │                        │
│  PDF Storage       │◄─── HTTPS ──│  PDF Downloader        │
│  (descargar PDFs)  │    saliente  │                        │
│                    │              │                        │
│  Job Status API    │◄─── HTTPS ──│  Result Reporter       │
│  (actualizar)      │    saliente  │                        │
│                    │              │                        │
└────────────────────┘              │  ┌──────────────────┐  │
                                    │  │ Print Processor   │  │
                                    │  │ (pdf-lib + scale) │  │
                                    │  └────────┬─────────┘  │
                                    │           │            │
                                    │  ┌────────▼─────────┐  │
                                    │  │ Windows Spooler   │  │
                                    │  │ (Brother T730DW)  │  │
                                    │  └──────────────────┘  │
                                    └────────────────────────┘
```

**CLAVE: Toda comunicación es saliente desde el agente.** No se abren puertos. No se expone Windows a Internet.

## Stack del agente

| Componente | Tecnología |
|-----------|-----------|
| Runtime | Node.js 22 LTS |
| Lenguaje | TypeScript |
| HTTP client | fetch nativo (Node 22) |
| PDF processing | pdf-lib (puro JS, sin binarios) |
| Impresión | Módulo nativo Windows: `child_process` → `SumatraPDF -print-to` o `edge-js` → spooler |
| Servicio Windows | node-windows (instala como servicio NT) |
| Config | .env local + config.json |
| Logs | winston → archivo rotante + consola |

## Autenticación del agente

1. Admin genera token en Manager: `POST /api/ml-labels/agents` → retorna `agentToken` (una vez, no se puede ver después)
2. Token se almacena en `config.json` del agente (cifrado con DPAPI de Windows o variable de entorno)
3. Agente envía `Authorization: Bearer {agentToken}` en cada request
4. Manager verifica hash SHA-256 del token contra `LocalPrintAgent.tokenHash`
5. Token revocable desde Manager

## Protocolo de comunicación

### Polling (cada 30s por defecto, configurable)
```
GET /api/ml-labels/print-jobs/pending
Authorization: Bearer {agentToken}
→ 200: { jobs: [{ id, documentUrl, printProfile, ... }] }
→ 204: sin trabajos
→ 401: token inválido → alertar y detener
```

### Reclamar trabajo
```
PATCH /api/ml-labels/print-jobs/{id}
Authorization: Bearer {agentToken}
Body: { status: "claimed", agentId: "..." }
→ 200: OK, trabajo reclamado
→ 409: ya reclamado por otro agente
```

### Descargar PDF preparado
```
GET /api/ml-labels/print-jobs/{id}/document
Authorization: Bearer {agentToken}
→ 200: application/pdf (binario)
```

### Reportar resultado
```
PATCH /api/ml-labels/print-jobs/{id}
Authorization: Bearer {agentToken}
Body: { status: "printed", spoolerJobId: "..." }
 o    { status: "error", error: "Printer offline", errorCode: "PRINTER_OFFLINE" }
```

### Heartbeat
```
POST /api/ml-labels/agents/heartbeat
Authorization: Bearer {agentToken}
Body: { status: "online", printerStatus: "ready", version: "1.0.0" }
```

## Estados del trabajo de impresión

| Estado | Significado | Quién lo pone |
|--------|-------------|---------------|
| `pending` | Esperando agente | Manager (automático) |
| `claimed` | Agente lo tomó | Agente |
| `downloading` | Descargando PDF | Agente |
| `processing` | Procesando PDF para impresión | Agente |
| `spooled` | Enviado al spooler de Windows | Agente |
| `printed` | Spooler confirmó recepción | Agente |
| `error` | Error en cualquier paso | Agente |
| `cancelled` | Cancelado por usuario | Manager |
| `manual_reprint` | Reimpresión solicitada | Manager |

**Limitación:** `printed` solo confirma que el spooler aceptó el trabajo. No garantiza que el papel salió físicamente. Esta limitación se muestra en la UI.

## Detección de impresora

El agente verifica disponibilidad de la Brother antes de enviar:
```
wmic printer where name='Brother DCP-T730DW' get PrinterStatus
```
O via PowerShell:
```powershell
Get-Printer -Name "Brother DCP-T730DW" | Select-Object PrinterStatus
```

Estados: Normal (3), Offline (5/7), PaperJam (6), etc.

## Instalación

```bash
# Clonar o copiar el agente
cd ml-labels-agent/
npm install

# Configurar
cp .env.example .env
# Editar: MANAGER_URL, AGENT_TOKEN, PRINTER_NAME

# Test manual
npx ts-node src/index.ts

# Instalar como servicio Windows
npx ts-node src/install-service.ts
```

## Recuperación

- **Windows reiniciado:** El servicio arranca automáticamente. Los jobs `claimed` sin resultado después de 5 min se liberan (Manager los marca `pending` de nuevo).
- **Impresora offline:** El agente reporta `error: PRINTER_OFFLINE`. El job vuelve a `pending` automáticamente para reintento.
- **Manager caído:** El agente reintenta polling con backoff exponencial. Los logs se acumulan localmente.
- **Token expirado/revocado:** El agente recibe 401 y se detiene hasta que el admin configura nuevo token.

## Directorio del agente

```
ml-labels-agent/
├── src/
│   ├── index.ts            ← Entry point
│   ├── config.ts           ← Configuración desde .env + config.json
│   ├── polling.ts          ← Loop de polling
│   ├── printer.ts          ← Detección y envío a impresora
│   ├── pdf-processor.ts    ← Preparación PDF (escala, 2-up)
│   ├── api-client.ts       ← Comunicación con Manager
│   ├── install-service.ts  ← Instalación como servicio Windows
│   └── logger.ts           ← Winston logger
├── package.json
├── tsconfig.json
├── .env.example
└── README.md
```
