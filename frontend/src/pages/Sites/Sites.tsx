
import { useCallback, useEffect, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ToucheReact,
} from "react";
import { useSearchParams } from "react-router-dom";

import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { messagesErreur } from "../Missions/outils";
import ServiceBadge from "../../components/ServiceBadge";
import { extraireListe, formaterDate } from "../outilsListe";

import DetailSite from "./DetailSite";
import FormulaireSite from "./FormulaireSite";
import Modale from "./Modale";
import StatistiquesSites from "./StatistiquesSites";

import { AttenteCentre } from "../../components/joge/Progression";

import {
  URL_PARTENAIRES,
  URL_SITES,
  URL_TYPES,
} from "./types";

import type {
  DonneesSite,
  ModePanneau,
  Option,
  Site,
} from "./types";

import "../Liste.css";
import "./Sites.css";

type Segment = "actifs" | "inactifs" | "tous";

const SEGMENTS: {
  valeur: Segment;
  libelle: string;
}[] = [
  { valeur: "actifs", libelle: "Suivis" },
  { valeur: "inactifs", libelle: "Non suivis" },
  { valeur: "tous", libelle: "Tous" },
];

// Durée minimale d'affichage de l'écran d'attente
const DUREE_MINI_ATTENTE = 1300;

// Animation progressive des éléments
const indice = (i: number) =>
  ({ "--i": i }) as CSSProperties;

// Pause pour rendre l'attente plus fluide
const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

interface EtatPanneau {
  mode: ModePanneau;
  site?: Site;
}

// Vérifie le segment sélectionné
function correspond(s: Site, segment: Segment): boolean {
  if (segment === "actifs") return s.est_actif;
  if (segment === "inactifs") return !s.est_actif;
  return true;
}

// Le filtre Radio inclut également Radio et télévision.
// Le filtre Télévision inclut également Radio et télévision.
function diffuse(
  service: string | undefined,
  filtre: string
): boolean {
  if (!filtre) return true;

  return (
    service === filtre ||
    service === "RADIO_TELEVISION"
  );
}

