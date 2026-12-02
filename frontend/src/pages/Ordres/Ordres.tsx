import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { isAxiosError, isCancel } from "axios";
import api from "../../api/client";
import { AttenteCentre } from "../../components/joge/Progression";
import Notification from "../../components/layout/Notification";
import PanneauIle from "../../components/layout/PanneauIle";
import type { Origine } from "../../components/layout/PanneauIle";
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

interface EtatPanneau {
  ordre: Ordre;
  origine: Origine;
}

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

const TAILLE_PAGE = 15;
const DUREE_MINI_ATTENTE = 850;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const LIBELLE_TYPE: Record<TypeOrdre, string> = {
  MISSION: "Ordre de mission",
  ROUTE: "Ordre de route",
};

const SEGMENTS: { valeur: string; libelle: string }[] = [
  { valeur: "", libelle: "Tous" },
  { valeur: "MISSION", libelle: "Mission" },
  { valeur: "ROUTE", libelle: "Route" },
];

const indice = (i: number) => ({ "--i": i }) as CSSProperties;

function formaterDate(valeur: string): string {
  const [annee, mois, jour] = valeur.slice(0, 10).split("-");
  return annee && mois && jour ? `${jour}/${mois}/${annee}` : valeur;
}

function origineDe(el: Element): Origine {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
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

function IconeRecherche() {
  return (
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
  );
}

function IconeUtilisateur() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </svg>
  );
}

