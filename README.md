# Praxis

Red social académica colaborativa para la gestión y difusión de proyectos con impacto social alineados a los Objetivos de Desarrollo Sostenible.

## Levantar el entorno

```
docker compose up -d

cd backend
npm install
npx prisma migrate deploy
npx prisma db seed
npm run dev

cd ../frontend
npm install
npm run dev
```

`npm install` en `backend/` ya corre `prisma generate` automáticamente (script `postinstall`). Si cambiás de rama o hacés `pull` de una rama con migraciones nuevas, volvé a correr `npx prisma migrate deploy` antes de `npm run dev`.

## Probar la PWA localmente

`npm run dev` carga `vite.config.ts` directamente y habilita el Service Worker de desarrollo. Sirve para comprobar el registro local y el manifest, pero no reproduce exactamente el Service Worker ni la precarga generados para producción.

Para validar el build de producción, la precarga del shell y la instalación desde un navegador compatible:

```
cd frontend
npm run build
npm run preview
```

Abrí la URL local que muestra Vite Preview (por defecto `http://localhost:4173`) en Chrome y revisá la opción de instalación de Praxis.

## Actualizaciones

Cuando se publica una versión nueva, el Service Worker nuevo se instala en segundo plano pero queda en espera, y la app muestra el aviso **Hay una versión nueva de Praxis** con los botones **Actualizar** y **Más tarde**. Nada se recarga solo, así que no se pierde lo que la persona esté escribiendo. Mientras no actualice, las pestañas abiertas siguen usando los archivos de su versión, guardados en la precarga. Si elige **Más tarde**, la versión nueva se usa la próxima vez que abra Praxis sin otra pestaña abierta.

Una pestaña o la app instalada que quedan abiertas mucho tiempo buscan una versión nueva cada hora y al volver a la pestaña (como mucho, una vez cada cinco minutos). El código está en `frontend/src/components/UpdatePrompt.tsx`.

Si aun así una página no logra cargar sus archivos, por ejemplo después de borrar la caché del navegador, la app recarga una vez para tomar la versión publicada (`frontend/src/utils/chunkReload.ts`). Si vuelve a fallar, muestra una pantalla con el botón **Recargar** en lugar de quedar en blanco.

## Uso sin conexión

Praxis conserva en Cache Storage algunas lecturas públicas (catálogos, retos, proyectos, grupos de clase y el feed anónimo) con estrategia Network First y vigencia máxima de siete días. Al cargar, cuando el navegador está libre, borra las respuestas vencidas y deja como máximo 100, empezando por las más antiguas, para que la caché no crezca sin límite. Como la API se despliega en un origen distinto al frontend, esta caché se gestiona desde el cliente y no mediante intercepción del Service Worker. Si falla la red, muestra la respuesta pública visitada anteriormente. Las solicitudes con encabezado `Authorization` nunca se guardan en esa caché; el resto de datos privados requiere conexión.

**Con la sesión iniciada.** El detalle de un proyecto (con su equipo, avances y anexos) y los perfiles de usuario se piden con el token, y esa respuesta no se guarda. Para que también abran sin conexión, la app pide en segundo plano la versión anónima de la misma dirección, la misma que vería cualquier visitante, y la guarda en esta caché (como mucho una vez cada cinco minutos por dirección, y nunca para proyectos privados). Si la conexión falla, se muestra esa copia con un aviso: no incluye datos personales (permisos, guardados, a quién sigues) y oculta las acciones (guardar, seguir, enviar mensaje, publicar). Lo hace `requestWithAnonymousCopy` en `frontend/src/services/api.ts`. Lo mismo aplica al detalle de un grupo de clase, que sin conexión muestra solo su versión pública (nombre, descripción y docente; los documentos y proyectos necesitan conexión), y a la lista de grupos, que ahora se pide sin token para poder guardarse. El feed de `/inicio`, que es a donde abre la app instalada, también conserva su versión pública por categoría: sin conexión muestra esos avances con el aviso y sin el botón de me gusta, porque tus propios me gusta no se guardan; el redactor de borradores sigue disponible. Si nunca se abrió el feed con conexión, muestra un mensaje con el botón **Reintentar**. "Mis proyectos" y lo privado (mensajes, tareas, solicitudes) siguen necesitando conexión.

