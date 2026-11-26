# Plan de Migración: SQLite → PostgreSQL schema `marketplace`

> **Estado:** Listo para revisión. NO ejecutar en producción sin autorización explícita de Guille.
>
> **Rama:** `feat/auth-nextauth`
>
> **Fecha:** 2026-11-21

---

## 1. Arquitectura objetivo

Un servidor PostgreSQL, una instancia, **dos schemas independientes**:

```
Droplet DigitalOcean
└── PostgreSQL (servidor único)
    ├── schema: disfraces_mary      ← Disfraces Mary es dueña (ya existe, NO SE TOCA)
    │   ├── products                (con campos marketplace_id, paused_by_admin)
    │   ├── categories
    │   ├── orders / order_items
    │   └── users
    └── schema: marketplace        ← Publicador es dueño (NUEVO)
        ├── products
        ├── product_images
        ├── product_variants
        ├── sync_queue
        ├── templates
        ├── listing_drafts
        ├── listings
        ├── groups / listing_groups
        └── users
```

**Reglas de ownership:**
- `disfraces_mary`: solo DM escribe. Publicador lee vía API HTTP, **nunca acceso directo a DB**.
- `marketplace`: solo Publicador escribe.
- `marketplace.products.disfracesMaryCopyId` es una referencia **lógica** (sin FK de DB) al `id` de `disfraces_mary.products`.
- **Sin FKs cross-schema. Sin FDW.**

---

## 2. Tablas en schema `marketplace`

| Modelo Prisma   | Tabla PostgreSQL    | Columnas clave                          |
|-----------------|---------------------|-----------------------------------------|
| Product         | `products`          | `id TEXT PK`, `disfracesMaryCopyId INT?` |
| ProductImage    | `product_images`    | `id TEXT`, `productId TEXT FK→products` |
| ProductVariant  | `product_variants`  | `id TEXT`, `productId TEXT FK→products` |
| SyncQueue       | `sync_queue`        | `id TEXT`, `productId TEXT FK CASCADE`  |
| Template        | `templates`         | `id TEXT PK`                            |
| ListingDraft    | `listing_drafts`    | `id TEXT`, `productId FK`, `templateId FK?` |
| Listing         | `listings`          | `id TEXT`, `productId FK`, `draftId FK?`|
| Group           | `groups`            | `id TEXT PK`                            |
| ListingGroup    | `listing_groups`    | `id TEXT`, `listingId FK`, `groupId FK` |
| User            | `users`             | `id TEXT PK`, `email TEXT UNIQUE`       |

**Tipos PG:**
- IDs: `TEXT` (cuid generado en app, no en DB)
- `disfracesMaryCopyId`: `INTEGER` nullable, sin FK declarada
- `price`/`salePrice`: `DOUBLE PRECISION` (mejora respecto a `REAL` de SQLite)
- Timestamps: `TIMESTAMP(3)`

---

## 3. Pre-requisitos

```bash
# Verificar PostgreSQL activo
sudo systemctl status postgresql

# Verificar que el schema disfraces_mary existe
sudo -u postgres psql -d <NOMBRE_DB> -c "\dn"

# Verificar sqlite3 CLI disponible
sqlite3 --version
# Si no está: sudo apt-get install sqlite3

# Verificar Node.js y pnpm
node --version   # >= 18
pnpm --version
```

### Backup ANTES de cualquier cambio

```bash
# Backup del SQLite del Publicador
cp /ruta/publicador/prisma/dev.db \
   /ruta/publicador/prisma/dev.db.bak.$(date +%Y%m%d_%H%M%S)

# Backup completo de PostgreSQL
sudo -u postgres pg_dump <NOMBRE_DB> \
  > /tmp/backup_premigration_$(date +%Y%m%d_%H%M%S).sql

# Verificar que no está vacío
wc -l /tmp/backup_premigration_*.sql
```

### Variables de trabajo

```bash
export PG_DB="nombre_base_de_datos"
export PUBLICADOR_DIR="/ruta/marketplace-manager/apps/web"
export SQLITE_PATH="${PUBLICADOR_DIR}/prisma/dev.db"
```

