import { useState } from "react";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import ProfileSidebarCard from "../components/feed/ProfileSidebarCard";
import SidebarNav from "../components/feed/SidebarNav";
import SidebarSdgFilter from "../components/feed/SidebarSdgFilter";
import SidebarCategoryFilter from "../components/feed/SidebarCategoryFilter";
import CreateProjectCallout from "../components/feed/CreateProjectCallout";
import FeedComposer from "../components/feed/FeedComposer";
import FeedPostCard from "../components/feed/FeedPostCard";
import OfflineCopyNotice from "../components/OfflineCopyNotice";
import { useFeed } from "../hooks/useFeed";

function Inicio() {
  const [categoryId, setCategoryId] = useState<number | undefined>(undefined);
  const { data: feed, isLoading, isError, refetch } = useFeed(categoryId);
  const [sdgId, setSdgId] = useState<number | undefined>(undefined);

  const offlineCopy = feed?.offlineCopy ?? false;
  const visiblePosts = feed?.updates.filter(
    (post) => sdgId === undefined || post.project.sdgs.some(({ sdg }) => sdg.id === sdgId),
  );

  return (
    <div className="min-h-dvh flex flex-col bg-surface-ground">
      <Navbar />
      <main className="contents">

        <div className="flex-1 flex flex-col md:flex-row gap-6 px-4 md:px-8 py-7 items-stretch md:items-start max-w-[1200px] mx-auto w-full">
          <aside className="w-full md:w-[260px] md:shrink-0 flex flex-col gap-4">
            <div className="hidden md:block">
              <ProfileSidebarCard />
            </div>
            <SidebarNav />
            <SidebarCategoryFilter value={categoryId} onChange={setCategoryId} />
            <SidebarSdgFilter value={sdgId} onChange={setSdgId} />
            <CreateProjectCallout />
          </aside>

          <section className="flex-1 min-w-0 flex flex-col gap-4">
            <FeedComposer />
            {/*hola*/}
            {offlineCopy && <OfflineCopyNotice />}
            {isLoading && <p className="text-[13px] text-ink-soft text-center">Cargando feed…</p>}
            {isError && (
              <div className="flex flex-col items-center gap-3 text-center">
                <p className="text-[13px] text-ink-soft m-0">
                  No se pudo cargar el feed. Revisa tu conexión e inténtalo de nuevo.
                </p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="rounded-full text-[12.5px] font-bold py-2 px-4 cursor-pointer border border-rule text-ink hover:bg-surface-ground"
                >
                  Reintentar
                </button>
              </div>
            )}
            {!isLoading && visiblePosts?.length === 0 && (
              <p className="text-[13px] text-ink-soft text-center">
                Todavía no hay avances publicados en el feed.
              </p>
            )}

            {visiblePosts?.map((post) => (
              <FeedPostCard key={post.id} update={post} readOnly={offlineCopy} />
            ))}
          </section>
        </div>

      </main>
      <Footer />
    </div>
  );
}

export default Inicio;
