import { useEffect, useRef } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  ouvert: boolean; // false = joue l'animation de sortie
  titre: string;
  sousTitre?: string;
  largeur?: number;
  bloque?: boolean; // pendant un enregistrement, on ne peut pas fermer
  onDemandeFermer: () => void;
  onSortie: () => void; // appelé quand l'animation de sortie est terminée
  children: ReactNode;
}

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function Modale({
  ouvert,
  titre,
  sousTitre,
  largeur = 860,
  bloque = false,
  onDemandeFermer,
  onSortie,
  children,
}: Props) {
  const boite = useRef<HTMLDivElement>(null);
  const sortie = useRef(onSortie);
  sortie.current = onSortie;
  const fermer = useRef(onDemandeFermer);
  fermer.current = onDemandeFermer;

  useEffect(() => {
    const ancien = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    boite.current?.focus();
    return () => {
      document.body.style.overflow = ancien;
    };
  }, []);

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !bloque) fermer.current();
    };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [bloque]);

  useEffect(() => {
    if (ouvert) return;
    const t = setTimeout(() => sortie.current(), 320);
    return () => clearTimeout(t);
  }, [ouvert]);

  function suivre(e: ReactPointerEvent<HTMLDivElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  return createPortal(
    <div
      className={`modale-fond${ouvert ? "" : " sortie"}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !bloque) fermer.current();
      }}
    >
      <div
        className="modale"
        ref={boite}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={titre}
        style={{ "--largeur": `${largeur}px` } as CSSProperties}
        onPointerMove={suivre}
      >
        <div className="sit-liquide" aria-hidden="true">
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={`sit-goutte sit-goutte-${n}`} />
          ))}
        </div>

        <header className="modale-tete">
          <div className="modale-titres">
            <h2>{titre}</h2>
            {sousTitre && <p>{sousTitre}</p>}
          </div>
          <button
            type="button"
            className="modale-x"
            onClick={() => fermer.current()}
            disabled={bloque}
            aria-label="Fermer"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <div className="modale-corps">{children}</div>
      </div>
    </div>,
    document.body
  );
}
