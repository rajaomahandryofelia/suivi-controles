import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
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

/** Étincelles qui montent autour de la jauge pendant l'attente (angle, retard) */
const ETINCELLES = [
  { a: 20, d: 0 },
  { a: 80, d: 0.5 },
  { a: 140, d: 1.0 },
  { a: 200, d: 0.3 },
  { a: 260, d: 0.8 },
  { a: 320, d: 1.3 },
];

/** Gerbe de pastilles à la réussite (angle, distance) */
const GERBE = Array.from({ length: 12 }, (_, i) => ({
  a: i * 30,
  r: i % 2 === 0 ? 86 : 74,
}));

/** Fenêtre d'attente : jauge circulaire dans une carte en verre, sur voile flouté */
export function AttenteCentre({ actif, libelle, succes = true }: PropsAttente) {
  const { valeur, visible } = useProgression(actif, 1050);
  const [monte, setMonte] = useState(false);
  const [sortie, setSortie] = useState(false);

  // Garde la dernière image affichée pour pouvoir jouer l'animation de sortie
  const dernier = useRef({ valeur: 0, libelle: undefined as string | undefined, succes: true });
  if (visible) dernier.current = { valeur, libelle, succes };
  const aff = visible ? { valeur, libelle, succes } : dernier.current;

  useEffect(() => {
    if (visible) {
      setMonte(true);
      setSortie(false);
      return;
    }
    if (monte) {
      setSortie(true);
      const t = setTimeout(() => {
        setMonte(false);
        setSortie(false);
      }, 320);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if ((!visible && !monte) || typeof document === "undefined") return null;

  const pourcent = Math.round(aff.valeur);
  const fini = aff.valeur >= 100;
  const titre = fini ? (aff.succes ? "Terminé" : "Échec de l'opération") : aff.libelle;

  const classes = [
    "attente",
    "attente-fond",
    fini ? "fini" : "",
    fini && !aff.succes ? "echec" : "",
    sortie ? "sortie" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return createPortal(
    <div className={classes} aria-hidden={sortie ? true : undefined}>
      <div
        className="attente-fenetre"
        role="alertdialog"
        aria-modal="true"
        aria-live="polite"
        aria-label={titre ?? "Opération en cours"}
      >
        <div className="attente-anneau">
          <span className="attente-halo" aria-hidden="true" />

          {!fini &&
            ETINCELLES.map((e) => (
              <span
                key={e.a}
                className="attente-etincelle"
                aria-hidden="true"
                style={{ "--a": `${e.a}deg`, "--retard": `${e.d}s` } as CSSProperties}
              />
            ))}

          {fini && (
            <>
              <span className="attente-onde" aria-hidden="true" />
              <span className="attente-onde decalee" aria-hidden="true" />
            </>
          )}

          {fini &&
            aff.succes &&
            GERBE.map((g, i) => (
              <span
                key={g.a}
                className={`attente-gerbe${i % 2 === 0 ? " pleine" : " claire"}`}
                aria-hidden="true"
                style={{ "--a": `${g.a}deg`, "--r": `${g.r}px` } as CSSProperties}
              />
            ))}

          <svg viewBox="0 0 140 140" aria-hidden="true">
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
                strokeDashoffset: 100 - aff.valeur,
                transition: "stroke-dashoffset 0.14s cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            />
            {!fini && (
              <circle
                className="attente-reflet"
                cx="70"
                cy="70"
                r="56"
                pathLength={100}
                transform="rotate(-90 70 70)"
              />
            )}
            <g
              className="attente-pointe"
              style={{
                transform: `rotate(${aff.valeur * 3.6}deg)`,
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
                {aff.succes ? (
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

        {titre && (
          <h2 className="attente-titre">
            {titre}
            {!fini && (
              <span className="attente-points" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
          </h2>
        )}
      </div>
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