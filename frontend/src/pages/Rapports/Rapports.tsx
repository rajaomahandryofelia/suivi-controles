import { useCallback, useEffect, useState } from "react";
import type {
  CSSProperties,
  FormEvent,
  KeyboardEvent as ToucheReact,
  ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";

import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import Notification from "../../components/layout/Notification";
import { AttenteCentre } from "../../components/joge/Progression";
import { extraireListe } from "../outilsListe";

// Même pop-up et mêmes styles de base que la page Sites
import Modale from "../Sites/Modale";
import "../Sites/Sites.css";
import "./Rapports.css";

type StatutRapport = "GENERE" | "VALIDE" | "REJETE";
type Segment = "" | StatutRapport;

interface Rapport {
  id: number;
  mission: number;
  site: number;
  site_nom: string;
  controleur_nom: string;
  date_mission: string;
  date_generation: string;
  fichier_pdf: string;
  score_conformite: string | number;
  statut: StatutRapport;
  statut_libelle: string;
  motif_rejet: string;
  date_validation: string | null;
  directeur: number | null;
}

interface EtatPanneau {
  mode: "voir" | "rejeter";
  id: number;
}

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

type Niveau = "bon" | "moyen" | "faible";

const LIBELLES: Record<StatutRapport, string> = {
  GENERE: "En attente de validation",
  VALIDE: "Validé",
  REJETE: "Rejeté",
};

// Durée minimale d'affichage de l'écran d'attente
const DUREE_MINI_ATTENTE = 1000;

// ---- Petits outils ----

const indice = (i: number) => ({ "--i": i }) as CSSProperties;

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function lireDate(valeur: string | null): Date | null {
  if (!valeur) return null;
  // Une date seule (AAAA-MM-JJ) est lue à minuit, heure locale
  const date = new Date(valeur.length === 10 ? `${valeur}T00:00:00` : valeur);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formaterDate(valeur: string | null, avecHeure = false): string {
  const date = lireDate(valeur);
  if (!date) return "-";
  return avecHeure
    ? date.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })
    : date.toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "long",
        year: "numeric",
      });
}

