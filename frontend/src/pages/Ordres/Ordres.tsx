import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { isAxiosError, isCancel } from "axios";
import api from "../../api/client";
import BoutonRetour from "../../components/BoutonRetour";
import { AttenteCentre } from "../../components/joge/Progression";
import Notification from "../../components/layout/Notification";
import "./Ordres.css";

/* ============================================================
   1. Types
   ============================================================ */

type TypeOrdre = "MISSION" | "ROUTE";

interface Ordre {
  type: TypeOrdre;
  numero: string;
  date_emission: string;
  controleur_id: number;
  controleur: string;
  portee: "TOURNEE" | "MISSION";
  tournee_id: number | null;
  mission_id: number | null;
  date_tournee: string;
  statut: string;
  statut_libelle: string;
}

interface OptionControleur {
  id: number;
  nom: string;
}

interface Reponse {
  count: number;
  page: number;
  taille: number;
  pages: number;
  resultats: Ordre[];
  controleurs: OptionControleur[];
}

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

/* ============================================================
   2. Constantes et fonctions utilitaires
   ============================================================ */

const TAILLE_PAGE = 15;
const DUREE_MINI_ATTENTE = 850;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const LIBELLE_TYPE: Record<TypeOrdre, string> = {
  MISSION: "Ordre de mission",
  ROUTE: "Ordre de route",
};

const SEGMENTS: { valeur: string; libelle: string }[] = [
  { valeur: "", libelle: "Tous" },
  { valeur: "MISSION", libelle: "Mission" },
  { valeur: "ROUTE", libelle: "Route" },
];

function cleOrdre(ordre: Ordre): string {
  return `${ordre.type}-${ordre.numero}`;
}

function formaterDate(valeur: string): string {
  const [annee, mois, jour] = valeur.slice(0, 10).split("-");
  return annee && mois && jour ? `${jour}/${mois}/${annee}` : valeur;
}

