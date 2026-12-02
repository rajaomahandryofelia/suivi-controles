import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import client from "../../api/client";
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
import "./Conventions.css";
import "./ConventionsVerre.css";
import "./Echeances.css";

// Le panneau central : fermé, en création, ou ouvert sur une convention
type Onglet = "details" | "echeances";
type Panneau = { mode: "creer" } | { mode: "voir"; id: number; onglet: Onglet } | null;

export default function Conventions() {
  const [conventions, setConventions] = useState<Convention[]>([]);
  const [partenaires, setPartenaires] = useState<OptionPartenaire[]>([]);
  const [sites, setSites] = useState<OptionSite[]>([]);
  const [optionsIndisponibles, setOptionsIndisponibles] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [filtre, setFiltre] = useState<StatutConvention | "TOUTES">("TOUTES");
  const [recherche, setRecherche] = useState("");
  const [pdfEnCours, setPdfEnCours] = useState<number | null>(null);
  const [panneau, setPanneau] = useState<Panneau>(null);

  // (Re)charge la liste : aussi appelée après chaque création, modification ou suppression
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

  // Partenaires et sites : nécessaires au formulaire de création et de modification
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

  // Total de tous les arriérés, quel que soit le filtre choisi
  const totalArrieres = useMemo(
    () => conventions.reduce((somme, c) => somme + (Number(c.arrieres) || 0), 0),
    [conventions]
  );

  const nombrePour = (valeur: StatutConvention | "TOUTES") =>
    valeur === "TOUTES" ? conventions.length : conventions.filter((c) => c.statut === valeur).length;

  const affichees = useMemo(() => {
    const mot = recherche.trim().toLowerCase();
    return conventions.filter((c) => {
      if (filtre !== "TOUTES" && c.statut !== filtre) return false;
      if (!mot) return true;
      return [c.reference, c.partenaire_nom, c.site_nom].some((texte) =>
        texte.toLowerCase().includes(mot)
      );
    });
  }, [conventions, filtre, recherche]);

  const fermerPanneau = useCallback(() => setPanneau(null), []);

  // La convention ouverte est relue dans la liste : elle reste à jour après chaque action
  const ouverte =
    panneau?.mode === "voir"
      ? (conventions.find((c) => c.id === panneau.id) ?? null)
      : null;

  // Ouvre l'état de paiement (PDF) dans un nouvel onglet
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
  const indice = (n: number) => ({ "--i": n }) as CSSProperties;

  function reinitialiser() {
    setFiltre("TOUTES");
    setRecherche("");
  }

  function surTouche(e: KeyboardEvent<HTMLElement>, id: number) {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setPanneau({ mode: "voir", id, onglet: "details" });
    }
  }

  const nbResultats = affichees.length;

  return (
    <div className="cvg-page">
      {/* En-tête */}
      <header className="cvg-topbar">
        <div className="cvg-topbar-left">
          <div className="cvg-pastille">
            <span className="cvg-dot" />
            Suivi en direct · {conventions.length} convention{conventions.length > 1 ? "s" : ""}
          </div>
          <h1 className="cvg-titre">Conventions et paiements</h1>
          <p className="cvg-sous-titre">
            Suivez vos conventions, leurs échéances et les paiements reçus.
          </p>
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
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 3v18h18" />
                <path d="M7 15v-4M12 15V7M17 15v-7" />
              </svg>
              Arriérés
              <span className="cvg-arrieres-badge">{formaterAr(totalArrieres)}</span>
            </div>
          )}

          <button type="button" className="cvg-btn-primaire" onClick={() => setPanneau({ mode: "creer" })}>
            Nouvelle convention
            <span className="cvg-btn-icone">
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
          </button>
        </div>
      </header>

      {/* Recherche et filtres */}
      <div className="cvg-toolbar" style={indice(1)}>
        <label className="cvg-recherche">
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
            placeholder="Rechercher un partenaire, un site, un numéro…"
            aria-label="Rechercher une convention"
          />
          <span className="cvg-compte" aria-live="polite">
            {nbResultats} résultat{nbResultats > 1 ? "s" : ""}
          </span>
        </label>

        <div
          className="cvg-pills"
          role="group"
          aria-label="Filtrer les conventions"
          style={{ "--n": indexSegment, "--total": FILTRES_STATUT.length } as CSSProperties}
        >
          <span className="cvg-pills-indic" />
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
      </div>

      <section className="cvg-main">
        {erreur && (
          <div className="cvg-erreur" role="alert">
            {erreur}
            <button type="button" onClick={() => void charger()}>
              Réessayer
            </button>
          </div>
        )}

        {chargement ? (
          <div className="cvg-grille" aria-busy="true">
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="cvg-squelette" style={indice(n)}>
                <span className="l1" />
                <span className="l2" />
                <span className="l3" />
              </div>
            ))}
          </div>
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
          <div className="cvg-grille">
            {affichees.map((c, index) => {
              const arrieres = Number(c.arrieres) || 0;
              const paye = Number(c.total_paye) || 0;
              return (
                <article
                  key={c.id}
                  className={`cvg-carte ${c.statut.toLowerCase()}${arrieres > 0 ? " attention" : ""}`}
                  style={indice(Math.min(index, 12))}
                  tabIndex={0}
                  aria-label={`Convention ${c.reference}, ${c.partenaire_nom}`}
                  onClick={() => setPanneau({ mode: "voir", id: c.id, onglet: "details" })}
                  onKeyDown={(e) => surTouche(e, c.id)}
                >
                  <div className="cvg-carte-haut">
                    <span className="cvg-carte-ref">{c.reference}</span>
                    <span className="cvg-carte-statut">{c.statut_libelle}</span>
                  </div>

                  <div className="cvg-carte-corps">
                    <h3>{c.partenaire_nom}</h3>
                    <p>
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
                        <path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z" />
                        <circle cx="12" cy="10" r="2.5" />
                      </svg>
                      {c.site_nom}
                    </p>
                    <p>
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
                        <rect x="3" y="5" width="18" height="16" rx="3" />
                        <path d="M3 10h18M8 3v4M16 3v4" />
                      </svg>
                      {formaterDate(c.date_debut)} → {formaterDate(c.date_fin)}
                    </p>
                    <div className="cvg-puces">
                      <span className="cvg-puce montant">
                        {formaterAr(c.montant_periodique)} · {c.periodicite_libelle.toLowerCase()}
                      </span>
                      {paye > 0 && <span className="cvg-puce paye">Payé {formaterAr(c.total_paye)}</span>}
                    </div>
                  </div>

                  <div className="cvg-carte-pied">
                    <div>
                      <span>Arriérés</span>
                      <span className={`cvg-carte-nc ${arrieres > 0 ? "alerte" : "ok"}`}>
                        {arrieres > 0 ? formaterAr(c.arrieres) : "Aucun"}
                      </span>
                    </div>

                    <div className="cvg-actions">
                      <button
                        type="button"
                        className="conv-pdf"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPanneau({ mode: "voir", id: c.id, onglet: "echeances" });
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
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Rendu directement dans <body> : le panneau se centre sur l'écran */}
      {(panneau?.mode === "creer" || ouverte) &&
        createPortal(
          <PanneauConvention
            key={ouverte ? ouverte.id : "nouvelle"}
            convention={ouverte}
            partenaires={partenaires}
            sites={sites}
            optionsIndisponibles={optionsIndisponibles}
            onFermer={fermerPanneau}
            onActualiser={charger}
            ongletInitial={panneau?.mode === "voir" ? panneau.onglet : "details"}
            onCree={(id) => setPanneau({ mode: "voir", id, onglet: "details" })}
          />,
          document.body
        )}
    </div>
  );
}