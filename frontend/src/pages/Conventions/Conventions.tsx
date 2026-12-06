import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import client from "../../api/client";
import BoutonRetour from "../../components/BoutonRetour";
import Modale from "../Sites/Modale";
import { extraireListe } from "./apiOutils";
import { ouvrirPdf } from "./ouvrirPdf";
import PanneauConvention from "./PanneauConvention";
import { FILTRES_STATUT, formaterAr, formaterDate } from "./typesConventions";
import type {
  Convention,
  OptionPartenaire,
  OptionSite,
  StatutConvention,
} from "./typesConventions";
import "../Liste.css";
import "../Sites/Sites.css";
import "./Conventions.css";
import "./ConventionsVerre.css";
import "./Echeances.css";

type EtatCarte = "valide" | "alerte" | "attente" | "brouillon";

function initiales(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function etatConvention(c: Convention): EtatCarte {
  if ((Number(c.arrieres) || 0) > 0 || c.statut === "EXPIREE") return "alerte";
  if (c.statut === "ACTIVE") return "valide";
  if (c.statut === "BROUILLON") return "brouillon";
  return "attente";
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

function IconeEtatConv({ etat }: { etat: EtatCarte }) {
  return (
    <Svg taille={14} epaisseur={2.6}>
      {etat === "valide" && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {etat === "attente" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {etat === "alerte" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5M12 16h.01" />
        </>
      )}
      {etat === "brouillon" && <path d="M6 12h12" />}
    </Svg>
  );
}

// ---------- Dynamic Island ----------

function IleConventions({
  alertes,
  chargement,
}: {
  alertes: Convention[];
  chargement: boolean;
}) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && alertes.length > 0;
  const n = alertes.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? `${n} convention${n > 1 ? "s" : ""} avec arriérés`
      : "Aucun arriéré en cours";

  return (
    <div className={`cvg-ile${deploye ? " ouverte" : ""}`} onKeyDown={(e) => e.key === "Escape" && setOuverte(false)}>
      <button type="button" className="cvg-ile-tete" onClick={() => setOuverte((o) => !o)} aria-expanded={deploye}>
        <span className={`cvg-ile-point${n > 0 ? " alerte" : ""}`} aria-hidden="true" />
        <span key={texte} className="cvg-ile-texte" role="status">
          {texte}
        </span>
        {n > 0 && <span className="cvg-ile-chevron" aria-hidden="true" />}
      </button>

      <div className="cvg-ile-corps">
        <ul>
          {alertes.map((c) => (
            <li key={c.id}>
              <Link to={`?id=${c.id}&onglet=echeances`} onClick={() => setOuverte(false)}>
                <span className="cvg-photo" aria-hidden="true">
                  {initiales(c.partenaire_nom)}
                </span>
                <strong>{c.partenaire_nom}</strong>
                <span>{formaterAr(c.arrieres)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function Conventions() {
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const idOuvert = params.get("id");
  const ongletParam = params.get("onglet") === "echeances" ? "echeances" : "details";

  // Venu de la fiche d'un partenaire : ?nouvelle=1&partenaire=3&site=12 ouvre la création pré-remplie
  const nouvelle = params.get("nouvelle");
  const partenaireParam = params.get("partenaire");
  const siteParam = params.get("site");

  const [conventions, setConventions] = useState<Convention[]>([]);
  const [partenaires, setPartenaires] = useState<OptionPartenaire[]>([]);
  const [sites, setSites] = useState<OptionSite[]>([]);
  const [optionsIndisponibles, setOptionsIndisponibles] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [filtre, setFiltre] = useState<StatutConvention | "TOUTES">("TOUTES");
  const [recherche, setRecherche] = useState("");
  const [pdfEnCours, setPdfEnCours] = useState<number | null>(null);

  // Modale uniquement pour la création d'une nouvelle convention
  const [creerOuvert, setCreerOuvert] = useState(false);
  const [modaleMontee, setModaleMontee] = useState(false);
  // Partenaire et site déjà choisis (création lancée depuis la fiche d'un partenaire)
  const [prefill, setPrefill] = useState<{ partenaire: string; site: string } | null>(null);
  const fermerModale = useCallback(() => setCreerOuvert(false), []);
  const apresSortie = useCallback(() => {
    setModaleMontee(false);
    setPrefill(null);
  }, []);

  const charger = useCallback(async () => {
    try {
      const reponse = await client.get("/conventions/conventions/");
      setConventions(extraireListe<Convention>(reponse.data));
      setErreur("");
    } catch {
      setErreur("Impossible de charger les conventions.");
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

  useEffect(() => {
    Promise.all([
      client.get("/referentiels/partenaires/"),
      client.get("/referentiels/sites/"),
    ])
      .then(([p, s]) => {
        setPartenaires(extraireListe<OptionPartenaire>(p.data));
        setSites(extraireListe<OptionSite>(s.data));
      })
      .catch(() => setOptionsIndisponibles(true));
  }, []);

  // L'adresse demande une création : on ouvre la fenêtre, puis on nettoie l'adresse
  useEffect(() => {
    if (nouvelle !== "1") return;
    setPrefill({ partenaire: partenaireParam ?? "", site: siteParam ?? "" });
    setModaleMontee(true);
    setCreerOuvert(true);
    setParams({}, { replace: true });
  }, [nouvelle, partenaireParam, siteParam, setParams]);

  const totalArrieres = useMemo(
    () => conventions.reduce((somme, c) => somme + (Number(c.arrieres) || 0), 0),
    [conventions]
  );

  const alertes = useMemo(
    () =>
      conventions
        .filter((c) => (Number(c.arrieres) || 0) > 0)
        .sort((a, b) => (Number(b.arrieres) || 0) - (Number(a.arrieres) || 0)),
    [conventions]
  );

  const mot = recherche.trim().toLowerCase();

  const filtreTexte = useMemo(() => {
    if (!mot) return conventions;
    return conventions.filter((c) =>
      [c.reference, c.partenaire_nom, c.site_nom].some((texte) =>
        texte.toLowerCase().includes(mot)
      )
    );
  }, [conventions, mot]);

  const nombrePour = (valeur: StatutConvention | "TOUTES") =>
    valeur === "TOUTES"
      ? filtreTexte.length
      : filtreTexte.filter((c) => c.statut === valeur).length;

  const affichees = useMemo(() => {
    if (filtre === "TOUTES") return filtreTexte;
    return filtreTexte.filter((c) => c.statut === filtre);
  }, [filtreTexte, filtre]);

  const groupes = [
    {
      id: "surveiller",
      titre: "À surveiller (arriérés ou expirées)",
      membres: affichees.filter((c) => (Number(c.arrieres) || 0) > 0 || c.statut === "EXPIREE"),
    },
    {
      id: "valides",
      titre: "Actives",
      membres: affichees.filter((c) => c.statut === "ACTIVE" && (Number(c.arrieres) || 0) <= 0),
    },
    {
      id: "autres",
      titre: "En attente · Suspendues",
      membres: affichees.filter(
        (c) => (Number(c.arrieres) || 0) <= 0 && c.statut !== "EXPIREE" && c.statut !== "ACTIVE"
      ),
    },
  ].filter((g) => g.membres.length > 0);

  const courant =
    idOuvert !== null ? (conventions.find((c) => String(c.id) === idOuvert) ?? null) : null;

  async function ouvrirEtat(convention: Convention) {
    setErreur("");
    setPdfEnCours(convention.id);
    const probleme = await ouvrirPdf(`/conventions/conventions/${convention.id}/etat-paiement/`);
    if (probleme) setErreur(probleme);
    setPdfEnCours(null);
  }

  const filtresActifs = filtre !== "TOUTES" || recherche.trim() !== "";
  const indexSegment = Math.max(
    0,
    FILTRES_STATUT.findIndex((choix) => choix.valeur === filtre)
  );

  function reinitialiser() {
    setFiltre("TOUTES");
    setRecherche("");
  }

  function surTouche(e: KeyboardEvent<HTMLElement>, id: number) {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setParams({ id: String(id) });
    }
  }

  const nbResultats = affichees.length;

  return (
    <div className="spg-page cvg-page">
      {idOuvert ? (
        <>
          <div className="cvg-ile-zone">
            <IleConventions alertes={alertes} chargement={chargement} />
          </div>
          <div className="sit-retour">
            <BoutonRetour vers={pathname} texte="Retour aux conventions" />
          </div>
        </>
      ) : (
        <header className="cvg-entete">
          <div className="cvg-bulles" aria-hidden="true">
            <span className="cvg-bulle cvg-bulle-1" />
            <span className="cvg-bulle cvg-bulle-2" />
          </div>

          <div className="cvg-entete-haut">
            <div>
              <h1 className="cvg-titre">Conventions</h1>
              {!chargement && !erreur && (
                <p className="cvg-sous-titre">
                  {conventions.length} convention{conventions.length > 1 ? "s" : ""} · paiements et échéances
                </p>
              )}
            </div>

            <div className="cvg-topbar-right">
              {filtresActifs && (
                <button type="button" className="cvg-btn-verre" onClick={reinitialiser}>
                  Réinitialiser
                </button>
              )}

              {!chargement && !erreur && (
                <div
                  className={`cvg-arrieres${totalArrieres > 0 ? " du" : ""}`}
                  title="Somme des montants échus et non payés"
                >
                  Arriérés
                  <span className="cvg-arrieres-badge">{formaterAr(totalArrieres)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="cvg-ile-zone">
            <IleConventions alertes={alertes} chargement={chargement} />
          </div>

          <div className="cvg-filtres-zone">
            <div
              className="cvg-pills"
              role="group"
              aria-label="Filtrer les conventions"
              style={{ "--n": indexSegment, "--total": FILTRES_STATUT.length } as CSSProperties}
            >
              <span className="cvg-pills-indic" aria-hidden="true" />
              {FILTRES_STATUT.map((choix) => (
                <button
                  key={choix.valeur}
                  type="button"
                  aria-pressed={filtre === choix.valeur}
                  className={`cvg-pill${filtre === choix.valeur ? " active" : ""}`}
                  onClick={() => setFiltre(choix.valeur)}
                  title={`${nombrePour(choix.valeur)} convention${nombrePour(choix.valeur) > 1 ? "s" : ""}`}
                >
                  {choix.texte}
                  <small>{nombrePour(choix.valeur)}</small>
                </button>
              ))}
            </div>

            <div className="cvg-barre">
              <label className="cvg-recherche">
                <Svg taille={18} epaisseur={2}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </Svg>
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Partenaire, site, numéro…"
                  aria-label="Rechercher une convention"
                />
              </label>
              <button
                type="button"
                className="cvg-ajouter"
                onClick={() => {
                  setPrefill(null);
                  setModaleMontee(true);
                  setCreerOuvert(true);
                }}
                aria-label="Nouvelle convention"
                title="Nouvelle convention"
              >
                <Svg taille={20} epaisseur={2.8}>
                  <path d="M12 5v14M5 12h14" />
                </Svg>
              </button>
            </div>
          </div>
        </header>
      )}

      {erreur && (
        <div className="cvg-erreur" role="alert">
          {erreur}
          <button type="button" onClick={() => void charger()}>
            Réessayer
          </button>
        </div>
      )}

      {chargement ? (
        <div className="cvg-squelettes" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <span key={n} className="cvg-sq" />
          ))}
        </div>
      ) : idOuvert ? (
        courant ? (
          <PanneauConvention
            key={courant.id}
            convention={courant}
            partenaires={partenaires}
            sites={sites}
            optionsIndisponibles={optionsIndisponibles}
            onFermer={() => setParams({})}
            onActualiser={charger}
            ongletInitial={ongletParam}
            onCree={(id) => setParams({ id: String(id) })}
          />
        ) : (
          !erreur && (
            <div className="cvg-vide">
              <strong>Convention introuvable</strong>
            </div>
          )
        )
      ) : nbResultats === 0 ? (
        !erreur && (
          <div className="cvg-vide">
            <strong>
              {conventions.length === 0 ? "Aucune convention pour l'instant" : "Aucun résultat"}
            </strong>
            <p>
              {conventions.length === 0
                ? "Cliquez sur « Nouvelle convention » pour en créer une."
                : "Aucune convention ne correspond à ces critères."}
            </p>
          </div>
        )
      ) : (
        groupes.map((g) => (
          <section key={g.id} className={`cvg-groupe cvg-groupe-${g.id}`}>
            <h2>
              {g.titre} <span>{g.membres.length}</span>
            </h2>
            <ul>
              {g.membres.map((c, index) => {
                const arrieres = Number(c.arrieres) || 0;
                const etat = etatConvention(c);
                const pilule = arrieres > 0 ? `Arriérés : ${formaterAr(c.arrieres)}` : c.statut_libelle;

                return (
                  <li key={c.id} style={{ "--i": Math.min(index, 14) } as CSSProperties}>
                    <article
                      className={`cvg-rond cvg-rond-${etat}`}
                      tabIndex={0}
                      aria-label={`Convention ${c.reference}, ${c.partenaire_nom}`}
                      title={`${c.reference} · ${c.site_nom} · ${formaterDate(c.date_debut)} → ${formaterDate(c.date_fin)}`}
                      onClick={() => setParams({ id: String(c.id) })}
                      onKeyDown={(e) => surTouche(e, c.id)}
                    >
                      <span className="cvg-rond-bande" aria-hidden="true" />
                      <span className="cvg-rond-cercle">
                        <span className="cvg-photo" aria-hidden="true">
                          {initiales(c.partenaire_nom)}
                        </span>
                        <span className={`cvg-etat cvg-etat-${etat}`} aria-hidden="true">
                          <IconeEtatConv etat={etat} />
                        </span>
                      </span>

                      <span className="cvg-rond-nom">{c.partenaire_nom}</span>
                      <span className="cvg-rond-sub cvg-rond-ref">{c.reference}</span>
                      <span className="cvg-rond-sub">{c.site_nom}</span>
                      <span className="cvg-rond-delai">{pilule}</span>

                      <div className="cvg-actions">
                        <button
                          type="button"
                          className="conv-pdf"
                          onClick={(e) => {
                            e.stopPropagation();
                            setParams({ id: String(c.id), onglet: "echeances" });
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          title="Voir les échéances et enregistrer un paiement"
                        >
                          Paiements
                        </button>
                        <button
                          type="button"
                          className="conv-pdf"
                          onClick={(e) => {
                            e.stopPropagation();
                            void ouvrirEtat(c);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          disabled={pdfEnCours === c.id}
                          title="Ouvrir l'état de paiement en PDF"
                        >
                          {pdfEnCours === c.id ? "…" : "État PDF"}
                        </button>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {modaleMontee && (
        <Modale
          ouvert={creerOuvert}
          titre="Nouvelle convention"
          sousTitre="Créez une convention et associez-la à un partenaire et un site."
          largeur={780}
          onDemandeFermer={fermerModale}
          onSortie={apresSortie}
        >
          <div className="modale-anim">
            <PanneauConvention
              convention={null}
              partenaires={partenaires}
              sites={sites}
              optionsIndisponibles={optionsIndisponibles}
              prefill={prefill ?? undefined}
              onFermer={fermerModale}
              onActualiser={charger}
              onCree={(id) => {
                fermerModale();
                setParams({ id: String(id) });
              }}
            />
          </div>
        </Modale>
      )}
    </div>
  );
}