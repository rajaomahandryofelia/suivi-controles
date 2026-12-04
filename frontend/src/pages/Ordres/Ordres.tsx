import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { isAxiosError, isCancel } from "axios";
import api from "../../api/client";
import BoutonRetour from "../../components/BoutonRetour";
import { AttenteCentre } from "../../components/joge/Progression";
import Notification from "../../components/layout/Notification";
import "./Ordres.css";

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

// ---------- Dynamic Island ----------

function IleOrdres({
  proposes,
  chargement,
}: {
  proposes: Ordre[];
  chargement: boolean;
}) {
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
            const cle = `${o.type}-${o.numero}`;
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

// ---------- Badge cliquable (identique à Rond dans ListeControleurs) ----------

function RondOrdre({ o, rang }: { o: Ordre; rang: number }) {
  const cle = `${o.type}-${o.numero}`;
  const etat = o.statut === "PROPOSEE" ? "attente" : o.type === "ROUTE" ? "route" : "valide";

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={`?ordre=${encodeURIComponent(cle)}`}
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
        <span className="ord-rond-delai">{o.controleur}</span>
      </Link>
    </li>
  );
}

// ---------- Détail sur page (identique à Detail dans ListeControleurs) ----------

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
  const cle = `${o.type}-${o.numero}`;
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

      {/* Colonne gauche : Identité, Stats, Liens */}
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

      {/* Colonne droite : Carte 3D + bouton PDF */}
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

// ---------- Page ----------

export default function Ordres() {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const ordreOuvertCle = params.get("ordre");

  const [saisie, setSaisie] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [controleur, setControleur] = useState("");
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [page, setPage] = useState(1);

  const [reponse, setReponse] = useState<Reponse | null>(null);
  const [controleurs, setControleurs] = useState<OptionControleur[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [tentative, setTentative] = useState(0);

  const [ouverture, setOuverture] = useState<string | null>(null);
  const [notification, setNotification] = useState<EtatNotification | null>(null);

  const [attenteActif, setAttenteActif] = useState(false);
  const [attenteLibelle, setAttenteLibelle] = useState<string | undefined>(undefined);
  const [attenteSucces, setAttenteSucces] = useState(true);

  const notifier = useCallback((typeNotif: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type: typeNotif, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);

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

  function changer(modifier: (valeur: string) => void) {
    return (e: { target: { value: string } }) => {
      modifier(e.target.value);
      setPage(1);
    };
  }

  function choisirType(valeur: string) {
    setType(valeur);
    setPage(1);
  }

  async function ouvrirPdf(ordre: Ordre) {
    const cle = `${ordre.type}-${ordre.numero}`;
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

  const premiereCharge = chargement && reponse === null;
  const total = reponse?.count ?? 0;
  const resultats = useMemo(() => reponse?.resultats ?? [], [reponse]);
  const indexSegment = SEGMENTS.findIndex((s) => s.valeur === type);

  const courant = useMemo(
    () =>
      ordreOuvertCle
        ? resultats.find((o) => `${o.type}-${o.numero}` === ordreOuvertCle) ?? null
        : null,
    [resultats, ordreOuvertCle]
  );

  const proposes = useMemo(
    () => resultats.filter((o) => o.statut === "PROPOSEE"),
    [resultats]
  );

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

          <div className="ord-filtres-zone">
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
                  onClick={() => choisirType(s.valeur)}
                >
                  {s.libelle}
                </button>
              ))}
            </div>

            <div className="ord-sous-filtres">
              <select
                value={controleur}
                onChange={changer(setControleur)}
                aria-label="Filtrer par contrôleur"
              >
                <option value="">Tous les contrôleurs</option>
                {controleurs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={du}
                max={au || undefined}
                onChange={changer(setDu)}
                aria-label="Délivré du"
              />

              <input
                type="date"
                value={au}
                min={du || undefined}
                onChange={changer(setAu)}
                aria-label="Délivré au"
              />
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
                  onChange={(e) => setSaisie(e.target.value)}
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
        </header>
      )}

      <p className="ord-sr" role="status" aria-live="polite">
        {reponse && !chargement ? `${total} résultat${total > 1 ? "s" : ""}` : ""}
      </p>

      {erreur ? (
        <div className="ord-erreur" role="alert">
          <span>{erreur}</span>
          <button type="button" onClick={() => setTentative((n) => n + 1)}>
            Réessayer
          </button>
        </div>
      ) : premiereCharge ? (
        <div className="ord-squelettes" aria-busy="true" aria-label="Chargement des ordres">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="ord-sq" />
          ))}
        </div>
      ) : ordreOuvertCle ? (
        courant ? (
          <DetailOrdre
            key={`${courant.type}-${courant.numero}`}
            ordre={courant}
            ouverture={ouverture}
            onOuvrirPdf={ouvrirPdf}
          />
        ) : (
          <div className="ord-vide">
            <strong>Ordre introuvable</strong>
          </div>
        )
      ) : reponse && total === 0 ? (
        <div className="ord-vide">
          <strong>Aucun ordre trouvé</strong>
          <p>
            {filtresActifs ? (
              <>
                Modifiez la recherche ou les filtres, ou{" "}
                <button type="button" onClick={reinitialiser}>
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
      ) : reponse ? (
        <div aria-busy={chargement} className={chargement ? "ord-en-cours" : undefined}>
          {groupes.map((g) => (
            <section key={g.id} className={`ord-groupe ord-groupe-${g.id}`}>
              <h2>
                {g.titre} <span>{g.membres.length}</span>
              </h2>
              <ul>
                {g.membres.map((o, i) => (
                  <RondOrdre key={`${o.type}-${o.numero}`} o={o} rang={i} />
                ))}
              </ul>
            </section>
          ))}

          {reponse.pages > 1 && (
            <nav className="ord-pagination" aria-label="Pagination des ordres">
              <button
                type="button"
                className="ord-page-btn"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={reponse.page <= 1 || chargement}
              >
                Précédent
              </button>
              <span aria-current="page">
                Page {reponse.page} sur {reponse.pages}
              </span>
              <button
                type="button"
                className="ord-page-btn"
                onClick={() => setPage((p) => Math.min(reponse.pages, p + 1))}
                disabled={reponse.page >= reponse.pages || chargement}
              >
                Suivant
              </button>
            </nav>
          )}
        </div>
      ) : null}

      {notification && (
        <Notification
          key={notification.cle}
          type={notification.type}
          texte={notification.texte}
          onFermer={fermerNotification}
        />
      )}

      <AttenteCentre
        actif={attenteActif}
        libelle={attenteLibelle}
        succes={attenteSucces}
      />
    </div>
  );
}