import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./Progression.css";

const reduireMouvement = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Progression simulée : monte vite puis ralentit vers 92 %.
 * Quand l'action se termine (actif = false), elle saute à 100 % puis disparaît après `delaiFin` ms.
 */
export function useProgression(actif: boolean, delaiFin = 600) {
  const [valeur, setValeur] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (actif) {
      setVisible(true);
      setValeur(6);
      const minuterie = setInterval(() => setValeur((v) => v + (92 - v) * 0.09), 95);
      return () => clearInterval(minuterie);
    }
    if (visible) {
      setValeur(100);
      const fin = setTimeout(() => {
        setVisible(false);
        setValeur(0);
      }, delaiFin);
      return () => clearTimeout(fin);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actif]);

  return { valeur, visible };
}

interface PropsBarre {
  actif: boolean;
  libelle?: string;
  className?: string;
}

/** Barre de progression horizontale moderne */
export function BarreProgression({ actif, libelle, className = "" }: PropsBarre) {
  const { valeur, visible } = useProgression(actif);
  if (!visible) return null;
  const pourcent = Math.round(valeur);
  return (
    <div
      className={`prg ${className}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pourcent}
      aria-label={libelle ?? "Opération en cours"}
    >
      {libelle && (
        <div className="prg-tete">
          <span>{libelle}</span>
          <span>{pourcent}%</span>
        </div>
      )}
      <div className="prg-piste">
        <div className="prg-barre" style={{ width: `${valeur}%` }} />
      </div>
    </div>
  );
}

interface PropsAttente {
  actif: boolean;
  libelle?: string;
  succes?: boolean;
}

/** Écran d'attente : jauge circulaire moderne centrée sur arrière-plan flouté */
export function AttenteCentre({ actif, libelle, succes = true }: PropsAttente) {
  const { valeur, visible } = useProgression(actif, 1050);
  if (!visible || typeof document === "undefined") return null;

  const pourcent = Math.round(valeur);
  const fini = valeur >= 100;

  return createPortal(
    <div
      className={`attente attente-sans-carte${fini ? " fini" : ""}${fini && !succes ? " echec" : ""}`}
      role="alertdialog"
      aria-live="polite"
      aria-label={libelle}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "12px",
        background: "rgba(255, 255, 255, 0.36)",
        backdropFilter: "blur(9px)",
        WebkitBackdropFilter: "blur(9px)",
        transition: "opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1)",
      }}
    >
      <div className="attente-anneau">
        <span className="attente-halo" aria-hidden="true" />
        <svg viewBox="0 0 140 140" aria-hidden="true">
          <defs>
            <linearGradient id="attGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0d9488" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
            <linearGradient id="attGradEchec" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#e11d48" />
            </linearGradient>
          </defs>
          <circle className="attente-piste" cx="70" cy="70" r="56" />
          <circle
            className="attente-arc"
            cx="70"
            cy="70"
            r="56"
            pathLength={100}
            transform="rotate(-90 70 70)"
            style={{
              strokeDasharray: 100,
              strokeDashoffset: 100 - valeur,
              transition: "stroke-dashoffset 0.14s cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          />
          <g
            className="attente-pointe"
            style={{
              transform: `rotate(${valeur * 3.6}deg)`,
              transformOrigin: "70px 70px",
              transition: "transform 0.14s cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <circle cx="70" cy="14" r="4.5" />
          </g>
        </svg>
        <div className="attente-centre">
          {fini ? (
            <svg
              width="40"
              height="40"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {succes ? (
                <path className="attente-trait" d="M5 12.5l4.5 4.5L19 7.5" />
              ) : (
                <path className="attente-trait" d="M7 7l10 10M17 7L7 17" />
              )}
            </svg>
          ) : (
            <strong>
              {pourcent}
              <small>%</small>
            </strong>
          )}
        </div>
      </div>

      {(libelle || fini) && (
        <p className="attente-libelle">
          {fini ? (succes ? "Terminé" : "Échec de l'opération") : libelle}
        </p>
      )}
    </div>,
    document.body
  );
}

/** Nombre qui monte progressivement jusqu'à sa valeur */
export function useCompteur(cible: number, duree = 1000) {
  const [valeur, setValeur] = useState(0);
  const depart = useRef(0);

  useEffect(() => {
    if (reduireMouvement()) {
      setValeur(cible);
      depart.current = cible;
      return;
    }
    const de = depart.current;
    const t0 = performance.now();
    let image = 0;
    const pas = (t: number) => {
      const p = Math.min(1, (t - t0) / duree);
      const adouci = 1 - Math.pow(1 - p, 3);
      const courant = de + (cible - de) * adouci;
      depart.current = courant;
      setValeur(courant);
      if (p < 1) image = requestAnimationFrame(pas);
    };
    image = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(image);
  }, [cible, duree]);

  return Math.round(valeur);
}

export function Compteur({
  valeur,
  suffixe = "",
  zeros = 0,
}: {
  valeur: number;
  suffixe?: string;
  zeros?: number;
}) {
  const v = useCompteur(valeur);
  return (
    <>
      {zeros > 0 ? String(v).padStart(zeros, "0") : v}
      {suffixe}
    </>
  );
}

/** Passe à true juste après l'affichage, pour déclencher les transitions CSS d'entrée */
export function useMontee(delai = 80) {
  const [pret, setPret] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setPret(true), delai);
    return () => clearTimeout(t);
  }, [delai]);
  return pret;
}