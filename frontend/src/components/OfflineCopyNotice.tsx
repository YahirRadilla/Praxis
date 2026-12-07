import { WifiSlash } from "@phosphor-icons/react";

/**
 * Shown when a signed-in person is looking at the saved public copy of a
 * page because the connection failed. That copy is what any visitor sees, so
 * it has no personal data (saved, followed, permissions) and no actions.
 */
function OfflineCopyNotice({ className = "" }: { className?: string }) {
  return (
    <div
      role="status"
      className={`flex items-start gap-2 rounded-xl border border-rule bg-paper-raised px-4 py-3 text-[13px] text-ink-soft ${className}`}
    >
      <WifiSlash size={16} weight="bold" aria-hidden="true" className="mt-0.5 shrink-0" />
      <p className="m-0">
        Sin conexión: estás viendo la última copia pública guardada. Tus datos personales y las acciones
        (guardar, seguir, publicar) vuelven cuando recuperes internet.
      </p>
    </div>
  );
}

export default OfflineCopyNotice;
