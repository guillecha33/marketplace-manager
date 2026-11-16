# Marketplace Manager — Disfraces Mary

Herramienta local para gestionar el catálogo de Disfraces Mary y agilizar la publicación en Facebook Marketplace.

## Arquitectura

```
marketplace-manager/
├── apps/web/          # Aplicación Next.js — catálogo, generador, historial
└── apps/extension/   # Extensión Chrome — panel lateral para publicar en Facebook
```

**Stack:**
Next.js 15 · Prisma ORM · SQLite · Claude API (opcional) · Vite · React 18 · Tailwind CSS · Vitest

---

## Requisitos

| Herramienta | Versión mínima |
|-------------|---------------|
| Node.js | 20.x |
| pnpm | 9.x |
| Google Chrome | 114+ (Manifest V3) |
| SQLite | incluido en Prisma |

---

## Instalación desde cero

```bash
# 1. Clonar el repositorio
git clone https://github.com/guillecha33/marketplace-manager.git
cd marketplace-manager

# 2. Instalar dependencias
pnpm install --ignore-scripts

# 3. Configurar variables de entorno
cp apps/web/.env.example apps/web/.env
# Edita apps/web/.env (ver sección siguiente)

# 4. Inicializar base de datos
pnpm db:migrate
pnpm db:seed        # opcional — carga datos de demostración

# 5. Iniciar la aplicación
pnpm dev
```

La aplicación queda disponible en `http://localhost:3000`.

---

## Variables de entorno

Archivo: `apps/web/.env`

```env
# Base de datos SQLite (ruta relativa a apps/web/)
DATABASE_URL="file:./prisma/dev.db"

# API de Anthropic Claude (opcional)
# Sin esta clave el generador usa plantillas predefinidas (fallback)
ANTHROPIC_API_KEY=sk-ant-...
```

> **Nota:** `ANTHROPIC_API_KEY` es opcional. Si no está configurada, el generador de títulos y descripciones utiliza el modo fallback con plantillas locales, sin costo ni dependencia de red.

---

## Inicialización de base de datos

```bash
# Crear tablas (primera vez o después de cambios al schema)
pnpm db:migrate

# Cargar datos de demostración
pnpm db:seed

# Explorar la base de datos visualmente
pnpm db:studio
```

La base de datos SQLite se guarda en `apps/web/prisma/dev.db`.
Las imágenes subidas se guardan en `apps/web/public/uploads/<productId>/`.

---

## Ejecución

```bash
# Desarrollo (con hot-reload)
pnpm dev

# Producción
pnpm build
pnpm start
```

---

## Instalación de la extensión Chrome

La extensión debe cargarse en modo desarrollador (no está en la Chrome Web Store).

**Requisitos previos:** la aplicación web debe estar corriendo en `http://localhost:3000`.

**Pasos:**

1. Compilar la extensión:
   ```bash
   cd apps/extension
   pnpm build
   ```

2. Abrir Chrome y navegar a `chrome://extensions`

3. Activar **Modo desarrollador** (esquina superior derecha)

4. Hacer clic en **Cargar descomprimida**

5. Seleccionar la carpeta `apps/extension/dist`

6. La extensión aparece en la barra de Chrome con el ícono de carrito

7. Hacer clic en el ícono → se abre el **Side Panel** con cuatro pestañas:
   - **Catálogo** — buscar y seleccionar productos
   - **Preparar** — copiar/insertar datos en Facebook, gestionar fotos
   - **Grupos** — grupos de Facebook guardados
   - **Historial** — publicaciones confirmadas

---

## Procedimiento de actualización

```bash
# Actualizar código
git pull origin main

# Actualizar dependencias si cambiaron
pnpm install --ignore-scripts

# Aplicar migraciones de base de datos si las hay
pnpm db:migrate

# Recompilar la extensión
cd apps/extension && pnpm build

# En Chrome → chrome://extensions → Recargar (ícono ↺ en la tarjeta de la extensión)
```

---

## Pruebas

```bash
# Tests unitarios + integración (web)
cd apps/web && pnpm test

# Tests unitarios (extensión)
cd apps/extension && pnpm test

# Con cobertura
cd apps/web && pnpm test:coverage
```

**Cobertura actual (93 tests):**

| App | Tests | Áreas cubiertas |
|-----|-------|-----------------|
| web | 70 | CSV import, generador fallback, URLs FB, orden de imágenes, API products/listings/groups/generate |
| extension | 23 | SKU generation, detección de temporada, generación de etiquetas, validación URLs |

> Las pruebas no ejecutan código contra Facebook. Todos los servicios externos se mockean.

---

## Solución de problemas frecuentes

### "Marketplace Manager no disponible" en la extensión

