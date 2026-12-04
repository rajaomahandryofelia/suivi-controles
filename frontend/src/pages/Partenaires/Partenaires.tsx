import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import api from "../../api/client";
import BoutonRetour from "../../components/BoutonRetour";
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
  // La modale ne sert plus qu'à créer et modifier
  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [ouvert, setOuvert] = useState(false);

  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  // Le détail ouvert est lu dans l'adresse : ?id=12
  const [parametres, setParametres] = useSearchParams();
  const { pathname } = useLocation();
  const idOuvert = parametres.get("id");
  const courant = partenaires.find((p) => String(p.id) === idOuvert);

  const retourModale = useCallback(() => setOuvert(false), []);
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

  // Les anciens liens ?ouvrir=12 ouvrent aussi le détail
  const idAOuvrir = parametres.get("ouvrir");
  useEffect(() => {
    if (idAOuvrir) setParametres({ id: idAOuvrir }, { replace: true });
  }, [idAOuvrir, setParametres]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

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
    retourModale();
  }

  async function modifier(id: number, donnees: DonneesPartenaire) {
    await executer("Enregistrement des modifications…", async () => {
      await api.patch(`${URL_PARTENAIRES}${id}/`, donnees);
      await charger(true);
    });
    retourModale();
  }

  async function supprimer(partenaire: Partenaire) {
    await executer("Suppression du partenaire…", async () => {
      await api.delete(`${URL_PARTENAIRES}${partenaire.id}/`);
      setParametres({}, { replace: true });
      await charger(true);
    });
  }

  function ouvrirModale(mode: ModePanneau, partenaire?: Partenaire) {
    setPanneau({ mode, partenaire });
    setOuvert(true);
  }

  const voir = (p: Partenaire) => setParametres({ id: String(p.id) });

  function surTouche(e: KeyboardEvent<HTMLDivElement>, partenaire: Partenaire) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      voir(partenaire);
    }
  }

  const terme = recherche.trim().toLowerCase();
  const visibles = partenaires.filter((p) =>
    !terme
      ? true
      : [p.nom, p.contact, p.telephone, p.email].join(" ").toLowerCase().includes(terme)
  );

  return (
    <div className="ctl-page pat-page">
      {idOuvert ? (
        <div className="ctl-retour">
          <BoutonRetour vers={pathname} texte="Retour aux partenaires" />
        </div>
      ) : (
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

            <div className="pat-barre">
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
              <button
                type="button"
                className="pat-ajouter"
                onClick={() => ouvrirModale("creer")}
                aria-label="Nouveau partenaire"
                title="Nouveau partenaire"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
          </div>
        </header>
      )}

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
      ) : idOuvert ? (
        courant ? (
          <DetailPartenaire
            key={courant.id}
            partenaire={courant}
            onModifier={() => ouvrirModale("modifier", courant)}
            onSupprimer={() => supprimer(courant)}
            onFermer={() => setParametres({})}
          />
        ) : (
          !erreur && <p className="ctl-vide">Partenaire introuvable.</p>
        )
      ) : visibles.length === 0 ? (
        !erreur && (
          <p className="ctl-vide">
            {partenaires.length === 0
              ? "Aucun partenaire pour l'instant. Cliquez sur le bouton « + » pour en créer un."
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
                    onClick={() => voir(p)}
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
          titre={panneau.mode === "creer" ? "Nouveau partenaire" : "Modifier le partenaire"}
          sousTitre={
            panneau.mode === "creer" ? "Ajoutez un partenaire à votre répertoire." : panneau.partenaire?.nom
          }
          largeur={800}
          bloque={occupe}
          onDemandeFermer={retourModale}
          onSortie={apresSortie}
        >
          <div className="modale-anim ctl-page" key={panneau.mode}>
            <FormulairePartenaire
              partenaire={panneau.partenaire}
              onEnvoyer={(d) => (panneau.partenaire ? modifier(panneau.partenaire.id, d) : creer(d))}
              onAnnuler={retourModale}
            />
          </div>
        </Modale>
      )}

      <AttenteCentre actif={occupe} libelle={libelleTache} succes={issue === "ok"} />
    </div>
  );
}