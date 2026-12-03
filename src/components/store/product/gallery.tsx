"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { CloseIcon, ChevronIcon } from "../icons";
import { useStore } from "../providers";

export interface GalleryImage { src: string; large: string; alt: string; blur?: string | null }

export function Gallery({ images, name }: { images: GalleryImage[]; name: string }) {
  const { dict } = useStore();
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const onScroll = () => {
    const el = scroller.current;
    if (el) setActive(Math.round(el.scrollLeft / el.clientWidth));
  };

  if (images.length === 0) {
    return <div className="silk flex aspect-[3/4] items-end p-8"><span className="display text-4xl italic text-charcoal/60">{name}</span></div>;
  }

  return (
    <div className="lg:grid lg:grid-cols-[84px_1fr] lg:gap-5">
      {/* Thumbnails (desktop) */}
      <div className="hidden flex-col gap-3 lg:flex">
        {images.map((img, i) => (
          <button key={i} onClick={() => { setActive(i); document.getElementById(`pimg-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
            className={clsx("relative aspect-[3/4] overflow-hidden bg-champagne transition-opacity", active === i ? "opacity-100 ring-1 ring-ink" : "opacity-60 hover:opacity-100")}
            aria-label={`${name} ${i + 1}`}>
            <Image src={img.src} alt="" fill sizes="84px" className="object-cover" />
          </button>
        ))}
      </div>
      {/* Mobile: swipe carousel. Desktop: stacked editorial images. */}
      <div>
        <div ref={scroller} onScroll={onScroll} className="-mx-5 flex snap-x snap-mandatory overflow-x-auto no-scrollbar sm:mx-0 lg:block lg:space-y-5 lg:overflow-visible">
          {images.map((img, i) => (
            <button key={i} id={`pimg-${i}`} onClick={() => setZoom(i)} aria-label={`${dict.product.zoom}: ${img.alt}`}
              className="relative aspect-[3/4] w-full shrink-0 snap-center cursor-zoom-in overflow-hidden bg-champagne">
              <Image src={img.src} alt={img.alt} fill priority={i === 0} sizes="(min-width:1024px) 55vw, 100vw"
                placeholder={img.blur ? "blur" : "empty"} blurDataURL={img.blur ?? undefined} className="object-cover" />
            </button>
          ))}
        </div>
        {images.length > 1 && (
          <div className="mt-4 flex justify-center gap-2 lg:hidden">
            {images.map((_, i) => <span key={i} className={clsx("h-[2px] w-6 transition-colors", i === active ? "bg-ink" : "bg-line")} />)}
          </div>
        )}
      </div>
      {zoom != null && <Lightbox images={images} start={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

function Lightbox({ images, start, onClose }: { images: GalleryImage[]; start: number; onClose: () => void }) {
  const { dict } = useStore();
  const [i, setI] = useState(start);
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => {
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((x) => (x + 1) % images.length);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + images.length) % images.length);
    };
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", key); };
  }, [images.length, onClose]);
  const img = images[i];
  return (
    <div className="fixed inset-0 z-[70] bg-ivory animate-[fade-in_.3s_ease]" role="dialog" aria-label={dict.product.zoom}>
      <button onClick={onClose} className="absolute right-5 top-5 z-10" aria-label={dict.common.close}><CloseIcon width={26} height={26} /></button>
      <div className="relative h-full w-full overflow-hidden"
        onMouseMove={(e) => { if (origin) { const r = e.currentTarget.getBoundingClientRect(); setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`); } }}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setOrigin(origin ? null : `${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`); }}>
        <Image src={img.large} alt={img.alt} fill sizes="100vw" className={clsx("object-contain transition-transform duration-300", origin ? "scale-[2.2] cursor-zoom-out" : "cursor-zoom-in")}
          style={{ transformOrigin: origin ?? "center" }} />
      </div>
      {images.length > 1 && (
        <>
          <button onClick={() => setI((i - 1 + images.length) % images.length)} className="absolute left-4 top-1/2 -translate-y-1/2 p-2" aria-label="Previous"><ChevronIcon dir="left" width={28} height={28} /></button>
          <button onClick={() => setI((i + 1) % images.length)} className="absolute right-4 top-1/2 -translate-y-1/2 p-2" aria-label="Next"><ChevronIcon width={28} height={28} /></button>
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-xs tracking-[0.2em] text-stone">{i + 1} / {images.length}</div>
        </>
      )}
    </div>
  );
}
