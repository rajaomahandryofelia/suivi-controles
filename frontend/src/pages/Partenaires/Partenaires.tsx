import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../../api/client";
import { extraireListe } from "../outilsListe";
import Modale from "../Sites/Modale";
import { AttenteCentre } from "../../components/joge/Progression";
import DetailPartenaire from "./DetailPartenaire";
import FormulairePartenaire from "./FormulairePartenaire";
import { URL_PARTENAIRES } from "./types";
import type { DonneesPartenaire, ModePanneau, Partenaire } from "./types";
import "../Sites/Sites.css";
import "./Partenaires.css";

interface EtatPanneau {
  mode: ModePanneau;
  partenaire?: Partenaire;
}

const indice = (i: number) => ({ "--i": i }) as CSSProperties;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Durée minimale d'affichage de l'écran d'attente, pour qu'il reste lisible même si le serveur répond vite
const DUREE_MINI_ATTENTE = 1300;

export default function Partenaires() {
  const [partenaires, setPartenaires] = useState<Partenaire[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [recherche, setRecherche] = useState("");
  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [ouvert, setOuvert] = useState(false);

  // Écran d'attente central
  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const [parametres, setParametres] = useSearchParams();

  const retourListe = useCallback(() => setOuvert(false), []);
  const apresSortie = useCallback(() => setPanneau(null), []);

  // ---- Chargement des données ----

  const charger = useCallback(async (silencieux = false) => {
    try {
      const reponse = await api.get(URL_PARTENAIRES);
      setPartenaires(extraireListe<Partenaire>(reponse.data));
      setErreur("");
    } catch {
      if (!silencieux) setErreur("Impossible de charger les partenaires.");
    } finally {
      if (!silencieux) setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  // Lien depuis la fiche d'un site : /partenaires?ouvrir=<id> ouvre directement la fiche
  const idAOuvrir = parametres.get("ouvrir");
  useEffect(() => {
    if (!idAOuvrir || partenaires.length === 0) return;
    const trouve = partenaires.find((p) => String(p.id) === idAOuvrir);
    if (trouve) {
      setPanneau({ mode: "voir", partenaire: trouve });
      setOuvert(true);
    }
    setParametres({}, { replace: true });
  }, [idAOuvrir, partenaires, setParametres]);

  // ---- Exécuteur d'action avec écran d'attente ----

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

  // ---- Opérations ----

  async function creer(donnees: DonneesPartenaire) {
    await executer("Création du partenaire en cours…", async () => {
      await api.post(URL_PARTENAIRES, donnees);
      await charger(true);
    });
  }

  async function modifier(id: number, donnees: DonneesPartenaire) {
    await executer("Enregistrement des modifications…", async () => {
      await api.patch(`${URL_PARTENAIRES}${id}/`, donnees);
      await charger(true);
    });
    setPanneau((p) => (p ? { ...p, mode: "voir" } : p));
  }

  async function supprimer(partenaire: Partenaire) {
    await executer("Suppression du partenaire…", async () => {
      await api.delete(`${URL_PARTENAIRES}${partenaire.id}/`);
      await charger(true);
    });
  }

  // ---- Panneau ----

  function ouvrir(mode: ModePanneau, partenaire?: Partenaire) {
    setPanneau({ mode, partenaire });
    setOuvert(true);
  }

  function changerMode(mode: ModePanneau) {
    setPanneau((p) => (p ? { ...p, mode } : p));
  }

  function surTouche(e: KeyboardEvent<HTMLDivElement>, partenaire: Partenaire) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ouvrir("voir", partenaire);
    }
  }

  function reinitialiser() {
    setRecherche("");
  }

  const partenaireOuvert = panneau?.partenaire
    ? partenaires.find((p) => p.id === panneau.partenaire?.id) ?? panneau.partenaire
    : undefined;

  let titreModale = "";
  let sousTitreModale: string | undefined;
  if (panneau?.mode === "creer") {
    titreModale = "Nouveau partenaire";
    sousTitreModale = "Ajoutez un partenaire à votre répertoire.";
  } else if (panneau?.mode === "modifier" && partenaireOuvert) {
    titreModale = "Modifier le partenaire";
    sousTitreModale = partenaireOuvert.nom;
  } else if (panneau?.mode === "voir" && partenaireOuvert) {
    titreModale = partenaireOuvert.nom;
    sousTitreModale = partenaireOuvert.contact || "Fiche du partenaire";
  }

  // ---- Filtrage ----

  const terme = recherche.trim().toLowerCase();
  const visibles = partenaires.filter((p) =>
    !terme
      ? true
      : [p.nom, p.contact, p.telephone, p.email].join(" ").toLowerCase().includes(terme)
  );

  return (
    <div className="spg-page">
      <header className="spg-topbar">
        <div>
          <div className="spg-pastille">
            <span className="spg-dot" />
            Répertoire · {partenaires.length} partenaire{partenaires.length > 1 ? "s" : ""}
          </div>
          <h1 className="spg-titre">Registre des partenaires</h1>
          <p className="spg-sous-titre">Consultez et gérez vos partenaires de contrôle.</p>
        </div>
        <div className="spg-topbar-right">
          {recherche && (
            <button type="button" className="spg-btn-verre" onClick={reinitialiser}>
              Réinitialiser
            </button>
          )}
          <button type="button" className="spg-btn-primaire" onClick={() => ouvrir("creer")}>
            Nouveau partenaire
            <span className="spg-btn-icone">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
          </button>
        </div>
      </header>

      {erreur && (
        <div className="spg-erreur" role="alert">
          {erreur}
          <button type="button" onClick={() => charger()}>Réessayer</button>
        </div>
      )}

      <div className="spg-toolbar" style={indice(1)}>
        <label className="spg-recherche">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher un partenaire, un contact…"
          />
          <span className="spg-compte">
            {visibles.length} résultat{visibles.length > 1 ? "s" : ""}
          </span>
        </label>
      </div>

      <section className="spg-main">
        {chargement ? (
          <div className="spg-grille" aria-busy="true" aria-label="Chargement des partenaires">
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
            <strong>
              {partenaires.length === 0
                ? "Aucun partenaire pour l'instant"
                : "Aucun partenaire ne correspond"}
            </strong>
            <p>
              {partenaires.length === 0
                ? "Cliquez sur « Nouveau partenaire » pour en créer un."
                : "Essayez un autre mot-clé ou réinitialisez la recherche."}
            </p>
          </div>
        ) : (
          <div className="spg-grille">
            {visibles.map((p, i) => {
              const nombreSites = p.nombre_sites ?? 0;
              return (
                <div
                  key={p.id}
                  className="spg-site"
                  style={indice(Math.min(i, 12))}
                  onClick={() => ouvrir("voir", p)}
                  onKeyDown={(e) => surTouche(e, p)}
                  role="button"
                  tabIndex={0}
                >
                  <div className="spg-site-haut">
                    <span className="spg-site-type">Partenaire</span>
                    {nombreSites > 0 && (
                      <span className="spg-site-statut actif">
                        {nombreSites} site{nombreSites > 1 ? "s" : ""}
                      </span>
                    )}
                  </div>
                  <div className="spg-site-corps">
                    <h3>{p.nom}</h3>
                    <p>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                      {p.contact || "Aucun contact renseigné"}
                    </p>
                    {p.telephone && (
                      <p style={{ marginTop: "4px" }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                        </svg>
                        {p.telephone}
                      </p>
                    )}
                  </div>
                  <div className="spg-site-pied">
                    <div>
                      <span>E-mail</span>
                      <strong style={{ fontSize: "0.75rem", wordBreak: "break-all" }}>
                        {p.email || "Non renseigné"}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {panneau && (
        <Modale
          ouvert={ouvert}
          titre={titreModale}
          sousTitre={sousTitreModale}
          largeur={panneau.mode === "voir" ? 900 : 800}
          bloque={occupe}
          onDemandeFermer={retourListe}
          onSortie={apresSortie}
        >
          <div className="modale-anim" key={panneau.mode}>
            {panneau.mode === "creer" && (
              <FormulairePartenaire
                onEnvoyer={async (d) => {
                  await creer(d);
                  retourListe();
                }}
                onAnnuler={retourListe}
              />
            )}

            {panneau.mode === "modifier" && partenaireOuvert && (
              <FormulairePartenaire
                partenaire={partenaireOuvert}
                onEnvoyer={(d) => modifier(partenaireOuvert.id, d)}
                onAnnuler={() => changerMode("voir")}
              />
            )}

            {panneau.mode === "voir" && partenaireOuvert && (
              <DetailPartenaire
                partenaire={partenaireOuvert}
                onModifier={() => changerMode("modifier")}
                onSupprimer={async () => {
                  await supprimer(partenaireOuvert);
                  retourListe();
                }}
                onFermer={retourListe}
              />
            )}
          </div>
        </Modale>
      )}

      {/* Attente au centre de l'écran */}
      <AttenteCentre actif={occupe} libelle={libelleTache} succes={issue === "ok"} />
    </div>
  );
}