export default function Sites() {
  const { utilisateur } = useAuth();

  const [params] = useSearchParams();
  const q = params.get("q");

  const [sites, setSites] = useState<Site[]>([]);
  const [types, setTypes] = useState<Option[]>([]);
  const [partenaires, setPartenaires] = useState<Option[]>([]);

  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  const [segment, setSegment] = useState<Segment>("actifs");

  const [recherche, setRecherche] = useState(q ?? "");
  const [filtreType, setFiltreType] = useState("");
  const [filtreService, setFiltreService] = useState("");

  const [panneau, setPanneau] =
    useState<EtatPanneau | null>(null);

  const [ouvert, setOuvert] = useState(false);
  const [statsOuvertes, setStatsOuvertes] = useState(false);

  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  // Fermer le panneau avec son animation de sortie
  const retourListe = useCallback(() => {
    setOuvert(false);
  }, []);

  // Retirer le panneau après son animation
  const apresSortie = useCallback(() => {
    setPanneau(null);
  }, []);

  // Charger les sites
  const chargerSites = useCallback(
    async (silencieux = false) => {
      try {
        const reponse = await api.get(URL_SITES);

        setSites(extraireListe<Site>(reponse.data));
        setErreur("");
      } catch {
        if (!silencieux) {
          setErreur("Impossible de charger les sites.");
        }
      } finally {
        if (!silencieux) {
          setChargement(false);
        }
      }
    },
    []
  );

  // Charger les types et les partenaires
  const chargerReferentiels = useCallback(async () => {
    try {
      const [t, p] = await Promise.all([
        api.get(URL_TYPES),
        api.get(URL_PARTENAIRES),
      ]);

      setTypes(
        extraireListe<{
          id: number;
          libelle: string;
        }>(t.data).map((x) => ({
          id: x.id,
          libelle: x.libelle,
        }))
      );

      setPartenaires(
        extraireListe<{
          id: number;
          nom: string;
        }>(p.data).map((x) => ({
          id: x.id,
          libelle: x.nom,
        }))
      );
    } catch {
      // Les listes restent vides.
      // Le formulaire affiche un message explicatif.
    }
  }, []);

  // Chargement initial
  useEffect(() => {
    chargerSites();
    chargerReferentiels();
  }, [chargerSites, chargerReferentiels]);

  // Recherche provenant de la barre supérieure
  useEffect(() => {
    if (q !== null) {
      setRecherche(q);
      setSegment("tous");
      setOuvert(false);
    }
  }, [q]);

  // Exécuter une action avec écran d'attente central
  async function executer(
    libelle: string,
    action: () => Promise<void>,
    erreurParDefaut: string
  ) {
    const debut = Date.now();

    setLibelleTache(libelle);
    setIssue("ok");
    setOccupe(true);

    try {
      await action();

      const reste =
        DUREE_MINI_ATTENTE - (Date.now() - debut);

      if (reste > 0) {
        await pause(reste);
      }
    } catch (e) {
      setIssue("echec");
      setErreur(messagesErreur(e, erreurParDefaut));
      throw e;
    } finally {
      setOccupe(false);
    }
  }

  // Créer un site
  async function creer(donnees: DonneesSite) {
    await executer(
      "Création du site en cours…",
      async () => {
        await api.post(URL_SITES, donnees);
        await chargerSites(true);
      },
      "Le site n'a pas pu être créé."
    );
  }

  // Modifier un site
  async function modifier(
    id: number,
    donnees: DonneesSite
  ) {
    await executer(
      "Enregistrement des modifications…",
      async () => {
        await api.patch(`${URL_SITES}${id}/`, donnees);
        await chargerSites(true);
      },
      "Le site n'a pas pu être modifié."
    );

    setPanneau((p) =>
      p ? { ...p, mode: "voir" } : p
    );
  }

  // Changer le statut d'un site
  async function changerStatut(
    site: Site,
    actif: boolean
  ) {
    await executer(
      actif
        ? "Réactivation du site…"
        : "Désactivation du site…",
      async () => {
        await api.patch(
          `${URL_SITES}${site.id}/`,
          { est_actif: actif }
        );

        await chargerSites(true);
      },
      "Le changement de statut a échoué."
    );
  }

  // Ouvrir un panneau
  function ouvrir(mode: ModePanneau, site?: Site) {
    if (mode === "creer" || mode === "modifier") {
      chargerReferentiels();
    }

    setPanneau({ mode, site });
    setOuvert(true);
  }

  // Changer le contenu du panneau
  function changerMode(mode: ModePanneau) {
    if (mode === "modifier") {
      chargerReferentiels();
    }

    setPanneau((p) =>
      p ? { ...p, mode } : p
    );
  }

  // Navigation au clavier dans les cartes
  function surTouche(
    e: ToucheReact<HTMLElement>,
    site: Site
  ) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ouvrir("voir", site);
    }
  }

  // Réinitialiser tous les filtres
  function reinitialiser() {
    setRecherche("");
    setSegment("actifs");
    setFiltreType("");
    setFiltreService("");
  }

  // Récupérer le site actuellement ouvert
  const siteOuvert = panneau?.site
    ? sites.find(
        (s) => s.id === panneau.site?.id
      ) ?? panneau.site
    : undefined;

  // Statistiques
  const nombrePour = (valeur: Segment) =>
    sites.filter((s) => correspond(s, valeur)).length;

  const total = sites.length;

  const totalAlertes = sites.filter(
    (s) =>
      (s.non_conformites_ouvertes ?? 0) > 0 ||
      !s.dernier_controle
  ).length;

  // Vérifier si au moins un filtre est actif
  const filtresActifs =
    recherche.trim() !== "" ||
    segment !== "actifs" ||
    filtreType !== "" ||
    filtreService !== "";

  // Recherche et filtrage
  const terme = recherche.trim().toLowerCase();

  const visibles = sites.filter((s) => {
    if (!correspond(s, segment)) return false;

    if (
      filtreType &&
      String(s.type_site) !== filtreType
    ) {
      return false;
    }

    if (!diffuse(s.service, filtreService)) {
      return false;
    }

    if (!terme) return true;

    return [
      s.nom,
      s.localisation,
      s.type_site_libelle,
      s.partenaire_nom ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(terme);
  });

  const prenom =
    utilisateur?.first_name ||
    utilisateur?.username ||
    "";

  const indexSegment = SEGMENTS.findIndex(
    (s) => s.valeur === segment
  );

  // Titres de la modale
  let titreModale = "";
  let sousTitreModale: string | undefined;

  if (panneau?.mode === "creer") {
    titreModale = "Nouveau site";
    sousTitreModale = "Ajoutez un site au suivi.";
  } else if (
    panneau?.mode === "modifier" &&
    siteOuvert
  ) {
    titreModale = "Modifier le site";
    sousTitreModale = siteOuvert.nom;
  } else if (
    panneau?.mode === "voir" &&
    siteOuvert
  ) {
    titreModale = siteOuvert.nom;
    sousTitreModale = `${siteOuvert.type_site_libelle} · ${siteOuvert.localisation}`;
  }

  return (
    <div className="spg-page">

      {/* En-tête */}
      <header className="spg-topbar">
        <div className="spg-topbar-left">
          <div className="spg-pastille">
            <span className="spg-dot" />
            Suivi en direct · {total} site
            {total > 1 ? "s" : ""}
          </div>

          <h1 className="spg-titre">
            Registre des sites
          </h1>

          <p className="spg-sous-titre">
            Bonjour, {prenom} — consultez et gérez vos sites de contrôle.
          </p>
        </div>

        <div className="spg-topbar-right">
          {filtresActifs && (
            <button
              type="button"
              className="spg-btn-verre"
              onClick={reinitialiser}
            >
              Réinitialiser
            </button>
          )}

          <button
            type="button"
            className="spg-btn-stats"
            onClick={() => setStatsOuvertes(true)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 3v18h18" />
              <path d="M7 15v-4M12 15V7M17 15v-7" />
            </svg>

            Statistiques

            {totalAlertes > 0 && (
              <span className="spg-btn-stats-badge">
                {totalAlertes}
              </span>
            )}
          </button>

          <button
            type="button"
            className="spg-btn-primaire"
            onClick={() => ouvrir("creer")}
          >
            Nouveau site

            <span className="spg-btn-icone">
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
          </button>
        </div>
      </header>

      {/* Recherche et filtres */}
      <div
        className="spg-toolbar"
        style={indice(1)}
      >
        <label className="spg-recherche">
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>

          <input
            type="search"
            value={recherche}
            onChange={(e) =>
              setRecherche(e.target.value)
            }
            placeholder="Rechercher un site, un partenaire…"
          />

          <span className="spg-compte">
            {visibles.length} résultat
            {visibles.length > 1 ? "s" : ""}
          </span>
        </label>

        {/* Filtre par service */}
        <select
          className="lst-select"
          value={filtreService}
          onChange={(e) =>
            setFiltreService(e.target.value)
          }
          aria-label="Filtrer par service"
        >
          <option value="">Tous les services</option>
          <option value="RADIO">Radio</option>
          <option value="TELEVISION">Télévision</option>
        </select>

        {/* Filtre par type */}
        <select
          className="lst-select"
          value={filtreType}
          onChange={(e) =>
            setFiltreType(e.target.value)
          }
          aria-label="Filtrer par type de site"
        >
          <option value="">Tous les types</option>

          {types.map((t) => (
            <option
              key={t.id}
              value={t.id}
            >
              {t.libelle}
            </option>
          ))}
        </select>

        {/* Segments */}
        <div
          className="spg-pills"
          style={
            { "--n": indexSegment } as CSSProperties
          }
        >
          <span className="spg-pills-indic" />

          {SEGMENTS.map((s) => (
            <button
              type="button"
              key={s.valeur}
              className={`spg-pill${
                segment === s.valeur ? " active" : ""
              }`}
              onClick={() => setSegment(s.valeur)}
            >
              {s.libelle}
              <small>{nombrePour(s.valeur)}</small>
            </button>
          ))}
        </div>
      </div>

      {/* Grille des sites */}
      <section className="spg-main">

        {erreur && (
          <div
            className="spg-erreur"
            role="alert"
          >
            {erreur}

            <button
              type="button"
              onClick={() => chargerSites()}
            >
              Réessayer
            </button>
          </div>
        )}

        {/* Chargement avec squelettes */}
        {chargement ? (
          <div
            className="spg-grille"
            aria-busy="true"
            aria-label="Chargement des sites"
          >
            {Array.from(
              { length: 6 },
              (_, i) => (
                <div
                  className="spg-squelette"
                  key={i}
                  style={indice(i)}
                >
                  <span className="l1" />
                  <span className="l2" />
                  <span className="l3" />
                </div>
              )
            )}
          </div>
        ) : visibles.length === 0 ? (
          <div className="spg-vide">
            <strong>Aucun site trouvé</strong>

            <p>
              Essayez un autre mot-clé ou changez de filtre,
              ou ajoutez un nouveau site.
            </p>
          </div>
        ) : (
          <div className="spg-grille">
            {visibles.map((s, i) => {
              const ouvertes =
                s.non_conformites_ouvertes ?? 0;

              return (
                <div
                  key={s.id}
                  className="spg-site"
                  style={indice(Math.min(i, 12))}
                  onClick={() => ouvrir("voir", s)}
                  onKeyDown={(e) => surTouche(e, s)}
                  role="button"
                  tabIndex={0}
                >
                  {/* En-tête de la carte */}
                  <div className="spg-site-haut">
                    <span className="spg-site-type">
                      {s.type_site_libelle}
                    </span>

                    <span
                      className={`spg-site-statut ${
                        s.est_actif ? "actif" : "inactif"
                      }`}
                    >
                      {s.est_actif ? "Suivi" : "Non suivi"}
                    </span>
                  </div>

                  {/* Informations principales */}
                  <div className="spg-site-corps">
                    <h3>{s.nom}</h3>

                    <p>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
                        <circle cx="12" cy="10" r="2.5" />
                      </svg>

                      {s.localisation}
                    </p>

                    {/* Badge du service */}
                    <ServiceBadge service={s.service} />

                    {s.partenaire_nom && (
                      <p className="spg-site-partenaire">
                        {s.partenaire_nom}
                      </p>
                    )}
                  </div>

                  {/* Pied de la carte */}
                  <div className="spg-site-pied">
                    <div>
                      <span>Dernier contrôle</span>

                      <strong>
                        {s.dernier_controle
                          ? formaterDate(s.dernier_controle)
                          : "Jamais"}
                      </strong>
                    </div>

                    <span
                      className={`spg-site-nc ${
                        ouvertes > 0 ? "alerte" : "ok"
                      }`}
                    >
                      {ouvertes} NC
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Fenêtre des statistiques */}
      <StatistiquesSites
        ouvert={statsOuvertes}
        sites={sites}
        onFermer={() => setStatsOuvertes(false)}
        onOuvrirSite={(site) =>
          ouvrir("voir", site)
        }
      />

      {/* Modale de création, détail et modification */}
      {panneau && (
        <Modale
          ouvert={ouvert}
          titre={titreModale}
          sousTitre={sousTitreModale}
          largeur={panneau.mode === "voir" ? 900 : 800}
          bloque={occupe}
          onDemandeFermer={retourListe}
          onSortie={apresSortie}
        >
          <div
            className="modale-anim"
            key={panneau.mode}
          >
            {/* Création */}
            {panneau.mode === "creer" && (
              <FormulaireSite
                types={types}
                partenaires={partenaires}
                onEnvoyer={async (d) => {
                  await creer(d);
                  retourListe();
                }}
                onAnnuler={retourListe}
              />
            )}

            {/* Modification */}
            {panneau.mode === "modifier" &&
              siteOuvert && (
                <FormulaireSite
                  site={siteOuvert}
                  types={types}
                  partenaires={partenaires}
                  onEnvoyer={(d) =>
                    modifier(siteOuvert.id, d)
                  }
                  onAnnuler={() => changerMode("voir")}
                />
              )}

            {/* Détails */}
            {panneau.mode === "voir" &&
              siteOuvert && (
                <DetailSite
                  site={siteOuvert}
                  onModifier={() =>
                    changerMode("modifier")
                  }
                  onChangerStatut={(actif) =>
                    changerStatut(siteOuvert, actif)
                  }
                  onFermer={retourListe}
                />
              )}
          </div>
        </Modale>
      )}

      {/* Écran d'attente central */}
      <AttenteCentre
        actif={occupe}
        libelle={libelleTache}
        succes={issue === "ok"}
      />
    </div>
  );
}
