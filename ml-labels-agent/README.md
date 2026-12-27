# ML Labels Local Agent

Agente de impresión para Windows que conecta Manager Disfraces Mary con la impresora Brother DCP-T730DW.

## Requisitos

- Node.js 22 LTS
- SumatraPDF instalado (para impresión silenciosa)
- Brother DCP-T730DW conectada y configurada en Windows

## Instalación

```bash
cd ml-labels-agent
npm install
```

## Configuración

1. Copiar `config.example` a `.env`
2. Generar token en Manager > ML Labels > Configuración > Crear agente
3. Pegar el token en `AGENT_TOKEN`
4. Verificar nombre de impresora: `powershell Get-Printer`

## Ejecución manual

```bash
npm run dev
```

## Instalar como servicio Windows

```bash
npm run build
npm run install-service
```

## Desinstalar servicio

```bash
npx ts-node src/install-service.ts uninstall
```

## Protocolo

1. **Heartbeat** cada 30s → `POST /api/ml-labels/agents/heartbeat`
2. **Polling** → `GET /api/ml-labels/print-jobs/pending`
3. **Claim** → `PATCH /api/ml-labels/print-jobs/{id}` con `status: claimed`
4. **Download** → `GET /api/ml-labels/print-jobs/{id}/document`
5. **Print** → SumatraPDF -print-to "Brother DCP-T730DW"
6. **Report** → `PATCH /api/ml-labels/print-jobs/{id}` con `status: printed` o `error`

## Limitación

El estado "impreso" solo confirma que el spooler de Windows aceptó el trabajo.
No garantiza que el papel haya salido físicamente de la impresora.
