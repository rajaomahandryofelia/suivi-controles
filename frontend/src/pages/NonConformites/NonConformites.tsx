import { useCallback, useState } from "react";
import type {
  CSSProperties,
  KeyboardEvent as ToucheReact,
} from "react";
import { useSearchParams } from "react-router-dom";

import { useAuth } from "../../auth/AuthContext";
import Notification from "../../components/layout/Notification";
import { AttenteCentre } from "../../components/joge/Progression";

import DetailNonConformite from "./DetailNonConformite";
import {
  GRAVITES,
  correspond,
  formaterDate,
  libelleStatut,
  retardTexte,
  segmentsPour,
  trierParUrgence,
} from "./outils";
import type { EtatNotification, MoyenRelance, NonConformite } from "./types";
import { useNonConformites } from "./useNonConformites";

// Même pop-up et mêmes styles de base que la page Sites
import Modale from "../Sites/Modale";
import "../Sites/Sites.css";
import "./NonConformites.css";

// Durée minimale d'affichage de l'écran d'attente
const DUREE_MINI_ATTENTE = 1000;

const indice = (i: number) => ({ "--i": i }) as CSSProperties;

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function NonConformites() {
  const { estDirecteur, utilisateur } = useAuth();

  // Lien venant de la fiche d'une mission : /non-conformites?mission=ID
  const [parametres, setParametres] = useSearchParams();
  const missionFiltre = Number(parametres.get("mission")) || null;

  const [segment, setSegment] = useState("");
  const [recherche, setRecherche] = useState("");

  const [idOuvert, setIdOuvert] = useState<number | null>(null);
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
  const apresSortie = useCallback(() => setIdOuvert(null), []);

  const { liste, chargement, erreur, enCoursId, corriger, relancer } =
    useNonConformites(notifier);

  // ---- Actions avec écran d'attente central ----

  async function agir(
    libelle: string,
    action: () => Promise<unknown>
  ): Promise<boolean> {
    const debut = Date.now();
    let reussi = true;

    setLibelleTache(libelle);
    setIssue("ok");
    setOccupe(true);

    try {
      const resultat = await action();
      if (resultat === false) reussi = false;
    } catch {
      reussi = false;
    }

    if (!reussi) setIssue("echec");

    const reste = DUREE_MINI_ATTENTE - (Date.now() - debut);
    if (reste > 0) await pause(reste);

    setOccupe(false);
    return reussi;
  }

  function marquerCorrigee(nc: NonConformite) {
    return agir("Enregistrement de la correction…", async () => {
      await corriger(nc);
    });
  }

  function noterRelance(
    nc: NonConformite,
    moyen: MoyenRelance,
    commentaire: string
  ) {
    return agir("Enregistrement de la relance…", () =>
      relancer(nc, moyen, commentaire)
    );
  }

  // ---- Pop-up ----

  function ouvrir(nc: NonConformite) {
    setIdOuvert(nc.id);
    setOuvert(true);
  }

  function surTouche(e: ToucheReact<HTMLElement>, nc: NonConformite) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ouvrir(nc);
    }
  }

  // La non-conformité affichée suit toujours la dernière version reçue
  const ouverte =
    idOuvert !== null ? liste.find((nc) => nc.id === idOuvert) : undefined;

  // ---- Filtrage et tri ----

  // Les non-conformités constatées lors de la mission demandée, ou toutes
  const base = missionFiltre
    ? liste.filter((nc) => nc.mission === missionFiltre)
    : liste;

  const segments = segmentsPour(estDirecteur);
  const nombrePour = (valeur: string) =>
    base.filter((nc) => correspond(nc, valeur)).length;

  const terme = recherche.trim().toLowerCase();

  const lignes = trierParUrgence(
    base
      .filter((nc) => correspond(nc, segment))
      .filter(
        (nc) =>
          !terme ||
          [
            nc.site_nom,
            nc.site_localisation,
            nc.description,
            nc.critere_libelle,
            nc.partenaire_nom ?? "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(terme)
      ),
    estDirecteur
  );

  const nombreRetards = nombrePour("RETARD");
  const total = base.length;
  const filtresActifs = recherche.trim() !== "" || segment !== "";
  const indexSegment = Math.max(
    0,
    segments.findIndex((s) => s.valeur === segment)
  );

  function reinitialiser() {
    setRecherche("");
    setSegment("");
  }

  const prenom = utilisateur?.first_name || utilisateur?.username || "";

  return (
    <div className="spg-page nc-page">
      {/* En-tête */}
      <header className="spg-topbar">
        <div className="spg-topbar-left">
          <div className="spg-pastille">
            <span className="spg-dot" />
            Suivi en direct · {total} non-conformité{total > 1 ? "s" : ""}
          </div>

          <h1 className="spg-titre">Registre des non-conformités</h1>

          <p className="spg-sous-titre">
            Bonjour, {prenom} —{" "}
            {estDirecteur
              ? "suivez les réparations, relancez les partenaires et clôturez les corrections."
              : "retrouvez les points à contrôler sur place."}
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

          {nombreRetards > 0 && (
            <button
              type="button"
              className="spg-btn-stats"
              onClick={() => setSegment("RETARD")}
            >
              En retard
              <span className="spg-btn-stats-badge">{nombreRetards}</span>
            </button>
          )}
        </div>
      </header>

      {missionFiltre && (
        <p className="nc-filtre-mission">
          Non-conformités constatées lors de la mission n° {missionFiltre}.
          <button
            type="button"
            onClick={() => setParametres({}, { replace: true })}
          >
            Tout afficher
          </button>
        </p>
      )}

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
            placeholder="Rechercher un site, un constat, un partenaire…"
          />

          <span className="spg-compte">
            {lignes.length} résultat{lignes.length > 1 ? "s" : ""}
          </span>
        </label>

        {/* Segments */}
        <div
          className={`spg-pills nc-pills${
            segment === "RETARD" ? " sur-retard" : ""
          }`}
          style={
            { "--n": indexSegment, "--nb": segments.length } as CSSProperties
          }
          role="group"
          aria-label="Filtrer les non-conformités"
        >
          <span className="spg-pills-indic" />

          {segments.map((s) => (
            <button
              type="button"
              key={s.valeur || "tous"}
              aria-pressed={segment === s.valeur}
              className={`spg-pill${segment === s.valeur ? " active" : ""}`}
              onClick={() => setSegment(s.valeur)}
            >
              {s.libelle}

              {s.valeur === "RETARD" && nombreRetards > 0 && (
                <span
                  className="nc-point"
                  aria-label="Des non-conformités dépassent leur délai"
                />
              )}

              <small>{nombrePour(s.valeur)}</small>
            </button>
          ))}
        </div>
      </div>

      {/* Grille des non-conformités */}
      <section className="spg-main">
        {erreur && (
          <div className="spg-erreur" role="alert">
            {erreur}
          </div>
        )}

        {chargement ? (
          <div
            className="spg-grille"
            aria-busy="true"
            aria-label="Chargement des non-conformités"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <div className="spg-squelette" key={i} style={indice(i)}>
                <span className="l1" />
                <span className="l2" />
                <span className="l3" />
              </div>
            ))}
          </div>
        ) : lignes.length === 0 ? (
          <div className="spg-vide">
            <strong>Aucune non-conformité trouvée</strong>

            <p>
              {base.length === 0
                ? missionFiltre
                  ? "Aucune non-conformité n'a été constatée lors de cette mission."
                  : "Elles apparaissent à la clôture d'une mission, pour chaque critère non conforme."
                : "Essayez un autre mot-clé ou changez de filtre."}
            </p>
          </div>
        ) : (
          <div className="spg-grille">
            {lignes.map((nc, i) => {
              const peutCorriger = estDirecteur && nc.statut === "OUVERTE";
              const enCours = occupe || enCoursId === nc.id;

              return (
                <div
                  key={nc.id}
                  className={`spg-site nc-carte${nc.en_retard ? " retard" : ""}${
                    nc.statut === "VERIFIEE" ? " verifiee" : ""
                  }`}
                  style={indice(Math.min(i, 12))}
                  onClick={() => ouvrir(nc)}
                  onKeyDown={(e) => surTouche(e, nc)}
                  role="button"
                  tabIndex={0}
                >
                  {/* En-tête de la carte */}
                  <div className="spg-site-haut">
                    <span className={`nc-gravite ${nc.gravite}`}>
                      <i aria-hidden="true" />
                      {GRAVITES[nc.gravite]}
                    </span>

                    <span className={`nc-etat ${nc.statut}`}>
                      {libelleStatut(nc, estDirecteur)}
                    </span>
                  </div>

                  {/* Informations principales */}
                  <div className="spg-site-corps">
                    <h3>{nc.site_nom}</h3>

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
                      {nc.site_localisation}
                    </p>

                    <p className="nc-constat">{nc.description}</p>

                    {(nc.en_retard || nc.nombre_reouvertures > 0) && (
                      <div className="nc-puces">
                        {nc.en_retard && (
                          <span className="nc-retard">
                            {retardTexte(nc.jours_de_retard)}
                          </span>
                        )}

                        {nc.nombre_reouvertures > 0 && (
                          <span className="nc-retard">
                            Récidive ×{nc.nombre_reouvertures}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Pied de la carte */}
                  <div className="spg-site-pied">
                    <div>
                      <span>
                        {nc.statut === "VERIFIEE"
                          ? "Constatée le"
                          : "À corriger avant le"}
                      </span>

                      <strong>
                        {formaterDate(
                          nc.statut === "VERIFIEE"
                            ? nc.date_detection
                            : nc.date_limite_correction
                        )}
                      </strong>
                    </div>

                    {peutCorriger ? (
                      <button
                        type="button"
                        className="nc-action"
                        disabled={enCours}
                        onClick={(e) => {
                          e.stopPropagation();
                          marquerCorrigee(nc);
                        }}
                      >
                        {enCours ? "Enregistrement…" : "Marquer corrigée"}
                      </button>
                    ) : (
                      <span className="nc-voir">Voir le parcours</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pop-up : parcours d'une non-conformité */}
      {idOuvert !== null && ouverte && (
        <Modale
          ouvert={ouvert}
          titre={ouverte.site_nom}
          sousTitre={`Non-conformité ${GRAVITES[ouverte.gravite].toLowerCase()}`}
          largeur={900}
          bloque={occupe}
          onDemandeFermer={retourListe}
          onSortie={apresSortie}
        >
          <div className="modale-anim">
            <DetailNonConformite
              nc={ouverte}
              estDirecteur={estDirecteur}
              occupe={occupe || enCoursId === ouverte.id}
              onCorriger={() => marquerCorrigee(ouverte)}
              onRelancer={(moyen, commentaire) =>
                noterRelance(ouverte, moyen, commentaire)
              }
              onFermer={retourListe}
            />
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