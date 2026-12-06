import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../../api/client";
import FicheAttribution from "./FicheAttribution";
import type { ReponseSitesAControler, SiteAControler } from "./typesAControler";
import "./SitesAControler.css";

// « Alaotra-Mangoro · Radio · Pylône » (sans région : la localisation prend sa place)
function detailSite(site: SiteAControler): string {
  return [site.region_libelle || site.localisation, site.service_libelle, site.type_site_libelle]
    .filter(Boolean)
    .join(" · ");
}

// Pastille « Grille » : verte si prête, rouge avec ce qui manque sinon
function pastilleGrille(site: SiteAControler): { texte: string; classe: string } {
  switch (site.grille.etat) {
    case "prete":
      return { texte: "Grille prête", classe: " sup-badge--vert" };
    case "modele_inactif":
      return { texte: "Grille désactivée", classe: " sup-badge--rouge" };
    case "modele_sans_critere":
      return { texte: "Grille sans critère", classe: " sup-badge--rouge" };
    default:
      return { texte: `Aucune grille « ${site.type_site_libelle} »`, classe: " sup-badge--rouge" };
  }
}

// Pastille « Convention » : jamais rouge, une dérogation reste possible
function pastilleConvention(site: SiteAControler): { texte: string; classe: string } {
  switch (site.convention) {
    case "active":
      return { texte: "Convention active", classe: " sup-badge--vert" };
    case "absente":
      return { texte: site.convention_motif ?? "Convention absente", classe: "" };
    default:
      return { texte: "Sans partenaire", classe: "" };
  }
}

// Où corriger la grille : le modèle existant, ou le formulaire « Nouveau modèle »
function lienGrille(site: SiteAControler): string {
  const { etat, modele_id } = site.grille;
  if (etat !== "aucun_modele" && modele_id !== null) return `/grilles?id=${modele_id}`;
  return "/grilles?vue=nouveau-modele";
}

// Carte « Sites à contrôler » : les sites jamais contrôlés, prêts ou à préparer, avec le choix
// direct d'un contrôleur libre pour les sites prêts. Elle réutilise l'enveloppe et les lignes
// « sup- » de SupervisionIncidents.css.
export default function SitesAControler() {
  const [donnees, setDonnees] = useState<ReponseSitesAControler | null>(null);
  const [erreur, setErreur] = useState(false);
  const [siteChoisi, setSiteChoisi] = useState<SiteAControler | null>(null);
  const [message, setMessage] = useState("");

  const charger = useCallback(async () => {
    try {
      const reponse = await api.get<ReponseSitesAControler>("/controles/a-controler/sites/");
      setDonnees(reponse.data);
      setErreur(false);
    } catch {
      setErreur(true);
    }
  }, []);

  // Chargement à l'ouverture, puis une fois par minute
  useEffect(() => {
    charger();
    const minuteur = window.setInterval(charger, 60000);
    return () => window.clearInterval(minuteur);
  }, [charger]);

  // Le message de confirmation disparaît tout seul
  useEffect(() => {
    if (!message) return;
    const minuteur = window.setTimeout(() => setMessage(""), 8000);
    return () => window.clearTimeout(minuteur);
  }, [message]);

  const fermerFiche = useCallback(() => setSiteChoisi(null), []);

  // Mission attribuée : la fiche se ferme, le site quitte la liste
  const apresAttribution = useCallback(
    (nomControleur: string) => {
      setSiteChoisi(null);
      setMessage(`Mission attribuée à ${nomControleur}.`);
      charger();
    },
    [charger]
  );

  let contenu;

  if (!donnees) {
    contenu = erreur ? (
      <div className="tdb-erreur" role="alert">
        Impossible de charger les sites à contrôler.
      </div>
    ) : (
      <div className="tdb-chargement">
        <span className="tdb-spinner" aria-hidden="true" />
        Chargement…
      </div>
    );
  } else if (donnees.nombre === 0) {
    contenu = (
      <div className="sup-conforme">
        <span className="sup-conforme-icone" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <strong>Tous les sites ont été contrôlés</strong>
        <p>Aucun site n'attend un premier contrôle.</p>
      </div>
    );
  } else {
    contenu = (
      <ul className="sup-liste" tabIndex={0} aria-label="Sites jamais contrôlés">
        {donnees.sites.map((s) => {
          const grille = pastilleGrille(s);
          const convention = pastilleConvention(s);
          return (
            <li key={s.id} className="sup-ligne">
              <div className="sup-ligne-corps">
                <strong className="sup-ligne-titre">{s.nom}</strong>
                <span className="sup-ligne-detail">{detailSite(s)}</span>
                <div className="sup-badges">
                  <span className={`sup-badge${grille.classe}`}>{grille.texte}</span>
                  <span className={`sup-badge${convention.classe}`}>{convention.texte}</span>
                </div>
                {s.convention === "absente" && (
                  <Link
                    className="sac-lien"
                    to={
                      s.convention_id !== null
                        ? `/conventions?id=${s.convention_id}`
                        : "/conventions"
                    }
                  >
                    {s.convention_id !== null ? "Voir la convention" : "Créer une convention"}
                  </Link>
                )}
              </div>

              {s.grille_disponible ? (
                <button
                  type="button"
                  className="sac-choisir"
                  aria-label={`Choisir un contrôleur pour ${s.nom}`}
                  onClick={() => setSiteChoisi(s)}
                >
                  Choisir
                </button>
              ) : (
                <Link
                  className="sac-preparer"
                  to={lienGrille(s)}
                  aria-label={`Préparer la grille de ${s.nom}`}
                  title={
                    s.grille.etat === "aucun_modele"
                      ? "Créer un modèle de grille pour ce type de site"
                      : "Ouvrir le modèle de grille à corriger"
                  }
                >
                  Préparer
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <article className="sup-carte-bloc">
        <div className="sup-bloc-tete">
          <h3>Sites à contrôler</h3>
          {donnees && donnees.nombre > 0 && (
            <span className="sup-etiquette">
              {donnees.nombre} jamais contrôlé{donnees.nombre > 1 ? "s" : ""}
            </span>
          )}
        </div>
        {message && (
          <div className="sac-message" role="status">
            {message}
          </div>
        )}
        <div className="sup-zone">{contenu}</div>
      </article>

      {/* Hors de la carte : son verre dépoli enfermerait la fenêtre superposée */}
      {siteChoisi && (
        <FicheAttribution
          site={siteChoisi}
          onFermer={fermerFiche}
          onAttribuee={apresAttribution}
        />
      )}
    </>
  );
}