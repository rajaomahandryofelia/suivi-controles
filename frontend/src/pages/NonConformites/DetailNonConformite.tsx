import { useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import {
  GRAVITES,
  MOYENS,
  formaterDate,
  formaterDateHeure,
  libelleStatut,
  retardTexte,
} from "./outils";
import type { Evenement, MoyenRelance, NonConformite } from "./types";

interface Props {
  nc: NonConformite;
  estDirecteur: boolean;
  occupe: boolean;
  onCorriger: () => void;
  onRelancer: (moyen: MoyenRelance, commentaire: string) => Promise<boolean>;
  onFermer?: () => void;
}

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function initialesSite(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function joursRestants(dateLimite: string): number {
  const aujourdhui = new Date(new Date().toLocaleDateString("sv-SE"));
  const cible = new Date(dateLimite.length === 10 ? `${dateLimite}T00:00:00` : dateLimite);
  if (Number.isNaN(cible.getTime())) return 0;
  return Math.round((cible.getTime() - aujourdhui.getTime()) / 86400000);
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

const IconePin = () => (
  <Svg>
    <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </Svg>
);

const IconeTel = () => (
  <Svg>
    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />
  </Svg>
);

const IconeMail = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M4 7.5l8 6 8-6" />
  </Svg>
);

function LigneEvenement({ e }: { e: Evenement }) {
  const titre = e.moyen_libelle ? `${e.type_libelle} · ${e.moyen_libelle}` : e.type_libelle;

  return (
    <li className={e.type === "ROUVERTE" ? "retard" : "fait"}>
      <span className="nc-etape-point" aria-hidden="true" />
      <div>
        <strong>{titre}</strong>
        <span>
          {formaterDateHeure(e.date)}
          {e.auteur_nom ? ` · ${e.auteur_nom}` : ""}
        </span>
        {e.commentaire && <em className="nc-etape-note">{e.commentaire}</em>}
      </div>
    </li>
  );
}

// ---------- Anneau SVG du délai (identique .ctl-anneau) ----------

function AnneauDelai({ nc }: { nc: NonConformite }) {
  const R = 36;
  const C = 2 * Math.PI * R;
  const jours = joursRestants(nc.date_limite_correction);
  const enRetard = nc.en_retard || (nc.statut === "OUVERTE" && jours < 0);

  let classe = "sit-anneau-valide";
  let ratio = 1;
  let chiffre: string | number = "OK";
  let libelle = "Vérifiée";

  if (nc.statut === "CORRIGEE") {
    classe = "nc-anneau-corr";
    ratio = 0.72;
    chiffre = nc.nb_relances;
    libelle = nc.nb_relances > 1 ? "relances" : "relance";
  } else if (nc.statut === "OUVERTE") {
    if (enRetard) {
      classe = "sit-anneau-alerte";
      ratio = 0.25;
      chiffre = Math.abs(nc.jours_de_retard || jours);
      libelle = "j de retard";
    } else {
      classe = "sit-anneau-valide";
      ratio = Math.min(1, Math.max(0.15, jours / 30));
      chiffre = Math.max(0, jours);
      libelle = jours > 1 ? "j restants" : "j restant";
    }
  }

  const style = { "--c": C, "--off": C * (1 - ratio) } as CSSProperties;

  return (
    <div className={`sit-anneau ${classe}`} role="img" aria-label={`${chiffre} ${libelle}`}>
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle className="sit-anneau-piste" cx="44" cy="44" r={R} />
        <circle className="sit-anneau-arc" cx="44" cy="44" r={R} style={style} />
      </svg>
      <div className="sit-anneau-texte" aria-hidden="true">
        <b>{chiffre}</b>
        <span>{libelle}</span>
      </div>
    </div>
  );
}

// ---------- Carte 3D en verre (identique à CarteVerre dans ListeControleurs) ----------

function CarteVerreNC({ nc, estDirecteur }: { nc: NonConformite; estDirecteur: boolean }) {
  const cv = useRef<HTMLDivElement>(null);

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
      <div ref={cv} className={`sit-cv${nc.en_retard || nc.statut === "OUVERTE" ? " sit-cv-alerte" : ""}`}>
        <span className="sit-cv-reflet" aria-hidden="true" />

        <div className="sit-cv-haut">
          <span className="sit-cv-titre">Suivi correction</span>
          <span className={`nc-badge ${nc.statut}`}>{libelleStatut(nc, estDirecteur)}</span>
        </div>

        <div className="sit-cv-milieu">
          <div className="sit-cv-champs">
            <div>
              <small>Gravité</small>
              <strong>{GRAVITES[nc.gravite]}</strong>
            </div>
            <div>
              <small>Détectée par</small>
              <strong>{nc.detecte_par}</strong>
            </div>
          </div>
          <AnneauDelai nc={nc} />
        </div>

        <div className="sit-cv-bas">
          <div>
            <small>Constatée le</small>
            <strong>{formaterDate(nc.date_detection)}</strong>
          </div>
          <div>
            <small>Échéance</small>
            <strong>{formaterDate(nc.date_limite_correction)}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Dos de la carte : relancer le partenaire ----------

function DosRelance({
  nc,
  occupe,
  onFermer,
  onRelancer,
}: {
  nc: NonConformite;
  occupe: boolean;
  onFermer: () => void;
  onRelancer: (moyen: MoyenRelance, commentaire: string) => Promise<boolean>;
}) {
  const [moyen, setMoyen] = useState<MoyenRelance>("TELEPHONE");
  const [commentaire, setCommentaire] = useState("");
  const champ = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    champ.current?.focus({ preventScroll: true });
  }, []);

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    const reussi = await onRelancer(moyen, commentaire.trim());
    if (reussi) {
      setCommentaire("");
      onFermer();
    }
  }

  return (
    <form
      className="nc-dos"
      onSubmit={soumettre}
      onKeyDown={(e) => e.key === "Escape" && !occupe && onFermer()}
    >
      <h2>Noter une relance du partenaire</h2>
      <p>
        {nc.nb_relances === 0
          ? "Aucune relance enregistrée pour l'instant."
          : `${nc.nb_relances} relance${nc.nb_relances > 1 ? "s" : ""} enregistrée${
              nc.nb_relances > 1 ? "s" : ""
            }, la dernière le ${formaterDate(nc.derniere_relance)}.`}
      </p>

      <label className="nc-champ">
        <span>Moyen</span>
        <select
          ref={champ}
          value={moyen}
          onChange={(e) => setMoyen(e.target.value as MoyenRelance)}
          disabled={occupe}
        >
          {MOYENS.map((m) => (
            <option key={m.valeur} value={m.valeur}>
              {m.libelle}
            </option>
          ))}
        </select>
      </label>

      <label className="nc-champ">
        <span>Ce qui a été dit</span>
        <textarea
          rows={4}
          maxLength={500}
          value={commentaire}
          onChange={(e) => setCommentaire(e.target.value)}
          placeholder="Ex. Appelé le responsable, il promet une réparation sous 8 jours"
          disabled={occupe}
        />
      </label>

      <div className="nc-actions">
        <button type="button" className="sit-btn-annuler" onClick={onFermer} disabled={occupe}>
          Annuler
        </button>
        <button type="submit" className="sit-btn-enregistrer" disabled={occupe}>
          {occupe ? "Enregistrement…" : "Enregistrer la relance"}
        </button>
      </div>
    </form>
  );
}

