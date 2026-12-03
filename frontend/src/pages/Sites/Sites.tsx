import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import BoutonRetour from "../../components/BoutonRetour";
import { messagesErreur } from "../Missions/outils";
import { extraireListe } from "../outilsListe";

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
type EtatSite = "valide" | "alerte" | "inactif";

const SEGMENTS: { valeur: Segment; libelle: string }[] = [
  { valeur: "actifs", libelle: "Suivis" },
  { valeur: "inactifs", libelle: "Non suivis" },
  { valeur: "tous", libelle: "Tous" },
];

const GROUPES: { id: string; titre: string; etats: EtatSite[] }[] = [
  { id: "surveiller", titre: "À surveiller", etats: ["alerte"] },
  { id: "valides", titre: "Suivis", etats: ["valide"] },
  { id: "inactifs", titre: "Non suivis", etats: ["inactif"] },
];

const DUREE_MINI_ATTENTE = 1300;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface EtatPanneau {
  mode: Exclude<ModePanneau, "voir">;
  site?: Site;
}

function etatDuSite(s: Site): EtatSite {
  if (!s.est_actif) return "inactif";
  if ((s.non_conformites_ouvertes ?? 0) > 0) return "alerte";
  return "valide";
}

function initialesSite(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function correspond(s: Site, segment: Segment): boolean {
  if (segment === "actifs") return s.est_actif;
  if (segment === "inactifs") return !s.est_actif;
  return true;
}

function diffuse(service: string | undefined, filtre: string): boolean {
  if (!filtre) return true;
  return service === filtre || service === "RADIO_TELEVISION";
}

// ---------- Icônes ----------

function Svg({ taille = 16, epaisseur = 2.4, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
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

function IconeEtatSite({ etat, taille = 14 }: { etat: EtatSite; taille?: number }) {
  return (
    <Svg taille={taille} epaisseur={2.6}>
      {etat === "valide" && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {etat === "alerte" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5M12 16h.01" />
        </>
      )}
      {etat === "inactif" && <path d="M6 12h12" />}
    </Svg>
  );
}

// ---------- Dynamic Island ----------

function IleSites({ alertes, chargement }: { alertes: Site[]; chargement: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && alertes.length > 0;
  const n = alertes.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? `${n} site${n > 1 ? "s" : ""} à surveiller`
      : "Aucun site à surveiller";

  return (
    <div className={`sit-ile${deploye ? " ouverte" : ""}`} onKeyDown={(e) => e.key === "Escape" && setOuverte(false)}>
      <button type="button" className="sit-ile-tete" onClick={() => setOuverte((o) => !o)} aria-expanded={deploye}>
        <span className={`sit-ile-point${n > 0 ? " alerte" : ""}`} aria-hidden="true" />
        <span key={texte} className="sit-ile-texte" role="status">
          {texte}
        </span>
        {n > 0 && <span className="sit-ile-chevron" aria-hidden="true" />}
      </button>

      <div className="sit-ile-corps">
        <ul>
          {alertes.map((s) => {
            const nc = s.non_conformites_ouvertes ?? 0;
            return (
              <li key={s.id}>
                <Link to={`?id=${s.id}`} onClick={() => setOuverte(false)}>
                  <span className="spg-photo" aria-hidden="true">
                    {initialesSite(s.nom)}
                  </span>
                  <strong>{s.nom}</strong>
                  <span>{nc > 0 ? `${nc} NC` : "Jamais contrôlé"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// ---------- Badge cliquable (identique à Rond dans ListeControleurs) ----------

function RondSite({ s, rang }: { s: Site; rang: number }) {
  const etat = etatDuSite(s);
  const ouvertes = s.non_conformites_ouvertes ?? 0;
  const libelle =
    etat === "inactif"
      ? "Non suivi"
      : etat === "alerte"
        ? `${ouvertes} NC`
        : "Suivi";

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={`?id=${s.id}`}
        className={`spg-rond spg-rond-${etat}`}
        aria-label={`${s.nom}, ${libelle}`}
        title={`${s.nom} · ${s.type_site_libelle} · ${s.localisation}`}
      >
        <span className="spg-rond-bande" aria-hidden="true" />
        <span className="spg-rond-cercle">
          <span className="spg-photo" aria-hidden="true">
            {initialesSite(s.nom)}
          </span>
          <span className={`spg-etat spg-etat-${etat}`} aria-hidden="true">
            <IconeEtatSite etat={etat} />
          </span>
        </span>
        <span className="spg-rond-nom">{s.nom}</span>
        <span className="spg-rond-sub">{s.localisation}</span>
        <span className="spg-rond-delai">{libelle}</span>
      </Link>
    </li>
  );
}

// ---------- La page ----------

export default function Sites() {
  const { utilisateur } = useAuth();
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const q = params.get("q");
  const idOuvert = params.get("id");

  const [sites, setSites] = useState<Site[]>([]);
  const [types, setTypes] = useState<Option[]>([]);
  const [partenaires, setPartenaires] = useState<Option[]>([]);

  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  const [segment, setSegment] = useState<Segment>("actifs");
  const [recherche, setRecherche] = useState(q ?? "");
  const [filtreType, setFiltreType] = useState("");
  const [filtreService, setFiltreService] = useState("");

  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [statsOuvertes, setStatsOuvertes] = useState(false);

  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const retourModale = useCallback(() => setOuvert(false), []);
  const apresSortie = useCallback(() => setPanneau(null), []);

  const chargerSites = useCallback(async (silencieux = false) => {
    try {
      const reponse = await api.get(URL_SITES);
      setSites(extraireListe<Site>(reponse.data));
      setErreur("");
    } catch {
      if (!silencieux) setErreur("Impossible de charger les sites.");
    } finally {
      if (!silencieux) setChargement(false);
    }
  }, []);

  const chargerReferentiels = useCallback(async () => {
    try {
      const [t, p] = await Promise.all([api.get(URL_TYPES), api.get(URL_PARTENAIRES)]);
      setTypes(extraireListe<{ id: number; libelle: string }>(t.data).map((x) => ({ id: x.id, libelle: x.libelle })));
      setPartenaires(extraireListe<{ id: number; nom: string }>(p.data).map((x) => ({ id: x.id, libelle: x.nom })));
    } catch {
      // Le formulaire affiche un message explicatif
    }
  }, []);

  useEffect(() => {
    chargerSites();
    chargerReferentiels();
  }, [chargerSites, chargerReferentiels]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

  useEffect(() => {
    if (q !== null) {
      setRecherche(q);
      setSegment("tous");
      setOuvert(false);
    }
  }, [q]);

  async function executer(libelle: string, action: () => Promise<void>, erreurParDefaut: string) {
    const debut = Date.now();
    setLibelleTache(libelle);
    setIssue("ok");
    setOccupe(true);
    try {
      await action();
      const reste = DUREE_MINI_ATTENTE - (Date.now() - debut);
      if (reste > 0) await pause(reste);
    } catch (e) {
      setIssue("echec");
      setErreur(messagesErreur(e, erreurParDefaut));
      throw e;
    } finally {
      setOccupe(false);
    }
  }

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

  async function modifier(id: number, donnees: DonneesSite) {
    await executer(
      "Enregistrement des modifications…",
      async () => {
        await api.patch(`${URL_SITES}${id}/`, donnees);
        await chargerSites(true);
      },
      "Le site n'a pas pu être modifié."
    );
  }

  async function changerStatut(site: Site, actif: boolean) {
    await executer(
      actif ? "Réactivation du site…" : "Désactivation du site…",
      async () => {
        await api.patch(`${URL_SITES}${site.id}/`, { est_actif: actif });
        await chargerSites(true);
      },
      "Le changement de statut a échoué."
    );
  }

  function ouvrirFormulaire(mode: "creer" | "modifier", site?: Site) {
    chargerReferentiels();
    setPanneau({ mode, site });
    setOuvert(true);
  }

  function reinitialiser() {
    setRecherche("");
    setSegment("actifs");
    setFiltreType("");
    setFiltreService("");
  }

  const courant = sites.find((s) => String(s.id) === idOuvert) ?? null;

  const siteEdition = panneau?.site
    ? sites.find((s) => s.id === panneau.site?.id) ?? panneau.site
    : undefined;

  const alertes = useMemo(
    () =>
      sites
        .filter((s) => (s.non_conformites_ouvertes ?? 0) > 0 || !s.dernier_controle)
        .sort((a, b) => (b.non_conformites_ouvertes ?? 0) - (a.non_conformites_ouvertes ?? 0)),
    [sites]
  );

  const terme = recherche.trim().toLowerCase();

  const visibles = useMemo(
    () =>
      sites.filter((s) => {
        if (!correspond(s, segment)) return false;
        if (filtreType && String(s.type_site) !== filtreType) return false;
        if (!diffuse(s.service, filtreService)) return false;
        if (!terme) return true;
        return [s.nom, s.localisation, s.type_site_libelle, s.partenaire_nom ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(terme);
      }),
    [sites, segment, filtreType, filtreService, terme]
  );

  const groupes = GROUPES.map((g) => ({
    ...g,
    membres: visibles.filter((s) => g.etats.includes(etatDuSite(s))),
  })).filter((g) => g.membres.length > 0);

  // Compteurs des segments en tenant compte de la recherche et des filtres type/service
  const nombrePour = (valeur: Segment) =>
    sites.filter((s) => {
      if (!correspond(s, valeur)) return false;
      if (filtreType && String(s.type_site) !== filtreType) return false;
      if (!diffuse(s.service, filtreService)) return false;
      if (!terme) return true;
      return [s.nom, s.localisation, s.type_site_libelle, s.partenaire_nom ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(terme);
    }).length;

  const filtresActifs =
    recherche.trim() !== "" ||
    segment !== "actifs" ||
    filtreType !== "" ||
    filtreService !== "";

  const prenom = utilisateur?.first_name || utilisateur?.username || "";
  const indexSegment = SEGMENTS.findIndex((s) => s.valeur === segment);
  const totalAlertes = alertes.length;

  let titreModale = "";
  let sousTitreModale: string | undefined;
  if (panneau?.mode === "creer") {
    titreModale = "Nouveau site";
    sousTitreModale = "Ajoutez un site au suivi.";
  } else if (panneau?.mode === "modifier" && siteEdition) {
    titreModale = "Modifier le site";
    sousTitreModale = siteEdition.nom;
  }

  return (
    <div className="spg-page">
      {idOuvert ? (
        <>
          <div className="sit-ile-zone">
            <IleSites alertes={alertes} chargement={chargement} />
          </div>
          <div className="sit-retour">
            <BoutonRetour vers={pathname} texte="Retour aux sites" />
          </div>
        </>
      ) : (
        <header className="spg-entete">
          <div className="spg-bulles" aria-hidden="true">
            <span className="spg-bulle spg-bulle-1" />
            <span className="spg-bulle spg-bulle-2" />
          </div>

          {/* Ligne 1 : Titre à gauche · Île au centre · Actions à droite */}
          <div className="spg-entete-haut">
            <div className="spg-entete-gauche">
              <h1 className="spg-titre">Sites</h1>
              {!chargement && !erreur && (
                <p className="spg-sous-titre">
                  {sites.length} site{sites.length > 1 ? "s" : ""} · Bonjour, {prenom}
                </p>
              )}
            </div>

            <div className="spg-topbar-right">
              {filtresActifs && (
                <button type="button" className="spg-btn-verre" onClick={reinitialiser}>
                  Réinitialiser
                </button>
              )}

              <button type="button" className="spg-btn-stats" onClick={() => setStatsOuvertes(true)}>
                <Svg taille={16} epaisseur={2.2}>
                  <path d="M3 3v18h18" />
                  <path d="M7 15v-4M12 15V7M17 15v-7" />
                </Svg>
                Statistiques
                {totalAlertes > 0 && <span className="spg-btn-stats-badge">{totalAlertes}</span>}
              </button>
            </div>
          </div>

          {/* Île centrée sous le titre */}
          <div className="sit-ile-zone">
            <IleSites alertes={alertes} chargement={chargement} />
          </div>

          {/* Ligne 2 : Segments + filtres service/type à gauche · Barre recherche + « + » à droite */}
          <div className="spg-toolbar">
            <div
              className="spg-pills"
              style={{ "--n": indexSegment } as CSSProperties}
              role="group"
              aria-label="Filtrer les sites par suivi"
            >
              <span className="spg-pills-indic" aria-hidden="true" />
              {SEGMENTS.map((s) => (
                <button
                  type="button"
                  key={s.valeur}
                  className={`spg-pill${segment === s.valeur ? " active" : ""}`}
                  aria-pressed={segment === s.valeur}
                  onClick={() => setSegment(s.valeur)}
                >
                  {s.libelle}
                  <small>{nombrePour(s.valeur)}</small>
                </button>
              ))}
            </div>

            <div className="spg-sous-filtres">
              <select
                className="lst-select"
                value={filtreService}
                onChange={(e) => setFiltreService(e.target.value)}
                aria-label="Filtrer par service"
              >
                <option value="">Tous les services</option>
                <option value="RADIO">Radio</option>
                <option value="TELEVISION">Télévision</option>
              </select>

              <select
                className="lst-select"
                value={filtreType}
                onChange={(e) => setFiltreType(e.target.value)}
                aria-label="Filtrer par type de site"
              >
                <option value="">Tous les types</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.libelle}
                  </option>
                ))}
              </select>
            </div>

            <div className="spg-barre">
              <label className="spg-recherche">
                <Svg taille={18} epaisseur={2}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </Svg>
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Nom, localisation, partenaire…"
                  aria-label="Rechercher un site"
                />
              </label>
              <button
                type="button"
                className="spg-ajouter"
                onClick={() => ouvrirFormulaire("creer")}
                aria-label="Nouveau site"
                title="Nouveau site"
              >
                <Svg taille={20} epaisseur={2.8}>
                  <path d="M12 5v14M5 12h14" />
                </Svg>
              </button>
            </div>
          </div>
        </header>
      )}

      {erreur && (
        <div className="spg-erreur" role="alert">
          {erreur}
          <button type="button" onClick={() => chargerSites()}>
            Réessayer
          </button>
        </div>
      )}

      {chargement ? (
        <div className="spg-squelettes" aria-busy="true" aria-label="Chargement des sites">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="spg-sq" />
          ))}
        </div>
      ) : idOuvert ? (
        courant ? (
          <DetailSite
            key={courant.id}
            site={courant}
            onModifier={() => ouvrirFormulaire("modifier", courant)}
            onChangerStatut={(actif) => changerStatut(courant, actif)}
          />
        ) : (
          !erreur && (
            <div className="spg-vide">
              <strong>Site introuvable</strong>
            </div>
          )
        )
      ) : groupes.length === 0 ? (
        !erreur && (
          <div className="spg-vide">
            <strong>Aucun site trouvé</strong>
            <p>Essayez un autre mot-clé ou changez de filtre, ou ajoutez un nouveau site.</p>
          </div>
        )
      ) : (
        groupes.map((g) => (
          <section key={g.id} className={`spg-groupe spg-groupe-${g.id}`}>
            <h2>
              {g.titre} <span>{g.membres.length}</span>
            </h2>
            <ul>
              {g.membres.map((s, i) => (
                <RondSite key={s.id} s={s} rang={i} />
              ))}
            </ul>
          </section>
        ))
      )}

      <StatistiquesSites
        ouvert={statsOuvertes}
        sites={sites}
        onFermer={() => setStatsOuvertes(false)}
        onOuvrirSite={(site) => {
          setStatsOuvertes(false);
          setParams({ id: String(site.id) });
        }}
      />

      {panneau && (
        <Modale
          ouvert={ouvert}
          titre={titreModale}
          sousTitre={sousTitreModale}
          largeur={840}
          bloque={occupe}
          onDemandeFermer={retourModale}
          onSortie={apresSortie}
        >
          <div className="modale-anim" key={panneau.mode}>
            {panneau.mode === "creer" && (
              <FormulaireSite
                types={types}
                partenaires={partenaires}
                onEnvoyer={async (d) => {
                  await creer(d);
                  retourModale();
                }}
                onAnnuler={retourModale}
              />
            )}

            {panneau.mode === "modifier" && siteEdition && (
              <FormulaireSite
                site={siteEdition}
                types={types}
                partenaires={partenaires}
                onEnvoyer={async (d) => {
                  await modifier(siteEdition.id, d);
                  retourModale();
                }}
                onAnnuler={retourModale}
              />
            )}
          </div>
        </Modale>
      )}

      <AttenteCentre
        actif={occupe}
        libelle={libelleTache}
        succes={issue === "ok"}
      />
    </div>
  );
}