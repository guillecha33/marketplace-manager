# Per-hostname Authenticated Origin Pulls — manager.disfracesmary.com

Procedimiento para reemplazar el Global AOP (certificado compartido entre todas las cuentas Cloudflare)
por un certificado privado exclusivo para `manager.disfracesmary.com`.

**Estado:** Preparado — pendiente de ejecución. No modificar Nginx ni Cloudflare hasta aprobación.

**Prerequisito SSL/TLS:** El modo SSL/TLS de la zona en Cloudflare debe estar en **Full** o **Full (strict)**.
Con modo *Flexible*, Cloudflare no establece una conexión TLS con el origen y el mTLS del AOP no opera.
Verificar en Dashboard → SSL/TLS → Overview antes de ejecutar cualquier fase.

**Independencia de configuraciones AOP:** Per-hostname, Zone-level y Global son configuraciones
independientes. Per-hostname tiene prioridad sobre las otras dos para el hostname específico.
Activar Per-hostname AOP para `manager.disfracesmary.com` no afecta a otros hostnames de la zona.

---

## Arquitectura objetivo

```
[Máquina offline]
  dm-aop-ca.key (privada, NUNCA sale)
  dm-aop-ca.crt ──────────────────────────────────────────► Nginx: ssl_client_certificate
  dm-aop-client.key ──────────────────────────► Cloudflare: presentada al hacer peticiones
  dm-aop-client.crt ──────────────────────────► Cloudflare: sube al Dashboard

[Cloudflare edge]
  Recibe dm-aop-client.crt + dm-aop-client.key del Dashboard.
  Los presenta en el handshake mTLS hacia el origen en cada petición a manager.disfracesmary.com.

[Nginx origen]
  ssl_client_certificate dm-aop-ca.crt  → verifica que el cert cliente fue firmado por nuestra CA.
  ssl_verify_client on                  → rechaza conexiones sin cert cliente válido.
```

Resultado: solo la zona Cloudflare de esta cuenta puede autenticarse con el origen.
Un atacante con otra cuenta CF no puede superar el mTLS (no tiene la clave privada del leaf).

---

## Paso 0: Confirmar la ruta real del certificado global en Nginx

Antes de cualquier cambio, identificar la ruta exacta. No asumir ninguna de las rutas
que aparecen en documentación previa.

```bash
sudo nginx -T 2>/dev/null | grep -E "ssl_client_certificate|ssl_verify_client"
```

Ejemplo de salida esperada:

```
ssl_client_certificate /etc/ssl/cloudflare/authenticated_origin_pull_ca.pem;
ssl_verify_client on;
```

Anotar la ruta real (referida abajo como `$GLOBAL_CERT_PATH`).

---

## Paso 1: Generar la CA raíz privada (máquina offline)

**Algoritmo:** RSA 4096 bits.

> Cloudflare documenta oficialmente el procedimiento AOP con RSA. EC P-384 puede ser compatible,
> pero no ha sido validado contra Cloudflare Per-hostname AOP. Se usará RSA 4096 como opción probada.

La CA tiene extensiones obligatorias:
- `basicConstraints = critical, CA:TRUE` — indica que puede firmar certificados.
- `keyUsage = critical, keyCertSign, cRLSign` — permite firmar y emitir CRLs.

### 1a. Crear archivo de configuración de la CA

Guardar como `dm-aop-ca.cnf`:

```ini
[req]
distinguished_name = req_distinguished_name
x509_extensions    = v3_ca
prompt             = no

[req_distinguished_name]
C  = MX
O  = Disfraces Mary
OU = Infrastructure
CN = DM AOP Root CA

[v3_ca]
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid:always,issuer
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
```

### 1b. Generar clave privada y certificado raíz autofirmado

```bash
# Clave privada RSA 4096 cifrada con AES-256 (passphrase obligatoria)
openssl genrsa -aes256 -out dm-aop-ca.key 4096

# Certificado raíz autofirmado — 10 años de vida
openssl req -new -x509 \
  -key dm-aop-ca.key \
  -sha256 \
  -days 3650 \
  -out dm-aop-ca.crt \
  -config dm-aop-ca.cnf
```

