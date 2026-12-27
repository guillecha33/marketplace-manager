# Mercado Libre Labels — Módulo de etiquetas de envío

## Visión general

Módulo para automatizar la gestión de etiquetas de envío de Mercado Libre dentro de Manager Disfraces Mary. Soporta 4 cuentas independientes con OAuth, consulta automática de ventas, descarga de etiquetas PDF, procesamiento para impresión y envío a impresora Brother DCP-T730DW mediante un agente local Windows.

## Arquitectura del sistema

```
┌──────────────────────────────────────────────────────────┐
│                   Manager (DigitalOcean)                  │
│                                                          │
│  ┌────────────┐  ┌────────────┐  ┌────────────────────┐ │
│  │ ML Labels  │  │  Worker    │  │  Label Storage     │ │
│  │  UI/API    │  │ (10 min)   │  │  (FS or Spaces)    │ │
│  └─────┬──────┘  └─────┬──────┘  └────────┬───────────┘ │
│        │               │                   │             │
│        └───────┬───────┴───────────────────┘             │
│                │                                         │
│  ┌─────────────┴────────────────┐                        │
│  │   MercadoLibre API (4 ctas)  │                        │
│  │   - OAuth tokens cifrados    │                        │
│  │   - Orders / Shipments       │                        │
│  │   - Label downloads          │                        │
│  └──────────────────────────────┘                        │
│                                                          │
│  ┌──────────────────────────────┐                        │
│  │   Print Queue API            │◄──── polling ──────┐   │
│  │   - Jobs pendientes          │                    │   │
│  │   - Confirmación resultado   │                    │   │
│  └──────────────────────────────┘                    │   │
└──────────────────────────────────────────────────────│───┘
                                                       │
                    HTTPS saliente                     │
                                                       │
┌──────────────────────────────────────────────────────┴───┐
│              ML Labels Local Agent (Windows)              │
│                                                          │
│  ┌────────────┐  ┌────────────┐  ┌────────────────────┐ │
│  │  Polling    │  │  PDF       │  │  Print Spooler     │ │
│  │  Service    │  │  Download  │  │  (Brother T730DW)  │ │
│  └────────────┘  └────────────┘  └────────────────────┘ │
└──────────────────────────────────────────────────────────┘
```

## Cuentas de Mercado Libre

| Slot | Referencia visual | Descripción |
|------|-------------------|-------------|
| ML 1 | Opera | Primera cuenta de vendedor |
| ML 2 | Firefox | Segunda cuenta de vendedor |
| ML 3 | Brave | Tercera cuenta de vendedor |
| ML 4 | Chrome | Cuarta cuenta de vendedor |

Los navegadores son **referencias visuales** para que el operador identifique las cuentas. La autenticación se realiza exclusivamente por OAuth 2.0 oficial de ML.

## Flujos principales

### 1. Conexión de cuenta (OAuth)
```
Usuario → Clic "Conectar ML 1" → Redirect a auth.mercadolibre.com.mx
→ ML muestra login/autorización → Redirect a /api/ml-labels/callback?code=X&state=Y
→ Server intercambia code por tokens → Cifra y persiste → Consulta /users/me → Listo
```

### 2. Consulta automática de ventas (cada 10 min)
```
Worker → Para cada cuenta activa:
  → Renueva token si expira en <5 min
  → GET /orders/search?seller={id}&order.date_created.from=hoy
  → Para cada orden con shipping.id:
    → GET /shipments/{id} (si no está en BD o cambió)
    → Si status != pending → intentar descargar etiqueta
  → Registrar SyncRun
```

### 3. Descarga de etiqueta
```
Worker detecta envío con etiqueta disponible
  → GET /shipment_labels?shipment_ids={id}&response_type=pdf2
  → Validar que sea PDF válido (magic bytes %PDF)
  → Guardar original en storage
  → Registrar LabelDownload
  → Crear LabelPrintJob en cola (si auto-print habilitado)
```

### 4. Impresión
```
Agente Local (polling cada 30s) → GET /api/ml-labels/print-jobs/pending
  → Reclamar job (PATCH status=claimed)
  → Descargar PDF preparado
  → Generar PDF de impresión (2 por hoja, escala 130%)
  → Enviar al spooler de Windows
  → Reportar resultado (PATCH status=printed / status=error)
```

## Limitaciones conocidas

1. **El spooler de Windows no garantiza impresión física.** Solo confirma que el trabajo fue aceptado.
2. **Las etiquetas no están disponibles en estado `pending`.** Hay que esperar a `ready_to_ship` o posterior.
3. **Rate limits de ML.** ~1 req/s por app. Se requiere backoff exponencial con `retry-after`.
4. **El refresh token rota en cada renovación.** Si se pierde el nuevo token, la cuenta queda desconectada.
5. **Multi-label PDF.** ML concatena etiquetas en un solo PDF si se pasan múltiples IDs. Para separar por cuenta, descargar por separado.
