import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, KeyboardEvent as ToucheReact } from "react";

import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import Notification from "../../components/layout/Notification";
import { AttenteCentre } from "../../components/joge/Progression";

import DetailIncident from "./DetailIncident";
import FormulaireIncident from "./FormulaireIncident";
import {
  SEGMENTS,
  formaterDateHeure,
  formaterDuree,
  messageErreur,
} from "./outils";
import type {
  DonneesIncident,
  DonneesRetablissement,
  Incident,
  ModePanneau,
  SiteChoix,
} from "./types";

// Même pop-up et mêmes styles de base que la page Sites
import Modale from "../Sites/Modale";
import "../Sites/Sites.css";
import "./incidents.css";

interface EtatPanneau {
  mode: ModePanneau;
  incident?: Incident;
}

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

// Durée minimale d'affichage de l'écran d'attente
const DUREE_MINI_ATTENTE = 1000;

const indice = (i: number) => ({ "--i": i }) as CSSProperties;

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const ENTETE_FICHIER = { headers: { "Content-Type": "multipart/form-data" } };

async function envoyerPiece(idIncident: number, fichier: File) {
  const donnees = new FormData();
  donnees.append("fichier", fichier);
  await api.post(`/incidents/${idIncident}/pieces/`, donnees, ENTETE_FICHIER);
}

