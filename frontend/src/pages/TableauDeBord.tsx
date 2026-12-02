import { Suspense, lazy, useCallback, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import type { Utilisateur } from "../types";
import "./TableauDeBord.css";
import DemandesInscription from "./tableau-de-bord/demandes/DemandesInscription";
import FicheDemande from "./tableau-de-bord/demandes/FicheDemande";
import { useDemandesInscription } from "./tableau-de-bord/hooks/useDemandesInscription";
import { useStatistiques } from "./tableau-de-bord/hooks/useStatistiques";
import IleDynamique from "./tableau-de-bord/ile/IleDynamique";
import IndicateursControleur from "./tableau-de-bord/indicateurs/IndicateursControleur";
import SupervisionIncidents from "./tableau-de-bord/incidents/SupervisionIncidents";
import StatistiquesDirecteur from "./tableau-de-bord/statistiques/StatistiquesDirecteur";
import { nomAffiche } from "./tableau-de-bord/outils";
import "./tableau-de-bord/indicateurs/Indicateurs.css";

// Les graphiques de la vue « Statistiques » ne sont chargés que si on l'ouvre
const GraphiquesStatistiques = lazy(
  () => import("./tableau-de-bord/statistiques/GraphiquesStatistiques")
);

// Le jumeau numérique 3D (three.js) n'est chargé que si on l'ouvre
const JumeauNumerique = lazy(
  () => import("./tableau-de-bord/jumeau/JumeauNumerique")
);

type Vue = "ensemble" | "statistiques" | "jumeau";

const chargementVue = (
  <div className="tdb-chargement">
    <span className="tdb-spinner" aria-hidden="true" />
    Chargement…
  </div>
);

export default function TableauDeBord() {
  const { utilisateur, estDirecteur } = useAuth();

  const { stats, chargement, erreur: erreurStats } = useStatistiques();
  const {
    demandes,
    erreur: erreurDemandes,
    succes,
    enCours,
    accepter,
    refuser,
  } = useDemandesInscription(estDirecteur);

  const erreur = erreurDemandes || erreurStats;

  // Vue affichée sous les chiffres clés (Directeur)
  const [vue, setVue] = useState<Vue>("ensemble");

  // État purement visuel : demande dont la fiche est ouverte
  const [demandeConsultee, setDemandeConsultee] = useState<Utilisateur | null>(null);
  const fermerFiche = useCallback(() => setDemandeConsultee(null), []);

  const dateDuJour = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  // Le bloc des demandes n'existe que s'il y en a : sinon il ne prend pas de place
  const blocDemandes =
    estDirecteur && demandes.length > 0 ? (
      <DemandesInscription
        demandes={demandes}
        enCours={enCours}
        onConsulter={setDemandeConsultee}
        onAccepter={accepter}
        onRefuser={refuser}
      />
    ) : null;

  // Directeur sans demande à traiter : chaque vue tient dans l'écran
  const pageSansDefilement = estDirecteur && !blocDemandes;

  return (
    <div className={`tdb-page${pageSansDefilement ? " tdb-page--ecran" : ""}`}>
      <IleDynamique
        nom={utilisateur ? nomAffiche(utilisateur) : ""}
        date={dateDuJour}
        estDirecteur={estDirecteur}
        nbDemandes={demandes.length}
      />

      {estDirecteur && (
        <div className="tdb-bascule" role="group" aria-label="Choix de la vue">
          <button
            type="button"
            className={`tdb-bascule-bouton${vue === "ensemble" ? " actif" : ""}`}
            aria-pressed={vue === "ensemble"}
            onClick={() => setVue("ensemble")}
          >
            Ensemble
          </button>
          <button
            type="button"
            className={`tdb-bascule-bouton${vue === "statistiques" ? " actif" : ""}`}
            aria-pressed={vue === "statistiques"}
            onClick={() => setVue("statistiques")}
          >
            Statistiques
          </button>
          <button
            type="button"
            className={`tdb-bascule-bouton${vue === "jumeau" ? " actif" : ""}`}
            aria-pressed={vue === "jumeau"}
            onClick={() => setVue("jumeau")}
          >
            Jumeau
          </button>
        </div>
      )}

      {erreur && <div className="tdb-erreur" role="alert">{erreur}</div>}
      {succes && <div className="tdb-succes" role="status">{succes}</div>}

      {/* Directeur : demandes à traiter, chiffres clés, puis la vue choisie */}
      {estDirecteur && (
        <>
          {blocDemandes}
          <StatistiquesDirecteur />
          <div className="tdb-vue">
            {vue === "ensemble" ? (
              <SupervisionIncidents />
            ) : (
              <Suspense fallback={chargementVue}>
                {vue === "statistiques" ? (
                  <GraphiquesStatistiques />
                ) : (
                  <JumeauNumerique />
                )}
              </Suspense>
            )}
          </div>
        </>
      )}

      {/* Contrôleur : ses indicateurs habituels */}
      {!estDirecteur && chargement && (
        <div className="tdb-chargement">
          <span className="tdb-spinner" aria-hidden="true" />
          Chargement…
        </div>
      )}
      {stats?.role === "CONTROLEUR" && <IndicateursControleur stats={stats} />}

      {demandeConsultee && (
        <FicheDemande
          demande={demandeConsultee}
          desactive={enCours === demandeConsultee.id}
          onFermer={fermerFiche}
          onAccepter={() => {
            fermerFiche();
            accepter(demandeConsultee);
          }}
          onRefuser={() => {
            fermerFiche();
            refuser(demandeConsultee);
          }}
        />
      )}
    </div>
  );
}