---

## 4. Fase 1 — Crear schema y usuario PostgreSQL

```sql
sudo -u postgres psql -d $PG_DB

CREATE USER marketplace_app WITH PASSWORD 'CAMBIAR_POR_PASSWORD_SEGURO';
CREATE SCHEMA IF NOT EXISTS marketplace;
GRANT USAGE ON SCHEMA marketplace TO marketplace_app;
GRANT CREATE ON SCHEMA marketplace TO marketplace_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA marketplace
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO marketplace_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA marketplace
  GRANT USAGE, SELECT ON SEQUENCES TO marketplace_app;
\q
```

**Verificación:**
```bash
sudo -u postgres psql -d $PG_DB \
  -c "SELECT schema_name FROM information_schema.schemata WHERE schema_name = 'marketplace';"
```

**Rollback:**
```sql
DROP SCHEMA IF EXISTS marketplace CASCADE;
DROP USER IF EXISTS marketplace_app;
```

---

## 5. Fase 2 — Actualizar `prisma/schema.prisma`

Cambiar `provider = "sqlite"` → `provider = "postgresql"`, agregar `previewFeatures = ["multiSchema"]` y `@@schema("marketplace")` + `@@map(...)` a cada modelo.

**Schema completo:**

```prisma
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["multiSchema"]
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  schemas  = ["marketplace"]
}

model Product {
  id                  String          @id @default(cuid())
  sku                 String          @unique
  title               String
  description         String          @default("")
  price               Float
  salePrice           Float?
  category            String
  status              String          @default("ACTIVE")
  stock               Int             @default(0)
  tags                String          @default("")
  disfracesMaryCopyId Int?
  createdAt           DateTime        @default(now())
  updatedAt           DateTime        @updatedAt
  images              ProductImage[]
  variants            ProductVariant[]
  listings            Listing[]
  drafts              ListingDraft[]
  syncQueue           SyncQueue[]

  @@map("products")
  @@schema("marketplace")
}

model SyncQueue {
  id          String    @id @default(cuid())
  productId   String
  operation   String
  payload     String
  attempts    Int       @default(0)
  maxAttempts Int       @default(3)
  status      String    @default("PENDING")
  lastError   String?
  scheduledAt DateTime  @default(now())
  doneAt      DateTime?
  createdAt   DateTime  @default(now())
  product     Product   @relation(fields: [productId], references: [id], onDelete: Cascade)

  @@map("sync_queue")
  @@schema("marketplace")
}

model ProductImage {
  id        String  @id @default(cuid())
  productId String
  url       String
  order     Int     @default(0)
  isCover   Boolean @default(false)
  product   Product @relation(fields: [productId], references: [id], onDelete: Cascade)

  @@map("product_images")
  @@schema("marketplace")
}

model ProductVariant {
  id        String  @id @default(cuid())
  productId String
  size      String?
  color     String?
  stock     Int     @default(0)
  sku       String?
  product   Product @relation(fields: [productId], references: [id], onDelete: Cascade)

  @@map("product_variants")
  @@schema("marketplace")
}

model Template {
  id        String         @id @default(cuid())
  name      String
  titleTpl  String
  descTpl   String
  category  String         @default("general")
  createdAt DateTime       @default(now())
  drafts    ListingDraft[]

  @@map("templates")
  @@schema("marketplace")
}

model ListingDraft {
  id          String    @id @default(cuid())
  productId   String
  title       String
  description String
  templateId  String?
  generatedAt DateTime  @default(now())
  product     Product   @relation(fields: [productId], references: [id], onDelete: Cascade)
  template    Template? @relation(fields: [templateId], references: [id])
  listings    Listing[]

  @@map("listing_drafts")
  @@schema("marketplace")
}

model Listing {
  id          String        @id @default(cuid())
  productId   String
  draftId     String?
  fbUrl       String?
  status      String        @default("PENDING")
  publishedAt DateTime?
  confirmedAt DateTime?
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt
  product     Product       @relation(fields: [productId], references: [id], onDelete: Cascade)
  draft       ListingDraft? @relation(fields: [draftId], references: [id])
  groups      ListingGroup[]

  @@map("listings")
  @@schema("marketplace")
}

model Group {
  id         String         @id @default(cuid())
  name       String
  fbUrl      String
  city       String         @default("")
  categories String         @default("")
  rules      String         @default("")
  active     Boolean        @default(true)
  createdAt  DateTime       @default(now())
  listings   ListingGroup[]

  @@map("groups")
  @@schema("marketplace")
}

model ListingGroup {
  id         String    @id @default(cuid())
  listingId  String
  groupId    String
  sharedAt   DateTime?
  reminderAt DateTime?
  status     String    @default("PENDING")
  listing    Listing   @relation(fields: [listingId], references: [id], onDelete: Cascade)
  group      Group     @relation(fields: [groupId], references: [id], onDelete: Cascade)

  @@map("listing_groups")
  @@schema("marketplace")
}

model User {
  id           String   @id @default(cuid())
  email        String   @unique
  name         String
  passwordHash String
  role         String   @default("ADMIN")
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@map("users")
  @@schema("marketplace")
}
```

