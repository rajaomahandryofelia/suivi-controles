import { useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link } from "react-router-dom";

export type StatutRapport = "GENERE" | "VALIDE" | "REJETE";
export type Niveau = "bon" | "moyen" | "faible";

export interface Rapport {
  id: number;
  mission: number;
  site: number;
  site_nom: string;
  controleur_nom: string;
  date_mission: string;
  date_generation: string;
  fichier_pdf: string;
  score_conformite: string | number;
  statut: StatutRapport;
  statut_libelle: string;
  motif_rejet: string;
  date_validation: string | null;
  directeur: number | null;
}

export const LIBELLES_RAPPORT: Record<StatutRapport, string> = {
  GENERE: "En attente de validation",
  VALIDE: "Validé",
  REJETE: "Rejeté",
};

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function lireDate(valeur: string | null): Date | null {
  if (!valeur) return null;
  const date = new Date(valeur.length === 10 ? `${valeur}T00:00:00` : valeur);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formaterDateRapport(valeur: string | null, avecHeure = false): string {
  const date = lireDate(valeur);
  if (!date) return "-";
  return avecHeure
    ? date.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })
    : date.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
}

export function niveauScore(score: number): Niveau {
  if (score >= 80) return "bon";
  if (score >= 50) return "moyen";
  return "faible";
}

export function formaterScore(valeur: string | number): string {
  return `${Number(valeur).toFixed(2).replace(".", ",")} %`;
}

