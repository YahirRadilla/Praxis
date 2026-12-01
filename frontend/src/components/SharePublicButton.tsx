import { LinkSimple, ShareNetwork } from "@phosphor-icons/react";
import { toast } from "sonner";

type SharePublicButtonProps = {
  title: string;
  className?: string;
  variant?: "default" | "banner";
};

function publicUrl(): string {
  // Keep the share target canonical: query parameters can expose private tabs
  // or viewer-specific state, while the pathname itself grants no access.
  return `${window.location.origin}${window.location.pathname}`;
}

async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  if (!copied) throw new Error("Clipboard unavailable");
}

export default function SharePublicButton({ title, className = "", variant = "default" }: SharePublicButtonProps) {
  const buttonClassName =
    variant === "banner"
      ? "flex items-center gap-1.5 rounded-full bg-black/35 text-white text-[12.5px] font-semibold py-2 px-3.5 cursor-pointer hover:bg-black/50"
      : "flex items-center gap-1.5 rounded-full bg-paper-raised border border-rule text-ink text-[13px] font-semibold py-2.5 px-4 cursor-pointer hover:bg-surface-ground";

  async function handleShare() {
    const url = publicUrl();
    if (!navigator.share) {
      await handleCopy();
      return;
    }

    try {
      await navigator.share({ title, text: `Mira ${title} en Praxis`, url });
    } catch (error) {
      // AbortError means the user closed the native share menu; it is not an
      // error worth surfacing.
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("No se pudo abrir el menú para compartir.");
    }
  }

  async function handleCopy() {
    try {
      await copyText(publicUrl());
      toast.success("Enlace copiado");
    } catch {
      toast.error("No se pudo copiar el enlace.");
    }
  }

  return (
    <div className={`flex items-center gap-1.5 ${className}`}>
      <button type="button" onClick={handleShare} className={buttonClassName} aria-label={`Compartir ${title}`}>
        <ShareNetwork size={15} weight="bold" />
        Compartir
      </button>
      <button
        type="button"
        onClick={handleCopy}
        className={
          variant === "banner"
            ? "flex items-center gap-1 rounded-full bg-black/25 text-white text-[11.5px] font-semibold py-2 px-3 cursor-pointer hover:bg-black/40"
            : "flex items-center gap-1 rounded-full border border-rule text-ink-soft text-[12px] font-semibold py-2.5 px-3 cursor-pointer hover:bg-surface-ground"
        }
        aria-label={`Copiar enlace de ${title}`}
      >
        <LinkSimple size={14} weight="bold" />
        Copiar enlace
      </button>
    </div>
  );
}