**Rollback:** `git checkout -- prisma/schema.prisma`

---

## 6. Fase 3 — Migraciones Prisma para PostgreSQL

```bash
cd $PUBLICADOR_DIR

# Preservar las migraciones SQLite
mv prisma/migrations prisma/migrations_sqlite_backup
mkdir prisma/migrations

# Configurar DATABASE_URL
export DATABASE_URL="postgresql://marketplace_app:PASSWORD@localhost:5432/$PG_DB?schema=marketplace"

# Generar migración (sin aplicar aún)
pnpm prisma migrate dev --name init_postgresql --create-only

# REVISAR el SQL generado
cat prisma/migrations/*/migration.sql
# Debe contener: CREATE TABLE "marketplace"."products" ...
# No debe contener referencias a disfraces_mary

# Aplicar
pnpm prisma migrate deploy
pnpm prisma generate
```

**Verificación:**
```bash
sudo -u postgres psql -d $PG_DB -c "
  SELECT table_name
  FROM information_schema.tables
  WHERE table_schema = 'marketplace'
  ORDER BY table_name;"
# Debe listar 10 tablas + _prisma_migrations
```

**Rollback:**
```bash
sudo -u postgres psql -d $PG_DB -c "DROP SCHEMA marketplace CASCADE;"
sudo -u postgres psql -d $PG_DB -c "CREATE SCHEMA marketplace;"
# Restaurar grants (ver Fase 1)
mv prisma/migrations prisma/migrations_pg_failed
mv prisma/migrations_sqlite_backup prisma/migrations
git checkout -- prisma/schema.prisma
```

---

## 7. Fase 4 — Migración de datos SQLite → PostgreSQL

> **Recomendado para producción:** arrancar limpio con `pnpm prisma db seed`.
> Esta sección es para cuando haya datos de desarrollo que valgan la pena preservar.

### 7.1 Exportar desde SQLite

```bash
mkdir -p /tmp/sqlite_export

sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM Product;"        > /tmp/sqlite_export/products.csv
sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM Template;"       > /tmp/sqlite_export/templates.csv
sqlite3 -header -csv $SQLITE_PATH 'SELECT * FROM "Group";'        > /tmp/sqlite_export/groups.csv
sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM User;"           > /tmp/sqlite_export/users.csv
sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM ProductImage;"   > /tmp/sqlite_export/product_images.csv
sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM ProductVariant;" > /tmp/sqlite_export/product_variants.csv
sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM SyncQueue;"      > /tmp/sqlite_export/sync_queue.csv
sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM ListingDraft;"   > /tmp/sqlite_export/listing_drafts.csv
sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM Listing;"        > /tmp/sqlite_export/listings.csv
sqlite3 -header -csv $SQLITE_PATH "SELECT * FROM ListingGroup;"   > /tmp/sqlite_export/listing_groups.csv
```

### 7.2 Importar a PostgreSQL (orden respetando FKs)