export default function Incidents() {
  const { estDirecteur, utilisateur } = useAuth();

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [sites, setSites] = useState<SiteChoix[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  const [segment, setSegment] = useState("");
  const [recherche, setRecherche] = useState("");

  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [ouvert, setOuvert] = useState(false);

  const [notification, setNotification] = useState<EtatNotification | null>(
    null
  );

  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);

  // Fermer le pop-up avec son animation de sortie
  const retourListe = useCallback(() => setOuvert(false), []);
  const apresSortie = useCallback(() => setPanneau(null), []);

  // ---- Chargement des données (synchronisées avec le backend) ----

  const chargerIncidents = useCallback(async (silencieux = false) => {
    try {
      const reponse = await api.get("/incidents/");
      setIncidents(reponse.data);
      setErreur("");
    } catch {
      if (!silencieux) setErreur("Impossible de charger les incidents.");
    } finally {
      if (!silencieux) setChargement(false);
    }
  }, []);

  const chargerSites = useCallback(async () => {
    try {
      const reponse = await api.get("/referentiels/sites/");
      setSites((reponse.data as SiteChoix[]).filter((s) => s.est_actif));
    } catch {
      // Silencieux : la liste des incidents reste utilisable
    }
  }, []);

  useEffect(() => {
    chargerIncidents();
    chargerSites();
  }, [chargerIncidents, chargerSites]);

  // Rafraîchissement automatique : toutes les 30 s et au retour sur l'onglet
  useEffect(() => {
    const rafraichir = () => {
      if (document.visibilityState === "visible") chargerIncidents(true);
    };
    const minuteur = window.setInterval(rafraichir, 30000);
    document.addEventListener("visibilitychange", rafraichir);
    window.addEventListener("focus", rafraichir);
    return () => {
      window.clearInterval(minuteur);
      document.removeEventListener("visibilitychange", rafraichir);
      window.removeEventListener("focus", rafraichir);
    };
  }, [chargerIncidents]);

  // ---- Opérations avec écran d'attente central ----

  async function executer(libelle: string, action: () => Promise<void>) {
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
      throw e;
    } finally {
      setOccupe(false);
    }
  }

  // Déclare l'incident puis envoie les preuves choisies. Une erreur de déclaration
  // remonte au formulaire, qui l'affiche.
  async function declarer(donnees: DonneesIncident, fichiers: File[]) {
    let echecs = 0;

    await executer("Déclaration de l'incident…", async () => {
      const reponse = await api.post("/incidents/", donnees);
      const id = (reponse.data as Incident).id;

      for (const fichier of fichiers) {
        try {
          await envoyerPiece(id, fichier);
        } catch {
          echecs += 1;
        }
      }

      await chargerIncidents(true);
    });

    if (echecs > 0) {
      notifier(
        "erreur",
        `L'incident a été déclaré, mais ${echecs} fichier${
          echecs > 1 ? "s n'ont" : " n'a"
        } pas pu être envoyé${echecs > 1 ? "s" : ""}.`
      );
    } else {
      notifier("succes", "L'incident a été déclaré.");
    }

    retourListe();
  }

  async function retablir(id: number, donnees: DonneesRetablissement) {
    try {
      await executer("Rétablissement du service…", async () => {
        await api.post(`/incidents/${id}/retablir/`, donnees);
        await chargerIncidents(true);
      });
      notifier("succes", "L'incident a été marqué comme rétabli.");
    } catch (e) {
      notifier(
        "erreur",
        messageErreur(e, "Impossible de rétablir l'incident.")
      );
    }
  }

  async function ajouterPreuves(id: number, fichiers: File[]) {
    let echecs = 0;

    await executer("Envoi des preuves…", async () => {
      for (const fichier of fichiers) {
        try {
          await envoyerPiece(id, fichier);
        } catch {
          echecs += 1;
        }
      }
      await chargerIncidents(true);
    });

    if (echecs > 0) {
      notifier(
        "erreur",
        `${echecs} fichier${echecs > 1 ? "s" : ""} n'${
          echecs > 1 ? "ont" : "a"
        } pas pu être envoyé${echecs > 1 ? "s" : ""}.`
      );
    } else {
      notifier(
        "succes",
        fichiers.length > 1
          ? "Les preuves ont été ajoutées."
          : "La preuve a été ajoutée."
      );
    }
  }

  async function supprimer(id: number) {
    try {
      await executer("Suppression de l'incident…", async () => {
        await api.delete(`/incidents/${id}/`);
        await chargerIncidents(true);
      });
      notifier("succes", "L'incident a été supprimé.");
      retourListe();
    } catch (e) {
      notifier(
        "erreur",
        messageErreur(e, "Impossible de supprimer l'incident.")
      );
    }
  }

  // ---- Pop-up ----

  function ouvrir(mode: ModePanneau, incident?: Incident) {
    if (mode === "creer") chargerSites();
    setPanneau({ mode, incident });
    setOuvert(true);
  }

  function surTouche(e: ToucheReact<HTMLElement>, incident: Incident) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ouvrir("voir", incident);
    }
  }

  // L'incident affiché dans le pop-up suit toujours la dernière version reçue
  const incidentOuvert = panneau?.incident
    ? incidents.find((i) => i.id === panneau.incident?.id) ?? panneau.incident
    : undefined;

  let titreModale = "";
  let sousTitreModale: string | undefined;

  if (panneau?.mode === "creer") {
    titreModale = "Déclarer un incident";
    sousTitreModale = "Signalez une interruption ou une panne sur un site.";
  } else if (incidentOuvert) {
    titreModale = incidentOuvert.type_libelle;
    sousTitreModale = `${incidentOuvert.site_nom} · ${formaterDateHeure(
      incidentOuvert.date_debut
    )}`;
  }

  // ---- Filtrage et tri ----

  const nombrePour = (valeur: string) =>
    valeur
      ? incidents.filter((i) => i.statut === valeur).length
      : incidents.length;

  const terme = recherche.trim().toLowerCase();

  // Les incidents en cours d'abord, puis les plus récents
  const visibles = useMemo(
    () =>
      incidents
        .filter((i) => !segment || i.statut === segment)
        .filter(
          (i) =>
            !terme ||
            [
              i.site_nom,
              i.type_libelle,
              i.service_libelle,
              i.element_description ?? "",
              i.cause_supposee ?? "",
            ]
              .join(" ")
              .toLowerCase()
              .includes(terme)
        )
        .sort((a, b) => {
          if (a.statut !== b.statut) return a.statut === "EN_COURS" ? -1 : 1;
          return b.date_debut.localeCompare(a.date_debut);
        }),
    [incidents, segment, terme]
  );

  const nombreEnCours = nombrePour("EN_COURS");
  const total = incidents.length;
  const filtresActifs = recherche.trim() !== "" || segment !== "";
  const indexSegment = Math.max(
    0,
    SEGMENTS.findIndex((s) => s.valeur === segment)
  );

  function reinitialiser() {
    setRecherche("");
    setSegment("");
  }

  const prenom = utilisateur?.first_name || utilisateur?.username || "";

  return (
    <div className="spg-page inc-page">
      {/* En-tête */}
      <header className="spg-topbar">
        <div className="spg-topbar-left">
          <div className="spg-pastille">
            <span className="spg-dot" />
            Suivi en direct · {total} incident{total > 1 ? "s" : ""}
          </div>

          <h1 className="spg-titre">Registre des incidents</h1>

          <p className="spg-sous-titre">
            Bonjour, {prenom} — suivez les interruptions de diffusion, de leur
            début jusqu'au rétablissement.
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

          {nombreEnCours > 0 && (
            <button
              type="button"
              className="spg-btn-stats"
              onClick={() => setSegment("EN_COURS")}
            >
              En cours
              <span className="spg-btn-stats-badge">{nombreEnCours}</span>
            </button>
          )}

          <button
            type="button"
            className="spg-btn-primaire"
            onClick={() => ouvrir("creer")}
          >
            Déclarer un incident

            <span className="spg-btn-icone">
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
      </header>

      {/* Recherche et filtres */}
      <div className="spg-toolbar" style={indice(1)}>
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
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher un site, un type d'incident, un service…"
          />

          <span className="spg-compte">
            {visibles.length} résultat{visibles.length > 1 ? "s" : ""}
          </span>
        </label>

        {/* Segments par statut */}
        <div
          className="spg-pills inc-pills"
          style={
            { "--n": indexSegment, "--nb": SEGMENTS.length } as CSSProperties
          }
          role="group"
          aria-label="Filtrer les incidents"
        >
          <span className="spg-pills-indic" />

          {SEGMENTS.map((s) => (
            <button
              type="button"
              key={s.valeur || "tous"}
              aria-pressed={segment === s.valeur}
              className={`spg-pill${segment === s.valeur ? " active" : ""}`}
              onClick={() => setSegment(s.valeur)}
            >
              {s.libelle}

              {s.valeur === "EN_COURS" && nombreEnCours > 0 && (
                <span
                  className="inc-point"
                  aria-label="Il y a des incidents en cours"
                />
              )}

              <small>{nombrePour(s.valeur)}</small>
            </button>
          ))}
        </div>
      </div>

      {/* Grille des incidents */}
      <section className="spg-main">
        {erreur && (
          <div className="spg-erreur" role="alert">
            {erreur}

            <button type="button" onClick={() => chargerIncidents()}>
              Réessayer
            </button>
          </div>
        )}

        {chargement ? (
          <div
            className="spg-grille"
            aria-busy="true"
            aria-label="Chargement des incidents"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <div className="spg-squelette" key={i} style={indice(i)}>
                <span className="l1" />
                <span className="l2" />
                <span className="l3" />
              </div>
            ))}
          </div>
        ) : visibles.length === 0 ? (
          <div className="spg-vide">
            <strong>Aucun incident trouvé</strong>

            <p>
              {incidents.length === 0
                ? "Aucun incident enregistré. Utilisez « Déclarer un incident » pour en signaler un."
                : "Essayez un autre mot-clé ou changez de filtre."}
            </p>
          </div>
        ) : (
          <div className="spg-grille">
            {visibles.map((inc, i) => {
              const enCours = inc.statut === "EN_COURS";
              const nbPreuves = inc.pieces_jointes?.length ?? 0;

              return (
                <div
                  key={inc.id}
                  className={`spg-site inc-carte${enCours ? " en-cours" : ""}`}
                  style={indice(Math.min(i, 12))}
                  onClick={() => ouvrir("voir", inc)}
                  onKeyDown={(e) => surTouche(e, inc)}
                  role="button"
                  tabIndex={0}
                >
                  {/* En-tête de la carte */}
                  <div className="spg-site-haut">
                    <span className={`inc-gravite ${inc.gravite}`}>
                      {inc.gravite_libelle}
                    </span>

                    <span className={`inc-etat ${inc.statut}`}>
                      {inc.statut_libelle}
                    </span>
                  </div>

                  {/* Informations principales */}
                  <div className="spg-site-corps">
                    <h3>{inc.type_libelle}</h3>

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
                      {inc.site_nom} · {inc.service_libelle}
                    </p>

                    <p>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7v5l3 2" />
                      </svg>
                      Début le {formaterDateHeure(inc.date_debut)}
                    </p>

                    {inc.est_recurrent && (
                      <div className="inc-puces">
                        <span className="inc-recurrent">Récurrent</span>
                      </div>
                    )}
                  </div>

                  {/* Pied de la carte */}
                  <div className="spg-site-pied">
                    <div>
                      <span>
                        {enCours ? "Durée jusqu'à maintenant" : "Durée"}
                      </span>

                      <strong>{formaterDuree(inc.duree_minutes)}</strong>
                    </div>

                    <span
                      className={`inc-preuves-nb${nbPreuves > 0 ? " avec" : ""}`}
                      title="Preuves jointes"
                    >
                      {nbPreuves} preuve{nbPreuves > 1 ? "s" : ""}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pop-up : déclaration et détail */}
      {panneau && (
        <Modale
          ouvert={ouvert}
          titre={titreModale}
          sousTitre={sousTitreModale}
          largeur={panneau.mode === "voir" ? 900 : 720}
          bloque={occupe}
          onDemandeFermer={retourListe}
          onSortie={apresSortie}
        >
          <div className="modale-anim" key={panneau.mode}>
            {panneau.mode === "creer" && (
              <FormulaireIncident
                sites={sites}
                onEnvoyer={declarer}
                onAnnuler={retourListe}
              />
            )}

            {panneau.mode === "voir" && incidentOuvert && (
              <DetailIncident
                incident={incidentOuvert}
                estDirecteur={estDirecteur}
                onRetablir={(donnees) => retablir(incidentOuvert.id, donnees)}
                onAjouterPreuves={(fichiers) =>
                  ajouterPreuves(incidentOuvert.id, fichiers)
                }
                onSupprimer={() => supprimer(incidentOuvert.id)}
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