function formaterDateCourte(valeur: string | null): string {
  const date = lireDate(valeur);
  if (!date) return "-";
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function niveauScore(score: number): Niveau {
  if (score >= 80) return "bon";
  if (score >= 50) return "moyen";
  return "faible";
}

function formaterScore(valeur: string | number): string {
  return `${Number(valeur).toFixed(2).replace(".", ",")} %`;
}

function messageErreur(e: unknown, defaut: string): string {
  const donnees = (e as { response?: { data?: unknown } })?.response?.data;
  if (donnees && typeof donnees === "object") {
    const d = donnees as Record<string, unknown>;
    if (typeof d.detail === "string") return d.detail;
    const premier = Object.values(d)[0];
    if (Array.isArray(premier) && typeof premier[0] === "string") {
      return premier[0];
    }
  }
  return defaut;
}

// ---- Page ----

export default function Rapports() {
  const { estDirecteur, utilisateur } = useAuth();
  const navigate = useNavigate();

  const [rapports, setRapports] = useState<Rapport[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  const [segment, setSegment] = useState<Segment>("");
  const [recherche, setRecherche] = useState("");

  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [ouvert, setOuvert] = useState(false);

  const [notification, setNotification] = useState<EtatNotification | null>(
    null
  );

  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const [motif, setMotif] = useState("");
  const [erreurMotif, setErreurMotif] = useState("");

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);

  // Fermer le pop-up avec son animation de sortie
  const retourListe = useCallback(() => setOuvert(false), []);
  const apresSortie = useCallback(() => setPanneau(null), []);

  // ---- Chargement (synchronisé avec le backend) ----

  const charger = useCallback(async (silencieux = false) => {
    try {
      const reponse = await api.get("/controles/rapports/");
      setRapports(
        Array.isArray(reponse.data)
          ? reponse.data
          : extraireListe<Rapport>(reponse.data)
      );
      setErreur("");
    } catch {
      if (!silencieux) setErreur("Impossible de charger les rapports.");
    } finally {
      if (!silencieux) setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  // Rafraîchissement automatique : toutes les 30 s et au retour sur l'onglet
  useEffect(() => {
    const rafraichir = () => {
      if (document.visibilityState === "visible") charger(true);
    };
    const minuteur = window.setInterval(rafraichir, 30000);
    document.addEventListener("visibilitychange", rafraichir);
    window.addEventListener("focus", rafraichir);
    return () => {
      window.clearInterval(minuteur);
      document.removeEventListener("visibilitychange", rafraichir);
      window.removeEventListener("focus", rafraichir);
    };
  }, [charger]);

  // ---- Actions avec écran d'attente central ----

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

  async function valider(rapport: Rapport) {
    let message = "Le rapport est validé.";

    try {
      await executer("Validation du rapport…", async () => {
        const reponse = await api.post(
          `/controles/rapports/${rapport.id}/valider/`
        );
        const score = reponse.data?.score;
        if (score) {
          message = `Le rapport est validé. Score du site : ${score.valeur} (${score.niveau_libelle}).`;
        }
        await charger(true);
      });
      notifier("succes", message);
    } catch (e) {
      notifier("erreur", messageErreur(e, "Le rapport n'a pas pu être validé."));
    }
  }

  async function rejeter(evenement: FormEvent, rapport: Rapport) {
    evenement.preventDefault();

    const texte = motif.trim();
    if (!texte) {
      setErreurMotif("Le motif est obligatoire pour rejeter un rapport.");
      return;
    }

    try {
      await executer("Rejet du rapport…", async () => {
        await api.post(`/controles/rapports/${rapport.id}/rejeter/`, {
          motif: texte,
        });
        await charger(true);
      });
      notifier(
        "succes",
        "Le rapport est rejeté. La mission repasse en cours et le contrôleur est prévenu."
      );
      setMotif("");
      changerMode("voir");
    } catch (e) {
      setErreurMotif(messageErreur(e, "Le rapport n'a pas pu être rejeté."));
    }
  }

  // ---- Pop-up ----

  function ouvrir(rapport: Rapport) {
    setMotif("");
    setErreurMotif("");
    setPanneau({ mode: "voir", id: rapport.id });
    setOuvert(true);
  }

  function changerMode(mode: "voir" | "rejeter") {
    setErreurMotif("");
    setPanneau((p) => (p ? { ...p, mode } : p));
  }

  function surTouche(e: ToucheReact<HTMLElement>, rapport: Rapport) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ouvrir(rapport);
    }
  }

  const rapportOuvert = panneau
    ? rapports.find((r) => r.id === panneau.id)
    : undefined;

  // ---- Filtrage et tri ----

  const segments: { valeur: Segment; libelle: string }[] = [
    { valeur: "", libelle: "Tous" },
    { valeur: "GENERE", libelle: estDirecteur ? "À traiter" : "En attente" },
    { valeur: "VALIDE", libelle: "Validés" },
    { valeur: "REJETE", libelle: "Rejetés" },
  ];

  const nombrePour = (valeur: Segment) =>
    valeur ? rapports.filter((r) => r.statut === valeur).length : rapports.length;

  // Le Directeur voit d'abord ce qu'il doit traiter ; le contrôleur, ce qu'on lui a rejeté
  const rang = (r: Rapport) => {
    const ordre: StatutRapport[] = estDirecteur
      ? ["GENERE", "REJETE", "VALIDE"]
      : ["REJETE", "GENERE", "VALIDE"];
    return ordre.indexOf(r.statut);
  };

  const terme = recherche.trim().toLowerCase();

  const visibles = rapports
    .filter((r) => !segment || r.statut === segment)
    .filter(
      (r) =>
        !terme ||
        [r.site_nom, r.controleur_nom ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(terme)
    )
    .sort(
      (a, b) =>
        rang(a) - rang(b) || b.date_generation.localeCompare(a.date_generation)
    );

  const nombreATraiter = nombrePour("GENERE");
  const nombreRejetes = nombrePour("REJETE");
  const total = rapports.length;

  const filtresActifs = recherche.trim() !== "" || segment !== "";

  function reinitialiser() {
    setRecherche("");
    setSegment("");
  }

  const indexSegment = segments.findIndex((s) => s.valeur === segment);

  const prenom = utilisateur?.first_name || utilisateur?.username || "";

  // Bouton d'alerte (en haut à droite)
  const alerteNombre = estDirecteur ? nombreATraiter : nombreRejetes;
  const alerteSegment: Segment = estDirecteur ? "GENERE" : "REJETE";
  const alerteLibelle = estDirecteur ? "À traiter" : "À corriger";

  return (
    <div className="spg-page rap-page">
      {/* En-tête */}
      <header className="spg-topbar">
        <div className="spg-topbar-left">
          <div className="spg-pastille">
            <span className="spg-dot" />
            Suivi en direct · {total} rapport{total > 1 ? "s" : ""}
          </div>

          <h1 className="spg-titre">
            {estDirecteur ? "Registre des rapports" : "Mes rapports"}
          </h1>

          <p className="spg-sous-titre">
            Bonjour, {prenom} —{" "}
            {estDirecteur
              ? "consultez, validez ou rejetez les rapports de contrôle."
              : "consultez les rapports de vos missions."}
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

          {alerteNombre > 0 && (
            <button
              type="button"
              className="spg-btn-stats"
              onClick={() => setSegment(alerteSegment)}
            >
              {alerteLibelle}
              <span className="spg-btn-stats-badge">{alerteNombre}</span>
            </button>
          )}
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
            placeholder={
              estDirecteur
                ? "Rechercher un site, un contrôleur…"
                : "Rechercher un site…"
            }
          />

          <span className="spg-compte">
            {visibles.length} résultat{visibles.length > 1 ? "s" : ""}
          </span>
        </label>

        {/* Segments par statut */}
        <div
          className="spg-pills rap-pills"
          style={{ "--n": indexSegment } as CSSProperties}
          role="group"
          aria-label="Filtrer les rapports"
        >
          <span className="spg-pills-indic" />

          {segments.map((s) => {
            const pastille =
              (s.valeur === "GENERE" && estDirecteur && nombreATraiter > 0) ||
              (s.valeur === "REJETE" && !estDirecteur && nombreRejetes > 0);

            return (
              <button
                type="button"
                key={s.valeur || "tous"}
                aria-pressed={segment === s.valeur}
                className={`spg-pill${segment === s.valeur ? " active" : ""}`}
                onClick={() => setSegment(s.valeur)}
              >
                {s.libelle}
                {pastille && (
                  <span
                    className={`rap-point ${
                      s.valeur === "REJETE" ? "rouge" : "ambre"
                    }`}
                    aria-hidden="true"
                  />
                )}
                <small>{nombrePour(s.valeur)}</small>
              </button>
            );
          })}
        </div>
      </div>

      {/* Grille des rapports */}
      <section className="spg-main">
        {erreur && (
          <div className="spg-erreur" role="alert">
            {erreur}

            <button type="button" onClick={() => charger()}>
              Réessayer
            </button>
          </div>
        )}

        {chargement ? (
          <div
            className="spg-grille"
            aria-busy="true"
            aria-label="Chargement des rapports"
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
            <strong>Aucun rapport trouvé</strong>

            <p>
              {rapports.length === 0
                ? estDirecteur
                  ? "Les rapports apparaissent dès qu'un contrôleur clôture une mission."
                  : "Un rapport est généré quand vous clôturez une mission."
                : "Essayez un autre mot-clé ou changez de filtre."}
            </p>
          </div>
        ) : (
          <div className="spg-grille">
            {visibles.map((r, i) => {
              const score = Number(r.score_conformite);
              const niveau = niveauScore(score);
              const aTraiter = r.statut === "GENERE" && estDirecteur;

              return (
                <div
                  key={r.id}
                  className={`spg-site rap-carte${
                    aTraiter ? " a-traiter" : ""
                  }${r.statut === "REJETE" ? " rejete" : ""}`}
                  style={indice(Math.min(i, 12))}
                  onClick={() => ouvrir(r)}
                  onKeyDown={(e) => surTouche(e, r)}
                  role="button"
                  tabIndex={0}
                >
                  {/* En-tête de la carte */}
                  <div className="spg-site-haut">
                    <span className="spg-site-type">
                      {formaterDateCourte(r.date_mission)}
                    </span>

                    <span className={`rap-etat ${r.statut}`}>
                      {r.statut === "GENERE"
                        ? estDirecteur
                          ? "À traiter"
                          : "En attente"
                        : LIBELLES[r.statut]}
                    </span>
                  </div>

                  {/* Informations principales */}
                  <div className="spg-site-corps">
                    <h3>{r.site_nom}</h3>

                    {estDirecteur && (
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
                          <circle cx="12" cy="8" r="4" />
                          <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
                        </svg>
                        {r.controleur_nom || "-"}
                      </p>
                    )}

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
                      Rapport du {formaterDate(r.date_generation, true)}
                    </p>

                    {r.statut === "REJETE" && r.motif_rejet && (
                      <p className="rap-motif">Motif : {r.motif_rejet}</p>
                    )}
                  </div>

                  {/* Jauge de conformité */}
                  <div
                    className="rap-jauge"
                    style={
                      {
                        "--w": `${Math.max(0, Math.min(100, score))}%`,
                        "--i": Math.min(i, 12),
                      } as CSSProperties
                    }
                    aria-hidden="true"
                  >
                    <span className={niveau} />
                  </div>

                  {/* Pied de la carte */}
                  <div className="spg-site-pied">
                    <div>
                      <span>Score de conformité</span>

                      <strong className={`rap-score ${niveau}`}>
                        {formaterScore(r.score_conformite)}
                      </strong>
                    </div>

                    <a
                      className="rap-pdf-lien"
                      href={r.fichier_pdf}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Voir le PDF
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {estDirecteur && !chargement && nombreATraiter > 0 && (
          <p className="rap-note">
            {nombreATraiter} rapport{nombreATraiter > 1 ? "s" : ""} en attente
            de votre décision.
          </p>
        )}
      </section>

      {/* Pop-up : consulter ou rejeter un rapport */}
      {panneau && rapportOuvert && (
        <Modale
          ouvert={ouvert}
          titre={
            panneau.mode === "rejeter"
              ? "Rejeter le rapport"
              : rapportOuvert.site_nom
          }
          sousTitre={
            panneau.mode === "rejeter"
              ? rapportOuvert.site_nom
              : `Mission du ${formaterDate(rapportOuvert.date_mission)}`
          }
          largeur={panneau.mode === "voir" ? 820 : 640}
          bloque={occupe}
          onDemandeFermer={retourListe}
          onSortie={apresSortie}
        >
          <div className="modale-anim" key={panneau.mode}>
            {panneau.mode === "voir" && (
              <DetailRapport
                rapport={rapportOuvert}
                estDirecteur={estDirecteur}
                occupe={occupe}
                onValider={() => valider(rapportOuvert)}
                onRejeter={() => {
                  setMotif("");
                  changerMode("rejeter");
                }}
                onReprendre={() => navigate("/missions")}
                onFermer={retourListe}
              />
            )}

            {panneau.mode === "rejeter" && (
              <form
                className="sit-modale-in"
                noValidate
                onSubmit={(e) => rejeter(e, rapportOuvert)}
              >
                <div className="sit-contenu">
                  <div className="rap-champ">
                    <label htmlFor="rap-motif">Motif du rejet</label>

                    <textarea
                      id="rap-motif"
                      rows={5}
                      maxLength={500}
                      value={motif}
                      placeholder="Expliquez au contrôleur ce qui doit être corrigé."
                      onChange={(e) => {
                        setMotif(e.target.value);
                        setErreurMotif("");
                      }}
                      aria-invalid={erreurMotif ? true : undefined}
                      disabled={occupe}
                    />

                    <p className="rap-aide">
                      {motif.length}/500 · La mission repasse en cours : le
                      contrôleur voit ce motif, corrige, puis clôture de
                      nouveau.
                    </p>
                  </div>

                  {erreurMotif && (
                    <div className="ile-erreur" role="alert">
                      {erreurMotif}
                    </div>
                  )}
                </div>

                <div className="sit-pied">
                  <div className="sit-pied-boutons">
                    <button
                      type="button"
                      className="bouton secondaire"
                      disabled={occupe}
                      onClick={() => changerMode("voir")}
                    >
                      Annuler
                    </button>

                    <button
                      type="submit"
                      className="bouton danger"
                      disabled={occupe}
                    >
                      {occupe ? "Envoi…" : "Rejeter le rapport"}
                    </button>
                  </div>
                </div>
              </form>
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

// ---- Contenu du pop-up : consulter un rapport ----

function Info({
  label,
  index,
  large = false,
  children,
}: {
  label: string;
  index: number;
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`sit-info${large ? " rap-info-large" : ""}`}
      style={{ "--i": index } as CSSProperties}
    >
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

interface PropsDetail {
  rapport: Rapport;
  estDirecteur: boolean;
  occupe: boolean;
  onValider: () => void;
  onRejeter: () => void;
  onReprendre: () => void;
  onFermer: () => void;
}

function DetailRapport({
  rapport,
  estDirecteur,
  occupe,
  onValider,
  onRejeter,
  onReprendre,
  onFermer,
}: PropsDetail) {
  const peutTraiter = estDirecteur && rapport.statut === "GENERE";
  const score = Number(rapport.score_conformite);

  return (
    <div className="sit-modale-in">
      <div className="sit-contenu">
        {/* Badge de statut */}
        <div className="sit-badges">
          <span className={`rap-badge ${rapport.statut}`}>
            {LIBELLES[rapport.statut]}
          </span>
        </div>

        {rapport.statut === "REJETE" && rapport.motif_rejet && (
          <div className="rap-alerte-rejet" role="note">
            <strong>Motif du rejet</strong>
            <p>{rapport.motif_rejet}</p>
          </div>
        )}

        {/* Informations */}
        <dl className="sit-infos rap-infos">
          <Info label="Score de conformité" index={0}>
            <span className={`rap-score gros ${niveauScore(score)}`}>
              {formaterScore(rapport.score_conformite)}
            </span>
          </Info>

          <Info label="Contrôleur" index={1}>
            {rapport.controleur_nom || <span className="lst-absent">-</span>}
          </Info>

          <Info label="Mission du" index={2}>
            {formaterDate(rapport.date_mission)}
          </Info>

          <Info label="Rapport généré le" index={3}>
            {formaterDate(rapport.date_generation, true)}
          </Info>

          {rapport.statut !== "GENERE" && (
            <Info
              label={rapport.statut === "VALIDE" ? "Validé le" : "Rejeté le"}
              index={4}
            >
              {formaterDate(rapport.date_validation)}
            </Info>
          )}
        </dl>
      </div>

      {/* Pied du pop-up */}
      <div className="sit-pied">
        <div className="sit-pied-boutons">
          <a
            className="bouton secondaire rap-pdf"
            href={rapport.fichier_pdf}
            target="_blank"
            rel="noopener noreferrer"
          >
            Voir le PDF
          </a>

          <button
            type="button"
            className="bouton secondaire"
            onClick={onFermer}
            disabled={occupe}
          >
            Fermer
          </button>

          {!estDirecteur && rapport.statut === "REJETE" && (
            <button type="button" className="bouton" onClick={onReprendre}>
              Reprendre la mission
            </button>
          )}

          {peutTraiter && (
            <>
              <button
                type="button"
                className="bouton secondaire sit-bouton-suppression"
                disabled={occupe}
                onClick={onRejeter}
              >
                Rejeter
              </button>

              <button
                type="button"
                className="bouton"
                disabled={occupe}
                onClick={onValider}
              >
                {occupe ? "Validation…" : "Valider le rapport"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}