```bash
export PGPASSWORD="PASSWORD_DE_MARKETPLACE_APP"
PSQL="psql -h localhost -U marketplace_app -d $PG_DB"

# Paso 1: tablas sin dependencias
$PSQL -c "\COPY marketplace.products (id,sku,title,description,price,\"salePrice\",category,status,stock,tags,\"disfracesMaryCopyId\",\"createdAt\",\"updatedAt\") FROM '/tmp/sqlite_export/products.csv' WITH (FORMAT csv, HEADER true, NULL '');"
$PSQL -c "\COPY marketplace.templates (id,name,\"titleTpl\",\"descTpl\",category,\"createdAt\") FROM '/tmp/sqlite_export/templates.csv' WITH (FORMAT csv, HEADER true, NULL '');"
$PSQL -c "\COPY marketplace.groups (id,name,\"fbUrl\",city,categories,rules,active,\"createdAt\") FROM '/tmp/sqlite_export/groups.csv' WITH (FORMAT csv, HEADER true, NULL '');"
$PSQL -c "\COPY marketplace.users (id,email,name,\"passwordHash\",role,\"createdAt\",\"updatedAt\") FROM '/tmp/sqlite_export/users.csv' WITH (FORMAT csv, HEADER true, NULL '');"

# Paso 2: tablas que dependen de products/templates
$PSQL -c "\COPY marketplace.product_images (id,\"productId\",url,\"order\",\"isCover\") FROM '/tmp/sqlite_export/product_images.csv' WITH (FORMAT csv, HEADER true, NULL '');"
$PSQL -c "\COPY marketplace.product_variants (id,\"productId\",size,color,stock,sku) FROM '/tmp/sqlite_export/product_variants.csv' WITH (FORMAT csv, HEADER true, NULL '');"
$PSQL -c "\COPY marketplace.sync_queue (id,\"productId\",operation,payload,attempts,\"maxAttempts\",status,\"lastError\",\"scheduledAt\",\"doneAt\",\"createdAt\") FROM '/tmp/sqlite_export/sync_queue.csv' WITH (FORMAT csv, HEADER true, NULL '');"
$PSQL -c "\COPY marketplace.listing_drafts (id,\"productId\",title,description,\"templateId\",\"generatedAt\") FROM '/tmp/sqlite_export/listing_drafts.csv' WITH (FORMAT csv, HEADER true, NULL '');"

# Paso 3: listings
$PSQL -c "\COPY marketplace.listings (id,\"productId\",\"draftId\",\"fbUrl\",status,\"publishedAt\",\"confirmedAt\",\"createdAt\",\"updatedAt\") FROM '/tmp/sqlite_export/listings.csv' WITH (FORMAT csv, HEADER true, NULL '');"

# Paso 4: relaciones
$PSQL -c "\COPY marketplace.listing_groups (id,\"listingId\",\"groupId\",\"sharedAt\",\"reminderAt\",status) FROM '/tmp/sqlite_export/listing_groups.csv' WITH (FORMAT csv, HEADER true, NULL '');"
```

**Rollback:**
```sql
SET search_path TO marketplace;
TRUNCATE TABLE listing_groups CASCADE;
TRUNCATE TABLE listings CASCADE;
TRUNCATE TABLE listing_drafts CASCADE;
TRUNCATE TABLE sync_queue CASCADE;
TRUNCATE TABLE product_images CASCADE;
TRUNCATE TABLE product_variants CASCADE;
TRUNCATE TABLE products CASCADE;
TRUNCATE TABLE templates CASCADE;
TRUNCATE TABLE groups CASCADE;
TRUNCATE TABLE users CASCADE;
```

---

## 8. Fase 5 — Variables de entorno y arranque

### `.env` en el Droplet (NO commitear — generado en servidor)

