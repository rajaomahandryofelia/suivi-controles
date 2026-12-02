import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";

import Notification from "../../components/layout/Notification";
import ServiceBadge from "../../components/ServiceBadge";

import type { Utilisateur } from "../../types";

import Modale from "../Sites/Modale";
import ClotureMission from "./ClotureMission";
import DetailMission from "./DetailMission";
import FicheMission from "./FicheMission";
import FormulaireGrille from "./FormulaireGrille";
import FormulaireAttribution from "./FormulaireAttribution";
import type { DonneesAttribution } from "./FormulaireAttribution";
import FormulaireMission from "./FormulaireMission";
import {
  SEGMENTS,
  correspond,
  creneauCourt,
  echeanceDe,
  formaterDate,
  formaterHeure,
  joursDeRetard,
  nomComplet,
  rangDe,
} from "./outils";
import { libelleOuverture, missionOuverte as grilleOuverte } from "./horaire";
import type { DonneesMission, Mission, ModePanneau, Modele, Site } from "./types";
import "../Sites/Sites.css";
import "./Missions.css";
import "./Horaire.css";
import "./Creneau.css";
import "./Grille.css";
import "./PageMissions.css";

interface EtatPanneau {
  mode: ModePanneau;
  mission?: Mission;
}

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

// Animation progressive des cartes
const indice = (i: number) => ({ "--i": i }) as CSSProperties;

// Une ligne de la liste : une mission (un ou plusieurs sites) ou une ancienne mission isolée
interface Ligne {
  cle: string;
  // Représente toute la mission : mêmes date et contrôleur, état d'ensemble
  resume: Mission;
  membres: Mission[];
}

type MissionRangee = Mission & { ordre_dans_tournee?: number | null };

// Le service d'une mission à plusieurs sites : radio, télévision, ou les deux
function serviceDe(membres: Mission[]): string | undefined {
  const services = membres.map((m) => m.site_service).filter(Boolean);
  if (services.length === 0) return undefined;
  const radio = services.some((s) => s === "RADIO" || s === "RADIO_TELEVISION");
  const television = services.some((s) => s === "TELEVISION" || s === "RADIO_TELEVISION");
  if (radio && television) return "RADIO_TELEVISION";
  return radio ? "RADIO" : "TELEVISION";
}

// Réunit les sites d'une même mission : une seule ligne au lieu d'une par site
function regrouper(missions: Mission[]): Ligne[] {
  const parMission = new Map<number, MissionRangee[]>();
  const lignes: Ligne[] = [];

  for (const m of missions as MissionRangee[]) {
    if (m.tournee) {
      const liste = parMission.get(m.tournee) ?? [];
      liste.push(m);
      parMission.set(m.tournee, liste);
    } else {
      lignes.push({ cle: `m${m.id}`, resume: m, membres: [m] });
    }
  }

  parMission.forEach((membres, id) => {
    membres.sort((a, b) => (a.ordre_dans_tournee ?? 0) - (b.ordre_dans_tournee ?? 0));
    const premier = membres[0];
    const statuts = new Set(membres.map((m) => m.statut));

    // Même règle que le backend : toutes planifiées, toutes clôturées, sinon en cours
    let statut = "EN_COURS";
    let libelle = "En cours";
    if (statuts.size === 1 && statuts.has("PLANIFIEE")) {
      statut = "PLANIFIEE";
      libelle = "Planifiée";
    } else if (statuts.size === 1 && statuts.has("CLOTUREE")) {
      statut = "CLOTUREE";
      libelle = "Clôturée";
    }

    lignes.push({
      cle: `t${id}`,
      membres,
      resume: {
        ...premier,
        statut,
        statut_libelle: libelle,
        site_nom: membres.length > 1 ? `${membres.length} sites` : premier.site_nom,
        site_localisation: membres.map((m) => m.site_nom).join(" · "),
        site_service: serviceDe(membres),
      },
    });
  });

  return lignes;
}

