import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import ServiceBadge from "../../components/ServiceBadge";
import { lienCarte, messagesErreur } from "../Missions/outils";
import { formaterDate } from "../outilsListe";
import CarteSite from "./CarteSite";
import { URL_SITES } from "./types";
import type { MissionHistorique, NonConformite, Site } from "./types";

interface Props {
  site: Site;
  onModifier: () => void;
  onChangerStatut: (actif: boolean) => Promise<void>;
  onFermer?: () => void;
}

type Ton = "neutre" | "vert" | "rouge" | "ambre";
type Onglet = "missions" | "nc" | "inventaire";

const ONGLETS: Onglet[] = ["missions", "nc", "inventaire"];

const TON_MISSION: Record<string, Ton> = {
  PLANIFIEE: "neutre",
  EN_COURS: "ambre",
  CLOTUREE: "vert",
};

const TON_RAPPORT: Record<string, Ton> = {
  GENERE: "neutre",
  VALIDE: "vert",
  REJETE: "rouge",
};

const TON_GRAVITE: Record<string, Ton> = {
  MINEURE: "neutre",
  MAJEURE: "ambre",
  CRITIQUE: "rouge",
};

const TON_NC: Record<string, Ton> = {
  OUVERTE: "rouge",
  CORRIGEE: "ambre",
  VERIFIEE: "vert",
};

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ligneCascade = (i: number) => ({ "--row-i": Math.min(i, 12) }) as CSSProperties;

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