### Verificación

```bash
openssl x509 -in dm-aop-ca.crt -text -noout | grep -A 8 "X509v3 extensions"
```

Salida esperada:

```
X509v3 Basic Constraints: critical
    CA:TRUE
X509v3 Key Usage: critical
    Certificate Sign, CRL Sign
```

**`dm-aop-ca.key` nunca debe salir de la máquina offline.**
Almacenar en USB cifrado (VeraCrypt) o gestor de contraseñas con archivo adjunto cifrado.

---

## Paso 2: Generar el certificado cliente (leaf) para Cloudflare

Este es el certificado que Cloudflare presentará al origen en cada petición.

### 2a. Crear archivo de extensiones del leaf

Guardar como `dm-aop-client-ext.cnf`:

```ini
[v3_client]
basicConstraints = CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = clientAuth
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid,issuer
```

> `keyUsage = digitalSignature` para clave RSA en rol de autenticación de cliente.
> No se incluye `keyEncipherment` (solo necesario para cifrado RSA, no para firma/autenticación).

### 2b. Generar clave privada del leaf

```bash
openssl genrsa -out dm-aop-client.key 4096
```

> La clave del leaf NO se cifra con passphrase: Cloudflare la necesita sin contraseña al subirla.

### 2c. Crear CSR

```bash
openssl req -new \
  -key dm-aop-client.key \
  -out dm-aop-client.csr \
  -subj "/C=MX/O=Disfraces Mary/OU=Cloudflare AOP/CN=manager.disfracesmary.com"
```

### 2d. Firmar con la CA raíz (2 años)

```bash
openssl x509 -req \
  -in dm-aop-client.csr \
  -CA dm-aop-ca.crt \
  -CAkey dm-aop-ca.key \
  -CAcreateserial \
  -out dm-aop-client.crt \
  -days 730 \
  -sha256 \
  -extensions v3_client \
  -extfile dm-aop-client-ext.cnf
```

### Verificar la cadena

```bash
openssl verify -CAfile dm-aop-ca.crt dm-aop-client.crt
# Salida esperada: dm-aop-client.crt: OK

openssl x509 -in dm-aop-client.crt -text -noout | \
  grep -E "Subject:|Issuer:|Not After:|Extended Key|Key Usage"
```

Salida esperada:

```
        Issuer: C=MX, O=Disfraces Mary, OU=Infrastructure, CN=DM AOP Root CA
        Subject: C=MX, O=Disfraces Mary, OU=Cloudflare AOP, CN=manager.disfracesmary.com
        Not After: [fecha en ~2 años]
        X509v3 Key Usage: critical
            Digital Signature
        X509v3 Extended Key Usage:
            TLS Web Client Authentication
```

---

## Paso 3: Qué subir a Cloudflare

**Ruta en Dashboard:** SSL/TLS → Origin Server → Authenticated Origin Pulls → Per-Hostname

Hostname: `manager.disfracesmary.com`

| Campo | Archivo | Contenido |
|-------|---------|-----------|
| Certificate | `dm-aop-client.crt` | PEM completo (BEGIN CERTIFICATE … END CERTIFICATE) |
| Private Key | `dm-aop-client.key` | PEM completo (BEGIN RSA PRIVATE KEY … END RSA PRIVATE KEY) |

Cloudflare guarda este par en su infraestructura y lo usa para presentar el certificado cliente
en cada petición mTLS hacia el origen, solo para `manager.disfracesmary.com`.

---

## Paso 4: Qué instalar en el servidor de origen (Nginx)

Solo el certificado raíz público. La clave privada raíz nunca llega al servidor.

```bash
# Copiar dm-aop-ca.crt al servidor (desde máquina offline, vía scp o método seguro)
scp dm-aop-ca.crt user@servidor:/etc/nginx/certs/dm-aop-ca.crt

# Permisos
sudo chown root:root /etc/nginx/certs/dm-aop-ca.crt
sudo chmod 644 /etc/nginx/certs/dm-aop-ca.crt
```