export default function Missions() {
  const { estDirecteur } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // Lien venant du registre « Ordres délivrés » : /missions?mission=ID
  const [parametres, setParametres] = useSearchParams();
  const missionDemandee = parametres.get("mission");
  // Lien venant du registre pour une mission à plusieurs sites : /missions?tournee=ID
  const tourneeDemandee = parametres.get("tournee");
  // Lien « Remplir la grille » de l'accueil du contrôleur : /missions?mission=ID&action=grille
  const actionDemandee = parametres.get("action");

  const [missions, setMissions] = useState<Mission[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [modeles, setModeles] = useState<Modele[]>([]);
  const [controleurs, setControleurs] = useState<Utilisateur[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [segment, setSegment] = useState("");
  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [notification, setNotification] = useState<EtatNotification | null>(null);

  const aujourdhui = new Date().toLocaleDateString("sv-SE");

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);
  const [ouvert, setOuvert] = useState(false);
  // Ferme la fenêtre en jouant son animation de sortie, puis la retire
  const fermerPanneau = useCallback(() => setOuvert(false), []);
  const apresSortie = useCallback(() => setPanneau(null), []);

  // ---- Chargement des données (synchronisées avec le backend) ----

  const chargerMissions = useCallback(async (silencieux = false) => {
    try {
      const reponse = await api.get("/controles/missions/");
      setMissions(reponse.data);
      setErreur("");
    } catch {
      if (!silencieux) setErreur("Impossible de charger les missions.");
    } finally {
      if (!silencieux) setChargement(false);
    }
  }, []);

  const chargerReferentiels = useCallback(async () => {
    if (!estDirecteur) return;
    try {
      const [s, m, c] = await Promise.all([
        api.get("/referentiels/sites/"),
        api.get("/referentiels/modeles-grille/"),
        api.get("/auth/controleurs/"),
      ]);
      setSites((s.data as Site[]).filter((x) => x.est_actif));
      setModeles((m.data as Modele[]).filter((x) => x.est_actif));
      setControleurs(c.data);
    } catch {
      // Silencieux : la liste des missions reste utilisable
    }
  }, [estDirecteur]);

  useEffect(() => {
    chargerMissions();
    chargerReferentiels();
  }, [chargerMissions, chargerReferentiels]);

  // Rafraîchissement automatique : toutes les 30 s et au retour sur l'onglet
  useEffect(() => {
    const rafraichir = () => {
      if (document.visibilityState === "visible") chargerMissions(true);
    };
    const minuteur = window.setInterval(rafraichir, 30000);
    document.addEventListener("visibilitychange", rafraichir);
    window.addEventListener("focus", rafraichir);
    return () => {
      window.clearInterval(minuteur);
      document.removeEventListener("visibilitychange", rafraichir);
      window.removeEventListener("focus", rafraichir);
    };
  }, [chargerMissions]);

  // ---- Opérations (CRUD) ----

  // Une mission = un contrôleur, un créneau et un ou plusieurs sites, attribués en une action
  async function creer(donnees: DonneesAttribution) {
    await api.post("/controles/missions/attribuer/", donnees);
    const controleur = controleurs.find((c) => c.id === donnees.controleur);
    const nombre = donnees.etapes.length;
    notifier(
      "succes",
      `La mission de ${nombre} site${nombre > 1 ? "s" : ""} a été attribuée. ${
        controleur ? nomComplet(controleur) : "Le contrôleur"
      } a été notifié.`
    );
    await chargerMissions(true);
  }

  async function modifier(id: number, donnees: DonneesMission) {
    const reponse = await api.patch(`/controles/missions/${id}/`, donnees);
    notifier("succes", "La mission a été modifiée. Le contrôleur a été notifié.");
    setPanneau((p) => (p ? { ...p, mode: "voir", mission: reponse.data } : p));
    await chargerMissions(true);
  }

  async function supprimer(id: number) {
    await api.delete(`/controles/missions/${id}/`);
    notifier("succes", "La mission a été supprimée. Le contrôleur a été notifié.");
    await chargerMissions(true);
  }

  // ---- Panneau ----

  function ouvrir(mode: ModePanneau, mission?: Mission) {
    if (mode === "creer" || mode === "modifier") chargerReferentiels();
    setPanneau({ mode, mission });
    setOuvert(true);
  }

  function changerMode(mode: ModePanneau) {
    if (mode === "modifier") chargerReferentiels();
    setPanneau((p) => (p ? { ...p, mode } : p));
  }

  // Ouvre la grille ou la clôture d'un site précis de la mission affichée
  function choisirEtape(mode: ModePanneau, etape: Mission) {
    setPanneau((p) => (p ? { ...p, mode, mission: etape } : p));
  }

  function surTouche(e: KeyboardEvent<HTMLElement>, mission: Mission) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ouvrir("voir", mission);
    }
  }

  // Arrivée depuis le tableau de bord (bouton « Nouvelle mission ») : le formulaire s'ouvre directement
  useEffect(() => {
    if (estDirecteur && (location.state as { creer?: boolean } | null)?.creer) {
      ouvrir("creer");
      // On efface la demande : un rechargement de la page ne rouvre pas le formulaire
      navigate(location.pathname, { replace: true, state: null });
    }
    // Une seule fois, à l'arrivée sur la page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Arrivée depuis le registre des ordres (/missions?mission=ID) : le détail de la mission s'ouvre
  useEffect(() => {
    if (chargement || (!missionDemandee && !tourneeDemandee)) return;
    // Le chargement a échoué : le message d'erreur de la page suffit, on garde le lien tel quel
    if (erreur) return;

    const id = Number(missionDemandee ?? tourneeDemandee);
    const trouvee = Number.isInteger(id)
      ? missionDemandee
        ? missions.find((m) => m.id === id)
        : missions.find((m) => m.tournee === id)
      : undefined;
    if (trouvee) {
      // Le contrôleur arrive pour remplir la grille : on l'ouvre directement si c'est possible
      const versGrille =
        actionDemandee === "grille" && !estDirecteur && trouvee.statut === "EN_COURS" && grilleOuverte(trouvee);
      ouvrir(versGrille ? "grille" : "voir", trouvee);
    } else {
      notifier("erreur", "Cette mission est introuvable.");
    }
    // On retire le paramètre : un rechargement de la page ne rouvre pas la mission
    setParametres({}, { replace: true });
    // `ouvrir` change à chaque rendu : on ne réagit qu'aux données utiles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargement, erreur, missionDemandee, tourneeDemandee, actionDemandee, missions]);

  // La mission affichée dans le panneau suit toujours la dernière version reçue
  const missionOuverte = panneau?.mission
    ? missions.find((m) => m.id === panneau.mission?.id) ?? panneau.mission
    : undefined;

  let titrePanneau = "";
  let sousTitrePanneau: string | undefined;
  if (panneau?.mode === "creer") {
    titrePanneau = "Nouvelle mission";
    sousTitrePanneau = "Attribuez un ou plusieurs sites à un contrôleur, sur un même créneau";
  } else if (panneau?.mode === "modifier" && missionOuverte) {
    titrePanneau = "Modifier la mission";
    sousTitrePanneau = missionOuverte.site_nom;
  } else if (panneau?.mode === "grille" && missionOuverte) {
    titrePanneau = "Grille de contrôle";
    sousTitrePanneau = `${missionOuverte.site_nom} · ${missionOuverte.modele_grille_nom}`;
  } else if (panneau?.mode === "cloture" && missionOuverte) {
    titrePanneau = "Clôturer la mission";
    sousTitrePanneau = missionOuverte.site_nom;
  } else if (missionOuverte) {
    const heure = formaterHeure(missionOuverte.heure_prevue);
    const quand = `${formaterDate(missionOuverte.date_prevue)}${heure ? ` à ${heure}` : ""}`;
    if (missionOuverte.tournee) {
      // Une mission à un ou plusieurs sites : la fiche réunit tout
      titrePanneau = `Mission du ${quand}`;
      sousTitrePanneau = missionOuverte.controleur_nom;
    } else {
      titrePanneau = missionOuverte.site_nom;
      sousTitrePanneau = `Mission du ${quand}`;
    }
  }

  // ---- Filtrage et tri ----

  // Une ligne par mission : les sites d'une même mission sont réunis
  const lignes = useMemo(() => regrouper(missions), [missions]);

  const nombrePour = (valeur: string) =>
    lignes.filter((l) => correspond(l.resume, valeur, aujourdhui)).length;

  const visibles = lignes
    .filter((l) => correspond(l.resume, segment, aujourdhui))
    .sort((la, lb) => {
      const a = la.resume;
      const b = lb.resume;
      const ra = rangDe(a, aujourdhui);
      const rb = rangDe(b, aujourdhui);
      if (ra !== rb) return ra - rb;
      const heureA = a.heure_prevue ?? "";
      const heureB = b.heure_prevue ?? "";
      // Les clôturées : la plus récente en premier ; les autres : la plus ancienne d'abord
      return ra === 4
        ? b.date_prevue.localeCompare(a.date_prevue) || heureB.localeCompare(heureA)
        : a.date_prevue.localeCompare(b.date_prevue) || heureA.localeCompare(heureB);
    });

  const ilYADesRetards = nombrePour("RETARD") > 0;
  const indexSegment = Math.max(
    0,
    SEGMENTS.findIndex((s) => s.valeur === segment)
  );
  const nombreMissions = lignes.length;

  return (
    <div className="mpg-page">
      {/* En-tête */}
      <header className="mpg-topbar">
        <div className="mpg-topbar-left">
          <div className="mpg-pastille">
            <span className="mpg-dot" />
            Suivi en direct · {nombreMissions} mission{nombreMissions > 1 ? "s" : ""}
          </div>

          <h1 className="mpg-titre">{estDirecteur ? "Missions" : "Mes missions"}</h1>

          <p className="mpg-sous-titre">
            {estDirecteur
              ? "Attribuez les missions de contrôle, suivez leur avancement et clôturez-les."
              : "Retrouvez les missions qui vous sont confiées et remplissez vos grilles de contrôle."}
          </p>
        </div>

        {estDirecteur && (
          <div className="mpg-topbar-right">
            <button type="button" className="mpg-btn-primaire" onClick={() => ouvrir("creer")}>
              Nouvelle mission
              <span className="mpg-btn-icone">
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
            </button>
          </div>
        )}
      </header>

      {erreur && (
        <div className="mpg-erreur" role="alert">
          {erreur}
        </div>
      )}

      {/* Filtres : pilules à curseur glissant */}
      <div className="mpg-toolbar" style={indice(1)}>
        <div
          className="mpg-pills"
          role="group"
          aria-label="Filtrer les missions"
          style={{ "--n": indexSegment, "--nb": SEGMENTS.length } as CSSProperties}
        >
          <span className="mpg-pills-indic" aria-hidden="true" />

          {SEGMENTS.map((s) => {
            const nombre = nombrePour(s.valeur);
            return (
              <button
                key={s.valeur}
                type="button"
                aria-pressed={segment === s.valeur}
                className={`mpg-pill${segment === s.valeur ? " active" : ""}`}
                onClick={() => setSegment(s.valeur)}
                title={`${nombre} mission${nombre > 1 ? "s" : ""}`}
              >
                {s.libelle}
                <small>{nombre}</small>
                {s.valeur === "RETARD" && ilYADesRetards && (
                  <span className="mpg-point" aria-label="Il y a des missions en retard" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <section className="mpg-main">
        {chargement ? (
          <div className="mpg-grille" aria-busy="true" aria-label="Chargement des missions">
            {Array.from({ length: 6 }, (_, i) => (
              <div className="mpg-squelette" key={i} style={indice(i)}>
                <span className="l1" />
                <span className="l2" />
                <span className="l3" />
              </div>
            ))}
          </div>
        ) : visibles.length === 0 ? (
          <div className="mpg-vide">
            <strong>Aucune mission trouvée</strong>
            <p>
              {missions.length === 0
                ? estDirecteur
                  ? "Aucune mission pour l'instant. Cliquez sur « Nouvelle mission »."
                  : "Aucune mission ne vous est confiée pour l'instant."
                : "Aucune mission dans cette catégorie."}
            </p>
          </div>
        ) : (
          <div className="mpg-grille">
            {visibles.map((l, i) => {
              const m = l.resume;
              const ech = echeanceDe(m, aujourdhui);
              const jours = ech === "retard" ? joursDeRetard(m.date_prevue, aujourdhui) : 0;
              const creneau = creneauCourt(m);
              return (
                <div
                  key={l.cle}
                  className={`mpg-carte${ech === "retard" || ech === "aujourdhui" ? ` ${ech}` : ""}`}
                  style={indice(Math.min(i, 12))}
                  role="button"
                  tabIndex={0}
                  onClick={() => ouvrir("voir", m)}
                  onKeyDown={(e) => surTouche(e, m)}
                >
                  {/* En-tête de la carte : date et statut */}
                  <div className="mpg-carte-haut">
                    <span className="mpg-date">
                      {formaterDate(m.date_prevue)}
                      {creneau && <small>{creneau}</small>}
                    </span>

                    <span className={`mpg-statut ${m.statut}`}>{m.statut_libelle}</span>
                  </div>

                  {(ech === "retard" || ech === "aujourdhui") && (
                    <div className="mpg-echeances">
                      {ech === "retard" && (
                        <span className="mpg-echeance retard">
                          En retard de {jours} jour{jours > 1 ? "s" : ""}
                        </span>
                      )}
                      {ech === "aujourdhui" && <span className="mpg-echeance aujourdhui">Aujourd'hui</span>}
                    </div>
                  )}

                  {/* Informations principales */}
                  <div className="mpg-carte-corps">
                    <h3>{m.site_nom}</h3>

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
                      {m.site_localisation}
                    </p>

                    <ServiceBadge service={m.site_service} />

                    {estDirecteur && <p className="mpg-carte-controleur">{m.controleur_nom}</p>}
                  </div>

                  {/* Pied de la carte : grille et action */}
                  <div className="mpg-carte-pied">
                    <div>
                      <span>Grille</span>
                      <strong>{l.membres.length > 1 ? "Selon le site" : m.modele_grille_nom}</strong>
                    </div>

                    {!estDirecteur && m.statut === "PLANIFIEE" && (
                      <span className="mis-ouverture">{libelleOuverture(m)}</span>
                    )}
                    {!estDirecteur && m.statut === "EN_COURS" && grilleOuverte(m) && (
                      <button
                        type="button"
                        className="mpg-bouton"
                        onClick={(e) => {
                          e.stopPropagation();
                          // Un seul site : la grille s'ouvre directement ; sinon la fiche de la mission
                          if (l.membres.length === 1) {
                            ouvrir("grille", l.membres[0]);
                          } else {
                            ouvrir("voir", m);
                          }
                        }}
                      >
                        {l.membres.length === 1 ? "Remplir la grille" : "Ouvrir la mission"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Fenêtre : création, détail, modification, grille, clôture */}
      {panneau && (
        <Modale
          ouvert={ouvert}
          titre={titrePanneau}
          sousTitre={sousTitrePanneau}
          largeur={
            panneau.mode === "voir" || panneau.mode === "grille" || panneau.mode === "cloture" ? 900 : 800
          }
          onDemandeFermer={fermerPanneau}
          onSortie={apresSortie}
        >
          <div className="modale-anim mpg-vue" key={panneau.mode}>
            {panneau.mode === "creer" && (
              <FormulaireAttribution
                sites={sites}
                modeles={modeles}
                controleurs={controleurs}
                aujourdhui={aujourdhui}
                onEnvoyer={async (donnees) => {
                  await creer(donnees);
                  fermerPanneau();
                }}
                onAnnuler={fermerPanneau}
              />
            )}

            {panneau.mode === "modifier" && missionOuverte && (
              <FormulaireMission
                mission={missionOuverte}
                sites={sites}
                modeles={modeles}
                controleurs={controleurs}
                aujourdhui={aujourdhui}
                onEnvoyer={(donnees) => modifier(missionOuverte.id, donnees)}
                onAnnuler={() => changerMode("voir")}
              />
            )}

            {panneau.mode === "voir" && missionOuverte && missionOuverte.tournee && (
              <FicheMission
                tourneeId={missionOuverte.tournee}
                estDirecteur={estDirecteur}
                onRemplir={(etape) => choisirEtape("grille", etape)}
                onCloturer={(etape) => choisirEtape("cloture", etape)}
                onNotifier={notifier}
                onChange={() => chargerMissions(true)}
                onFermer={fermerPanneau}
              />
            )}

            {panneau.mode === "voir" && missionOuverte && !missionOuverte.tournee && (
              <DetailMission
                mission={missionOuverte}
                estDirecteur={estDirecteur}
                aujourdhui={aujourdhui}
                onRemplir={() => changerMode("grille")}
                onCloturer={() => changerMode("cloture")}
                onModifier={() => changerMode("modifier")}
                onSupprimer={async () => {
                  await supprimer(missionOuverte.id);
                  fermerPanneau();
                }}
                onFermer={fermerPanneau}
                onNotifier={notifier}
                onActualiser={() => chargerMissions(true)}
              />
            )}

            {panneau.mode === "grille" && missionOuverte && (
              <FormulaireGrille
                mission={missionOuverte}
                onNotifier={notifier}
                onRetour={() => changerMode("voir")}
                onCloturer={() => changerMode("cloture")}
              />
            )}

            {panneau.mode === "cloture" && missionOuverte && (
              <ClotureMission
                mission={missionOuverte}
                onNotifier={notifier}
                onRetour={() => changerMode("voir")}
                onRemplir={() => changerMode("grille")}
                onTerminee={() => chargerMissions(true)}
                onFermer={fermerPanneau}
              />
            )}
          </div>
        </Modale>
      )}

      {notification && (
        <Notification
          key={notification.cle}
          type={notification.type}
          texte={notification.texte}
          onFermer={fermerNotification}
        />
      )}
    </div>
  );
}