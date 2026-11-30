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