Los avances creados sin conexión se guardan en IndexedDB, asociados a la cuenta actual y al proyecto. Para poder elegir proyecto aunque Praxis se abra ya sin conexión, cada vez que se carga la lista de proyectos donde la persona puede publicar se guarda en el dispositivo una copia con solo el `id` y el nombre de cada uno. Esa copia se borra al cerrar sesión; los borradores se conservan para el siguiente inicio de sesión de esa cuenta. Por ahora solo se conserva el texto, no adjuntos ni enlaces. Al recuperar la conexión, cada borrador requiere que la persona elija **Publicar borrador** y confirme; nunca se envía automáticamente. Cada borrador envía su identificador como clave de idempotencia (`clientRequestId`): si la conexión se corta después de que el servidor guardó el avance, el borrador se conserva y volver a publicarlo devuelve el mismo avance en lugar de crear uno duplicado. El formulario normal hace lo mismo: reintentar el mismo contenido reutiliza la clave, y cualquier cambio en el texto, el proyecto o los adjuntos genera una nueva.

Sin conexión, una franja al pie de la pantalla avisa que se puede ver contenido guardado pero que los cambios necesitan internet. Al volver la conexión, si la cuenta tiene borradores pendientes, un aviso ofrece **Revisar** y lleva a la pantalla de inicio.

## Avisos push

Praxis puede enviar avisos del sistema para mensajes nuevos, solicitudes de mensaje, solicitudes e invitaciones de equipo y actividades asignadas. Reutiliza los mismos eventos que llenan la bandeja de notificaciones (`notifyUser` en `backend/src/services/notification.service.ts`), así que no hay reglas duplicadas. Los mensajes nuevos en una conversación ya aceptada solo generan el aviso del sistema, sin fila en la bandeja: el contador de mensajes ya los muestra.

### Configurar las claves VAPID

Generá un par de claves una sola vez:

```
cd backend
npx web-push generate-vapid-keys
```

Agregalas a `backend/.env` (en Render, en las variables de entorno del servicio `praxis-backend`):

```
VAPID_PUBLIC_KEY=<clave pública>
VAPID_PRIVATE_KEY=<clave privada>
VAPID_SUBJECT=mailto:<correo de contacto>
```

Si falta alguna, el backend no envía avisos push y todo lo demás sigue funcionando con la bandeja de la app. No cambies las claves una vez en producción: cambiarlas invalida todas las suscripciones guardadas y cada persona tendría que volver a activar los avisos. Usá claves distintas para desarrollo y producción.

### Cómo se activan

- El permiso del navegador solo se pide cuando la persona activa **Avisos en este dispositivo**, al pie del panel de la campana. Nunca al abrir la app.
- Si el navegador no admite push, si la persona rechazó el permiso o si usa iPhone/iPad sin haber agregado Praxis a la pantalla de inicio, el panel lo explica y las notificaciones siguen apareciendo en la bandeja.
- Al tocar un aviso se abre la conversación, solicitud o actividad correspondiente y la notificación queda marcada como leída.
- Cerrar sesión desactiva los avisos en ese dispositivo.

Las suscripciones se guardan en la tabla `push_subscriptions`. Solo se aceptan endpoints de los servicios push de Chrome, Firefox, Edge y Safari, con un máximo de 10 dispositivos por cuenta: al activar uno nuevo se descarta el más antiguo. Las que el servicio push informa como vencidas se borran solas.

### Probarlo localmente

El Service Worker es propio (`frontend/src/sw.ts`, estrategia `injectManifest` de vite-plugin-pwa). Además de los avisos, mantiene la precarga del shell y el fallback a `index.html`. Funciona tanto con `npm run dev` como con `npm run build && npm run preview`, en `localhost` o sobre HTTPS. Para verlo de punta a punta, activá los avisos en un navegador y, con otra cuenta en otro navegador, enviá un mensaje o asigná una actividad.

Para correr los tests del backend hace falta la base `praxis_test` y un `backend/.env.test` (ignorado por git) con `DATABASE_URL` apuntando a ella y un `JWT_SECRET`:

```
docker compose exec postgres psql -U praxis -d postgres -c "CREATE DATABASE praxis_test OWNER praxis;"
cd backend
printf 'DATABASE_URL="postgresql://praxis:praxis@localhost:5433/praxis_test"\nJWT_SECRET=test-secret-local\n' > .env.test
DATABASE_URL="postgresql://praxis:praxis@localhost:5433/praxis_test" npx prisma migrate deploy
npm test
```

En Node 25 o superior, los tests del frontend requieren `NODE_OPTIONS=--no-experimental-webstorage`: el `localStorage` propio de Node tapa al de jsdom.

## Rendimiento y auditoría (Lighthouse CI)

La auditoría usa [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci) (`@lhci/cli`) en **modo móvil** (perfil por defecto de Lighthouse: Moto G Power, red 4G lenta y CPU 4× más lenta, simulados) sobre el build de producción servido con `vite preview`. Audita `/`, `/explorar` y `/retos`, con 3 corridas por ruta, y toma la mediana.

