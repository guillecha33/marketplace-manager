# Modelo de datos — ML Labels

## Modelos Prisma

### MercadoLibreAccount
Cuenta de vendedor de Mercado Libre. Máximo 4 slots.

```prisma
model MercadoLibreAccount {
  id                String    @id @default(cuid())
  slot              Int       @unique          // 1-4
  name              String    @default("")     // "ML 1 (Opera)", etc.
  browserRef        String    @default("")     // Referencia visual: Opera, Firefox, Brave, Chrome

  // OAuth
  mlUserId          BigInt?   @unique          // user_id de ML (ej: 123456789)
  mlNickname        String?                    // Nickname del vendedor en ML
  mlSiteId          String    @default("MLM")  // Sitio: MLM (México)
  accessTokenEnc    String?                    // AES-256-GCM cifrado
  refreshTokenEnc   String?                    // AES-256-GCM cifrado
  tokenExpiresAt    DateTime?
  tokenScope        String?                    // "read write offline_access"
  refreshLock       DateTime?                  // Lock para renovación atómica

  // Estado
  status            String    @default("disconnected") // disconnected, connected, expired, error, refreshing
  lastError         String?
  lastErrorAt       DateTime?
  lastSyncAt        DateTime?                  // Última consulta exitosa de órdenes
  lastSyncRunId     String?                    // Referencia al último SyncRun

  // Config por cuenta
  autoDownload      Boolean   @default(true)   // Descargar etiquetas automáticamente
  autoPrint         Boolean   @default(false)  // Enviar a cola de impresión automáticamente

  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt
  disconnectedAt    DateTime?

  // Relaciones
  orders            MercadoLibreOrder[]
  labels            MercadoLibreLabel[]
  syncRuns          LabelSyncRun[]
  printJobs         LabelPrintJob[]

  @@map("mercadolibre_accounts")
}
```

### MercadoLibreOrder
Orden/venta detectada desde ML.

```prisma
model MercadoLibreOrder {
  id                String    @id @default(cuid())
  accountId         String
  account           MercadoLibreAccount @relation(fields: [accountId], references: [id], onDelete: Cascade)

  mlOrderId         BigInt                     // ID de orden en ML
  mlPackId          BigInt?                    // ID de pack (carrito múltiple)
  status            String                     // confirmed, payment_required, cancelled, etc.
  buyerNickname     String    @default("")
  totalAmount       Float     @default(0)
  currencyId        String    @default("MXN")

  // Envío
  mlShipmentId      BigInt?                    // ID de envío en ML
  shipmentStatus    String?                    // pending, handling, ready_to_ship, shipped, delivered, etc.
  shippingMode      String?                    // me2, etc.
  trackingNumber    String?
  logisticType      String?                    // default_xd, etc.

  // Fechas ML
  mlDateCreated     DateTime                   // Fecha de creación en ML
  mlDateClosed      DateTime?
  mlLastUpdated     DateTime?
  dispatchDeadline  DateTime?                  // Fecha límite de despacho

  // Items (JSON serializado — no necesitamos modelo separado)
  itemsSummary      String    @default("[]")   // JSON: [{title, quantity, unitPrice}]

  // Estado de etiqueta
  labelAvailable    Boolean   @default(false)
  labelDownloaded   Boolean   @default(false)

  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt

  // Relaciones
  labels            MercadoLibreLabel[]

  @@unique([accountId, mlOrderId])
  @@index([accountId, mlDateCreated])
  @@index([shipmentStatus])
  @@index([labelAvailable])
  @@map("mercadolibre_orders")
}
```

### MercadoLibreLabel
Etiqueta de envío descargada.

```prisma
model MercadoLibreLabel {
  id                String    @id @default(cuid())
  accountId         String
  account           MercadoLibreAccount @relation(fields: [accountId], references: [id], onDelete: Cascade)
  orderId           String
  order             MercadoLibreOrder @relation(fields: [orderId], references: [id], onDelete: Cascade)

  mlShipmentId      BigInt                     // ID de envío en ML
  format            String    @default("pdf2") // pdf2, zpl2

  // Archivo original
  originalKey       String?                    // Key en storage (nunca se modifica)
  originalProvider  String?                    // "local" o "spaces"
  originalSizeBytes Int?
  originalValid     Boolean   @default(true)   // PDF validado

  // Archivo preparado para impresión
  printKey          String?                    // Key del PDF preparado
  printProvider     String?
  printProfileId    String?                    // Perfil de impresión usado

  // Estado
  status            String    @default("downloaded") // downloaded, prepared, queued, printed, error
  downloadedAt      DateTime  @default(now())
  preparedAt        DateTime?
  errorMessage      String?

  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt

  // Relaciones
  printJobs         LabelPrintJob[]

  @@unique([accountId, mlShipmentId])
  @@index([status])
  @@map("mercadolibre_labels")
}
```

### LabelPrintJob
Trabajo de impresión en la cola.

