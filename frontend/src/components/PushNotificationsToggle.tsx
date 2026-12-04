import { usePushNotifications } from "../hooks/usePushNotifications";

const HINTS = {
  unsupported: "Tu navegador no admite avisos del sistema. Seguirás viendo tus notificaciones aquí.",
  "needs-install":
    "En iPhone y iPad, agrega Praxis a tu pantalla de inicio para recibir avisos. Mientras tanto, seguirás viéndolos aquí.",
  denied:
    "Bloqueaste los avisos de Praxis. Puedes permitirlos desde la configuración del sitio en tu navegador; mientras tanto, seguirás viéndolos aquí.",
  enabled: "Recibirás avisos de mensajes, solicitudes de equipo y actividades asignadas.",
  disabled: "Recibe avisos de mensajes, solicitudes de equipo y actividades asignadas aunque no tengas Praxis abierto.",
} as const;

/**
 * "Avisos en este dispositivo" switch shown at the bottom of the
 * notifications panel. The browser permission prompt only appears after the
 * user flips it on — never on app load.
 */
function PushNotificationsToggle() {
  const { state, isBusy, error, enable, disable } = usePushNotifications();

  if (state === null) return null;

  const canToggle = state === "enabled" || state === "disabled";
  const checked = state === "enabled";

  return (
    <div className="px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span id="push-toggle-label" className="text-[12px] font-semibold text-ink">
          Avisos en este dispositivo
        </span>
        {canToggle && (
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-labelledby="push-toggle-label"
            disabled={isBusy}
            onClick={() => (checked ? disable() : enable())}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
              checked ? "bg-accent-primary" : "bg-rule"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                checked ? "translate-x-[18px]" : "translate-x-[2px]"
              }`}
            />
          </button>
        )}
      </div>
      <p className="mt-1 mb-0 text-[11px] leading-snug text-ink-faint">{HINTS[state]}</p>
      {error && (
        <p role="alert" className="mt-1 mb-0 text-[11px] leading-snug text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export default PushNotificationsToggle;
