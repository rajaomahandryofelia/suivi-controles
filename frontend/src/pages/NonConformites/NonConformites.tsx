import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";

import { useAuth } from "../../auth/AuthContext";
import BoutonRetour from "../../components/BoutonRetour";
import Notification from "../../components/layout/Notification";
import { AttenteCentre } from "../../components/joge/Progression";

import DetailNonConformite from "./DetailNonConformite";
import {
  GRAVITES,
  correspond,
  libelleStatut,
  retardTexte,
  segmentsPour,
  trierParUrgence,
} from "./outils";
import type { EtatNotification, MoyenRelance, NonConformite, StatutNC } from "./types";
import { useNonConformites } from "./useNonConformites";

import "../Sites/Sites.css";
import "./NonConformites.css";

const DUREE_MINI_ATTENTE = 1000;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function initialesSite(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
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

function IconeEtatNC({ statut }: { statut: StatutNC }) {
  return (
    <Svg taille={14} epaisseur={2.6}>
      {statut === "VERIFIEE" && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {statut === "CORRIGEE" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {statut === "OUVERTE" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5M12 16h.01" />
        </>
      )}
    </Svg>
  );
}

// ---------- Dynamic Island ----------

function IleNonConformites({
  retards,
  chargement,
  lienPour,
}: {
  retards: NonConformite[];
  chargement: boolean;
  lienPour: (id: number) => string;
}) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && retards.length > 0;
  const n = retards.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? `${n} non-conformité${n > 1 ? "s" : ""} en retard`
      : "Aucune non-conformité en retard";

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
          {retards.map((nc) => (
            <li key={nc.id}>
              <Link to={lienPour(nc.id)} onClick={() => setOuverte(false)}>
                <span className="spg-photo" aria-hidden="true">
                  {initialesSite(nc.site_nom)}
                </span>
                <strong>{nc.site_nom}</strong>
                <span>{retardTexte(nc.jours_de_retard)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------- Badge cliquable (identique à Rond dans ListeControleurs) ----------

function RondNC({
  nc,
  rang,
  estDirecteur,
  lien,
}: {
  nc: NonConformite;
  rang: number;
  estDirecteur: boolean;
  lien: string;
}) {
  const classeEtat =
    nc.statut === "VERIFIEE" ? "valide" : nc.statut === "CORRIGEE" ? "corr" : "alerte";

  const pilule = nc.en_retard
    ? retardTexte(nc.jours_de_retard)
    : nc.statut === "OUVERTE"
      ? GRAVITES[nc.gravite]
      : libelleStatut(nc, estDirecteur);

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={lien}
        className={`spg-rond spg-rond-${classeEtat}`}
        aria-label={`${nc.site_nom}, ${GRAVITES[nc.gravite]}, ${libelleStatut(nc, estDirecteur)}`}
        title={`${nc.site_nom} · ${nc.critere_libelle} · ${nc.description}`}
      >
        <span className="spg-rond-bande" aria-hidden="true" />
        <span className="spg-rond-cercle">
          <span className={`spg-photo nc-gravite-cercle ${nc.gravite}`} aria-hidden="true">
            {initialesSite(nc.site_nom)}
          </span>
          <span className={`spg-etat spg-etat-${classeEtat}`} aria-hidden="true">
            <IconeEtatNC statut={nc.statut} />
          </span>
        </span>
        <span className="spg-rond-nom">{nc.site_nom}</span>
        <span className="spg-rond-sub">{nc.critere_libelle}</span>
        <span className="spg-rond-delai">{pilule}</span>
      </Link>
    </li>
  );
}

// ---------- Page ----------

export default function NonConformites() {
  const { estDirecteur, utilisateur } = useAuth();
  const [parametres, setParametres] = useSearchParams();
  const { pathname } = useLocation();

  const missionFiltre = Number(parametres.get("mission")) || null;
  const idOuvert = parametres.get("id");

  const [segment, setSegment] = useState("");
  const [recherche, setRecherche] = useState("");

  const [notification, setNotification] = useState<EtatNotification | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);

  const { liste, chargement, erreur, enCoursId, corriger, relancer } =
    useNonConformites(notifier);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

  async function agir(libelle: string, action: () => Promise<unknown>): Promise<boolean> {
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

  function noterRelance(nc: NonConformite, moyen: MoyenRelance, commentaire: string) {
    return agir("Enregistrement de la relance…", () => relancer(nc, moyen, commentaire));
  }

  const lienPour = (id: number) =>
    missionFiltre ? `?mission=${missionFiltre}&id=${id}` : `?id=${id}`;

  const lienRetour = missionFiltre ? `${pathname}?mission=${missionFiltre}` : pathname;

  const courant =
    idOuvert !== null ? liste.find((nc) => String(nc.id) === idOuvert) ?? null : null;

  const base = useMemo(
    () => (missionFiltre ? liste.filter((nc) => nc.mission === missionFiltre) : liste),
    [liste, missionFiltre]
  );

  const terme = recherche.trim().toLowerCase();

  const filtreTexte = useMemo(
    () =>
      base.filter(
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
    [base, terme]
  );

  const segments = segmentsPour(estDirecteur);
  const nombrePour = (valeur: string) =>
    filtreTexte.filter((nc) => correspond(nc, valeur)).length;

  const lignes = useMemo(
    () => trierParUrgence(filtreTexte.filter((nc) => correspond(nc, segment)), estDirecteur),
    [filtreTexte, segment, estDirecteur]
  );

  const groupesDef: { id: string; titre: string; statut: StatutNC }[] = estDirecteur
    ? [
        { id: "surveiller", titre: "Ouvertes", statut: "OUVERTE" },
        { id: "attente", titre: "Corrigées · à vérifier", statut: "CORRIGEE" },
        { id: "valides", titre: "Vérifiées", statut: "VERIFIEE" },
      ]
    : [
        { id: "surveiller", titre: "À contrôler sur place", statut: "CORRIGEE" },
        { id: "ouvertes", titre: "En cours de réparation", statut: "OUVERTE" },
        { id: "valides", titre: "Vérifiées", statut: "VERIFIEE" },
      ];

  const groupes = groupesDef
    .map((g) => ({
      ...g,
      membres: lignes.filter((nc) => nc.statut === g.statut),
    }))
    .filter((g) => g.membres.length > 0);

  const retards = useMemo(
    () => trierParUrgence(base.filter((nc) => nc.en_retard), estDirecteur),
    [base, estDirecteur]
  );

  const nombreRetards = retards.length;
  const total = base.length;
  const filtresActifs = recherche.trim() !== "" || segment !== "";
  const indexSegment = Math.max(
    0,
    segments.findIndex((s) => s.valeur === segment)
  );
  const prenom = utilisateur?.first_name || utilisateur?.username || "";

  return (
    <div className="spg-page nc-page">
      {idOuvert ? (
        <>
          <div className="sit-ile-zone">
            <IleNonConformites retards={retards} chargement={chargement} lienPour={lienPour} />
          </div>
          <div className="sit-retour">
            <BoutonRetour vers={lienRetour} texte="Retour aux non-conformités" />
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
              <h1 className="spg-titre">Non-conformités</h1>
              {!chargement && !erreur && (
                <p className="spg-sous-titre">
                  {total} non-conformité{total > 1 ? "s" : ""} · Bonjour, {prenom}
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
          </div>

          <div className="sit-ile-zone">
            <IleNonConformites retards={retards} chargement={chargement} lienPour={lienPour} />
          </div>

          <div className="spg-filtres-zone">
            <div
              className={`spg-pills nc-pills${segment === "RETARD" ? " sur-retard" : ""}`}
              style={{ "--n": indexSegment, "--nb": segments.length } as CSSProperties}
              role="group"
              aria-label="Filtrer les non-conformités"
            >
              <span className="spg-pills-indic" aria-hidden="true" />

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
                  placeholder="Site, constat, partenaire…"
                  aria-label="Rechercher une non-conformité"
                />
              </label>
            </div>
          </div>
        </header>
      )}

      {!idOuvert && missionFiltre && (
        <p className="nc-filtre-mission">
          Non-conformités constatées lors de la mission n° {missionFiltre}.
          <button type="button" onClick={() => setParametres({}, { replace: true })}>
            Tout afficher
          </button>
        </p>
      )}

      {erreur && (
        <div className="spg-erreur" role="alert">
          {erreur}
        </div>
      )}

      {chargement ? (
        <div className="spg-squelettes" aria-busy="true" aria-label="Chargement des non-conformités">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="spg-sq" />
          ))}
        </div>
      ) : idOuvert ? (
        courant ? (
          <DetailNonConformite
            key={courant.id}
            nc={courant}
            estDirecteur={estDirecteur}
            occupe={occupe || enCoursId === courant.id}
            onCorriger={() => marquerCorrigee(courant)}
            onRelancer={(moyen, commentaire) => noterRelance(courant, moyen, commentaire)}
          />
        ) : (
          !erreur && (
            <div className="spg-vide">
              <strong>Non-conformité introuvable</strong>
            </div>
          )
        )
      ) : groupes.length === 0 ? (
        !erreur && (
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
        )
      ) : (
        groupes.map((g) => (
          <section key={g.id} className={`spg-groupe spg-groupe-${g.id}`}>
            <h2>
              {g.titre} <span>{g.membres.length}</span>
            </h2>
            <ul>
              {g.membres.map((nc, i) => (
                <RondNC
                  key={nc.id}
                  nc={nc}
                  rang={i}
                  estDirecteur={estDirecteur}
                  lien={lienPour(nc.id)}
                />
              ))}
            </ul>
          </section>
        ))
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