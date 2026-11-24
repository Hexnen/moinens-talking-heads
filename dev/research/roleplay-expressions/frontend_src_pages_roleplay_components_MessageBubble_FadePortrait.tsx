import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

// Portret postaci z cross-fade przy zmianie źródła (malarz podmienia stan po pollingu).
// Poprzedni obraz zostaje NA SPODZIE (base) w pełni widoczny; nowy (top) montuje się z
// opacity-0 i po załadowaniu przechodzi do opacity-100 — po zakończeniu przejścia awansuje
// na base. Pierwsze pojawienie (avatar → portret) też animuje, bo base startuje avatarem.
export function FadePortrait({
  src,
  alt,
  title,
  boxClass,
  onEnter,
  onLeave,
  onActivate,
}: {
  src: string;
  alt: string;
  title?: string;
  boxClass: string;
  onEnter?: () => void;
  onLeave?: () => void;
  /** Tap / Enter / Spacja — otwiera trwały podgląd (dotyk i klawiatura, bez hovera). */
  onActivate?: () => void;
}) {
  const [base, setBase] = useState(src);
  const [top, setTop] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const baseRef = useRef(src);
  baseRef.current = base;

  // Zmiana źródła: nowy obraz wjeżdża jako warstwa górna (fade-in nad poprzednim).
  useEffect(() => {
    if (src === baseRef.current) {
      // src wrócił do base w trakcie trwającego cross-fade — anuluj warstwę górną, żeby
      // jej onTransitionEnd nie awansował nieaktualnego obrazu (bąbel utknąłby na złym portrecie).
      setTop((t) => (t != null ? null : t));
      setShown(false);
      return;
    }
    setTop(src);
    setShown(false);
  }, [src]);

  const promote = () => {
    setBase((b) => (top ? top : b));
    setTop(null);
    setShown(false);
  };

  return (
    <div
      className={`relative overflow-hidden rounded-md ${boxClass} ${
        onActivate ? "cursor-zoom-in focus-visible:outline-none" : ""
      }`}
      title={title}
      {...(onActivate
        ? {
            role: "button",
            tabIndex: 0,
            "aria-label": `Powiększ portret: ${alt}`,
            onClick: onActivate,
            onKeyDown: (e: ReactKeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onActivate();
              }
            },
            onFocus: onEnter,
            onBlur: onLeave,
          }
        : {})}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <img
        key={base}
        src={base}
        alt={alt}
        className="absolute inset-0 h-full w-full max-w-none object-cover object-top"
      />
      {top != null && (
        <img
          key={top}
          src={top}
          alt={alt}
          // Fade uruchamiamy dopiero po załadowaniu (rAF flip), żeby uniknąć mignięcia.
          onLoad={() => requestAnimationFrame(() => setShown(true))}
          onTransitionEnd={promote}
          className={`absolute inset-0 h-full w-full max-w-none object-cover object-top transition-opacity duration-500 ${
            shown ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