```bash
# Generar el .env con valores reales directamente en el Droplet:
cat > /ruta/marketplace-manager/apps/web/.env <<EOF
DATABASE_URL="postgresql://marketplace_app:$(openssl rand -base64 24)@localhost:5432/NOMBRE_DB?schema=marketplace"
AUTH_SECRET="$(openssl rand -base64 32)"
NEXTAUTH_URL="https://manager.disfracesmary.com"
DISFRACES_MARY_API_URL="http://localhost:3000"
DISFRACES_MARY_SYNC_KEY="$(openssl rand -base64 24)"
NODE_ENV="production"
EOF
chmod 600 /ruta/marketplace-manager/apps/web/.env
```

> **Nota:** `DISFRACES_MARY_SYNC_KEY` generada aquí debe coincidir con la del `.env` de Disfraces Mary.
> Actualizar ambas al mismo tiempo y reiniciar los dos servicios.

### Crear usuario administrador inicial (en Droplet)

```bash
# ADMIN_PASSWORD se genera aquí y se anota de forma segura (gestor de contraseñas)
ADMIN_EMAIL="admin@disfracesmary.com" \
ADMIN_PASSWORD="$(openssl rand -base64 18)" \
ADMIN_NAME="Administrador" \
  pnpm ts-node --compiler-options '{"module":"CommonJS"}' prisma/seed-admin.ts

# El script fallará si ADMIN_PASSWORD tiene menos de 12 caracteres.
# Guardar la contraseña en un gestor de contraseñas ANTES de continuar.
```

> **Nota:** `?schema=marketplace` en la URL establece el `search_path` de la sesión. Prisma no necesita calificar las queries con `marketplace.`.

### Build y arranque

```bash
cd $PUBLICADOR_DIR
pnpm install
pnpm prisma generate
pnpm build
pm2 start "pnpm start" --name publicador-web
```

---

## 9. Fase 6 — Verificación post-migración

```bash
# Conteo de registros
sudo -u postgres psql -d $PG_DB -c "
  SELECT 'products' AS tabla, COUNT(*) FROM marketplace.products
  UNION ALL SELECT 'users', COUNT(*) FROM marketplace.users
  UNION ALL SELECT 'sync_queue', COUNT(*) FROM marketplace.sync_queue;"

# Verificar que marketplace_app NO ve tablas de disfraces_mary
psql -h localhost -U marketplace_app -d $PG_DB -c "
  SELECT table_name FROM information_schema.tables
  WHERE table_schema = 'disfraces_mary';"
# Resultado esperado: 0 rows

# Health check
curl -s http://localhost:3001/api/products | head -c 200
```

---

## 10. Dependencias cross-schema: por qué NO hay FK de DB

`marketplace.products.disfracesMaryCopyId INT?` referencia lógicamente `disfraces_mary.products.id`.

**No se declara FK de DB** porque:
1. `marketplace_app` no tiene privilegios en `disfraces_mary`.
2. Crearía acoplamiento de DB entre dos apps independientes.
3. Rompería el modelo de ownership (DM podría eliminar un producto y romper transacciones del Publicador).

La integridad se garantiza en `lib/disfraces-mary-sync.ts`: si DM falla, el item se encola en `sync_queue` para reintento con backoff lineal.

---

## 11. Tabla de rollback por fase

| Fase | Riesgo   | Tiempo | Procedimiento |
|------|----------|--------|---------------|
| 1 — Schema/usuario | Bajo    | 1 min  | `DROP SCHEMA CASCADE; DROP USER` |
| 2 — schema.prisma  | Bajo    | 30 seg | `git checkout -- prisma/schema.prisma` |
| 3 — Migraciones    | Medio   | 3 min  | `DROP SCHEMA CASCADE` + recrear + restaurar backup SQLite |
| 4 — Datos          | Medio   | 2 min  | `TRUNCATE` en cascada |
| 5 — Env/arranque   | Bajo    | 2 min  | Restaurar `.env` + `pnpm prisma generate` + restart PM2 |

### Rollback total a SQLite

```bash
pm2 stop publicador-web
git checkout -- $PUBLICADOR_DIR/prisma/schema.prisma
mv prisma/migrations prisma/migrations_pg_rollback
mv prisma/migrations_sqlite_backup prisma/migrations
# Editar .env: DATABASE_URL="file:./dev.db"
pnpm prisma generate
pm2 start publicador-web
```
