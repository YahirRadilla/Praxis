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

## Uso sin conexión

Praxis conserva en Cache Storage algunas lecturas públicas (catálogos, retos, proyectos, grupos de clase y el feed anónimo) con estrategia Network First y vigencia máxima de siete días. Como la API se despliega en un origen distinto al frontend, esta caché se gestiona desde el cliente y no mediante intercepción del Service Worker. Si falla la red, muestra la respuesta pública visitada anteriormente. Las solicitudes con encabezado `Authorization` nunca se guardan en esa caché; el resto de datos privados requiere conexión.

Los avances creados sin conexión se guardan en IndexedDB, asociados a la cuenta actual y al proyecto. Para iniciar un borrador offline, el formulario y el proyecto deben haberse cargado antes de perder la conexión. Por ahora solo se conserva el texto, no adjuntos ni enlaces. Al recuperar la conexión, cada borrador requiere que la persona elija **Publicar borrador** y confirme; nunca se envía automáticamente.
