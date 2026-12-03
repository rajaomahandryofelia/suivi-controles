import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import "./PanneauIle.css";

interface Props {
  type: "succes" | "erreur";
  texte: string;
  onFermer: () => void;
}

const DUREE = 4500;
const DUREE_SORTIE = 300;

// Petit bandeau en verre qui disparaît tout seul (pause au survol, sortie animée)
export default function Notification({ type, texte, onFermer }: Props) {
  const [sortie, setSortie] = useState(false);
  const [pause, setPause] = useState(false);

  const restant = useRef(DUREE);
  const debut = useRef(0);

  // Garde la dernière fonction reçue sans relancer le minuteur
  const derniere = useRef(onFermer);
  useEffect(() => {
    derniere.current = onFermer;
  });

  // Nouveau message : le décompte repart de zéro
  useEffect(() => {
    restant.current = DUREE;
    setSortie(false);
    setPause(false);
  }, [texte]);

  // Décompte, interrompu pendant la pause
  useEffect(() => {
    if (sortie || pause) return;
    debut.current = Date.now();
    const minuteur = window.setTimeout(() => setSortie(true), restant.current);
    return () => {
      window.clearTimeout(minuteur);
      restant.current = Math.max(0, restant.current - (Date.now() - debut.current));
    };
  }, [texte, pause, sortie]);

  // Sortie animée, puis fermeture réelle
  useEffect(() => {
    if (!sortie) return;
    const fin = window.setTimeout(() => derniere.current(), DUREE_SORTIE);
    return () => window.clearTimeout(fin);
  }, [sortie]);

  const classes = ["notif", type, sortie ? "sortie" : "", pause ? "pause" : ""]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="notif-zone">
      <div
        key={texte}
        className={classes}
        role={type === "erreur" ? "alert" : "status"}
        style={{ "--notif-duree": `${DUREE}ms` } as CSSProperties}
        onMouseEnter={() => setPause(true)}
        onMouseLeave={() => setPause(false)}
        onFocus={() => setPause(true)}
        onBlur={() => setPause(false)}
      >
        <span className="notif-icone" aria-hidden="true">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {type === "succes" ? (
              <path className="notif-trait" d="M5 12l5 5 9-10" />
            ) : (
              <path d="M12 6v8M12 18h.01" />
            )}
          </svg>
        </span>
        <span className="notif-texte">{texte}</span>
        <button
          type="button"
          onClick={() => setSortie(true)}
          aria-label="Fermer la notification"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}