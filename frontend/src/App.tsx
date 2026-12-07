import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Login from "./pages/Login";
// import Impacto from "./pages/Impacto"; // desactivado por ahora
import RequireAuth from "./components/RequireAuth";
import RequireAccountType from "./components/RequireAccountType";
import { CHALLENGE_CREATOR_TYPES } from "./utils/challengeCreators";
import PushNavigationListener from "./components/PushNavigationListener";
import AppErrorBoundary from "./components/AppErrorBoundary";
import UpdatePrompt from "./components/UpdatePrompt";
import ConnectionStatus from "./components/ConnectionStatus";

// Login is the entry route ("/"), so it ships in the main bundle; every other
// page is its own chunk, loaded on first visit (all chunks are still
// precached by the Service Worker, so they work offline after install).
const Register = lazy(() => import("./pages/Register"));
const Inicio = lazy(() => import("./pages/Inicio"));
const EditProfile = lazy(() => import("./pages/EditProfile"));
const CreateProject = lazy(() => import("./pages/CreateProject"));
const EditProject = lazy(() => import("./pages/EditProject"));
const Explore = lazy(() => import("./pages/Explore"));
const ProjectDetail = lazy(() => import("./pages/ProjectDetail"));
const MisProyectos = lazy(() => import("./pages/MisProyectos"));
const SolicitudesRecibidas = lazy(() => import("./pages/SolicitudesRecibidas"));
const Equipos = lazy(() => import("./pages/Equipos"));
const Guardados = lazy(() => import("./pages/Guardados"));
const Retos = lazy(() => import("./pages/Retos"));
const MisTareas = lazy(() => import("./pages/MisTareas"));
const RetoDetalle = lazy(() => import("./pages/RetoDetalle"));
const CrearReto = lazy(() => import("./pages/CrearReto"));
const MisGruposClase = lazy(() => import("./pages/MisGruposClase"));
const CrearGrupoClase = lazy(() => import("./pages/CrearGrupoClase"));
const GrupoClaseDetalle = lazy(() => import("./pages/GrupoClaseDetalle"));
const UserProfile = lazy(() => import("./pages/UserProfile"));
const Mensajes = lazy(() => import("./pages/Mensajes"));
const Conversacion = lazy(() => import("./pages/Conversacion"));
const NotFound = lazy(() => import("./pages/NotFound"));

/** Same background as every page, so the swap to the loaded page doesn't flash. */
function PageFallback() {
  return <div className="min-h-dvh bg-surface-ground" aria-busy="true" />;
}

function App() {
  return (
    <BrowserRouter>
      <PushNavigationListener />
      <UpdatePrompt />
      <ConnectionStatus />
      <AppErrorBoundary>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route
              path="/inicio"
              element={
                <RequireAuth>
                  <Inicio />
                </RequireAuth>
              }
            />
            <Route
              path="/mis-proyectos"
              element={
                <RequireAuth>
                  <MisProyectos />
                </RequireAuth>
              }
            />
            <Route
              path="/solicitudes-recibidas"
              element={
                <RequireAuth>
                  <SolicitudesRecibidas />
                </RequireAuth>
              }
            />
            <Route
              path="/equipos"
              element={
                <RequireAuth>
                  <Equipos />
                </RequireAuth>
              }
            />
            <Route
              path="/guardados"
              element={
                <RequireAuth>
                  <Guardados />
                </RequireAuth>
              }
            />
            <Route
              path="/perfil"
              element={
                <RequireAuth>
                  <EditProfile />
                </RequireAuth>
              }
            />
            <Route
              path="/proyectos/nuevo"
              element={
                <RequireAuth>
                  <CreateProject />
                </RequireAuth>
              }
            />
            <Route path="/explorar" element={<Explore />} />
            {/* <Route path="/impacto" element={<Impacto />} /> desactivado por ahora */}
            <Route path="/retos" element={<Retos />} />
            <Route
              path="/mis-tareas"
              element={
                <RequireAuth>
                  <MisTareas />
                </RequireAuth>
              }
            />
            <Route path="/retos/:id" element={<RetoDetalle />} />
            <Route
              path="/retos/nuevo"
              element={
                <RequireAuth>
                  <RequireAccountType
                    allowed={CHALLENGE_CREATOR_TYPES}
                    redirectTo="/retos"
                    message="Solo las organizaciones y los docentes pueden publicar retos."
                  >
                    <CrearReto />
                  </RequireAccountType>
                </RequireAuth>
              }
            />
            <Route path="/grupos-clase" element={<MisGruposClase />} />
            <Route
              path="/grupos-clase/nuevo"
              element={
                <RequireAuth>
                  <RequireAccountType
                    allowed={["TEACHER"]}
                    redirectTo="/grupos-clase"
                    message="Solo los docentes pueden crear grupos de clase."
                  >
                    <CrearGrupoClase />
                  </RequireAccountType>
                </RequireAuth>
              }
            />
            <Route path="/grupos-clase/:id" element={<GrupoClaseDetalle />} />
            <Route path="/usuarios/:id" element={<UserProfile />} />
            <Route
              path="/mensajes"
              element={
                <RequireAuth>
                  <Mensajes />
                </RequireAuth>
              }
            />
            <Route
              path="/mensajes/:userId"
              element={
                <RequireAuth>
                  <Conversacion />
                </RequireAuth>
              }
            />
            <Route path="/proyectos/:id" element={<ProjectDetail />} />
            <Route path="/proyectos/:id/actividades/:activityId" element={<ProjectDetail />} />
            <Route
              path="/proyectos/:id/editar"
              element={
                <RequireAuth>
                  <EditProject />
                </RequireAuth>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </AppErrorBoundary>
    </BrowserRouter>
  );
}

export default App;