---

## Paso 5: Transición sin interrupciones (tres fases)

### Fase 1 — Preparar bundle de dos CAs (sin cambio de comportamiento)

Crear un archivo que contenga AMBAS CAs: la global de CF y la nueva CA privada.
Nginx acepta certificados firmados por cualquiera de las dos → sin interrupción.

```bash
# Sustituir $GLOBAL_CERT_PATH por la ruta real encontrada en el Paso 0
cat $GLOBAL_CERT_PATH /etc/nginx/certs/dm-aop-ca.crt \
  > /etc/nginx/certs/aop-bundle-transition.crt

sudo chown root:root /etc/nginx/certs/aop-bundle-transition.crt
sudo chmod 644 /etc/nginx/certs/aop-bundle-transition.crt
```

Actualizar el virtual host de `manager.disfracesmary.com`:

```nginx
# Reemplazar la directiva ssl_client_certificate actual por:
ssl_client_certificate /etc/nginx/certs/aop-bundle-transition.crt;
ssl_verify_client      on;
```

Validar y recargar:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

**En este punto el tráfico existente no se interrumpe.**
El bundle acepta tanto el cert global CF como el nuevo cert privado.

### Fase 2 — Activar Per-hostname en Cloudflare y verificar

1. Subir `dm-aop-client.crt` y `dm-aop-client.key` al Dashboard (ver Paso 3).
2. Activar Per-hostname AOP para `manager.disfracesmary.com`.
3. Verificar (ver Paso 6) que Cloudflare está usando el cert privado.

No se modifica Nginx en esta fase.

### Fase 3 — Dejar solo la CA privada

Tras confirmar que el cert per-hostname está activo, actualizar el virtual host:

```nginx
# Retirar la CA global — solo confiar en la CA privada
ssl_client_certificate /etc/nginx/certs/dm-aop-ca.crt;
ssl_verify_client      on;
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

**A partir de aquí solo la zona CF de esta cuenta puede autenticarse con el origen en ese hostname.**

---

## Paso 6: Verificación

### Método A — Variables de Nginx en log (temporal)

Añadir al contexto `http` de `nginx.conf` (no en el bloque `server`):

```nginx
# En nginx.conf, contexto http
log_format aop_debug '$remote_addr [$time_local] ssl_client_s_dn="$ssl_client_s_dn" '
                     'ssl_client_i_dn="$ssl_client_i_dn" verify=$ssl_client_verify';
```

Añadir al bloque `server` del virtual host de manager:

```nginx
# En el bloque server (no en http)
access_log /var/log/nginx/manager-aop-debug.log aop_debug;
```

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Enviar una petición real a `manager.disfracesmary.com` y verificar:

```bash
sudo tail -5 /var/log/nginx/manager-aop-debug.log
```

Salida esperada:

```
103.21.244.X [...] ssl_client_s_dn="CN=manager.disfracesmary.com,OU=Cloudflare AOP,O=Disfraces Mary" ssl_client_i_dn="CN=DM AOP Root CA,OU=Infrastructure,O=Disfraces Mary" verify=SUCCESS
```

Campos a confirmar:
- `ssl_client_i_dn`: debe contener `CN=DM AOP Root CA` — no `Cloudflare Inc ECC CA-3`
- `ssl_client_s_dn`: debe contener `CN=manager.disfracesmary.com`
- `verify=SUCCESS`

Retirar las líneas de log una vez verificado.

### Método B — Qué CAs acepta Nginx (desde cualquier máquina)

```bash
openssl s_client \
  -connect [IP_DEL_SERVIDOR]:443 \
  -servername manager.disfracesmary.com \
  2>&1 | grep -A 5 "Acceptable client certificate CA names"
```

Debe listar `CN=DM AOP Root CA` como CA aceptada.

---

## Paso 7: Rollback sin downtime

Si algo falla después de la Fase 3:

```bash
# 1. Restaurar el bundle de dos CAs
cat $GLOBAL_CERT_PATH /etc/nginx/certs/dm-aop-ca.crt \
  > /etc/nginx/certs/aop-bundle-transition.crt