export default function Ordres() {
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
  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [notification, setNotification] = useState<EtatNotification | null>(null);

  const [attenteActif, setAttenteActif] = useState(false);
  const [attenteLibelle, setAttenteLibelle] = useState<string | undefined>(undefined);
  const [attenteSucces, setAttenteSucces] = useState(true);

  const notifier = useCallback((typeNotif: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type: typeNotif, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);
  const fermerPanneau = useCallback(() => setPanneau(null), []);

  useEffect(() => {
    const minuteur = window.setTimeout(() => {
      setQ(saisie.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(minuteur);
  }, [saisie]);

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

  function surToucheCarte(e: KeyboardEvent<HTMLElement>, ordre: Ordre) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setPanneau({ ordre, origine: origineDe(e.currentTarget) });
    }
  }

  const premiereCharge = chargement && reponse === null;
  const total = reponse?.count ?? 0;
  const resultats = reponse?.resultats ?? [];
  const indexSegment = SEGMENTS.findIndex((s) => s.valeur === type);

  return (
    <div className="ord-page">

      {/* En-tête */}
      <header className="ord-topbar">
        <div className="ord-topbar-left">
          <div className="ord-pastille">
            <span className="ord-dot" aria-hidden="true" />
            {reponse
              ? `Registre officiel · ${total} ${total > 1 ? "ordres" : "ordre"}`
              : "Registre officiel"}
          </div>
          <h1 className="ord-titre">Ordres délivrés</h1>
          <p className="ord-sous-titre">
            Consultez et gérez vos ordres de mission et ordres de route délivrés.
          </p>
        </div>

        <div className="ord-topbar-right">
          {filtresActifs && (
            <button type="button" className="ord-btn-verre" onClick={reinitialiser}>
              Réinitialiser
            </button>
          )}

          <Link to="/missions" className="ord-btn-primaire">
            Attribuer une mission
            <span className="ord-btn-icone" aria-hidden="true">
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
          </Link>
        </div>
      </header>

      {/* Barre d'outils UNIFIÉE (recherche + filtres + segments) */}
      <div className="ord-toolbar">
        <label className="ord-recherche">
          <IconeRecherche />
          <input
            id="ord-q"
            type="search"
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            placeholder="Rechercher un numéro, un contrôleur…"
            aria-label="Rechercher un ordre"
            autoComplete="off"
          />
          {reponse && !chargement && (
            <span className="ord-compte">
              {total} résultat{total > 1 ? "s" : ""}
            </span>
          )}
        </label>

        <select
          className="ord-select"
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
          className="ord-select"
          value={du}
          max={au || undefined}
          onChange={changer(setDu)}
          aria-label="Délivré du"
        />

        <input
          type="date"
          className="ord-select"
          value={au}
          min={du || undefined}
          onChange={changer(setAu)}
          aria-label="Délivré au"
        />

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
      </div>

      <p className="ord-sr" role="status" aria-live="polite">
        {reponse && !chargement ? `${total} résultat${total > 1 ? "s" : ""}` : ""}
      </p>

      {/* Contenu principal */}
      <section className="ord-main">
        {erreur ? (
          <div className="ord-erreur" role="alert">
            <span>{erreur}</span>
            <button type="button" onClick={() => setTentative((n) => n + 1)}>
              Réessayer
            </button>
          </div>
        ) : premiereCharge ? (
          <div className="ord-grille" aria-busy="true" aria-label="Chargement des ordres">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="ord-squelette" style={indice(i)}>
                <span className="l1" />
                <span className="l2" />
                <span className="l3" />
              </div>
            ))}
          </div>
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
            <div className="ord-grille">
              {resultats.map((o, i) => {
                const cle = `${o.type}-${o.numero}`;
                const isole = o.portee === "MISSION";
                const estRoute = o.type === "ROUTE";
                return (
                  <article
                    key={cle}
                    className={`ord-site${estRoute ? " ord-route" : ""}`}
                    style={indice(Math.min(i, 12))}
                    role="button"
                    tabIndex={0}
                    onClick={(e) =>
                      setPanneau({ ordre: o, origine: { x: e.clientX, y: e.clientY } })
                    }
                    onKeyDown={(e) => surToucheCarte(e, o)}
                  >
                    <div className="ord-site-haut">
                      <span className="ord-site-type">{LIBELLE_TYPE[o.type]}</span>
                      <span className={`ord-site-statut ${o.statut}`}>
                        {o.statut_libelle}
                      </span>
                    </div>

                    <div className="ord-site-corps">
                      <h3>{o.numero}</h3>
                      <p>
                        <IconeUtilisateur />
                        <span>{o.controleur}</span>
                      </p>
                    </div>

                    <div className="ord-site-pied">
                      <div className="ord-site-pied-info">
                        <span>
                          Contrôle le {formaterDate(o.date_tournee)}
                          {isole ? " · Isolée" : ""}
                        </span>
                        <strong>Délivré le {formaterDate(o.date_emission)}</strong>
                      </div>

                      <div
                        className="ord-site-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="ord-btn-pdf"
                          onClick={() => ouvrirPdf(o)}
                          disabled={ouverture !== null}
                          aria-label={`Ouvrir le PDF de ${LIBELLE_TYPE[
                            o.type
                          ].toLowerCase()} ${o.numero}`}
                        >
                          {ouverture === cle ? "…" : "PDF"}
                        </button>
                        <Link
                          to={cheminTrajet(o)}
                          className="ord-pastille-lien"
                          aria-label={`Voir le trajet de ${LIBELLE_TYPE[
                            o.type
                          ].toLowerCase()} ${o.numero}`}
                        >
                          Trajet
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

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
      </section>

      {/* Modale / Panneau Détail */}
      {panneau && (
        <PanneauIle
          titre={panneau.ordre.numero}
          sousTitre={LIBELLE_TYPE[panneau.ordre.type]}
          origine={panneau.origine}
          onFermer={fermerPanneau}
        >
          {(fermer) => {
            const o = panneau.ordre;
            const cle = `${o.type}-${o.numero}`;
            const isole = o.portee === "MISSION";
            return (
              <div className="ile-vue">
                <div className="ord-badges">
                  <span className={`ord-tag ${o.type}`}>{LIBELLE_TYPE[o.type]}</span>
                  <span className={`ord-statut ${o.statut}`}>{o.statut_libelle}</span>
                  {isole && <span className="ord-isole-badge">Mission isolée</span>}
                </div>

                <dl className="ord-infos">
                  <div className="ord-info">
                    <dt>Numéro officiel</dt>
                    <dd>
                      <strong>{o.numero}</strong>
                    </dd>
                  </div>
                  <div className="ord-info">
                    <dt>Délivré le</dt>
                    <dd>
                      <strong>{formaterDate(o.date_emission)}</strong>
                    </dd>
                  </div>
                  <div className="ord-info">
                    <dt>Contrôleur</dt>
                    <dd>
                      <strong>{o.controleur}</strong>
                    </dd>
                  </div>
                  <div className="ord-info">
                    <dt>Date du contrôle</dt>
                    <dd>
                      <strong>{formaterDate(o.date_tournee)}</strong>
                      <span>{isole ? "Mission isolée" : "Mission"}</span>
                    </dd>
                  </div>
                </dl>

                <div className="ord-panneau-actions">
                  <button
                    type="button"
                    className="ord-btn-pdf"
                    onClick={() => ouvrirPdf(o)}
                    disabled={ouverture !== null}
                  >
                    {ouverture === cle ? "Ouverture…" : "Ouvrir le PDF"}
                  </button>
                  <Link to={cheminTrajet(o)} className="ord-bouton-lien">
                    Voir le trajet
                  </Link>
                  <Link
                    to={
                      isole
                        ? `/missions?mission=${o.mission_id}`
                        : `/missions?tournee=${o.tournee_id}`
                    }
                    className="ord-bouton-lien"
                  >
                    Voir la mission
                  </Link>
                  <button
                    type="button"
                    className="ord-bouton-lien"
                    onClick={fermer}
                  >
                    Fermer
                  </button>
                </div>
              </div>
            );
          }}
        </PanneauIle>
      )}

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