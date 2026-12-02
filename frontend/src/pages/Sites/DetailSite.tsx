
import { useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import { lienCarte, messagesErreur } from "../Missions/outils";
import { formaterDate } from "../outilsListe";
import CarteSite from "./CarteSite";
import { URL_SITES } from "./types";
import type { MissionHistorique, NonConformite, Site } from "./types";

interface Props {
  site: Site;
  onModifier: () => void;
  onChangerStatut: (actif: boolean) => Promise<void>;
  onFermer: () => void;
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

const ligneCascade = (i: number) =>
  ({ "--row-i": Math.min(i, 12) }) as CSSProperties;

function Info({
  label,
  index,
  children,
}: {
  label: string;
  index: number;
  children: ReactNode;
}) {
  return (
    <div className="sit-info" style={{ "--i": index } as CSSProperties}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Badge({ ton, children }: { ton: Ton; children: string }) {
  return <span className={`sit-badge ${ton}`}>{children}</span>;
}

export default function DetailSite({
  site,
  onModifier,
  onChangerStatut,
  onFermer,
}: Props) {
  const [missions, setMissions] = useState<MissionHistorique[]>([]);
  const [nonConformites, setNonConformites] = useState<NonConformite[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreurHistorique, setErreurHistorique] = useState("");
  const [onglet, setOnglet] = useState<Onglet>("missions");
  const [confirmation, setConfirmation] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  // Historique du site (missions et non-conformités)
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
        if (actif) {
          setErreurHistorique(
            "Impossible de charger l'historique de ce site."
          );
        }
      } finally {
        if (actif) {
          setChargement(false);
        }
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
      setErreur(
        messagesErreur(e, "Le changement de statut a échoué.")
      );
    } finally {
      setEnCours(false);
    }
  }

  const ouvertes = site.non_conformites_ouvertes ?? 0;

  const aPosition =
    Number.isFinite(Number(site.latitude)) &&
    Number.isFinite(Number(site.longitude));

  const compteurs: Record<Onglet, number | null> = {
    missions: chargement || erreurHistorique ? null : missions.length,
    nc: chargement || erreurHistorique ? null : nonConformites.length,
    inventaire: site.elements.length,
  };

  const libelles: Record<Onglet, string> = {
    missions: "Missions",
    nc: "Non-conformités",
    inventaire: "Inventaire",
  };

  function contenuOnglet() {
    // Onglet Inventaire
    if (onglet === "inventaire") {
      if (site.elements.length === 0) {
        return (
          <p className="sit-vide">
            L'inventaire est vide. Il se remplit lors des contrôles.
          </p>
        );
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
              {site.elements.map((e, i) => (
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

    // Erreur de chargement
    if (erreurHistorique) {
      return (
        <div className="ile-erreur" role="alert">
          {erreurHistorique}
        </div>
      );
    }

    // Chargement de l'historique
    if (chargement) {
      return (
        <div className="lst-chargement">
          <span className="lst-spinner" aria-hidden="true" />
          Chargement de l'historique…
        </div>
      );
    }

    // Onglet Missions
    if (onglet === "missions") {
      if (missions.length === 0) {
        return (
          <p className="sit-vide">
            Aucune mission n'a encore été créée pour ce site.
          </p>
        );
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
                    <Badge ton={TON_MISSION[m.statut] ?? "neutre"}>
                      {m.statut_libelle}
                    </Badge>
                  </td>

                  <td>
                    {m.rapport_statut && m.rapport_statut_libelle ? (
                      <Badge
                        ton={TON_RAPPORT[m.rapport_statut] ?? "neutre"}
                      >
                        {m.rapport_statut_libelle}
                      </Badge>
                    ) : (
                      <span className="lst-absent">—</span>
                    )}
                  </td>

                  <td className="centre">
                    {m.score_conformite !== null ? (
                      `${Number(m.score_conformite)} %`
                    ) : (
                      <span className="lst-absent">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    // Onglet Non-conformités
    if (nonConformites.length === 0) {
      return (
        <p className="sit-vide">
          Aucune non-conformité n'a été relevée sur ce site.
        </p>
      );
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
                  <Badge ton={TON_GRAVITE[n.gravite] ?? "neutre"}>
                    {n.gravite_libelle}
                  </Badge>
                </td>

                <td>
                  <Badge ton={TON_NC[n.statut] ?? "neutre"}>
                    {n.statut_libelle}
                  </Badge>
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
    <div className={`sit-modale-in${enCours ? " sit-occupe" : ""}`}>
      <div className="sit-contenu">
        {/* Badges de statut */}
        <div className="sit-badges">
          <span
            className={`lst-statut ${site.est_actif ? "actif" : "inactif"}`}
          >
            {site.est_actif ? "Suivi" : "Non suivi"}
          </span>

          {ouvertes > 0 && (
            <span className="lst-compteur alerte">
              {ouvertes} non-conformité
              {ouvertes > 1 ? "s" : ""} ouverte
              {ouvertes > 1 ? "s" : ""}
            </span>
          )}
        </div>

        {erreur && (
          <div className="ile-erreur" role="alert">
            {erreur}
          </div>
        )}

        {/* Informations générales */}
        <dl className="sit-infos">
          <Info label="Type de site" index={0}>
            {site.type_site_libelle}
          </Info>

          <Info label="Partenaire" index={1}>
            {site.partenaire && site.partenaire_nom ? (
              <Link
                className="sit-lien"
                to={`/partenaires?ouvrir=${site.partenaire}`}
              >
                {site.partenaire_nom}
              </Link>
            ) : (
              <span className="lst-absent">Non renseigné</span>
            )}
          </Info>

          <Info label="Région" index={2}>
            {site.region_libelle || (
              <span className="lst-absent">Non renseignée</span>
            )}
          </Info>

          <Info label="Dernier contrôle" index={3}>
            {site.dernier_controle ? (
              formaterDate(site.dernier_controle)
            ) : (
              <span className="lst-absent">Jamais contrôlé</span>
            )}
          </Info>

          <Info label="Contrôles effectués" index={4}>
            {site.nombre_controles ?? 0}
          </Info>
        </dl>

        {/* Localisation et carte */}
        <div className={`sit-loc${aPosition ? "" : " sans-carte"}`}>
          <div className="sit-loc-texte">
            <span className="sit-etiquette">Localisation</span>

            <strong>{site.localisation}</strong>

            <span className="sit-position">
              {site.latitude}, {site.longitude} ·{" "}
              <a
                href={lienCarte(site.latitude, site.longitude)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Voir sur la carte
              </a>
            </span>
          </div>

          {aPosition && (
            <CarteSite
              latitude={Number(site.latitude)}
              longitude={Number(site.longitude)}
            />
          )}
        </div>

        {/* Navigation entre les onglets */}
        <div
          className="sit-onglets"
          style={{ "--n": ONGLETS.indexOf(onglet) } as CSSProperties}
          role="tablist"
        >
          <span className="sit-onglets-indic" />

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

              {compteurs[o] !== null && (
                <small>{compteurs[o]}</small>
              )}
            </button>
          ))}
        </div>

        {/* Contenu de l'onglet sélectionné */}
        <div className="sit-onglet-corps" key={onglet} role="tabpanel">
          {contenuOnglet()}
        </div>
      </div>

      {/* Pied de la fenêtre et confirmation */}
      {confirmation ? (
        <div className="sit-pied sit-confirmation">
          <p>
            Désactiver ce site ? Il ne recevra plus de nouvelles missions,
            son historique est conservé.
          </p>

          <div className="sit-pied-boutons">
            <button
              type="button"
              className="bouton secondaire"
              onClick={() => setConfirmation(false)}
              disabled={enCours}
            >
              Annuler
            </button>

            <button
              type="button"
              className="bouton danger"
              onClick={() => changerStatut(false)}
              disabled={enCours}
            >
              {enCours ? "Désactivation…" : "Oui, désactiver"}
            </button>
          </div>
        </div>
      ) : (
        <div className="sit-pied">
          <div className="sit-pied-boutons">
            <button
              type="button"
              className="bouton secondaire"
              onClick={onFermer}
              disabled={enCours}
            >
              Fermer
            </button>

            {site.est_actif ? (
              <button
                type="button"
                className="bouton secondaire sit-bouton-suppression"
                onClick={() => setConfirmation(true)}
                disabled={enCours}
              >
                Désactiver
              </button>
            ) : (
              <button
                type="button"
                className="bouton secondaire"
                onClick={() => changerStatut(true)}
                disabled={enCours}
              >
                {enCours ? "Réactivation…" : "Réactiver"}
              </button>
            )}

            <button
              type="button"
              className="bouton"
              onClick={onModifier}
              disabled={enCours}
            >
              Modifier
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
