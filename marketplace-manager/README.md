# Marketplace Manager — Disfraces Mary

Sistema completo de gestión de catálogo y publicación de productos para [Disfraces Mary](https://disfracesmary.com) en Facebook Marketplace.

**Produccion:** [manager.disfracesmary.com](https://manager.disfracesmary.com)

## Componentes

| Componente | Tecnologia | Ubicacion |
|-----------|-----------|-----------|
| **Web (admin)** | Next.js 15, React, Tailwind, shadcn/ui | `apps/web/` |
| **APK Android** | Kotlin, Jetpack Compose, Retrofit, Coil | Rama `feat/mobile-catalog` |
| **Extension Chrome** | React, Vite, Manifest V3 | `apps/extension/` |

## Arquitectura

```
marketplace-manager/
├── apps/
│   ├── web/                    # Aplicacion Next.js (backend + frontend)
│   │   ├── app/                # App Router (21 paginas, 46 API routes)
│   │   ├── prisma/             # Schema + 13 migraciones PostgreSQL
│   │   ├── lib/                # Servicios, auth, storage, rate limit
│   │   ├── components/         # Componentes reutilizables
│   │   └── __tests__/          # 755 tests (Vitest)
│   └── extension/              # Extension Chrome (panel lateral)
└── deploy/                     # Scripts de deploy, Nginx, PM2, Dockerfile
```

## Stack

| Capa | Tecnologia |
|------|-----------|
| Frontend web | Next.js 15 App Router, React 18, Tailwind CSS, shadcn/ui, Lucide icons |
| Backend API | Next.js API Routes (46 endpoints), Zod validation |
| Base de datos | PostgreSQL 16, Prisma 6 ORM |
| Autenticacion | NextAuth v5 (credenciales), RBAC (ADMIN, CATALOG_MANAGER) |
| Storage | Local filesystem + DigitalOcean Spaces (S3) |
| Android | Kotlin, Jetpack Compose, Retrofit 2, OkHttp, Coil, Material3 |
| Infraestructura | DigitalOcean Droplet, Nginx, PM2, Cloudflare |
| Tests | Vitest, MockK, 755 tests |

## Modulos web

| Modulo | Funcionalidad |
|--------|--------------|
| **Catalogo** | CRUD productos, paginacion, filtros (busqueda, categoria, temporada, condicion, estado), soft-delete/restore, importacion CSV |
| **Inventario** | Listado paginado de publicaciones, cambio de estado, exportacion CSV |
| **Generador** | Templates de texto, generacion IA (OpenAI) con fallback local, borradores |
| **Preparador** | Flujo de publicacion: clipboard, fotos compartibles, checklist, grupos, URL Facebook |
| **Grupos** | CRUD grupos de Facebook, toggle activo/inactivo, historial |
| **Dashboard** | Estadisticas reales desde BD, accesos rapidos |
| **Showcase TV** | Slides (producto/imagen), publicar/despublicar, gestion de dispositivos display |
| **Editor movil** | Interfaz simplificada para registrar productos rapido |
| **Admin** | Dispositivos moviles (pair codes, revoke), storage cleanup |
| **Mobile API** | 8 endpoints: products, categories, seasons, statuses, pair, images proxy |

## APK Android — DM Floating Publisher

Aplicacion Android nativa que funciona como **overlay flotante** sobre cualquier app. Permite consultar el catalogo y copiar/compartir datos de productos directamente en Facebook Marketplace o Messenger.

### Caracteristicas

- Burbuja flotante (WindowManager overlay) sobre cualquier app
- Emparejamiento seguro con codigo de 8 digitos
- Catalogo paginado con scroll infinito
- Busqueda con debounce (400ms)
- Filtros: categoria, temporada, condicion (nuevo/usado), estado
- Detalle: galeria de imagenes, precio, stock, variantes (talla/color)
- Copiar titulo/descripcion al portapapeles
- Compartir imagenes via Messenger y otras apps
- Guardar imagenes en galeria
- Abrir Facebook Marketplace directamente
- Token almacenado con Android Keystore (AES256-GCM)

### Instalacion APK

**Descargar:** [DM-Floating-Publisher-v1.1.0.apk](https://github.com/guillecha33/marketplace-manager/releases)

```
Version:     1.1.0 (versionCode 2)
Min SDK:     29 (Android 10)
Target SDK:  35 (Android 15)
Tamano:      28 MB
SHA-256:     0646a1445c6fff561087f2f9e5a13c836878b792c7223590f729ea7138af6e47
Firma:       CN=Disfraces Mary, OU=Dev, O=Disfraces Mary, L=Ciudad Juarez, ST=Chihuahua, C=MX
```

**Instalar via ADB:**
```bash
adb install DM-Floating-Publisher-v1.1.0.apk
```

**Emparejar:**
1. En la web: Admin > Dispositivos moviles > Generar codigo
2. En la app: Activar burbuja > Ingresar codigo de 8 digitos
3. El dispositivo queda vinculado con token seguro

## Produccion

| Elemento | Valor |
|----------|-------|
| URL | `https://manager.disfracesmary.com` |
| Servidor | DigitalOcean Droplet (Ubuntu 24.04) |
| IP | 64.227.16.133 |
| Puerto | 3001 (reverse proxy via Nginx) |
| PM2 | Proceso `publicador` |
| BD | `publicador_prod` (PostgreSQL local) |
| SSL | Cloudflare Origin Certificate |
| CDN | Cloudflare (proxy + cache) |

## Requisitos de desarrollo

| Herramienta | Version |
|-------------|---------|
| Node.js | 22.x |
| pnpm | 10.x |
| PostgreSQL | 16.x (o Docker) |
| Android Studio | 2024+ (para APK) |
| JDK | 11+ |

## Instalacion local

```bash
# 1. Clonar
git clone https://github.com/guillecha33/marketplace-manager.git
cd marketplace-manager

# 2. Instalar dependencias
pnpm install

# 3. Configurar variables de entorno
cp apps/web/.env.example apps/web/.env
# Editar DATABASE_URL, NEXTAUTH_SECRET, etc.

# 4. Base de datos (Docker)
docker run -d --name pg-publicador \
  -e POSTGRES_USER=mary -e POSTGRES_PASSWORD=mary123 \
  -e POSTGRES_DB=publicador_dev \
  -p 5432:5432 postgres:16

# 5. Migraciones
cd apps/web
npx prisma migrate deploy
npx prisma db seed   # opcional

# 6. Iniciar
pnpm dev
# Disponible en http://localhost:3000
```

## Tests

```bash
cd apps/web

# Ejecutar todos los tests
pnpm exec vitest run

# Typecheck
pnpm exec tsc --noEmit

# Validar schema Prisma
pnpm exec prisma validate
```

**Cobertura actual: 755 tests, 0 fallos**

| Area | Tests | Archivos |
|------|-------|----------|
| API Products | 36 | api-products, product-service |
| API Listings | 23 | api-listings |
| API Mobile | 39 | mobile-api |
| Showcase | 40 | showcase-api, showcase-slides, showcase-devices, showcase-security |
| Middleware RBAC | 65 | middleware-catalog-manager |
| Display TV | 53 | display-pairing, display-playlist, display-assets |
| Storage | 35 | storage, storage-cleanup, api-images |
| Otros | 464 | csv-import, auth, generate, groups, sync, etc. |

## Deploy a produccion

### Via Docker local (recomendado)

```bash
# 1. Build
docker build -f deploy/Dockerfile.build -t publicador-build .

# 2. Extraer artefacto
docker create --name pub publicador-build /bin/true
docker cp pub:/publicador-standalone.tar.gz /tmp/
docker rm pub

# 3. Transferir al servidor
scp -i ~/.ssh/id_ed25519_droplet /tmp/publicador-standalone.tar.gz root@64.227.16.133:/tmp/

# 4. En el servidor: extraer, migrar, reiniciar
ssh root@64.227.16.133
RELEASE="/var/www/publicador/releases/$(date -u +%Y%m%d-%H%M%S)"
mkdir -p $RELEASE
tar -xzf /tmp/publicador-standalone.tar.gz -C $RELEASE
ln -sfn $RELEASE /var/www/publicador/current
pm2 restart publicador
```

### Via GitHub Actions

```bash
gh workflow run build-standalone.yml --ref main
# Cuando pase CI:
./deploy/deploy-condition-pagination.sh
```

## Compilar APK Android

```bash
# Cambiar a la rama Android
cd /ruta/a/DM-Floating-Publisher  # worktree de feat/mobile-catalog

# Debug
./gradlew assembleDebug
# APK: app/build/outputs/apk/debug/app-debug.apk

# Release (requiere dm-release.jks)
./gradlew assembleRelease
# APK: app/build/outputs/apk/release/app-release.apk
```

## Seguridad

- Middleware DENY-BY-DEFAULT con RBAC (ADMIN, CATALOG_MANAGER)
- Rate limiting persistente en BD para mobile pair (SHA-256 de IP)
- Tokens almacenados con hash SHA-256 (nunca texto plano)
- Android Keystore (AES256-GCM) para credenciales del dispositivo
- Cloudflare Access protege el admin web
- Validacion Zod en todos los endpoints
- Soft-delete para productos (nunca eliminacion permanente)
- Cloudflare Interceptor en Android detecta bloqueos HTML

## Migraciones

13 migraciones aplicadas en produccion:

| Migracion | Descripcion |
|-----------|-------------|
| `20261121225209_init_pg` | Schema inicial PostgreSQL |
| `20261122021602_add_image_key` | Clave de imagen para storage |
| `20261122023644_add_image_provider` | Proveedor de storage (local/spaces) |
| `20261122024956_add_pending_storage_cleanup` | Cola de limpieza de storage |
| `20261122030130_add_cleanup_concurrency_fields` | Control de concurrencia en cleanup |
| `20261124073606_add_tv_module` | Modulo Showcase TV |
| `20261125000000_add_pairing_protection` | Proteccion de emparejamiento |
| `20261126000000_add_product_created_by` | Autor del producto |
| `20261127000000_add_catalog_manager_features` | Features de CATALOG_MANAGER |
| `20261128000000_add_mobile_devices` | Dispositivos moviles |
| `20261201000000_add_product_season` | Campo temporada |
| `20261210000000_add_product_condition` | Campo condicion (nuevo/usado) |
| `20261222000000_add_mobile_pair_ip_rate_limit` | Rate limit persistente por IP |

## Licencia

Proyecto privado. Todos los derechos reservados.