# 2. Restaurar directiva en nginx.conf al bundle
#    ssl_client_certificate /etc/nginx/certs/aop-bundle-transition.crt;
sudo nginx -t && sudo systemctl reload nginx

# 3. Desactivar Per-hostname en CF Dashboard
#    SSL/TLS → Origin Server → Authenticated Origin Pulls → Per-Hostname → eliminar entrada
```

El procedimiento no requiere downtime en ninguna de sus fases siempre que se ejecuten en orden.

---

## Paso 8: Alertas de expiración del certificado cliente

El leaf tiene 2 años de vida (730 días). Configurar alertas escalonadas:
- **60 días antes:** alerta temprana — tiempo suficiente para generar y subir un nuevo leaf.
- **30 días antes:** recordatorio si la primera fue ignorada.
- **14 días antes:** alerta urgente — riesgo de interrupción inminente.

### Opción A — Script de verificación manual (añadir al cron del servidor)

```bash
#!/bin/bash
# /usr/local/bin/check-aop-cert-expiry.sh
DAYS_WARN=60
CERT_EXPIRY=$(openssl s_client \
  -connect manager.disfracesmary.com:443 \
  -servername manager.disfracesmary.com \
  2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)

if [ -z "$CERT_EXPIRY" ]; then
  echo "WARN: No se pudo obtener la fecha de expiración del certificado servidor"
  exit 1
fi

EXPIRY_EPOCH=$(date -d "$CERT_EXPIRY" +%s 2>/dev/null || date -j -f "%b %d %T %Y %Z" "$CERT_EXPIRY" +%s)
NOW_EPOCH=$(date +%s)
DAYS_LEFT=$(( (EXPIRY_EPOCH - NOW_EPOCH) / 86400 ))

if [ "$DAYS_LEFT" -lt "$DAYS_WARN" ]; then
  echo "ALERTA: Certificado expira en $DAYS_LEFT días ($CERT_EXPIRY)"
  exit 1
fi
echo "OK: Certificado válido por $DAYS_LEFT días más"
```

> Nota: este script verifica el certificado del servidor, no el leaf de AOP.
> Para verificar el leaf: consultar la fecha de expiración en el Cloudflare Dashboard
> (SSL/TLS → Origin Server → Authenticated Origin Pulls → Per-Hostname).

### Opción B — Alerta en Cloudflare Dashboard

Cloudflare notifica por email cuando un certificado de Origin subido está próximo a expirar.
Verificar que las notificaciones estén activas en Account → Notifications.

---

## Custodia de materiales criptográficos

| Material | Destino | Regla |
|----------|---------|-------|
| `dm-aop-ca.key` | Offline (USB cifrado / gestor de contraseñas) | NUNCA al servidor, NUNCA al repo |
| `dm-aop-ca.crt` | Servidor: `/etc/nginx/certs/dm-aop-ca.crt` | Archivo público, sin restricción especial |
| `dm-aop-client.crt` | Cloudflare Dashboard | Después de subir, guardar copia offline como backup |
| `dm-aop-client.key` | Cloudflare Dashboard | Después de subir, eliminar del disco o guardar offline cifrado |
| Repositorio git | Ningún material criptográfico | Sin excepciones |

**Rotación del leaf (cada 2 años):**
Crear nuevo leaf firmado con la misma CA raíz, subirlo a CF. Nginx no necesita cambios:
sigue siendo la misma CA raíz. CF hace el swap sin interrupción de servicio.

---

## Resumen de comandos por fase

```
Fase 0: sudo nginx -T 2>/dev/null | grep ssl_client_certificate
Fase 1: cat $GLOBAL + dm-aop-ca.crt > bundle → actualizar nginx → reload
Fase 2: Subir dm-aop-client.crt + dm-aop-client.key a CF Dashboard → activar per-hostname
Fase 3: verificar log_format → quitar CA global del bundle → reload
```
