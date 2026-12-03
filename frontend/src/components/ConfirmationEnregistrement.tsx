import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as EvenementClavier, PointerEvent as EvenementPointeur } from "react";
import { createPortal } from "react-dom";
import "./ConfirmationEnregistrement.css";

interface Props {
  /** Ex. « Photo enregistrée ». */
  titre: string;
  /** Ex. « La photo de Jean Rakoto a bien été mise à jour. ». */
  texte: string;
  /** Appelée par « Continuer », la touche Échap ou un clic à côté (après l'animation de sortie). */
  onFermer: () => void;
}

const DUREE_SORTIE = 240; // ms : doit rester égale à la durée de ok-*-sortie dans le CSS

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Éclats qui jaillissent autour du médaillon (positions fixes : le rendu ne change pas d'un affichage à l'autre). */
const COULEURS = ["#007a3d", "#00a152", "#7fd1a3", "#00612f"];
const ECLATS = Array.from({ length: 16 }, (_, i) => ({
  angle: i * (360 / 16) + (i % 2 ? 6 : -4),
  distance: 62 + ((i * 37) % 5) * 9,
  taille: 5 + (i % 3) * 2,
  couleur: COULEURS[i % COULEURS.length],
  retard: (i % 4) * 0.04,
  barre: i % 4 === 2,
}));

export default function ConfirmationEnregistrement({ titre, texte, onFermer }: Props) {
  const fenetre = useRef<HTMLDivElement>(null);
  const boutonOk = useRef<HTMLButtonElement>(null);
  const minuteur = useRef<number | undefined>(undefined);
  const [sortie, setSortie] = useState(false);

  // Garde toujours la dernière fonction reçue sans relancer les effets
  const derniereFermeture = useRef(onFermer);
  useEffect(() => {
    derniereFermeture.current = onFermer;
  });

  const heure = useMemo(() => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }), []);

  /** Joue l'animation de sortie, puis ferme. */
  const fermer = useCallback(() => {
    if (minuteur.current !== undefined) return;
    if (reduit()) {
      derniereFermeture.current();
      return;
    }
    setSortie(true);
    minuteur.current = window.setTimeout(() => derniereFermeture.current(), DUREE_SORTIE);
  }, []);

  useEffect(() => {
    const ancienFocus = document.activeElement as HTMLElement | null;
    boutonOk.current?.focus({ preventScroll: true });

    const ancienDefilement = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function toucheEchap(e: KeyboardEvent) {
      if (e.key === "Escape") fermer();
    }
    document.addEventListener("keydown", toucheEchap);

    return () => {
      document.removeEventListener("keydown", toucheEchap);
      document.body.style.overflow = ancienDefilement;
      window.clearTimeout(minuteur.current);
      ancienFocus?.focus?.();
    };
  }, [fermer]);

  // Un seul bouton : Tab reste dessus
  function pieger(e: EvenementClavier<HTMLDivElement>) {
    if (e.key === "Tab") {
      e.preventDefault();
      boutonOk.current?.focus();
    }
  }

  // Un reflet de lumière suit le curseur sur la vitre
  function suivreLumiere(e: EvenementPointeur<HTMLDivElement>) {
    const el = fenetre.current;
    if (!el || reduit()) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
  }

  return createPortal(
    <div
      className={`ok-fond${sortie ? " sortie" : ""}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) fermer();
      }}
    >
      <div
        className="ok-fenetre"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ok-titre"
        aria-describedby="ok-texte"
        ref={fenetre}
        onKeyDown={pieger}
        onPointerMove={suivreLumiere}
      >
        {/* Vitre : reflet qui suit le curseur, balayage de lumière à l'ouverture */}
        <div className="ok-vitre" aria-hidden="true">
          <span className="ok-brillance" />
        </div>

        <div className="ok-scene" aria-hidden="true">
          <span className="ok-onde" />
          <span className="ok-onde deux" />

          {ECLATS.map((e, i) => (
            <span
              key={i}
              className={`ok-eclat${e.barre ? " barre" : ""}`}
              style={
                {
                  "--a": `${e.angle}deg`,
                  "--d": `${e.distance}px`,
                  "--t": `${e.taille}px`,
                  "--c": e.couleur,
                  "--r": `${e.retard}s`,
                } as CSSProperties
              }
            />
          ))}

          <svg className="ok-medaillon" viewBox="0 0 120 120">
            <defs>
              <linearGradient id="ok-degrade" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#00a152" />
                <stop offset="1" stopColor="#007a3d" />
              </linearGradient>
            </defs>
            <circle className="ok-respire" cx="60" cy="60" r="40" />
            <circle className="ok-disque" cx="60" cy="60" r="40" fill="url(#ok-degrade)" />
            <circle className="ok-anneau" cx="60" cy="60" r="51" pathLength={1} />
            <path className="ok-coche" d="M44 61l11 11 21-23" pathLength={1} />
          </svg>
        </div>

        <h2 id="ok-titre">{titre}</h2>
        <p id="ok-texte" className="ok-texte">
          {texte}
        </p>
        <p className="ok-meta">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
          Enregistré à {heure}
        </p>

        <div className="ok-actions">
          <button type="button" className="ok-bouton" ref={boutonOk} onClick={fermer}>
            Continuer
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}