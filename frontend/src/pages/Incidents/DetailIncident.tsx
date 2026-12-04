import { useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import {
  formaterDateHeure,
  formaterDuree,
  localVersIso,
  maintenantLocal,
} from "./outils";
import type { DonneesRetablissement, Incident } from "./types";

interface Props {
  incident: Incident;
  estDirecteur: boolean;
  onRetablir: (donnees: DonneesRetablissement) => Promise<void>;
  onAjouterPreuves: (fichiers: File[]) => Promise<void>;
  onSupprimer: () => Promise<void>;
  onFermer?: () => void;
}

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const estPdf = (url: string) => /\.pdf(\?|$)/i.test(url);

function initialesSite(nom: string): string {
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

const IconeHorloge = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
);

const IconeAlerte = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v4M12 16h.01" />
  </Svg>
);

const IconeCheck = () => (
  <Svg>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);

// ---------- Anneau SVG durée (identique .ctl-anneau) ----------

function AnneauDuree({ incident }: { incident: Incident }) {
  const R = 36;
  const C = 2 * Math.PI * R;
  const enCours = incident.statut === "EN_COURS";
  const ratio = enCours ? 0.45 : 1;
  const style = { "--c": C, "--off": C * (1 - ratio) } as CSSProperties;

  return (
    <div
      className={`sit-anneau ${enCours ? "sit-anneau-alerte" : "sit-anneau-valide"}`}
      role="img"
      aria-label={`Durée : ${formaterDuree(incident.duree_minutes)}`}
    >
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle className="sit-anneau-piste" cx="44" cy="44" r={R} />
        <circle className="sit-anneau-arc" cx="44" cy="44" r={R} style={style} />
      </svg>
      <div className="sit-anneau-texte" aria-hidden="true">
        <b style={{ fontSize: "1.1rem" }}>{formaterDuree(incident.duree_minutes)}</b>
        <span>{enCours ? "en cours" : "durée"}</span>
      </div>
    </div>
  );
}

// ---------- Carte 3D en verre (identique à CarteVerre dans ListeControleurs) ----------