export function initialesSite(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function Svg({ taille = 20, epaisseur = 2, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
  return (
    <svg
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={epaisseur}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const IconePdf = () => (
  <Svg>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6M8 13h8M8 17h5" />
  </Svg>
);

const IconeSite = () => (
  <Svg>
    <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </Svg>
);

const IconeHorloge = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
);

// ---------- Anneau SVG du score (identique .ctl-anneau) ----------

function AnneauScore({ score }: { score: number }) {
  const R = 36;
  const C = 2 * Math.PI * R;
  const clamped = Math.max(0, Math.min(100, score));
  const style = { "--c": C, "--off": C * (1 - clamped / 100) } as CSSProperties;
  const niveau = niveauScore(score);

  return (
    <div
      className={`sit-anneau rap-anneau-${niveau}`}
      role="img"
      aria-label={`Score de conformité : ${formaterScore(score)}`}
    >
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle className="sit-anneau-piste" cx="44" cy="44" r={R} />
        <circle className="sit-anneau-arc" cx="44" cy="44" r={R} style={style} />
      </svg>
      <div className="sit-anneau-texte" aria-hidden="true">
        <b>{Math.round(clamped)}%</b>
        <span>conformité</span>
      </div>
    </div>
  );
}

// ---------- Carte 3D en verre (identique à CarteVerre dans ListeControleurs) ----------

function CarteVerreRapport({ rapport, estDirecteur }: { rapport: Rapport; estDirecteur: boolean }) {
  const cv = useRef<HTMLDivElement>(null);
  const score = Number(rapport.score_conformite);

  function bouger(e: ReactPointerEvent<HTMLDivElement>) {
    const el = cv.current;
    if (!el || reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty("--rx", `${((0.5 - y) * 14).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((x - 0.5) * 18).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
  }

  function quitter() {
    const el = cv.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--mx", "30%");
    el.style.setProperty("--my", "0%");
  }

  const libelleStatut =
    rapport.statut === "GENERE"
      ? estDirecteur
        ? "À traiter"
        : "En attente"
      : LIBELLES_RAPPORT[rapport.statut];

  return (
    <div className="sit-cv-scene" onPointerMove={bouger} onPointerLeave={quitter}>
      <div ref={cv} className={`sit-cv${rapport.statut === "REJETE" ? " sit-cv-alerte" : ""}`}>
        <span className="sit-cv-reflet" aria-hidden="true" />

        <div className="sit-cv-haut">
          <span className="sit-cv-titre">Rapport de contrôle</span>
          <span className={`rap-badge ${rapport.statut}`}>{libelleStatut}</span>
        </div>

        <div className="sit-cv-milieu">
          <div className="sit-cv-champs">
            <div>
              <small>Site contrôlé</small>
              <strong>{rapport.site_nom}</strong>
            </div>
            <div>
              <small>Score exact</small>
              <strong className={`rap-score ${niveauScore(score)}`}>
                {formaterScore(rapport.score_conformite)}
              </strong>
            </div>
          </div>
          <AnneauScore score={score} />
        </div>

        <div className="sit-cv-bas">
          <div>
            <small>Mission du</small>
            <strong>{formaterDateRapport(rapport.date_mission)}</strong>
          </div>
          <div>
            <small>{rapport.statut === "VALIDE" ? "Validé le" : rapport.statut === "REJETE" ? "Rejeté le" : "Généré le"}</small>
            <strong>
              {rapport.statut !== "GENERE"
                ? formaterDateRapport(rapport.date_validation)
                : formaterDateRapport(rapport.date_generation)}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Dos de la carte : motif du rejet (identique à DosCarte dans ListeControleurs) ----------

function DosRejet({
  occupe,
  onFermer,
  onRejeter,
}: {
  occupe: boolean;
  onFermer: () => void;
  onRejeter: (motif: string) => Promise<boolean>;
}) {
  const [motif, setMotif] = useState("");
  const [erreurMotif, setErreurMotif] = useState("");
  const champ = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    champ.current?.focus({ preventScroll: true });
  }, []);

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    const texte = motif.trim();
    if (!texte) {
      setErreurMotif("Le motif est obligatoire pour rejeter un rapport.");
      return;
    }
    const ok = await onRejeter(texte);
    if (ok) onFermer();
  }

  return (
    <form
      className="rap-dos"
      noValidate
      onSubmit={soumettre}
      onKeyDown={(e) => e.key === "Escape" && !occupe && onFermer()}
    >
      <h2>Rejeter le rapport</h2>

      <div className="rap-champ">
        <label htmlFor="rap-motif-dos">Motif du rejet</label>
        <textarea
          ref={champ}
          id="rap-motif-dos"
          rows={5}
          maxLength={500}
          value={motif}
          placeholder="Expliquez au contrôleur ce qui doit être corrigé."
          onChange={(e) => {
            setMotif(e.target.value);
            setErreurMotif("");
          }}
          aria-invalid={erreurMotif ? true : undefined}
          disabled={occupe}
        />
        <p className="rap-aide">
          {motif.length}/500 · La mission repasse en cours : le contrôleur voit ce motif, corrige, puis clôture de nouveau.
        </p>
      </div>

      {erreurMotif && (
        <p className="rap-erreur-texte" role="alert">
          {erreurMotif}
        </p>
      )}

      <div className="rap-actions">
        <button type="button" className="sit-btn-annuler" disabled={occupe} onClick={onFermer}>
          Annuler
        </button>
        <button type="submit" className="sit-btn-enregistrer rap-btn-rejet" disabled={occupe}>
          {occupe ? "Envoi…" : "Rejeter le rapport"}
        </button>
      </div>
    </form>
  );
}

// ---------- Vue Détail complète sur la page ----------

interface Props {
  rapport: Rapport;
  estDirecteur: boolean;
  occupe: boolean;
  onValider: () => void;
  onRejeter: (motif: string) => Promise<boolean>;
  onReprendre: () => void;
}

export default function DetailRapport({
  rapport,
  estDirecteur,
  occupe,
  onValider,
  onRejeter,
  onReprendre,
}: Props) {
  const [retournee, setRetournee] = useState(false);
  const [saisie, setSaisie] = useState(0);

  const peutTraiter = estDirecteur && rapport.statut === "GENERE";
  const score = Number(rapport.score_conformite);

  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  return (
    <article
      className={`sit-detail rap-detail-${rapport.statut === "REJETE" ? "rejete" : rapport.statut === "GENERE" ? "attente" : "valide"}`}
      onPointerMove={suivre}
    >
      <div className="sit-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`sit-goutte sit-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche : Identité, Stats, Liens PDF & Site */}
      <div className="sit-detail-infos">
        <div className="sit-profil">
          <span className={`spg-photo rap-score-cercle ${niveauScore(score)}`} aria-hidden="true">
            {initialesSite(rapport.site_nom)}
          </span>
          <div>
            <h1>{rapport.site_nom}</h1>
            <p>Mission du {formaterDateRapport(rapport.date_mission)}</p>
            <span className={`rap-badge ${rapport.statut}`}>{LIBELLES_RAPPORT[rapport.statut]}</span>
          </div>
        </div>

        {rapport.statut === "REJETE" && rapport.motif_rejet && (
          <div className="rap-alerte-rejet" role="note">
            <strong>Motif du rejet</strong>
            <p>{rapport.motif_rejet}</p>
          </div>
        )}

        <dl className="sit-stats">
          <div className="sit-stat">
            <dt>Score de conformité</dt>
            <dd className={`rap-score ${niveauScore(score)}`}>{formaterScore(rapport.score_conformite)}</dd>
          </div>
          <div className="sit-stat">
            <dt>Contrôleur</dt>
            <dd>{rapport.controleur_nom || "—"}</dd>
          </div>
          <div className="sit-stat">
            <dt>{rapport.statut === "VALIDE" ? "Validé le" : rapport.statut === "REJETE" ? "Rejeté le" : "Décision"}</dt>
            <dd>{rapport.statut !== "GENERE" ? formaterDateRapport(rapport.date_validation) : "En attente"}</dd>
          </div>
        </dl>

        <div className="sit-contacts">
          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconeHorloge />
            </span>
            <div className="sit-contact-corps">
              <small>Rapport généré le</small>
              <strong>{formaterDateRapport(rapport.date_generation, true)}</strong>
            </div>
          </div>

          <a
            className="sit-contact"
            href={rapport.fichier_pdf}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="sit-contact-icone">
              <IconePdf />
            </span>
            <div className="sit-contact-corps">
              <small>Document officiel</small>
              <strong>Consulter le rapport PDF</strong>
            </div>
          </a>

          <Link className="sit-contact" to={`/sites?id=${rapport.site}`}>
            <span className="sit-contact-icone">
              <IconeSite />
            </span>
            <div className="sit-contact-corps">
              <small>Site concerné</small>
              <strong>Voir la fiche de {rapport.site_nom}</strong>
            </div>
          </Link>
        </div>
      </div>

      {/* Colonne droite : Carte 3D qui pivote au rejet + actions */}
      <div className="sit-detail-carte">
        <div className={`rap-pivot${retournee ? " retournee" : ""}`}>
          <div className="rap-face rap-face-avant">
            <CarteVerreRapport rapport={rapport} estDirecteur={estDirecteur} />

            <div className="sit-detail-actions">
              <a
                className="sit-btn-annuler"
                style={{ textDecoration: "none" }}
                href={rapport.fichier_pdf}
                target="_blank"
                rel="noopener noreferrer"
              >
                Voir le PDF
              </a>

              {!estDirecteur && rapport.statut === "REJETE" && (
                <button type="button" className="sit-btn-enregistrer" onClick={onReprendre}>
                  Reprendre la mission
                </button>
              )}

              {peutTraiter && (
                <>
                  <button
                    type="button"
                    className="sit-btn-annuler sit-btn-danger"
                    disabled={occupe}
                    onClick={() => {
                      setSaisie((n) => n + 1);
                      setRetournee(true);
                    }}
                  >
                    Rejeter
                  </button>

                  <button
                    type="button"
                    className="sit-btn-enregistrer"
                    disabled={occupe}
                    onClick={onValider}
                  >
                    {occupe ? "Validation…" : "Valider le rapport"}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="rap-face rap-face-arriere">
            {saisie > 0 && (
              <DosRejet
                key={saisie}
                occupe={occupe}
                onFermer={() => setRetournee(false)}
                onRejeter={onRejeter}
              />
            )}
          </div>
        </div>
      </div>
    </article>
  );
}