La aplicación web no está corriendo. Verificar:
```bash
pnpm dev   # debe mostrar "Ready on http://localhost:3000"
```

### "No se encontró el campo de subida" al hacer "Subir a FB"

El formulario de Facebook aún no ha cargado el `<input type="file">`.
Solución: esperar a que cargue completamente la página de Marketplace antes de hacer clic en "Subir a FB". **No abrir el diálogo de fotos de Facebook antes de usar este botón.**

### Las etiquetas no se crean en Facebook

Facebook requiere un clic real (`isTrusted: true`) para activar el campo de etiquetas. La extensión usa Chrome DevTools Protocol para esto. Si falla:
1. Verificar que el permiso `debugger` esté habilitado en `chrome://extensions`
2. Recargar la extensión
3. Recargar la página de Facebook

### "Error al confirmar publicación" al registrar URL

La URL debe ser de Facebook Marketplace (`facebook.com/marketplace/item/...`) o de un grupo (`facebook.com/groups/...`). Solo se aceptan URLs con `https://`.

### Error de migración de base de datos

```bash
# Resetear y recrear (borra todos los datos)
cd apps/web
npx prisma migrate reset
pnpm db:seed
```

### La extensión no ve los cambios después de actualizar

En `chrome://extensions`, hacer clic en el ícono ↺ de la tarjeta de Marketplace Manager.

---

## Copias de seguridad y restauración

### Crear copia de seguridad

```bash
# Copia de la base de datos
cp apps/web/prisma/dev.db backups/dev-$(date +%Y%m%d).db

# Copia de imágenes subidas
cp -r apps/web/public/uploads backups/uploads-$(date +%Y%m%d)
```

### Restaurar

```bash
# Restaurar base de datos
cp backups/dev-20261115.db apps/web/prisma/dev.db

# Restaurar imágenes
cp -r backups/uploads-20261115 apps/web/public/uploads
```

> Las imágenes subidas **no** están en git (`.gitignore`). Hacer copias periódicas del directorio `public/uploads/`.

---

## Limitaciones de Meta (Facebook)

Restricciones técnicas que no pueden superarse sin violar los Términos de Servicio de Facebook:

| Limitación | Descripción |
|-----------|-------------|
| **Sin publicación automática** | Facebook bloquea la automatización de publicaciones. El usuario siempre debe hacer clic en "Publicar" manualmente. |
| **Sin lectura de datos de Facebook** | La extensión no lee ni almacena datos del perfil de Facebook, publicaciones existentes, ni mensajes. |
| **Drag-and-drop de imágenes bloqueado** | Los archivos creados por JavaScript en el contexto de la extensión (isolated world) no son aceptados por el dropzone de Facebook. Se usa inyección directa al `<input type="file">` en el main world como alternativa. |
| **Eventos sintéticos ignorados** | Facebook ignora eventos del DOM con `isTrusted: false`. Por eso el campo de etiquetas requiere CDP (Chrome Debugger Protocol) para simular un clic real. |
| **CSS ofuscado** | Facebook cambia frecuentemente sus class names. Los selectores de la extensión usan atributos ARIA y estructura semántica para ser más resilientes. |
| **Opciones de dropdown sin `role="option"`** | El portal de React de Facebook no expone roles ARIA estándar. Se usa TreeWalker para encontrar texto exacto en el DOM. |
| **Sin API oficial de Marketplace** | Facebook no ofrece API pública para Marketplace. Todo el flujo es asistido (el usuario publica manualmente). |

---

## Advertencias sobre automatización

- Esta herramienta **asiste** al usuario — no automatiza publicaciones.
- Nunca se almacenan cookies, tokens de sesión ni credenciales de Facebook.
- La comunicación de la extensión es exclusivamente con `http://localhost:3000` (tu máquina local).
- El permiso `chrome.debugger` se usa **únicamente** para simular un clic en el campo de etiquetas de Facebook. Se desconecta inmediatamente después.
- No usar esta herramienta para publicaciones masivas automatizadas — viola los Términos de Servicio de Facebook.

---

## Permisos de la extensión

| Permiso | Uso |
|---------|-----|
| `sidePanel` | Abrir el panel lateral al hacer clic en el ícono |
| `storage` | Guardar historial de publicaciones localmente |
| `tabs` | Encontrar la pestaña de Facebook Marketplace |
| `clipboardWrite` | Copiar texto al portapapeles |
| `scripting` | Ejecutar código en la página de Facebook para rellenar el formulario |
| `debugger` | Generar clic con `isTrusted: true` en el campo de etiquetas |
| `host: localhost:3000` | Comunicarse con la app web local |
| `host: facebook.com` | Interactuar con el formulario de Marketplace |
