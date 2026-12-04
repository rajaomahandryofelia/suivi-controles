import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import BoutonRetour from "../../components/BoutonRetour";
import Notification from "../../components/layout/Notification";
import type { Utilisateur } from "../../types";

import Modale from "../Sites/Modale";
import ClotureMission from "./ClotureMission";
import DetailMission from "./DetailMission";
import FicheMission from "./FicheMission";
import FormulaireGrille from "./FormulaireGrille";
import FormulaireAttribution from "./FormulaireAttribution";
import type { DonneesAttribution } from "./FormulaireAttribution";
import {
  SEGMENTS,
  correspond,
  echeanceDe,
  formaterDate,
  joursDeRetard,
  nomComplet,
  rangDe,
} from "./outils";
import { missionOuverte as grilleOuverte } from "./horaire";
import type { DonneesMission, Mission, Modele, Site } from "./types";
import "../Sites/Sites.css";
import "./Missions.css";
import "./Horaire.css";
import "./Creneau.css";
import "./Grille.css";
import "./PageMissions.css";

type ModeModale = "creer" | "grille" | "cloture";

interface EtatModale {
  mode: ModeModale;
  mission?: Mission;
}

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

interface Ligne {
  cle: string;
  resume: Mission;
  membres: Mission[];
}

type MissionRangee = Mission & { ordre_dans_tournee?: number | null };

