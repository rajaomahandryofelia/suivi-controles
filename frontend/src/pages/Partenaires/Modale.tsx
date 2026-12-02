import { useEffect, useState, useRef } from "react";
import type { ReactNode, CSSProperties, AnimationEvent } from "react";

interface Props {
  ouvert: boolean;
  titre: string;
  sousTitre?: string;
  largeur?: number;
  bloque?: boolean; // Empêche la fermeture si une action est en cours
  onDemandeFermer: () => void;
  onSortie: () => void; // Appelé quand l'animation de fermeture est terminée
  children: ReactNode;
}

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
  const [sortie, setSortie] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Gérer l'état de sortie pour lancer l'animation avant de démonter
  useEffect(() => {
    if (!ouvert) setSortie(true);
    else setSortie(false);
  }, [ouvert]);

  // Fermer avec la touche Échap
  useEffect(() => {
    function surTouche(e: KeyboardEvent) {
      if (e.key === "Escape" && !bloque && ouvert) {
        onDemandeFermer();
      }
    }
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [bloque, ouvert, onDemandeFermer]);

  // Focus sur la modale à l'ouverture
  useEffect(() => {
    if (ouvert && ref.current) {
      ref.current.focus();
    }
  }, [ouvert]);

  if (!ouvert && !sortie) return null;

  const finAnimation = (e: AnimationEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && sortie) {
      onSortie();
    }
  };

  return (
    <div
      className={`modale-fond${sortie ? " sortie" : ""}`}
      onClick={() => !bloque && onDemandeFermer()}
      onAnimationEnd={finAnimation}
    >
      <div
        className="modale"
        style={{ "--largeur": `${largeur}px` } as CSSProperties}
        ref={ref}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modale-tete">
          <div className="modale-titres">
            <h2>{titre}</h2>
            {sousTitre && <p>{sousTitre}</p>}
          </div>
          <button
            type="button"
            className="modale-x"
            onClick={onDemandeFermer}
            disabled={bloque}
            aria-label="Fermer"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="modale-corps">
          {/* Le contenu passe ici (Formulaire ou Détail) */}
          {children}
        </div>
      </div>
    </div>
  );
}