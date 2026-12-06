import { useEffect, useRef, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import StatusPill from "../components/StatusPill";
import { useSdgs } from "../hooks/useSdgs";
import { useCategories } from "../hooks/useCategories";
import { useProject, useUpdateProject } from "../hooks/useProjects";
import { useAuth } from "../context/AuthContext";
import { getErrorMessage } from "../services/api";
import FieldError from "../components/FieldError";
import SdgPicker from "../components/SdgPicker";
import CategoryPicker from "../components/CategoryPicker";
import { updateProjectFormSchema, type UpdateProjectFormValues } from "../schemas/project.schema";
import { CARD_SHADOW, PRIMARY_BUTTON, PROJECT_ARCHIVED, PROJECT_VISIBILITY } from "../utils/statusStyles";

const SECTIONS = [
  { id: "info", label: "Información del proyecto" },
  { id: "categorias", label: "Categorías" },
  { id: "sdgs", label: "Objetivos de Desarrollo Sostenible" },
  { id: "visibilidad", label: "Visibilidad" },
];

const FIELD_CLASS =
  "border rounded-lg bg-paper px-3.5 py-3 text-[13px] text-ink focus:outline-2 focus:outline-offset-1";

function EditProject() {
  const { id } = useParams();
  const projectId = Number(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: sdgs, isLoading: loadingSdgs } = useSdgs();
  const { data: categories, isLoading: loadingCategories } = useCategories();
  const { data: project, isLoading, isError, refetch } = useProject(projectId);
  const updateProject = useUpdateProject(projectId);
  const [activeSection, setActiveSection] = useState("info");
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<UpdateProjectFormValues>({
    resolver: zodResolver(updateProjectFormSchema),
    defaultValues: { sdgIds: [], categoryIds: [], visibility: "PUBLIC" },
  });

  useEffect(() => {
    if (!project) return;
    if (user && project.ownerId !== user.id) {
      navigate(`/proyectos/${id}`, { replace: true });
    }
  }, [project, user, navigate, id]);

  useEffect(() => {
    if (!project) return;
    reset({
      name: project.name,
      description: project.description,
      problemStatement: project.problemStatement,
      objectives: project.objectives,
      sdgIds: project.sdgs.map((s) => s.sdgId),
      categoryIds: project.categories.map((c) => c.categoryId),
      visibility: project.visibility,
    });
  }, [project, reset]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    SECTIONS.forEach(({ id: sectionId }) => {
      const el = sectionRefs.current[sectionId];
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  function onSubmit(values: UpdateProjectFormValues) {
    updateProject.mutate(
      values,
      {
        onSuccess: () => {
          toast.success("Proyecto actualizado");
          navigate(`/proyectos/${id}`);
        },
        onError: (error) => {
          toast.error(getErrorMessage(error, "No se pudieron guardar los cambios."));
        },
      },
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-dvh flex flex-col bg-surface-ground">
        <Navbar />
        <main className="contents">
          <p className="flex-1 flex items-center justify-center text-ink-soft">Cargando…</p>
        </main>
      </div>
    );
  }

  if (isError || !project) {
    return (
      <div className="min-h-dvh flex flex-col bg-surface-ground">
        <Navbar />
        <main className="contents">
          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6">
            <p className="text-ink-soft">No se pudo cargar este proyecto. Es posible que no exista o que haya ocurrido un error.</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => refetch()}
                className="rounded-full text-[13px] font-bold py-2.5 px-5 cursor-pointer border border-rule text-ink hover:bg-surface-ground"
              >
                Reintentar
              </button>
              <Link
                to="/mis-proyectos"
                className={`rounded-full text-[13px] font-bold py-2.5 px-5 ${PRIMARY_BUTTON}`}
              >
                Volver a mis proyectos
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-surface-ground">
      <Navbar />
      <main className="contents">

        <div className="flex-1 flex gap-8 px-8 py-8 max-w-[1100px] mx-auto w-full items-start">
          <aside className="w-[220px] shrink-0 sticky top-8 flex flex-col gap-4">
            <div className={`bg-paper-raised border border-rule rounded-xl p-4 flex flex-col gap-2 ${CARD_SHADOW}`}>
              <h2 className="font-heading text-[14px] font-bold text-ink m-0">Editar proyecto</h2>
              <div className="flex items-center gap-1.5">
                <StatusPill status={PROJECT_VISIBILITY[project.visibility]} className="self-start" />
                {project.archived && <StatusPill status={PROJECT_ARCHIVED} className="self-start" />}
              </div>
            </div>

            <nav className={`bg-paper-raised border border-rule rounded-xl p-2 flex flex-col ${CARD_SHADOW}`}>
              {SECTIONS.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className={`rounded-lg px-3 py-2.5 text-[12.5px] border-l-[3px] ${
                    activeSection === section.id
                      ? "bg-surface-ground font-semibold text-accent-primary border-accent-primary"
                      : "text-ink-soft border-transparent hover:bg-surface-ground"
                  }`}
                >
                  {section.label}
                </a>
              ))}
            </nav>
          </aside>

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex-1 min-w-0 flex flex-col gap-6">
            <section
              id="info"
              ref={(el) => {
                sectionRefs.current.info = el;
              }}
              className={`flex flex-col gap-4 bg-paper-raised border border-rule rounded-xl p-6 scroll-mt-8 ${CARD_SHADOW}`}
            >
              <h2 className="font-heading text-[16px] font-bold text-ink m-0">Información del proyecto</h2>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12.5px] font-semibold text-ink">Nombre del proyecto</span>
                <input
                  type="text"
                  {...register("name")}
                  className={`${FIELD_CLASS} ${
                    errors.name ? "border-danger focus:outline-danger" : "border-rule focus:outline-accent-primary"
                  }`}
                />
                <FieldError message={errors.name?.message} />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12.5px] font-semibold text-ink">Descripción</span>
                <textarea
                  rows={3}
                  {...register("description")}
                  className={`${FIELD_CLASS} resize-none ${
                    errors.description
                      ? "border-danger focus:outline-danger"
                      : "border-rule focus:outline-accent-primary"
                  }`}
                />
                <FieldError message={errors.description?.message} />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12.5px] font-semibold text-ink">Problemática que atiende</span>
                <textarea
                  rows={2}
                  {...register("problemStatement")}
                  className={`${FIELD_CLASS} resize-none ${
                    errors.problemStatement
                      ? "border-danger focus:outline-danger"
                      : "border-rule focus:outline-accent-primary"
                  }`}
                />
                <FieldError message={errors.problemStatement?.message} />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[12.5px] font-semibold text-ink">Objetivos</span>
                <textarea
                  rows={2}
                  {...register("objectives")}
                  className={`${FIELD_CLASS} resize-none ${
                    errors.objectives
                      ? "border-danger focus:outline-danger"
                      : "border-rule focus:outline-accent-primary"
                  }`}
                />
                <FieldError message={errors.objectives?.message} />
              </label>
            </section>

            <section
              id="categorias"
              ref={(el) => {
                sectionRefs.current.categorias = el;
              }}
              className={`flex flex-col gap-3 bg-paper-raised border border-rule rounded-xl p-6 scroll-mt-8 ${CARD_SHADOW}`}
            >
              <div>
                <h2 className="font-heading text-[16px] font-bold text-ink m-0">Categorías</h2>
                <p className="text-[12.5px] text-ink-faint mt-1 mb-0">
                  Elige de 1 a 3 categorías que describan la disciplina de tu proyecto.
                </p>
              </div>
              {loadingCategories ? (
                <p className="text-[12.5px] text-ink-soft">Cargando catálogo…</p>
              ) : (
                <Controller
                  name="categoryIds"
                  control={control}
                  render={({ field }) => (
                    <CategoryPicker categories={categories ?? []} value={field.value} onChange={field.onChange} />
                  )}
                />
              )}
              <FieldError message={errors.categoryIds?.message as string | undefined} />
            </section>

            <section
              id="sdgs"
              ref={(el) => {
                sectionRefs.current.sdgs = el;
              }}
              className={`flex flex-col gap-3 bg-paper-raised border border-rule rounded-xl p-6 scroll-mt-8 ${CARD_SHADOW}`}
            >
              <div>
                <h2 className="font-heading text-[16px] font-bold text-ink m-0">
                  Objetivos de Desarrollo Sostenible (opcional)
                </h2>
                <p className="text-[12.5px] text-ink-faint mt-1 mb-0">
                  Si tu proyecto atiende algún ODS, selecciónalo aquí.
                </p>
              </div>
              {loadingSdgs ? (
                <p className="text-[12.5px] text-ink-soft">Cargando catálogo…</p>
              ) : (
                <Controller
                  name="sdgIds"
                  control={control}
                  render={({ field }) => (
                    <SdgPicker sdgs={sdgs ?? []} value={field.value} onChange={field.onChange} />
                  )}
                />
              )}
              <FieldError message={errors.sdgIds?.message as string | undefined} />
            </section>

            <section
              id="visibilidad"
              ref={(el) => {
                sectionRefs.current.visibilidad = el;
              }}
              className={`flex flex-col gap-4 bg-paper-raised border border-rule rounded-xl p-6 scroll-mt-8 ${CARD_SHADOW}`}
            >
              <h2 className="font-heading text-[16px] font-bold text-ink m-0">Visibilidad</h2>

              <Controller
                name="visibility"
                control={control}
                render={({ field }) => (
                  <div className="flex flex-col gap-2.5">
                    <label
                      className={`flex items-start gap-3 rounded-lg border p-3.5 cursor-pointer ${
                        field.value === "PUBLIC" ? "border-accent-primary bg-surface-ground" : "border-rule"
                      }`}
                    >
                      <input
                        type="radio"
                        checked={field.value === "PUBLIC"}
                        onChange={() => field.onChange("PUBLIC")}
                        className="mt-1 accent-accent-primary"
                      />
                      <span className="flex flex-col gap-0.5">
                        <span className="text-[13px] font-semibold text-ink">Público</span>
                        <span className="text-[12px] text-ink-faint">
                          Cualquier persona en Praxis puede verlo, incluido en Explorar.
                        </span>
                      </span>
                    </label>
                    <label
                      className={`flex items-start gap-3 rounded-lg border p-3.5 cursor-pointer ${
                        field.value === "PRIVATE" ? "border-accent-primary bg-surface-ground" : "border-rule"
                      }`}
                    >
                      <input
                        type="radio"
                        checked={field.value === "PRIVATE"}
                        onChange={() => field.onChange("PRIVATE")}
                        className="mt-1 accent-accent-primary"
                      />
                      <span className="flex flex-col gap-0.5">
                        <span className="text-[13px] font-semibold text-ink">Privado</span>
                        <span className="text-[12px] text-ink-faint">
                          Solo tu equipo y tu evaluador lo ven. Puedes hacerlo público cuando quieras.
                        </span>
                      </span>
                    </label>
                  </div>
                )}
              />

              <button
                type="submit"
                disabled={updateProject.isPending}
                className={`self-end rounded-full text-[13.5px] font-bold py-3 px-6 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${PRIMARY_BUTTON}`}
              >
                {updateProject.isPending ? "Guardando…" : "Guardar cambios"}
              </button>
            </section>
          </form>
        </div>

      </main>
      <Footer />
    </div>
  );
}

export default EditProject;