function CarteVerreIncident({ incident }: { incident: Incident }) {
  const cv = useRef<HTMLDivElement>(null);
  const enCours = incident.statut === "EN_COURS";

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

  return (
    <div className="sit-cv-scene" onPointerMove={bouger} onPointerLeave={quitter}>
      <div ref={cv} className={`sit-cv${enCours ? " sit-cv-alerte" : ""}`}>
        <span className="sit-cv-reflet" aria-hidden="true" />

        <div className="sit-cv-haut">
          <span className="sit-cv-titre">Incident</span>
          <span className={`inc-statut ${incident.statut}`}>{incident.statut_libelle}</span>
        </div>

        <div className="sit-cv-milieu">
          <div className="sit-cv-champs">
            <div>
              <small>Site</small>
              <strong>{incident.site_nom}</strong>
            </div>
            <div>
              <small>Gravité</small>
              <strong>{incident.gravite_libelle}</strong>
            </div>
          </div>
          <AnneauDuree incident={incident} />
        </div>

        <div className="sit-cv-bas">
          <div>
            <small>Service</small>
            <strong>{incident.service_libelle}</strong>
          </div>
          <div>
            <small>Preuves</small>
            <strong>
              {incident.pieces_jointes.length} fichier{incident.pieces_jointes.length > 1 ? "s" : ""}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Dos de la carte : rétablissement du service ----------

function DosRetablissement({
  incident,
  occupe,
  onFermer,
  onValider,
}: {
  incident: Incident;
  occupe: boolean;
  onFermer: () => void;
  onValider: (donnees: DonneesRetablissement) => Promise<void>;
}) {
  const [dateRetablissement, setDateRetablissement] = useState(maintenantLocal());
  const [observations, setObservations] = useState(incident.observations);
  const champ = useRef<HTMLInputElement>(null);

  useEffect(() => {
    champ.current?.focus({ preventScroll: true });
  }, []);

  async function soumettre(e: FormEvent) {
    e.preventDefault();
    await onValider({
      date_retablissement: dateRetablissement ? localVersIso(dateRetablissement) : undefined,
      observations: observations.trim(),
    });
  }

  return (
    <form
      className="inc-dos"
      onSubmit={soumettre}
      onKeyDown={(e) => e.key === "Escape" && !occupe && onFermer()}
    >
      <h2>Rétablissement du service</h2>

      <label className="inc-champ">
        <span>Date et heure du rétablissement</span>
        <input
          ref={champ}
          type="datetime-local"
          value={dateRetablissement}
          min={incident.date_debut.slice(0, 16)}
          max={maintenantLocal()}
          onChange={(e) => setDateRetablissement(e.target.value)}
          disabled={occupe}
        />
      </label>

      <label className="inc-champ">
        <span>Observations</span>
        <textarea
          rows={3}
          value={observations}
          onChange={(e) => setObservations(e.target.value)}
          disabled={occupe}
        />
      </label>

      <div className="inc-actions">
        <button type="button" className="sit-btn-annuler" onClick={onFermer} disabled={occupe}>
          Annuler
        </button>
        <button type="submit" className="sit-btn-enregistrer" disabled={occupe}>
          {occupe ? "Enregistrement…" : "Confirmer le rétablissement"}
        </button>
      </div>
    </form>
  );
}

// ---------- Détail complet sur la page (façon Contrôleurs) ----------

export default function DetailIncident({
  incident,
  estDirecteur,
  onRetablir,
  onAjouterPreuves,
  onSupprimer,
}: Props) {
  const [retournee, setRetournee] = useState(false);
  const [saisie, setSaisie] = useState(0);
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [confirmerSuppression, setConfirmerSuppression] = useState(false);
  const [occupe, setOccupe] = useState(false);

  const enCours = incident.statut === "EN_COURS";

  async function executer(action: () => Promise<void>) {
    setOccupe(true);
    try {
      await action();
    } finally {
      setOccupe(false);
    }
  }

  async function validerRetablissement(donnees: DonneesRetablissement) {
    await executer(async () => {
      await onRetablir(donnees);
      setRetournee(false);
    });
  }

  async function envoyerPreuves() {
    await executer(async () => {
      await onAjouterPreuves(fichiers);
      setFichiers([]);
    });
  }

  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  return (
    <article
      className={`sit-detail${enCours ? " inc-detail-en-cours" : ""}${occupe ? " sit-occupe" : ""}`}
      onPointerMove={suivre}
    >
      <div className="sit-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`sit-goutte sit-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche : Identité, Stats, Horaires, Observations, Preuves */}
      <div className="sit-detail-infos">
        <div className="sit-profil">
          <span className={`spg-photo inc-gravite-cercle ${incident.gravite}`} aria-hidden="true">
            {initialesSite(incident.site_nom)}
          </span>
          <div>
            <h1>{incident.type_libelle}</h1>
            <p>
              {incident.site_nom} · {incident.service_libelle}
            </p>
            <div className="inc-badges-detail">
              <span className={`inc-statut ${incident.statut}`}>{incident.statut_libelle}</span>
              <span className={`inc-gravite ${incident.gravite}`}>{incident.gravite_libelle}</span>
              {incident.est_recurrent && <span className="inc-recurrent">Récurrent</span>}
            </div>
          </div>
        </div>

        <dl className="sit-stats">
          <div className="sit-stat">
            <dt>Déclaré par</dt>
            <dd>{incident.declare_par_nom ?? "—"}</dd>
          </div>
          {incident.element_description && (
            <div className="sit-stat">
              <dt>Équipement</dt>
              <dd>{incident.element_description}</dd>
            </div>
          )}
          {incident.retabli_par_nom && (
            <div className="sit-stat">
              <dt>Rétabli par</dt>
              <dd>{incident.retabli_par_nom}</dd>
            </div>
          )}
        </dl>

        <div className="sit-contacts">
          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconeHorloge />
            </span>
            <div className="sit-contact-corps">
              <small>Début de l'incident</small>
              <strong>{formaterDateHeure(incident.date_debut)}</strong>
            </div>
          </div>

          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconeCheck />
            </span>
            <div className="sit-contact-corps">
              <small>Rétablissement</small>
              {incident.date_retablissement ? (
                <strong>{formaterDateHeure(incident.date_retablissement)}</strong>
              ) : (
                <span className="lst-absent">Pas encore rétabli</span>
              )}
            </div>
          </div>

          {incident.cause_supposee && (
            <div className="sit-contact">
              <span className="sit-contact-icone">
                <IconeAlerte />
              </span>
              <div className="sit-contact-corps">
                <small>Cause supposée</small>
                <strong>{incident.cause_supposee}</strong>
              </div>
            </div>
          )}
        </div>

        {incident.observations && (
          <section className="inc-bloc">
            <h3>Observations</h3>
            <p className="inc-texte">{incident.observations}</p>
          </section>
        )}

        <section className="inc-bloc">
          <h3>
            Preuves <small>{incident.pieces_jointes.length}</small>
          </h3>

          {incident.pieces_jointes.length === 0 ? (
            <p className="inc-aide">Aucune preuve jointe pour l'instant.</p>
          ) : (
            <ul className="inc-preuves">
              {incident.pieces_jointes.map((p) => (
                <li key={p.id}>
                  <a href={p.fichier} target="_blank" rel="noreferrer" title={p.legende || undefined}>
                    {estPdf(p.fichier) ? (
                      <span className="inc-preuve-pdf">PDF</span>
                    ) : (
                      <img src={p.fichier} alt={p.legende || "Preuve de l'incident"} loading="lazy" />
                    )}
                  </a>
                </li>
              ))}
            </ul>
          )}

          <div className="inc-ajout-preuves">
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setFichiers(Array.from(e.target.files ?? []))}
              key={incident.pieces_jointes.length}
              disabled={occupe}
            />

            {fichiers.length > 0 && (
              <button
                type="button"
                className="sit-btn-annuler"
                onClick={envoyerPreuves}
                disabled={occupe}
              >
                {occupe
                  ? "Envoi…"
                  : `Ajouter ${fichiers.length} fichier${fichiers.length > 1 ? "s" : ""}`}
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Colonne droite : Carte 3D qui pivote au rétablissement + suppression */}
      <div className="sit-detail-carte">
        <div className={`inc-pivot${retournee ? " retournee" : ""}`}>
          <div className="inc-face inc-face-avant">
            <CarteVerreIncident incident={incident} />

            {confirmerSuppression ? (
              <div className="sit-confirmation-bloc">
                <p>Supprimer définitivement cet incident et ses preuves ?</p>
                <div className="sit-detail-actions">
                  <button
                    type="button"
                    className="sit-btn-annuler"
                    onClick={() => setConfirmerSuppression(false)}
                    disabled={occupe}
                  >
                    Non
                  </button>
                  <button
                    type="button"
                    className="sit-btn-annuler sit-btn-danger"
                    onClick={() => executer(onSupprimer)}
                    disabled={occupe}
                  >
                    {occupe ? "Suppression…" : "Oui, supprimer"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="sit-detail-actions">
                {estDirecteur && (
                  <button
                    type="button"
                    className="sit-btn-annuler sit-btn-danger"
                    onClick={() => setConfirmerSuppression(true)}
                    disabled={occupe}
                  >
                    Supprimer
                  </button>
                )}

                {estDirecteur && enCours && (
                  <button
                    type="button"
                    className="sit-btn-enregistrer"
                    onClick={() => {
                      setSaisie((n) => n + 1);
                      setRetournee(true);
                    }}
                    disabled={occupe}
                  >
                    Marquer comme rétabli
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="inc-face inc-face-arriere">
            {saisie > 0 && (
              <DosRetablissement
                key={saisie}
                incident={incident}
                occupe={occupe}
                onFermer={() => setRetournee(false)}
                onValider={validerRetablissement}
              />
            )}
          </div>
        </div>
      </div>
    </article>
  );
}