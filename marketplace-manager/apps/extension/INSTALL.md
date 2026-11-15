# Instalar la extensión en Chrome

1. Abre Chrome y ve a `chrome://extensions`
2. Activa "Modo desarrollador" (esquina superior derecha)
3. Haz clic en "Cargar desempaquetada"
4. Selecciona la carpeta `apps/extension/dist`
5. Asegúrate de que Marketplace Manager esté corriendo en `localhost:3000`
6. Haz clic en el ícono de la extensión para abrir el Side Panel

## Desarrollo

```bash
cd apps/extension
pnpm dev
```

Después de cada cambio, recarga la extensión en `chrome://extensions`.

## Restricciones importantes

- Esta extensión NO automatiza publicaciones en Facebook
- NO inyecta scripts en facebook.com
- Solo funciona con la app local en localhost:3000
- El botón "Publicar" en Facebook siempre lo presiona el usuario