function initiales(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function cheminPdf(ordre: Ordre): string {
  if (ordre.portee === "MISSION") {
    return `/controles/missions/${ordre.mission_id}/ordre-mission/`;
  }
  const chemin = ordre.type === "MISSION" ? "ordre-mission" : "ordre-route";
  return `/controles/tournees/${ordre.tournee_id}/${chemin}/`;
}

function cheminTrajet(ordre: Ordre): string {
  return ordre.portee === "MISSION"
    ? `/trajets/${ordre.mission_id}`
    : `/trajets/tournee/${ordre.tournee_id}`;
}

/* ============================================================
   3. Icônes
   ============================================================ */

function Svg({ taille = 18, epaisseur = 2, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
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

function IconeEtatOrdre({ ordre }: { ordre: Ordre }) {
  return (
    <Svg taille={14} epaisseur={2.6}>
      {ordre.statut === "PROPOSEE" ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      ) : ordre.type === "ROUTE" ? (
        <path d="M4 17l6-6 4 4 6-8" />
      ) : (
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      )}
    </Svg>
  );
}

/* ============================================================
   4. En-tête : Dynamic Island
   ============================================================ */

function IleOrdres({ proposes, chargement }: { proposes: Ordre[]; chargement: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && proposes.length > 0;
  const n = proposes.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? `${n} ordre${n > 1 ? "s" : ""} en attente`
      : "Tous les ordres sont validés";

  return (
    <div className={`ord-ile${deploye ? " ouverte" : ""}`} onKeyDown={(e) => e.key === "Escape" && setOuverte(false)}>
      <button type="button" className="ord-ile-tete" onClick={() => setOuverte((o) => !o)} aria-expanded={deploye}>
        <span className={`ord-ile-point${n > 0 ? " alerte" : ""}`} aria-hidden="true" />
        <span key={texte} className="ord-ile-texte" role="status">
          {texte}
        </span>
        {n > 0 && <span className="ord-ile-chevron" aria-hidden="true" />}
      </button>

      <div className="ord-ile-corps">
        <ul>
          {proposes.map((o) => {
            const cle = cleOrdre(o);
            return (
              <li key={cle}>
                <Link to={`?ordre=${encodeURIComponent(cle)}`} onClick={() => setOuverte(false)}>
                  <span className="ord-photo" aria-hidden="true">
                    {initiales(o.controleur)}
                  </span>
                  <strong>{o.numero}</strong>
                  <span>{o.controleur}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ============================================================
   5. En-tête : filtres (type, recherche, contrôleur, période)
   ============================================================ */

interface PropsFiltres {
  saisie: string;
  type: string;
  controleur: string;
  du: string;
  au: string;
  controleurs: OptionControleur[];
  onSaisie: (valeur: string) => void;
  onType: (valeur: string) => void;
  onControleur: (valeur: string) => void;
  onDu: (valeur: string) => void;
  onAu: (valeur: string) => void;
}

function FiltresOrdres({
  saisie,
  type,
  controleur,
  du,
  au,
  controleurs,
  onSaisie,
  onType,
  onControleur,
  onDu,
  onAu,
}: PropsFiltres) {
  const indexSegment = Math.max(
    0,
    SEGMENTS.findIndex((s) => s.valeur === type)
  );

  return (
    <div className="ord-filtres-zone">
      {/* Ligne 1 : type d'ordre à gauche, recherche et ajout à droite */}
      <div className="ord-filtres-ligne">
        <div
          className="ord-pills"
          style={{ "--n": indexSegment } as CSSProperties}
          role="group"
          aria-label="Filtrer par type d'ordre"
        >
          <span className="ord-pills-indic" aria-hidden="true" />
          {SEGMENTS.map((s) => (
            <button
              key={s.valeur || "tous"}
              type="button"
              aria-pressed={type === s.valeur}
              className={`ord-pill${type === s.valeur ? " active" : ""}`}
              onClick={() => onType(s.valeur)}
            >
              {s.libelle}
            </button>
          ))}
        </div>

        <div className="ord-barre">
          <label className="ord-recherche">
            <Svg taille={18} epaisseur={2}>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </Svg>
            <input
              id="ord-q"
              type="search"
              value={saisie}
              onChange={(e) => onSaisie(e.target.value)}
              placeholder="Numéro, contrôleur…"
              aria-label="Rechercher un ordre"
              autoComplete="off"
            />
          </label>
          <Link
            to="/missions"
            className="ord-ajouter"
            aria-label="Attribuer une mission"
            title="Attribuer une mission"
          >
            <Svg taille={20} epaisseur={2.8}>
              <path d="M12 5v14M5 12h14" />
            </Svg>
          </Link>
        </div>
      </div>

      {/* Ligne 2 : filtres précis, chacun avec son libellé */}
      <div className="ord-sous-filtres">
        <div className="ord-champ">
          <label htmlFor="ord-controleur">Contrôleur</label>
          <select id="ord-controleur" value={controleur} onChange={(e) => onControleur(e.target.value)}>
            <option value="">Tous les contrôleurs</option>
            {controleurs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </div>

        <div className="ord-champ">
          <label htmlFor="ord-du">Délivré du</label>
          <input id="ord-du" type="date" value={du} max={au || undefined} onChange={(e) => onDu(e.target.value)} />
        </div>

        <div className="ord-champ">
          <label htmlFor="ord-au">Délivré au</label>
          <input id="ord-au" type="date" value={au} min={du || undefined} onChange={(e) => onAu(e.target.value)} />
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   6. Liste : groupes de badges
   ============================================================ */

function RondOrdre({ o, rang }: { o: Ordre; rang: number }) {
  const etat = o.statut === "PROPOSEE" ? "attente" : o.type === "ROUTE" ? "route" : "valide";

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={`?ordre=${encodeURIComponent(cleOrdre(o))}`}
        className={`ord-rond ord-rond-${etat}`}
        aria-label={`${LIBELLE_TYPE[o.type]} ${o.numero}, ${o.controleur}`}
        title={`${o.numero} · ${o.controleur} · Contrôle le ${formaterDate(o.date_tournee)}`}
      >
        <span className="ord-rond-bande" aria-hidden="true" />
        <span className="ord-rond-cercle">
          <span className="ord-photo" aria-hidden="true">
            {initiales(o.controleur)}
          </span>
          <span className={`ord-etat ord-etat-${etat}`} aria-hidden="true">
            <IconeEtatOrdre ordre={o} />
          </span>
        </span>

        <span className="ord-rond-nom">{o.numero}</span>
        <span className="ord-rond-sub">{LIBELLE_TYPE[o.type]}</span>
        <span className="ord-rond-delai">{o.controleur}</span>
        <span className="ord-rond-sub">Délivré le {formaterDate(o.date_emission)}</span>
      </Link>
    </li>
  );
}

function GroupeOrdres({ id, titre, membres }: { id: string; titre: string; membres: Ordre[] }) {
  return (
    <section className={`ord-groupe ord-groupe-${id}`} aria-labelledby={`ord-groupe-${id}-titre`}>
      <h2 id={`ord-groupe-${id}-titre`}>
        {titre} <span>{membres.length}</span>
      </h2>
      <ul>
        {membres.map((o, i) => (
          <RondOrdre key={cleOrdre(o)} o={o} rang={i} />
        ))}
      </ul>
    </section>
  );
}

function PaginationOrdres({
  page,
  pages,
  occupe,
  onPage,
}: {
  page: number;
  pages: number;
  occupe: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <nav className="ord-pagination" aria-label="Pagination des ordres">
      <button
        type="button"
        className="ord-page-btn"
        onClick={() => onPage(Math.max(1, page - 1))}
        disabled={page <= 1 || occupe}
      >
        Précédent
      </button>
      <span aria-current="page">
        Page {page} sur {pages}
      </span>
      <button
        type="button"
        className="ord-page-btn"
        onClick={() => onPage(Math.min(pages, page + 1))}
        disabled={page >= pages || occupe}
      >
        Suivant
      </button>
    </nav>
  );
}

function EtatVide({ filtresActifs, onReinitialiser }: { filtresActifs: boolean; onReinitialiser: () => void }) {
  return (
    <div className="ord-vide">
      <strong>Aucun ordre trouvé</strong>
      <p>
        {filtresActifs ? (
          <>
            Modifiez la recherche ou les filtres, ou{" "}
            <button type="button" onClick={onReinitialiser}>
              réinitialisez les filtres
            </button>
            .
          </>
        ) : (
          <>
            Les ordres apparaissent ici lorsque vous attribuez une mission.{" "}
            <Link to="/missions">Aller aux missions</Link>
          </>
        )}
      </p>
    </div>
  );
}

/* ============================================================
   7. Détail d'un ordre
   ============================================================ */

function DetailOrdre({
  ordre: o,
  ouverture,
  onOuvrirPdf,
}: {
  ordre: Ordre;
  ouverture: string | null;
  onOuvrirPdf: (o: Ordre) => void;
}) {
  const cv = useRef<HTMLDivElement>(null);
  const cle = cleOrdre(o);
  const isole = o.portee === "MISSION";

  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  function bougerCv(e: ReactPointerEvent<HTMLDivElement>) {
    const el = cv.current;
    if (!el || reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty("--rx", `${((0.5 - y) * 14).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((x - 0.5) * 18).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
  }

  function quitterCv() {
    const el = cv.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--mx", "30%");
    el.style.setProperty("--my", "0%");
  }

  return (
    <article
      className={`ord-detail${o.type === "ROUTE" ? " ord-detail-route" : ""}`}
      onPointerMove={suivre}
    >
      <div className="ord-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`ord-goutte ord-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche : identité, chiffres clés, liens */}
      <div className="ord-detail-infos">
        <div className="ord-profil">
          <span className="ord-photo" aria-hidden="true">
            {initiales(o.controleur)}
          </span>
          <div>
            <h1>{o.numero}</h1>
            <p>
              {o.controleur} · {LIBELLE_TYPE[o.type]}
            </p>
          </div>
        </div>

        <dl className="ord-stats">
          <div className="ord-stat">
            <dt>Statut</dt>
            <dd>{o.statut_libelle}</dd>
          </div>
          <div className="ord-stat">
            <dt>Délivré le</dt>
            <dd>{formaterDate(o.date_emission)}</dd>
          </div>
          <div className="ord-stat">
            <dt>Date du contrôle</dt>
            <dd>{formaterDate(o.date_tournee)}</dd>
          </div>
          <div className="ord-stat">
            <dt>Portée</dt>
            <dd>{isole ? "Mission isolée" : "Tournée"}</dd>
          </div>
        </dl>

        <div className="ord-contacts">
          <Link className="ord-contact" to={cheminTrajet(o)}>
            <span className="ord-contact-icone">
              <Svg taille={20}>
                <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
                <circle cx="12" cy="10" r="2.5" />
              </Svg>
            </span>
            <div className="ord-contact-corps">
              <small>Trajet associé</small>
              <strong>Voir le trajet sur la carte</strong>
            </div>
          </Link>

          <Link
            className="ord-contact"
            to={isole ? `/missions?mission=${o.mission_id}` : `/missions?tournee=${o.tournee_id}`}
          >
            <span className="ord-contact-icone">
              <Svg taille={20}>
                <rect x="4" y="3" width="16" height="18" rx="3" />
                <path d="M8 8h8M8 12h8M8 16h5" />
              </Svg>
            </span>
            <div className="ord-contact-corps">
              <small>{isole ? "Mission" : "Tournée"}</small>
              <strong>Ouvrir la fiche de la mission</strong>
            </div>
          </Link>
        </div>
      </div>

      {/* Colonne droite : carte 3D et bouton PDF */}
      <div className="ord-detail-carte">
        <div className="ord-cv-scene" onPointerMove={bougerCv} onPointerLeave={quitterCv}>
          <div ref={cv} className={`ord-cv${o.type === "ROUTE" ? " ord-cv-route" : ""}`}>
            <span className="ord-cv-reflet" aria-hidden="true" />

            <div className="ord-cv-haut">
              <span className="ord-cv-titre">{LIBELLE_TYPE[o.type]}</span>
              <span className={`ord-tag ${o.type}`}>{o.statut_libelle}</span>
            </div>

            <div className="ord-cv-milieu">
              <div className="ord-cv-champs">
                <div>
                  <small>Contrôleur</small>
                  <strong>{o.controleur}</strong>
                </div>
                <div>
                  <small>Numéro officiel</small>
                  <strong className="ord-cv-num">{o.numero}</strong>
                </div>
              </div>
            </div>

            <div className="ord-cv-bas">
              <div>
                <small>Délivré le</small>
                <strong>{formaterDate(o.date_emission)}</strong>
              </div>
              <div>
                <small>Contrôle le</small>
                <strong>{formaterDate(o.date_tournee)}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="ord-detail-actions">
          <button
            type="button"
            className="ord-btn-enregistrer"
            onClick={() => onOuvrirPdf(o)}
            disabled={ouverture !== null}
          >
            {ouverture === cle ? "Ouverture…" : "Ouvrir le PDF"}
          </button>
        </div>
      </div>
    </article>
  );
}

/* ============================================================
   8. Page
   ============================================================ */

export default function Ordres() {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const ordreOuvertCle = params.get("ordre");

  // Filtres
  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [controleur, setControleur] = useState("");
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [page, setPage] = useState(1);

  // Données
  const [reponse, setReponse] = useState<Reponse | null>(null);
  const [controleurs, setControleurs] = useState<OptionControleur[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [tentative, setTentative] = useState(0);

  // Ouverture des PDF et retours à l'utilisateur
  const [ouverture, setOuverture] = useState<string | null>(null);
  const [notification, setNotification] = useState<EtatNotification | null>(null);
  const [attenteActif, setAttenteActif] = useState(false);
  const [attenteLibelle, setAttenteLibelle] = useState<string | undefined>(undefined);
  const [attenteSucces, setAttenteSucces] = useState(true);

  const notifier = useCallback((typeNotif: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type: typeNotif, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);

  // La recherche attend 300 ms après la dernière frappe
  useEffect(() => {
    const minuteur = window.setTimeout(() => {
      setQ(saisie.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(minuteur);
  }, [saisie]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [ordreOuvertCle]);

  useEffect(() => {
    const annulation = new AbortController();
    setChargement(true);
    setErreur("");

    api
      .get<Reponse>("/controles/ordres/", {
        params: {
          q: q || undefined,
          type: type || undefined,
          controleur: controleur || undefined,
          du: du || undefined,
          au: au || undefined,
          page,
          taille: TAILLE_PAGE,
        },
        signal: annulation.signal,
      })
      .then((r) => {
        setReponse(r.data);
        setControleurs(r.data.controleurs);
        setChargement(false);
      })
      .catch((e) => {
        if (isCancel(e)) return;
        setReponse(null);
        setChargement(false);
        if (isAxiosError(e) && e.response?.status === 400 && e.response.data?.detail) {
          setErreur(String(e.response.data.detail));
        } else if (isAxiosError(e) && e.response?.status === 403) {
          setErreur("Cette page est réservée au Directeur.");
        } else {
          setErreur("Impossible de charger les ordres délivrés. Réessayez.");
        }
      });

    return () => annulation.abort();
  }, [q, type, controleur, du, au, page, tentative]);

  const filtresActifs = Boolean(q || type || controleur || du || au);

  function reinitialiser() {
    setSaisie("");
    setQ("");
    setType("");
    setControleur("");
    setDu("");
    setAu("");
    setPage(1);
  }

  // Chaque changement de filtre ramène à la première page
  const surType = (valeur: string) => {
    setType(valeur);
    setPage(1);
  };
  const surControleur = (valeur: string) => {
    setControleur(valeur);
    setPage(1);
  };
  const surDu = (valeur: string) => {
    setDu(valeur);
    setPage(1);
  };
  const surAu = (valeur: string) => {
    setAu(valeur);
    setPage(1);
  };

  async function ouvrirPdf(ordre: Ordre) {
    const cle = cleOrdre(ordre);
    const debut = Date.now();
    setOuverture(cle);
    setAttenteSucces(true);
    setAttenteLibelle(`Préparation du PDF ${ordre.numero}…`);
    setAttenteActif(true);

    try {
      const r = await api.get(cheminPdf(ordre), { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([r.data], { type: "application/pdf" }));
      const reste = DUREE_MINI_ATTENTE - (Date.now() - debut);
      if (reste > 0) await pause(reste);
      window.open(url, "_blank");
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setAttenteActif(false);
    } catch {
      setAttenteSucces(false);
      setAttenteActif(false);
      notifier("erreur", `Le document ${ordre.numero} n'a pas pu être ouvert.`);
    } finally {
      setOuverture(null);
    }
  }

  // ---------- Données dérivées ----------

  const premiereCharge = chargement && reponse === null;
  const total = reponse?.count ?? 0;
  const resultats = useMemo(() => reponse?.resultats ?? [], [reponse]);

  const courant = useMemo(
    () => (ordreOuvertCle ? resultats.find((o) => cleOrdre(o) === ordreOuvertCle) ?? null : null),
    [resultats, ordreOuvertCle]
  );

  const proposes = useMemo(() => resultats.filter((o) => o.statut === "PROPOSEE"), [resultats]);

  const groupes = [
    {
      id: "surveiller",
      titre: "En attente de validation",
      membres: resultats.filter((o) => o.statut === "PROPOSEE"),
    },
    {
      id: "mission",
      titre: "Ordres de mission",
      membres: resultats.filter((o) => o.statut !== "PROPOSEE" && o.type === "MISSION"),
    },
    {
      id: "route",
      titre: "Ordres de route",
      membres: resultats.filter((o) => o.statut !== "PROPOSEE" && o.type === "ROUTE"),
    },
  ].filter((g) => g.membres.length > 0);

  // ---------- Contenu principal, selon l'état de la page ----------

  function rendreContenu(): ReactNode {
    if (erreur) {
      return (
        <div className="ord-erreur" role="alert">
          <span>{erreur}</span>
          <button type="button" onClick={() => setTentative((n) => n + 1)}>
            Réessayer
          </button>
        </div>
      );
    }

    if (premiereCharge) {
      return (
        <div className="ord-squelettes" aria-busy="true" aria-label="Chargement des ordres">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="ord-sq" />
          ))}
        </div>
      );
    }

    if (ordreOuvertCle) {
      return courant ? (
        <DetailOrdre key={cleOrdre(courant)} ordre={courant} ouverture={ouverture} onOuvrirPdf={ouvrirPdf} />
      ) : (
        <div className="ord-vide">
          <strong>Ordre introuvable</strong>
        </div>
      );
    }

    if (reponse && total === 0) {
      return <EtatVide filtresActifs={filtresActifs} onReinitialiser={reinitialiser} />;
    }

    if (reponse) {
      return (
        <div aria-busy={chargement} className={chargement ? "ord-en-cours" : undefined}>
          {groupes.map((g) => (
            <GroupeOrdres key={g.id} id={g.id} titre={g.titre} membres={g.membres} />
          ))}

          {reponse.pages > 1 && (
            <PaginationOrdres page={reponse.page} pages={reponse.pages} occupe={chargement} onPage={setPage} />
          )}
        </div>
      );
    }

    return null;
  }

  return (
    <div className="ord-page">
      {ordreOuvertCle ? (
        <>
          <div className="ord-ile-zone">
            <IleOrdres proposes={proposes} chargement={chargement} />
          </div>
          <div className="ord-retour">
            <BoutonRetour vers={pathname} texte="Retour aux ordres" />
          </div>
        </>
      ) : (
        <header className="ord-topbar">
          <div className="ord-bulles" aria-hidden="true">
            <span className="ord-bulle ord-bulle-1" />
            <span className="ord-bulle ord-bulle-2" />
          </div>

          <div className="ord-entete-haut">
            <div>
              <h1 className="ord-titre">Ordres délivrés</h1>
              <p className="ord-sous-titre">
                {reponse
                  ? `${total} ${total > 1 ? "ordres" : "ordre"} · registre officiel`
                  : "Registre officiel"}
              </p>
            </div>

            <div className="ord-topbar-right">
              {filtresActifs && (
                <button type="button" className="ord-btn-verre" onClick={reinitialiser}>
                  Réinitialiser
                </button>
              )}
            </div>
          </div>

          <div className="ord-ile-zone">
            <IleOrdres proposes={proposes} chargement={chargement} />
          </div>

          <FiltresOrdres
            saisie={saisie}
            type={type}
            controleur={controleur}
            du={du}
            au={au}
            controleurs={controleurs}
            onSaisie={setSaisie}
            onType={surType}
            onControleur={surControleur}
            onDu={surDu}
            onAu={surAu}
          />
        </header>
      )}

      <p className="ord-sr" role="status" aria-live="polite">
        {reponse && !chargement ? `${total} résultat${total > 1 ? "s" : ""}` : ""}
      </p>

      {rendreContenu()}

      {notification && (
        <Notification
          key={notification.cle}
          type={notification.type}
          texte={notification.texte}
          onFermer={fermerNotification}
        />
      )}

      <AttenteCentre actif={attenteActif} libelle={attenteLibelle} succes={attenteSucces} />
    </div>
  );
}