```prisma
model LabelPrintJob {
  id                String    @id @default(cuid())
  accountId         String
  account           MercadoLibreAccount @relation(fields: [accountId], references: [id], onDelete: Cascade)
  labelId           String
  label             MercadoLibreLabel @relation(fields: [labelId], references: [id], onDelete: Cascade)

  // Cola
  priority          Int       @default(0)      // Mayor = más prioritario
  status            String    @default("pending") // pending, claimed, downloading, processing, spooled, printed, error, cancelled

  // Agente
  agentId           String?
  agent             LocalPrintAgent? @relation(fields: [agentId], references: [id], onDelete: SetNull)
  claimedAt         DateTime?

  // Impresión
  printerName       String?
  printProfileId    String?
  spoolerJobId      String?                    // ID del trabajo en spooler Windows

  // Resultado
  printedAt         DateTime?
  errorMessage      String?
  errorCode         String?                    // PRINTER_OFFLINE, PDF_CORRUPT, SPOOLER_ERROR, etc.

  // Reintentos
  attempts          Int       @default(0)
  maxAttempts       Int       @default(3)
  nextRetryAt       DateTime?

  // Reimpresión
  isReprint         Boolean   @default(false)
  reprintRequestedBy String?                   // userId que solicitó la reimpresión
  originalJobId     String?                    // ID del job original si es reimpresión

  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt

  // Eventos
  events            LabelPrintEvent[]

  @@index([status])
  @@index([agentId])
  @@index([priority, createdAt])
  @@map("label_print_jobs")
}
```

### LabelPrintEvent
Historial de eventos de un trabajo de impresión.

```prisma
model LabelPrintEvent {
  id                String    @id @default(cuid())
  jobId             String
  job               LabelPrintJob @relation(fields: [jobId], references: [id], onDelete: Cascade)

  event             String                     // created, claimed, downloaded, processing, spooled, printed, error, cancelled, retried, reprinted
  details           String    @default("")     // Detalle adicional
  agentId           String?                    // Agente que generó el evento
  userId            String?                    // Usuario que generó el evento (manual)

  createdAt         DateTime  @default(now())

  @@index([jobId, createdAt])
  @@map("label_print_events")
}
```

### LocalPrintAgent
Agente de impresión registrado.

```prisma
model LocalPrintAgent {
  id                String    @id @default(cuid())
  name              String    @default("Agente Local")
  tokenHash         String    @unique          // SHA-256 del token

  // Estado
  status            String    @default("offline") // online, offline, error
  lastHeartbeatAt   DateTime?
  lastErrorAt       DateTime?
  lastError         String?
  version           String?                    // Versión del agente

  // Impresora
  printerName       String?                    // Nombre de la impresora detectada
  printerStatus     String?                    // ready, offline, paper_jam, etc.

  // Config
  pollingIntervalMs Int       @default(30000)  // Intervalo de polling

  revokedAt         DateTime?                  // null = activo
  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt

  // Relaciones
  printJobs         LabelPrintJob[]

  @@map("local_print_agents")
}
```

### PrinterConfiguration
Perfil de configuración de impresión.

```prisma
model PrinterConfiguration {
  id                String    @id @default(cuid())
  name              String    @default("Default")
  isDefault         Boolean   @default(false)

  // Papel
  paperSize         String    @default("letter")     // letter, a4, legal
  orientation       String    @default("portrait")   // portrait, landscape

  // Layout
  labelsPerSheet    Int       @default(2)
  scale             Float     @default(1.3)          // 1.3 = 130%
  separation        Float     @default(10)           // pt entre etiquetas
  rotation          Int       @default(0)            // 0, 90, 180, 270

  // Márgenes (pt)
  marginTop         Float     @default(20)
  marginRight       Float     @default(20)
  marginBottom      Float     @default(20)
  marginLeft        Float     @default(20)

  createdAt         DateTime  @default(now())
  updatedAt         DateTime  @updatedAt

  @@map("printer_configurations")
}
```

### LabelSyncRun
Registro de cada ejecución del worker de consulta.

```prisma
model LabelSyncRun {
  id                String    @id @default(cuid())
  accountId         String
  account           MercadoLibreAccount @relation(fields: [accountId], references: [id], onDelete: Cascade)

  startedAt         DateTime  @default(now())
  completedAt       DateTime?

  // Resultados
  ordersFound       Int       @default(0)
  ordersNew         Int       @default(0)
  ordersUpdated     Int       @default(0)
  labelsDownloaded  Int       @default(0)
  labelsQueued      Int       @default(0)
  errors            Int       @default(0)
  errorDetails      String    @default("")     // JSON array de errores

  status            String    @default("running") // running, completed, failed

  @@index([accountId, startedAt])
  @@map("label_sync_runs")
}
```

## Relaciones principales

```
MercadoLibreAccount
  ├── MercadoLibreOrder[] (1:N por accountId)
  │     └── MercadoLibreLabel[] (1:N por orderId)
  │           └── LabelPrintJob[] (1:N por labelId)
  │                 └── LabelPrintEvent[] (1:N por jobId)
  ├── MercadoLibreLabel[] (1:N por accountId — atajo)
  ├── LabelPrintJob[] (1:N por accountId — atajo)
  └── LabelSyncRun[] (1:N por accountId)

LocalPrintAgent
  └── LabelPrintJob[] (1:N por agentId)

PrinterConfiguration (standalone — referenciado por ID en jobs)
```

## Deduplicación

- `MercadoLibreOrder`: unique en `[accountId, mlOrderId]`
- `MercadoLibreLabel`: unique en `[accountId, mlShipmentId]`
- Los IDs de ML (`mlOrderId`, `mlShipmentId`) son `BigInt` porque pueden superar 2^53.

## Aislamiento por cuenta

Todas las queries filtran siempre por `accountId`. No hay query que mezcle datos de diferentes cuentas excepto el dashboard de resumen.