const IconePin = () => (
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

const IconeCarteLien = () => (
  <Svg>
    <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" />
    <path d="M9 4v14M15 6v14" />
  </Svg>
);

function Badge({ ton, children }: { ton: Ton; children: string }) {
  return <span className={`sit-badge ${ton}`}>{children}</span>;
}

// ---------- Anneau SVG (identique à Anneau dans ListeControleurs) ----------

function AnneauSite({ actif, ouvertes }: { actif: boolean; ouvertes: number }) {
  const R = 36;
  const C = 2 * Math.PI * R;
  const etat = !actif ? "inactif" : ouvertes > 0 ? "alerte" : "valide";
  const ratio = !actif ? 0.35 : ouvertes > 0 ? 0.5 : 1;
  const style = { "--c": C, "--off": C * (1 - ratio) } as CSSProperties;

  return (
    <div
      className={`sit-anneau sit-anneau-${etat}`}
      role="img"
      aria-label={`${ouvertes} non-conformité${ouvertes > 1 ? "s" : ""} ouverte${ouvertes > 1 ? "s" : ""}`}
    >
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle className="sit-anneau-piste" cx="44" cy="44" r={R} />
        <circle className="sit-anneau-arc" cx="44" cy="44" r={R} style={style} />
      </svg>
      <div className="sit-anneau-texte" aria-hidden="true">
        <b>{ouvertes}</b>
        <span>{ouvertes > 1 ? "NC ouvertes" : "NC ouverte"}</span>
      </div>
    </div>
  );
}

// ---------- Carte de suivi en verre 3D (identique à CarteVerre dans ListeControleurs) ----------

function CarteVerreSite({ site }: { site: Site }) {
  const cv = useRef<HTMLDivElement>(null);
  const ouvertes = site.non_conformites_ouvertes ?? 0;
  const etat = !site.est_actif ? "inactif" : ouvertes > 0 ? "alerte" : "valide";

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
      <div ref={cv} className={`sit-cv sit-cv-${etat}`}>
        <span className="sit-cv-reflet" aria-hidden="true" />

        <div className="sit-cv-haut">
          <span className="sit-cv-titre">Fiche du site</span>
          <span className={`sit-cv-badge sit-cv-badge-${etat}`}>
            {!site.est_actif
              ? "Non suivi"
              : ouvertes > 0
                ? `${ouvertes} alerte${ouvertes > 1 ? "s" : ""}`
                : "En règle"}
          </span>
        </div>

        <div className="sit-cv-milieu">
          <div className="sit-cv-champs">
            <div>
              <small>Type</small>
              <strong>{site.type_site_libelle}</strong>
            </div>
            <div>
              <small>Dernier contrôle</small>
              <strong>
                {site.dernier_controle ? formaterDate(site.dernier_controle) : "Jamais contrôlé"}
              </strong>
            </div>
          </div>
          <AnneauSite actif={site.est_actif} ouvertes={ouvertes} />
        </div>

        <div className="sit-cv-bas">
          <div>
            <small>Latitude</small>
            <strong>{site.latitude}</strong>
          </div>
          <div>
            <small>Longitude</small>
            <strong>{site.longitude}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Détail complet sur la page (identique à Detail dans ListeControleurs) ----------

export default function DetailSite({
  site,
  onModifier,
  onChangerStatut,
}: Props) {
  const [missions, setMissions] = useState<MissionHistorique[]>([]);
  const [nonConformites, setNonConformites] = useState<NonConformite[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreurHistorique, setErreurHistorique] = useState("");
  const [onglet, setOnglet] = useState<Onglet>("missions");
  const [confirmation, setConfirmation] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    let actif = true;
    setChargement(true);
    setErreurHistorique("");

    async function charger() {
      try {
        const reponse = await api.get(`${URL_SITES}${site.id}/historique/`);
        if (!actif) return;
        setMissions(reponse.data.missions ?? []);
        setNonConformites(reponse.data.non_conformites ?? []);
      } catch {
        if (actif) setErreurHistorique("Impossible de charger l'historique de ce site.");
      } finally {
        if (actif) setChargement(false);
      }
    }

    charger();
    return () => {
      actif = false;
    };
  }, [site.id]);

  async function changerStatut(actif: boolean) {
    setErreur("");
    setEnCours(true);
    try {
      await onChangerStatut(actif);
      setConfirmation(false);
    } catch (e) {
      setErreur(messagesErreur(e, "Le changement de statut a échoué."));
    } finally {
      setEnCours(false);
    }
  }

  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  const ouvertes = site.non_conformites_ouvertes ?? 0;
  const elements = site.elements ?? [];
  const aPosition =
    Number.isFinite(Number(site.latitude)) && Number.isFinite(Number(site.longitude));

  const compteurs: Record<Onglet, number | null> = {
    missions: chargement || erreurHistorique ? null : missions.length,
    nc: chargement || erreurHistorique ? null : nonConformites.length,
    inventaire: elements.length,
  };

  const libelles: Record<Onglet, string> = {
    missions: "Missions",
    nc: "Non-conformités",
    inventaire: "Inventaire",
  };

  function contenuOnglet() {
    if (onglet === "inventaire") {
      if (elements.length === 0) {
        return <p className="sit-vide">L'inventaire est vide. Il se remplit lors des contrôles.</p>;
      }
      return (
        <div className="sit-mini-cadre">
          <table className="sit-mini">
            <thead>
              <tr>
                <th>Type</th>
                <th>Description</th>
                <th>Ajouté le</th>
              </tr>
            </thead>
            <tbody>
              {elements.map((e, i) => (
                <tr key={e.id} style={ligneCascade(i)}>
                  <td>{e.type}</td>
                  <td>{e.description}</td>
                  <td>{formaterDate(e.date_ajout)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (erreurHistorique) {
      return (
        <div className="ile-erreur" role="alert">
          {erreurHistorique}
        </div>
      );
    }

    if (chargement) {
      return (
        <div className="lst-chargement">
          <span className="lst-spinner" aria-hidden="true" />
          Chargement de l'historique…
        </div>
      );
    }

    if (onglet === "missions") {
      if (missions.length === 0) {
        return <p className="sit-vide">Aucune mission n'a encore été créée pour ce site.</p>;
      }
      return (
        <div className="sit-mini-cadre">
          <table className="sit-mini">
            <thead>
              <tr>
                <th>Date prévue</th>
                <th>Contrôleur</th>
                <th>Statut</th>
                <th>Rapport</th>
                <th className="centre">Score</th>
              </tr>
            </thead>
            <tbody>
              {missions.map((m, i) => (
                <tr key={m.id} style={ligneCascade(i)}>
                  <td>{formaterDate(m.date_prevue)}</td>
                  <td>{m.controleur_nom}</td>
                  <td>
                    <Badge ton={TON_MISSION[m.statut] ?? "neutre"}>{m.statut_libelle}</Badge>
                  </td>
                  <td>
                    {m.rapport_statut && m.rapport_statut_libelle ? (
                      <Badge ton={TON_RAPPORT[m.rapport_statut] ?? "neutre"}>{m.rapport_statut_libelle}</Badge>
                    ) : (
                      <span className="lst-absent">—</span>
                    )}
                  </td>
                  <td className="centre">
                    {m.score_conformite !== null ? `${Number(m.score_conformite)} %` : <span className="lst-absent">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (nonConformites.length === 0) {
      return <p className="sit-vide">Aucune non-conformité n'a été relevée sur ce site.</p>;
    }

    return (
      <div className="sit-mini-cadre">
        <table className="sit-mini">
          <thead>
            <tr>
              <th>Description</th>
              <th>Gravité</th>
              <th>Statut</th>
              <th>À corriger avant le</th>
            </tr>
          </thead>
          <tbody>
            {nonConformites.map((n, i) => (
              <tr key={n.id} style={ligneCascade(i)}>
                <td className="sit-large">{n.description}</td>
                <td>
                  <Badge ton={TON_GRAVITE[n.gravite] ?? "neutre"}>{n.gravite_libelle}</Badge>
                </td>
                <td>
                  <Badge ton={TON_NC[n.statut] ?? "neutre"}>{n.statut_libelle}</Badge>
                </td>
                <td>{formaterDate(n.date_limite_correction)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <article
      className={`sit-detail${ouvertes > 0 ? " sit-detail-alerte" : ""}${enCours ? " sit-occupe" : ""}`}
      onPointerMove={suivre}
    >
      <div className="sit-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`sit-goutte sit-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche : Identité, Tuiles stats, Contacts (identique .ctl-detail-infos) */}
      <div className="sit-detail-infos">
        <div className="sit-profil">
          <span className="spg-photo" aria-hidden="true">
            {initialesSite(site.nom)}
          </span>
          <div>
            <h1>{site.nom}</h1>
            <p>
              {site.type_site_libelle} · {site.est_actif ? "Site suivi" : "Non suivi"}
            </p>
            <ServiceBadge service={site.service} />
          </div>
        </div>

        {erreur && (
          <div className="ile-erreur" role="alert">
            {erreur}
          </div>
        )}

        <dl className="sit-stats">
          <div className="sit-stat">
            <dt>Partenaire</dt>
            <dd>
              {site.partenaire && site.partenaire_nom ? (
                <Link className="sit-lien" to={`/partenaires?ouvrir=${site.partenaire}`}>
                  {site.partenaire_nom}
                </Link>
              ) : (
                "Aucun"
              )}
            </dd>
          </div>
          <div className="sit-stat">
            <dt>Région</dt>
            <dd>{site.region_libelle || "Non renseignée"}</dd>
          </div>
          <div className="sit-stat">
            <dt>Contrôles effectués</dt>
            <dd>{site.nombre_controles ?? 0}</dd>
          </div>
        </dl>

        <div className="sit-contacts">
          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconePin />
            </span>
            <div className="sit-contact-corps">
              <small>Localisation</small>
              <strong>{site.localisation}</strong>
            </div>
          </div>

          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconeHorloge />
            </span>
            <div className="sit-contact-corps">
              <small>Dernier contrôle</small>
              <span>{site.dernier_controle ? formaterDate(site.dernier_controle) : "Jamais contrôlé"}</span>
            </div>
          </div>

          <a
            className="sit-contact"
            href={lienCarte(site.latitude, site.longitude)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="sit-contact-icone">
              <IconeCarteLien />
            </span>
            <div className="sit-contact-corps">
              <small>Coordonnées GPS</small>
              <span>
                {site.latitude}, {site.longitude} · Voir sur la carte
              </span>
            </div>
          </a>
        </div>
      </div>

      {/* Colonne droite : Carte verre 3D, OpenStreetMap et actions (identique .ctl-detail-carte) */}
      <div className="sit-detail-carte">
        <CarteVerreSite site={site} />

        {aPosition && (
          <CarteSite latitude={Number(site.latitude)} longitude={Number(site.longitude)} />
        )}

        {confirmation ? (
          <div className="sit-confirmation-bloc">
            <p>Désactiver ce site ? Il ne recevra plus de missions, son historique reste conservé.</p>
            <div className="sit-detail-actions">
              <button
                type="button"
                className="sit-btn-annuler"
                onClick={() => setConfirmation(false)}
                disabled={enCours}
              >
                Annuler
              </button>
              <button
                type="button"
                className="sit-btn-annuler sit-btn-danger"
                onClick={() => changerStatut(false)}
                disabled={enCours}
              >
                {enCours ? "Désactivation…" : "Oui, désactiver"}
              </button>
            </div>
          </div>
        ) : (
          <div className="sit-detail-actions">
            {site.est_actif ? (
              <button
                type="button"
                className="sit-btn-annuler sit-btn-danger"
                onClick={() => setConfirmation(true)}
                disabled={enCours}
              >
                Désactiver
              </button>
            ) : (
              <button
                type="button"
                className="sit-btn-annuler"
                onClick={() => changerStatut(true)}
                disabled={enCours}
              >
                {enCours ? "Réactivation…" : "Réactiver"}
              </button>
            )}

            <button
              type="button"
              className="sit-btn-enregistrer"
              onClick={onModifier}
              disabled={enCours}
            >
              Modifier le site
            </button>
          </div>
        )}
      </div>

      {/* Plaque basse pleine largeur : Missions / Non-conformités / Inventaire */}
      <div className="sit-detail-onglets">
        <div
          className="sit-onglets"
          style={{ "--n": ONGLETS.indexOf(onglet) } as CSSProperties}
          role="tablist"
        >
          <span className="sit-onglets-indic" aria-hidden="true" />
          {ONGLETS.map((o) => (
            <button
              key={o}
              type="button"
              role="tab"
              aria-selected={onglet === o}
              className={onglet === o ? "actif" : ""}
              onClick={() => setOnglet(o)}
            >
              {libelles[o]}
              {compteurs[o] !== null && <small>{compteurs[o]}</small>}
            </button>
          ))}
        </div>

        <div className="sit-onglet-corps" key={onglet} role="tabpanel">
          {contenuOnglet()}
        </div>
      </div>
    </article>
  );
}