function initialesSite(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function serviceDe(membres: Mission[]): string | undefined {
  const services = membres.map((m) => m.site_service).filter(Boolean);
  if (services.length === 0) return undefined;
  const radio = services.some((s) => s === "RADIO" || s === "RADIO_TELEVISION");
  const television = services.some((s) => s === "TELEVISION" || s === "RADIO_TELEVISION");
  if (radio && television) return "RADIO_TELEVISION";
  return radio ? "RADIO" : "TELEVISION";
}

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

function Svg({ taille = 16, epaisseur = 2.4, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={epaisseur} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function IconeEtatMission({ etat }: { etat: "valide" | "retard" | "planifiee" | "cloturee" }) {
  return (
    <Svg taille={14} epaisseur={2.6}>
      {etat === "cloturee" && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {etat === "valide" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {etat === "planifiee" && <path d="M5 12h14" />}
      {etat === "retard" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5M12 16h.01" />
        </>
      )}
    </Svg>
  );
}

// ---------- Dynamic Island ----------

function IleMissions({
  retards,
  chargement,
  aujourdhui,
}: {
  retards: Ligne[];
  chargement: boolean;
  aujourdhui: string;
}) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && retards.length > 0;
  const n = retards.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? `${n} mission${n > 1 ? "s" : ""} en retard`
      : "Aucune mission en retard";

  return (
    <div className={`mpg-ile${deploye ? " ouverte" : ""}`} onKeyDown={(e) => e.key === "Escape" && setOuverte(false)}>
      <button type="button" className="mpg-ile-tete" onClick={() => setOuverte((o) => !o)} aria-expanded={deploye}>
        <span className={`mpg-ile-point${n > 0 ? " alerte" : ""}`} aria-hidden="true" />
        <span key={texte} className="mpg-ile-texte" role="status">
          {texte}
        </span>
        {n > 0 && <span className="mpg-ile-chevron" aria-hidden="true" />}
      </button>

      <div className="mpg-ile-corps">
        <ul>
          {retards.map((l) => {
            const m = l.resume;
            const j = joursDeRetard(m.date_prevue, aujourdhui);
            return (
              <li key={l.cle}>
                <Link to={`?id=${l.cle}`} onClick={() => setOuverte(false)}>
                  <span className="mpg-photo" aria-hidden="true">
                    {initialesSite(m.site_nom)}
                  </span>
                  <strong>{m.site_nom}</strong>
                  <span>{j} j de retard</span>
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

function RondMission({
  ligne,
  rang,
  aujourdhui,
}: {
  ligne: Ligne;
  rang: number;
  aujourdhui: string;
}) {
  const m = ligne.resume;
  const ech = echeanceDe(m, aujourdhui);
  const jours = ech === "retard" ? joursDeRetard(m.date_prevue, aujourdhui) : 0;

  const etat: "valide" | "retard" | "planifiee" | "cloturee" =
    ech === "retard"
      ? "retard"
      : m.statut === "CLOTUREE"
        ? "cloturee"
        : m.statut === "EN_COURS" || ech === "aujourdhui"
          ? "valide"
          : "planifiee";

  const pilule =
    ech === "retard"
      ? `Retard ${jours} j`
      : ech === "aujourdhui"
        ? "Aujourd'hui"
        : m.statut === "CLOTUREE"
          ? "Clôturée"
          : formaterDate(m.date_prevue);

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={`?id=${ligne.cle}`}
        className={`mpg-rond mpg-rond-${etat}`}
        aria-label={`${m.site_nom}, ${m.statut_libelle}`}
        title={`${m.site_nom} · ${m.controleur_nom} · ${formaterDate(m.date_prevue)}`}
      >
        <span className="mpg-rond-bande" aria-hidden="true" />
        <span className="mpg-rond-cercle">
          <span className="mpg-photo" aria-hidden="true">
            {initialesSite(m.site_nom)}
          </span>
          <span className={`mpg-etat mpg-etat-${etat}`} aria-hidden="true">
            <IconeEtatMission etat={etat} />
          </span>
        </span>
        <span className="mpg-rond-nom">{m.site_nom}</span>
        <span className="mpg-rond-delai">{pilule}</span>
      </Link>
    </li>
  );
}

// ---------- Page ----------

export default function Missions() {
  const { estDirecteur } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [parametres, setParametres] = useSearchParams();

  const idOuvert = parametres.get("id");
  const missionDemandee = parametres.get("mission");
  const tourneeDemandee = parametres.get("tournee");
  const actionDemandee = parametres.get("action");

  const [missions, setMissions] = useState<Mission[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [modeles, setModeles] = useState<Modele[]>([]);
  const [controleurs, setControleurs] = useState<Utilisateur[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [segment, setSegment] = useState("");
  const [recherche, setRecherche] = useState("");
  const [modale, setModale] = useState<EtatModale | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [notification, setNotification] = useState<EtatNotification | null>(null);

  const aujourdhui = new Date().toLocaleDateString("sv-SE");

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);

  const fermerModale = useCallback(() => setOuvert(false), []);
  const apresSortie = useCallback(() => setModale(null), []);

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
      // Silencieux
    }
  }, [estDirecteur]);

  useEffect(() => {
    chargerMissions();
    chargerReferentiels();
  }, [chargerMissions, chargerReferentiels]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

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
    await api.patch(`/controles/missions/${id}/`, donnees);
    notifier("succes", "La mission a été modifiée. Le contrôleur a été notifié.");
    await chargerMissions(true);
  }

  async function supprimer(id: number) {
    await api.delete(`/controles/missions/${id}/`);
    notifier("succes", "La mission a été supprimée. Le contrôleur a été notifié.");
    await chargerMissions(true);
    navigate(location.pathname);
  }

  function ouvrirModale(mode: ModeModale, mission?: Mission) {
    if (mode === "creer") chargerReferentiels();
    setModale({ mode, mission });
    setOuvert(true);
  }

  useEffect(() => {
    if (estDirecteur && (location.state as { creer?: boolean } | null)?.creer) {
      ouvrirModale("creer");
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lignes = useMemo(() => regrouper(missions), [missions]);

  useEffect(() => {
    if (chargement || (!missionDemandee && !tourneeDemandee) || erreur) return;

    const id = Number(missionDemandee ?? tourneeDemandee);
    const ligneTrouvee = Number.isInteger(id)
      ? missionDemandee
        ? lignes.find((l) => l.membres.some((m) => m.id === id))
        : lignes.find((l) => l.cle === `t${id}`)
      : undefined;

    if (ligneTrouvee) {
      const etape = missionDemandee
        ? ligneTrouvee.membres.find((m) => m.id === id) ?? ligneTrouvee.resume
        : ligneTrouvee.resume;
      setParametres({ id: ligneTrouvee.cle }, { replace: true });
      if (actionDemandee === "grille" && !estDirecteur && etape.statut === "EN_COURS" && grilleOuverte(etape)) {
        ouvrirModale("grille", etape);
      }
    } else {
      notifier("erreur", "Cette mission est introuvable.");
      setParametres({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargement, erreur, missionDemandee, tourneeDemandee, actionDemandee, lignes]);

  const ligneOuverte = idOuvert ? lignes.find((l) => l.cle === idOuvert) ?? null : null;

  const terme = recherche.trim().toLowerCase();
  const lignesFiltreTexte = useMemo(() => {
    if (!terme) return lignes;
    return lignes.filter((l) => {
      const m = l.resume;
      return [m.site_nom, m.site_localisation, m.controleur_nom, m.modele_grille_nom]
        .join(" ")
        .toLowerCase()
        .includes(terme);
    });
  }, [lignes, terme]);

  const nombrePour = (valeur: string) =>
    lignesFiltreTexte.filter((l) => correspond(l.resume, valeur, aujourdhui)).length;

  const visibles = useMemo(
    () =>
      lignesFiltreTexte
        .filter((l) => correspond(l.resume, segment, aujourdhui))
        .sort((la, lb) => {
          const a = la.resume;
          const b = lb.resume;
          const ra = rangDe(a, aujourdhui);
          const rb = rangDe(b, aujourdhui);
          if (ra !== rb) return ra - rb;
          const heureA = a.heure_prevue ?? "";
          const heureB = b.heure_prevue ?? "";
          return ra === 4
            ? b.date_prevue.localeCompare(a.date_prevue) || heureB.localeCompare(heureA)
            : a.date_prevue.localeCompare(b.date_prevue) || heureA.localeCompare(heureB);
        }),
    [lignesFiltreTexte, segment, aujourdhui]
  );

  const groupes = [
    {
      id: "surveiller",
      titre: "En retard",
      membres: visibles.filter((l) => echeanceDe(l.resume, aujourdhui) === "retard"),
    },
    {
      id: "encours",
      titre: "Aujourd'hui & En cours",
      membres: visibles.filter(
        (l) =>
          echeanceDe(l.resume, aujourdhui) !== "retard" &&
          (echeanceDe(l.resume, aujourdhui) === "aujourdhui" || l.resume.statut === "EN_COURS")
      ),
    },
    {
      id: "planifiees",
      titre: "Planifiées",
      membres: visibles.filter(
        (l) =>
          echeanceDe(l.resume, aujourdhui) !== "retard" &&
          echeanceDe(l.resume, aujourdhui) !== "aujourdhui" &&
          l.resume.statut === "PLANIFIEE"
      ),
    },
    {
      id: "cloturees",
      titre: "Clôturées",
      membres: visibles.filter(
        (l) =>
          echeanceDe(l.resume, aujourdhui) !== "retard" &&
          echeanceDe(l.resume, aujourdhui) !== "aujourdhui" &&
          l.resume.statut === "CLOTUREE"
      ),
    },
  ].filter((g) => g.membres.length > 0);

  const retards = useMemo(
    () =>
      lignes
        .filter((l) => echeanceDe(l.resume, aujourdhui) === "retard")
        .sort((a, b) => a.resume.date_prevue.localeCompare(b.resume.date_prevue)),
    [lignes, aujourdhui]
  );

  const ilYADesRetards = retards.length > 0;
  const indexSegment = Math.max(
    0,
    SEGMENTS.findIndex((s) => s.valeur === segment)
  );
  const nombreMissions = lignes.length;

  let titreModale = "";
  let sousTitreModale: string | undefined;
  if (modale?.mode === "creer") {
    titreModale = "Nouvelle mission";
    sousTitreModale = "Attribuez un ou plusieurs sites à un contrôleur, sur un même créneau";
  } else if (modale?.mode === "grille" && modale.mission) {
    titreModale = "Grille de contrôle";
    sousTitreModale = `${modale.mission.site_nom} · ${modale.mission.modele_grille_nom}`;
  } else if (modale?.mode === "cloture" && modale.mission) {
    titreModale = "Clôturer la mission";
    sousTitreModale = modale.mission.site_nom;
  }

  return (
    <div className="mpg-page">
      {idOuvert ? (
        <>
          <div className="mpg-ile-zone">
            <IleMissions retards={retards} chargement={chargement} aujourdhui={aujourdhui} />
          </div>
          <div className="mpg-retour">
            <BoutonRetour vers={location.pathname} texte="Retour aux missions" />
          </div>
        </>
      ) : (
        <header className="mpg-topbar">
          <div className="mpg-bulles" aria-hidden="true">
            <span className="mpg-bulle mpg-bulle-1" />
            <span className="mpg-bulle mpg-bulle-2" />
          </div>

          <div className="mpg-entete-haut">
            <div>
              <h1 className="mpg-titre">{estDirecteur ? "Missions" : "Mes missions"}</h1>
              {!chargement && !erreur && (
                <p className="mpg-sous-titre">
                  {nombreMissions} mission{nombreMissions > 1 ? "s" : ""}
                </p>
              )}
            </div>

            <div className="mpg-topbar-right">
            </div>
          </div>

          <div className="mpg-ile-zone">
            <IleMissions retards={retards} chargement={chargement} aujourdhui={aujourdhui} />
          </div>

          <div className="mpg-filtres-zone">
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

            <div className="mpg-barre">
              <label className="mpg-recherche">
                <Svg taille={18} epaisseur={2}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </Svg>
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Site, contrôleur, grille…"
                  aria-label="Rechercher une mission"
                />
              </label>
              {estDirecteur && (
                <button
                  type="button"
                  className="mpg-ajouter"
                  onClick={() => ouvrirModale("creer")}
                  aria-label="Nouvelle mission"
                  title="Nouvelle mission"
                >
                  <Svg taille={20} epaisseur={2.8}>
                    <path d="M12 5v14M5 12h14" />
                  </Svg>
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      {erreur && (
        <div className="mpg-erreur" role="alert">
          {erreur}
        </div>
      )}

      {chargement ? (
        <div className="mpg-squelettes" aria-busy="true" aria-label="Chargement des missions">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="mpg-sq" />
          ))}
        </div>
      ) : idOuvert ? (
        ligneOuverte ? (
          ligneOuverte.resume.tournee ? (
            <FicheMission
              key={ligneOuverte.cle}
              tourneeId={ligneOuverte.resume.tournee}
              estDirecteur={estDirecteur}
              onRemplir={(etape) => ouvrirModale("grille", etape)}
              onCloturer={(etape) => ouvrirModale("cloture", etape)}
              onNotifier={notifier}
              onChange={() => chargerMissions(true)}
              onFermer={() => navigate(location.pathname)}
            />
          ) : (
            <DetailMission
              key={ligneOuverte.cle}
              mission={ligneOuverte.resume}
              estDirecteur={estDirecteur}
              aujourdhui={aujourdhui}
              sites={sites}
              modeles={modeles}
              controleurs={controleurs}
              onRemplir={() => ouvrirModale("grille", ligneOuverte.resume)}
              onCloturer={() => ouvrirModale("cloture", ligneOuverte.resume)}
              onModifier={(donnees) => modifier(ligneOuverte.resume.id, donnees)}
              onSupprimer={() => supprimer(ligneOuverte.resume.id)}
              onNotifier={notifier}
              onActualiser={() => chargerMissions(true)}
            />
          )
        ) : (
          !erreur && (
            <div className="mpg-vide">
              <strong>Mission introuvable</strong>
            </div>
          )
        )
      ) : groupes.length === 0 ? (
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
        groupes.map((g) => (
          <section key={g.id} className={`mpg-groupe mpg-groupe-${g.id}`}>
            <h2>
              {g.titre} <span>{g.membres.length}</span>
            </h2>
            <ul>
              {g.membres.map((l, i) => (
                <RondMission key={l.cle} ligne={l} rang={i} aujourdhui={aujourdhui} />
              ))}
            </ul>
          </section>
        ))
      )}

      {modale && (
        <Modale
          ouvert={ouvert}
          titre={titreModale}
          sousTitre={sousTitreModale}
          largeur={modale.mode === "grille" || modale.mode === "cloture" ? 900 : 800}
          onDemandeFermer={fermerModale}
          onSortie={apresSortie}
        >
          <div className="modale-anim mpg-vue" key={modale.mode}>
            {modale.mode === "creer" && (
              <FormulaireAttribution
                sites={sites}
                modeles={modeles}
                controleurs={controleurs}
                aujourdhui={aujourdhui}
                onEnvoyer={async (donnees) => {
                  await creer(donnees);
                  fermerModale();
                }}
                onAnnuler={fermerModale}
              />
            )}

            {modale.mode === "grille" && modale.mission && (
              <FormulaireGrille
                mission={modale.mission}
                onNotifier={notifier}
                onRetour={fermerModale}
                onCloturer={() => setModale({ mode: "cloture", mission: modale.mission })}
              />
            )}

            {modale.mode === "cloture" && modale.mission && (
              <ClotureMission
                mission={modale.mission}
                onNotifier={notifier}
                onRetour={fermerModale}
                onRemplir={() => setModale({ mode: "grille", mission: modale.mission })}
                onTerminee={() => chargerMissions(true)}
                onFermer={fermerModale}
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