### Línea base

Medida con Lighthouse 13 sobre los datos del seed (`npx prisma db seed`), que son los mismos que usa el CI. Antes es el código previo a las mejoras de rendimiento; después, el actual.

| Ruta | Performance | Accesibilidad | Buenas prácticas | SEO | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|
| `/` antes | 90 | 100 | 100 | 83 | 2.9 s | 2.9 s | 75 ms | 0 |
| `/` después | 100 | 100 | 100 | 100 | 0.8 s | 0.8 s | 46 ms | 0.001 |
| `/explorar` antes | 69 | 96 | 100 | 83 | 3.0 s | 6.2 s | 233 ms | 0 |
| `/explorar` después | 83 | 100 | 100 | 100 | 0.8 s | 4.1 s | 224 ms | 0 |
| `/retos` antes | 88 | 96 | 100 | 83 | 2.9 s | 2.9 s | 132 ms | 0 |
| `/retos` después | 99 | 100 | 100 | 100 | 0.8 s | 0.8 s | 79 ms | 0.069 |

Mejoras aplicadas a partir del primer reporte:

- **Bundle dividido por página** con `React.lazy`: el JS inicial pasó de 1.09 MB a 357 KB. Todas las partes siguen en la precarga del Service Worker, así que la app instalada sigue funcionando sin conexión.
- **Recursos que bloqueaban el primer render:** las fuentes de Google se cargan sin bloquear, el Service Worker se registra después del evento `load` y el script de Google Sign-In solo se carga en la pantalla que muestra el botón.
- **SEO:** `meta description` y `robots.txt` (antes la ruta respondía con el `index.html`).
- **Accesibilidad:** un landmark `<main>` en cada página y títulos de tarjeta como `h2`, para que el orden de encabezados sea correcto.
- **Imágenes:** los logos se redimensionaron a su tamaño de uso (de 133 y 85 KB a 30 KB cada uno) y tienen `width`/`height`.
- **Estabilidad visual:** tarjetas esqueleto mientras cargan proyectos y retos, para que el pie de página no salte.

En `/explorar`, el LCP es el título de una tarjeta de proyecto, que depende de la respuesta de `/api/projects`. Las mejoras siguientes serían iniciar esa consulta antes y evitar la petición `/team` que hace cada tarjeta. En `/retos`, el CLS de 0.069 aparece porque el seed tiene un solo reto: el esqueleto reserva más espacio del que se usa al final.

El manifest (nombre, `start_url`, `display: standalone`, íconos de 192 y 512 px, un ícono `maskable` para los launchers de Android y capturas para el diálogo de instalación de Chrome) y el registro del Service Worker se verifican en Chrome DevTools, en *Application › Manifest* y *Application › Service Workers*. Lighthouse 12 o superior ya no tiene una categoría PWA.

La app instalada abre en `/`, que es el inicio de sesión. Si ya hay una sesión guardada, esa pantalla redirige a `/inicio` en lugar de mostrar el formulario (`frontend/src/pages/Login.tsx`).

### Umbrales

Definidos en `frontend/lighthouserc.json`. Quedan entre la línea base y el resultado actual, con margen para la variación entre corridas, así que una vuelta al estado anterior hace fallar el CI.

| Métrica | `/` y `/retos` | `/explorar` | Nivel |
|---|---|---|---|
| Performance | ≥ 85 | ≥ 72 | error |
| LCP | ≤ 2.5 s | ≤ 5.0 s | error |
| Accesibilidad, Buenas prácticas, SEO | ≥ 95 | ≥ 95 | error |
| CLS | ≤ 0.1 | ≤ 0.1 | error |
| FCP | ≤ 2.0 s | ≤ 2.0 s | aviso |
| TBT | ≤ 400 ms | ≤ 400 ms | aviso |

### Correr la auditoría localmente

Con el backend levantado (`npm run dev` en `backend/`, en el puerto 4000) para que las páginas tengan datos:

```
cd frontend
npm run lighthouse
```

El script compila el frontend, lo sirve con `vite preview`, corre Lighthouse en las tres rutas y verifica los umbrales. Los reportes HTML quedan en `frontend/.lighthouseci/reports/` (ignorado por git). Los números dependen de la máquina y de los datos de la base: para compararlos con la tabla, usá una base cargada solo con el seed.

En GitHub Actions, el job `lighthouse` del workflow `CI` levanta Postgres, aplica migraciones y seed, arranca la API compilada, ejecuta `npm run lighthouse` y sube los reportes como artefacto `lighthouse-reports`. Corre en cada push a cualquier rama y en los pull requests hacia `main`.
