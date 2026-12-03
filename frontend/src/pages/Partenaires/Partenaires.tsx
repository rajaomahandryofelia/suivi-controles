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
import "./Partenaires.css";

interface EtatPanneau {
  mode: ModePanneau;
  partenaire?: Partenaire;
}

const indice = (i: number) => ({ "--i": i }) as CSSProperties;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

const DUREE_MINI_ATTENTE = 1300;

export default function Partenaires() {
  const [partenaires, setPartenaires] = useState<Partenaire[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [recherche, setRecherche] = useState("");
  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [ouvert, setOuvert] = useState(false);

  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const [parametres, setParametres] = useSearchParams();

  const retourListe = useCallback(() => setOuvert(false), []);
  const apresSortie = useCallback(() => setPanneau(null), []);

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

  const terme = recherche.trim().toLowerCase();
  const visibles = partenaires.filter((p) =>
    !terme
      ? true
      : [p.nom, p.contact, p.telephone, p.email].join(" ").toLowerCase().includes(terme)
  );

  return (
    <div className="ctl-page pat-page">
      <header className="ctl-entete">
        <span className="ctl-bulle ctl-bulle-1" aria-hidden="true" />
        <span className="ctl-bulle ctl-bulle-2" aria-hidden="true" />

        <div className="ctl-entete-haut">
          <div>
            <h1>Registre des partenaires</h1>
            {!chargement && !erreur && (
              <p>
                {pluriel(partenaires.length, "partenaire")} répertorié{partenaires.length > 1 ? "s" : ""}
              </p>
            )}
          </div>

          <label className="ctl-recherche">
            <svg
              width="18"
              height="18"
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
              placeholder="Rechercher un partenaire, un contact…"
              aria-label="Rechercher un partenaire"
            />
          </label>
        </div>

        <div className="pat-entete-bas">
          {recherche && (
            <button type="button" className="ctl-btn-annuler" onClick={() => setRecherche("")}>
              Réinitialiser la recherche
            </button>
          )}
          <button type="button" className="gri-nouveau" onClick={() => ouvrir("creer")}>
            + Nouveau partenaire
          </button>
        </div>
      </header>

      {erreur && (
        <div className="ctl-erreur" role="alert">
          {erreur}{" "}
          <button type="button" className="ctl-btn-annuler" onClick={() => charger()}>
            Réessayer
          </button>
        </div>
      )}

      {chargement ? (
        <div className="ctl-squelettes" aria-busy="true" aria-label="Chargement des partenaires">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="ctl-sq" style={indice(i)} />
          ))}
        </div>
      ) : visibles.length === 0 ? (
        !erreur && (
          <p className="ctl-vide">
            {partenaires.length === 0
              ? "Aucun partenaire pour l'instant. Cliquez sur « + Nouveau partenaire » pour en créer un."
              : `Aucun partenaire ne correspond à « ${recherche} ».`}
          </p>
        )
      ) : (
        <section className="ctl-groupe">
          <h2>
            Partenaires <span>{visibles.length}</span>
          </h2>
          <ul>
            {visibles.map((p, i) => {
              const nombreSites = p.nombre_sites ?? 0;
              const etat = nombreSites > 0 ? "valide" : "bientot";
              return (
                <li key={p.id} style={indice(Math.min(i, 14))}>
                  <div
                    className={`ctl-rond ctl-rond-${etat} pat-carte`}
                    onClick={() => ouvrir("voir", p)}
                    onKeyDown={(e) => surTouche(e, p)}
                    role="button"
                    tabIndex={0}
                  >
                    <span className="ctl-rond-bande" aria-hidden="true" />
                    <span className="ctl-rond-cercle">
                      <span className="ctl-photo" aria-hidden="true">
                        {p.nom.slice(0, 2).toUpperCase()}
                      </span>
                      <span className={`ctl-etat ctl-etat-${etat}`} aria-hidden="true">
                        {nombreSites > 0 ? "✓" : "!"}
                      </span>
                    </span>
                    <span className="ctl-rond-nom">{p.nom}</span>
                    <span className="ctl-rond-delai">{pluriel(nombreSites, "site")}</span>
                    <span className="pat-carte-meta">
                      {p.contact || p.telephone || p.email || "Coordonnées à compléter"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {panneau && (
        <Modale
          ouvert={ouvert}
          titre={titreModale}
          sousTitre={sousTitreModale}
          largeur={panneau.mode === "voir" ? 1040 : 800}
          bloque={occupe}
          onDemandeFermer={retourListe}
          onSortie={apresSortie}
        >
          <div className="modale-anim ctl-page" key={panneau.mode}>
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

      <AttenteCentre actif={occupe} libelle={libelleTache} succes={issue === "ok"} />
    </div>
  );
}