/** Vue complète du détail d'une non-conformité (sur la page, façon Contrôleurs). */
export default function DetailNonConformite({
  nc,
  estDirecteur,
  occupe,
  onCorriger,
  onRelancer,
}: Props) {
  const [retournee, setRetournee] = useState(false);
  const [saisie, setSaisie] = useState(0);

  const ouverte = nc.statut === "OUVERTE";
  const peutAgir = estDirecteur && ouverte;
  const verifiee = nc.statut === "VERIFIEE";

  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  const classeDetail =
    nc.statut === "OUVERTE"
      ? " nc-detail-ouverte"
      : nc.statut === "CORRIGEE"
        ? " nc-detail-corr"
        : "";

  return (
    <article
      className={`sit-detail${classeDetail}${occupe ? " sit-occupe" : ""}`}
      onPointerMove={suivre}
    >
      <div className="sit-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`sit-goutte sit-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche : Identité, Constat, Photos, Partenaire */}
      <div className="sit-detail-infos">
        <div className="sit-profil">
          <span className={`spg-photo nc-gravite-cercle ${nc.gravite}`} aria-hidden="true">
            {initialesSite(nc.site_nom)}
          </span>
          <div>
            <h1>{nc.site_nom}</h1>
            <p>{nc.critere_libelle}</p>
            <div className="nc-badges-detail">
              <span className={`nc-gravite ${nc.gravite}`}>
                <i aria-hidden="true" />
                {GRAVITES[nc.gravite]}
              </span>
              <span className={`nc-badge ${nc.statut}`}>
                {libelleStatut(nc, estDirecteur)}
              </span>
              {nc.en_retard && (
                <span className="nc-retard">{retardTexte(nc.jours_de_retard)}</span>
              )}
              {nc.nombre_reouvertures > 0 && (
                <span
                  className="nc-retard"
                  title="La correction annoncée n'a pas été confirmée sur place"
                >
                  Récidive ×{nc.nombre_reouvertures}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="nc-constat-detail">
          <strong>Constat</strong>
          <p>{nc.description}</p>
        </div>

        {nc.photos.length > 0 && (
          <div className="nc-photos-bloc">
            <strong>
              {nc.photos.length > 1 ? `${nc.photos.length} photos du constat` : "Photo du constat"}
            </strong>
            <ul className="nc-photos">
              {nc.photos.map((photo) => (
                <li key={photo.id}>
                  <a href={photo.url} target="_blank" rel="noopener noreferrer">
                    <img
                      src={photo.url}
                      alt={photo.legende || "Photo du constat"}
                      loading="lazy"
                    />
                  </a>
                  {photo.legende && <span>{photo.legende}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="sit-contacts">
          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconePin />
            </span>
            <div className="sit-contact-corps">
              <small>Localisation du site</small>
              <strong>{nc.site_localisation}</strong>
            </div>
          </div>

          {estDirecteur && (
            <>
              <div className="sit-contact">
                <span className="sit-contact-icone">
                  <IconeTel />
                </span>
                <div className="sit-contact-corps">
                  <small>
                    Partenaire{nc.partenaire_contact ? ` · ${nc.partenaire_contact}` : ""}
                  </small>
                  {nc.partenaire_telephone ? (
                    <a
                      className="sit-lien"
                      href={`tel:${nc.partenaire_telephone.replace(/\s/g, "")}`}
                    >
                      {nc.partenaire_nom ? `${nc.partenaire_nom} — ` : ""}
                      {nc.partenaire_telephone}
                    </a>
                  ) : (
                    <span>{nc.partenaire_nom || "Aucun partenaire associé"}</span>
                  )}
                </div>
              </div>

              {nc.partenaire_email && (
                <a className="sit-contact" href={`mailto:${nc.partenaire_email}`}>
                  <span className="sit-contact-icone">
                    <IconeMail />
                  </span>
                  <div className="sit-contact-corps">
                    <small>E-mail du partenaire</small>
                    <strong>{nc.partenaire_email}</strong>
                  </div>
                </a>
              )}
            </>
          )}
        </div>
      </div>

      {/* Colonne droite : Carte 3D avec pivot vers Relance + actions */}
      <div className="sit-detail-carte">
        <div className={`nc-pivot${retournee ? " retournee" : ""}`}>
          <div className="nc-face nc-face-avant">
            <CarteVerreNC nc={nc} estDirecteur={estDirecteur} />

            <div className="sit-detail-actions">
              {nc.rapport_pdf && (
                <a
                  className="sit-btn-annuler"
                  style={{ textDecoration: "none" }}
                  href={nc.rapport_pdf}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Voir le rapport PDF
                </a>
              )}

              {peutAgir && (
                <>
                  <button
                    type="button"
                    className="sit-btn-annuler"
                    disabled={occupe}
                    onClick={() => {
                      setSaisie((n) => n + 1);
                      setRetournee(true);
                    }}
                  >
                    Noter une relance ({nc.nb_relances})
                  </button>

                  <button
                    type="button"
                    className="sit-btn-enregistrer"
                    disabled={occupe}
                    onClick={onCorriger}
                  >
                    {occupe ? "Enregistrement…" : "Marquer comme corrigée"}
                  </button>
                </>
              )}
            </div>

            {nc.statut === "CORRIGEE" && (
              <p className="nc-note">
                {estDirecteur
                  ? "Elle passera à « Vérifiée » quand le rapport du prochain contrôle sera validé, si le critère est alors conforme. Sinon, elle redeviendra « Ouverte »."
                  : "Contrôlez ce point sur place : répondez au critère dans la grille. Il sera vérifié à la validation de votre rapport."}
              </p>
            )}

            {peutAgir && (
              <p className="nc-note">
                Quand le partenaire confirme avoir réparé, marquez la non-conformité comme corrigée : le contrôleur en sera prévenu.
              </p>
            )}
          </div>

          <div className="nc-face nc-face-arriere">
            {saisie > 0 && (
              <DosRelance
                key={saisie}
                nc={nc}
                occupe={occupe}
                onFermer={() => setRetournee(false)}
                onRelancer={onRelancer}
              />
            )}
          </div>
        </div>
      </div>

      {/* Plaque basse pleine largeur : Parcours chronologique */}
      <div className="sit-detail-onglets">
        <h2 className="nc-parcours-titre">Parcours de la non-conformité</h2>

        <ol className="nc-etapes" aria-label="Parcours de la non-conformité">
          {nc.historique.length === 0 && (
            <li className="fait">
              <span className="nc-etape-point" aria-hidden="true" />
              <div>
                <strong>Constatée</strong>
                <span>
                  {formaterDate(nc.date_detection)} · par {nc.detecte_par}
                </span>
              </div>
            </li>
          )}

          {nc.historique.map((e) => (
            <LigneEvenement key={e.id} e={e} />
          ))}

          {ouverte && (
            <li className={nc.en_retard ? "retard" : "attente"}>
              <span className="nc-etape-point" aria-hidden="true" />
              <div>
                <strong>Réparation par le partenaire</strong>
                <span>À réparer avant le {formaterDate(nc.date_limite_correction)}</span>
              </div>
            </li>
          )}

          {!verifiee && (
            <li className={ouverte ? "futur" : "attente"}>
              <span className="nc-etape-point" aria-hidden="true" />
              <div>
                <strong>Vérification sur place</strong>
                <span>
                  {nc.prochain_controle
                    ? `Au prochain contrôle, prévu le ${formaterDate(nc.prochain_controle)}`
                    : "Au prochain contrôle du site (aucun n'est encore planifié)"}
                </span>
              </div>
            </li>
          )}
        </ol>
      </div>
    </article>
  );
}