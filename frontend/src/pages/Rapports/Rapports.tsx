import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import BoutonRetour from "../../components/BoutonRetour";
import Notification from "../../components/layout/Notification";
import { AttenteCentre } from "../../components/joge/Progression";
import { extraireListe } from "../outilsListe";

import DetailRapport, {
  formaterScore,
  initialesSite,
  LIBELLES_RAPPORT,
  lireDate,
  niveauScore,
  type Rapport,
  type StatutRapport,
} from "./DetailRapport";

import "../Sites/Sites.css";
import "./Rapports.css";

type Segment = "" | StatutRapport;

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

const DUREE_MINI_ATTENTE = 1000;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function formaterDateCourte(valeur: string | null): string {
  const date = lireDate(valeur);
  if (!date) return "-";
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function messageErreur(e: unknown, defaut: string): string {
  const donnees = (e as { response?: { data?: unknown } })?.response?.data;
  if (donnees && typeof donnees === "object") {
    const d = donnees as Record<string, unknown>;
    if (typeof d.detail === "string") return d.detail;
    const premier = Object.values(d)[0];
    if (Array.isArray(premier) && typeof premier[0] === "string") return premier[0];
  }
  return defaut;
}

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

function IconeEtatRapport({ statut }: { statut: StatutRapport }) {
  return (
    <Svg taille={14} epaisseur={2.6}>
      {statut === "VALIDE" && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {statut === "GENERE" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {statut === "REJETE" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9 9l6 6M15 9l-6 6" />
        </>
      )}
    </Svg>
  );
}

// ---------- Dynamic Island ----------

function IleRapports({
  alertes,
  chargement,
  estDirecteur,
}: {
  alertes: Rapport[];
  chargement: boolean;
  estDirecteur: boolean;
}) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && alertes.length > 0;
  const n = alertes.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? estDirecteur
        ? `${n} rapport${n > 1 ? "s" : ""} à traiter`
        : `${n} rapport${n > 1 ? "s" : ""} rejeté${n > 1 ? "s" : ""}`
      : estDirecteur
        ? "Aucun rapport à traiter"
        : "Aucun rapport rejeté";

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
          {alertes.map((r) => (
            <li key={r.id}>
              <Link to={`?id=${r.id}`} onClick={() => setOuverte(false)}>
                <span className="spg-photo" aria-hidden="true">
                  {initialesSite(r.site_nom)}
                </span>
                <strong>{r.site_nom}</strong>
                <span>{formaterScore(r.score_conformite)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------- Badge cliquable (identique à Rond dans ListeControleurs) ----------

function RondRapport({
  r,
  rang,
  estDirecteur,
}: {
  r: Rapport;
  rang: number;
  estDirecteur: boolean;
}) {
  const score = Number(r.score_conformite);
  const niveau = niveauScore(score);
  const classeEtat = r.statut === "VALIDE" ? "valide" : r.statut === "REJETE" ? "alerte" : "attente";
  const libelleEtat =
    r.statut === "GENERE"
      ? estDirecteur
        ? "À traiter"
        : "En attente"
      : LIBELLES_RAPPORT[r.statut];

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={`?id=${r.id}`}
        className={`spg-rond spg-rond-${classeEtat}`}
        aria-label={`${r.site_nom}, ${libelleEtat}, score ${formaterScore(r.score_conformite)}`}
        title={`${r.site_nom} · ${formaterDateCourte(r.date_mission)} · ${formaterScore(r.score_conformite)}`}
      >
        <span className="spg-rond-bande" aria-hidden="true" />
        <span className="spg-rond-cercle">
          <span className={`spg-photo rap-score-cercle ${niveau}`} aria-hidden="true">
            {Math.round(score)}%
          </span>
          <span className={`spg-etat spg-etat-${classeEtat}`} aria-hidden="true">
            <IconeEtatRapport statut={r.statut} />
          </span>
        </span>
        <span className="spg-rond-nom">{r.site_nom}</span>
        <span className="spg-rond-sub">
          {estDirecteur && r.controleur_nom ? `${r.controleur_nom} · ` : ""}
          {formaterDateCourte(r.date_mission)}
        </span>
        <span className="spg-rond-delai">{libelleEtat}</span>
      </Link>
    </li>
  );
}

// ---------- Page ----------

export default function Rapports() {
  const { estDirecteur, utilisateur } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const idOuvert = params.get("id");

  const [rapports, setRapports] = useState<Rapport[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  const [segment, setSegment] = useState<Segment>("");
  const [recherche, setRecherche] = useState("");

  const [notification, setNotification] = useState<EtatNotification | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);

  const charger = useCallback(async (silencieux = false) => {
    try {
      const reponse = await api.get("/controles/rapports/");
      setRapports(Array.isArray(reponse.data) ? reponse.data : extraireListe<Rapport>(reponse.data));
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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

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
        const reponse = await api.post(`/controles/rapports/${rapport.id}/valider/`);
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

  async function rejeter(rapport: Rapport, texte: string): Promise<boolean> {
    try {
      await executer("Rejet du rapport…", async () => {
        await api.post(`/controles/rapports/${rapport.id}/rejeter/`, { motif: texte });
        await charger(true);
      });
      notifier(
        "succes",
        "Le rapport est rejeté. La mission repasse en cours et le contrôleur est prévenu."
      );
      return true;
    } catch (e) {
      notifier("erreur", messageErreur(e, "Le rapport n'a pas pu être rejeté."));
      return false;
    }
  }

  const courant = rapports.find((r) => String(r.id) === idOuvert) ?? null;

  const segments: { valeur: Segment; libelle: string }[] = [
    { valeur: "", libelle: "Tous" },
    { valeur: "GENERE", libelle: estDirecteur ? "À traiter" : "En attente" },
    { valeur: "VALIDE", libelle: "Validés" },
    { valeur: "REJETE", libelle: "Rejetés" },
  ];

  const terme = recherche.trim().toLowerCase();

  const filtresTexte = useMemo(
    () =>
      rapports.filter(
        (r) =>
          !terme ||
          [r.site_nom, r.controleur_nom ?? ""].join(" ").toLowerCase().includes(terme)
      ),
    [rapports, terme]
  );

  const nombrePour = (valeur: Segment) =>
    valeur ? filtresTexte.filter((r) => r.statut === valeur).length : filtresTexte.length;

  const groupesDef: { id: string; titre: string; statut: StatutRapport }[] = estDirecteur
    ? [
        { id: "surveiller", titre: "À traiter", statut: "GENERE" },
        { id: "rejetes", titre: "Rejetés", statut: "REJETE" },
        { id: "valides", titre: "Validés", statut: "VALIDE" },
      ]
    : [
        { id: "surveiller", titre: "Rejetés", statut: "REJETE" },
        { id: "attente", titre: "En attente", statut: "GENERE" },
        { id: "valides", titre: "Validés", statut: "VALIDE" },
      ];

  const groupes = groupesDef
    .map((g) => ({
      ...g,
      membres: filtresTexte
        .filter((r) => r.statut === g.statut && (!segment || r.statut === segment))
        .sort((a, b) => b.date_generation.localeCompare(a.date_generation)),
    }))
    .filter((g) => g.membres.length > 0);

  const alertes = useMemo(
    () =>
      rapports
        .filter((r) => (estDirecteur ? r.statut === "GENERE" : r.statut === "REJETE"))
        .sort((a, b) => b.date_generation.localeCompare(a.date_generation)),
    [rapports, estDirecteur]
  );

  const nombreATraiter = rapports.filter((r) => r.statut === "GENERE").length;
  const nombreRejetes = rapports.filter((r) => r.statut === "REJETE").length;
  const total = rapports.length;
  const filtresActifs = recherche.trim() !== "" || segment !== "";
  const indexSegment = segments.findIndex((s) => s.valeur === segment);
  const prenom = utilisateur?.first_name || utilisateur?.username || "";

  const alerteNombre = estDirecteur ? nombreATraiter : nombreRejetes;
  const alerteSegment: Segment = estDirecteur ? "GENERE" : "REJETE";
  const alerteLibelle = estDirecteur ? "À traiter" : "À corriger";

  return (
    <div className="spg-page rap-page">
      {idOuvert ? (
        <>
          <div className="sit-ile-zone">
            <IleRapports alertes={alertes} chargement={chargement} estDirecteur={estDirecteur} />
          </div>
          <div className="sit-retour">
            <BoutonRetour vers={pathname} texte="Retour aux rapports" />
          </div>
        </>
      ) : (
        <header className="spg-entete">
          <div className="spg-bulles" aria-hidden="true">
            <span className="spg-bulle spg-bulle-1" />
            <span className="spg-bulle spg-bulle-2" />
          </div>

          <div className="spg-entete-haut">
            <div>
              <h1 className="spg-titre">{estDirecteur ? "Rapports" : "Mes rapports"}</h1>
              {!chargement && !erreur && (
                <p className="spg-sous-titre">
                  {total} rapport{total > 1 ? "s" : ""} · Bonjour, {prenom}
                </p>
              )}
            </div>

            <div className="spg-topbar-right">
              {filtresActifs && (
                <button
                  type="button"
                  className="spg-btn-verre"
                  onClick={() => {
                    setRecherche("");
                    setSegment("");
                  }}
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
          </div>

          <div className="sit-ile-zone">
            <IleRapports alertes={alertes} chargement={chargement} estDirecteur={estDirecteur} />
          </div>

          <div className="spg-filtres-zone">
            <div
              className="spg-pills rap-pills"
              style={{ "--n": indexSegment } as CSSProperties}
              role="group"
              aria-label="Filtrer les rapports"
            >
              <span className="spg-pills-indic" aria-hidden="true" />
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
                        className={`rap-point ${s.valeur === "REJETE" ? "rouge" : "ambre"}`}
                        aria-hidden="true"
                      />
                    )}
                    <small>{nombrePour(s.valeur)}</small>
                  </button>
                );
              })}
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
                  placeholder={estDirecteur ? "Site, contrôleur…" : "Rechercher un site…"}
                  aria-label="Rechercher un rapport"
                />
              </label>
            </div>
          </div>
        </header>
      )}

      {erreur && (
        <div className="spg-erreur" role="alert">
          {erreur}
          <button type="button" onClick={() => charger()}>
            Réessayer
          </button>
        </div>
      )}

      {chargement ? (
        <div className="spg-squelettes" aria-busy="true" aria-label="Chargement des rapports">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="spg-sq" />
          ))}
        </div>
      ) : idOuvert ? (
        courant ? (
          <DetailRapport
            key={courant.id}
            rapport={courant}
            estDirecteur={estDirecteur}
            occupe={occupe}
            onValider={() => valider(courant)}
            onRejeter={(motif) => rejeter(courant, motif)}
            onReprendre={() => navigate("/missions")}
          />
        ) : (
          !erreur && (
            <div className="spg-vide">
              <strong>Rapport introuvable</strong>
            </div>
          )
        )
      ) : groupes.length === 0 ? (
        !erreur && (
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
        )
      ) : (
        <>
          {groupes.map((g) => (
            <section key={g.id} className={`spg-groupe spg-groupe-${g.id}`}>
              <h2>
                {g.titre} <span>{g.membres.length}</span>
              </h2>
              <ul>
                {g.membres.map((r, i) => (
                  <RondRapport key={r.id} r={r} rang={i} estDirecteur={estDirecteur} />
                ))}
              </ul>
            </section>
          ))}

          {estDirecteur && nombreATraiter > 0 && (
            <p className="rap-note">
              {nombreATraiter} rapport{nombreATraiter > 1 ? "s" : ""} en attente de votre décision.
            </p>
          )}
        </>
      )}

      <AttenteCentre actif={occupe} libelle={libelleTache} succes={issue === "ok"} />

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