"use client";
import { WhatsAppIcon } from "./icons";
import { useStore } from "./providers";

export function WhatsAppButton() {
  const { settings, dict } = useStore();
  const num = settings.whatsapp.replace(/[^0-9]/g, "");
  if (!num) return null;
  return (
    <a href={`https://wa.me/${num}`} target="_blank" rel="noopener noreferrer" aria-label={dict.contact.whatsapp}
      className="fixed bottom-5 right-5 z-40 grid h-12 w-12 place-items-center rounded-full bg-ink text-ivory shadow-lg transition-transform hover:scale-105">
      <WhatsAppIcon width={22} height={22} />
    </a>
  );
}
