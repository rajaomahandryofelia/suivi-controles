import { Link } from "react-router-dom";
import { formaterDate } from "../outilsListe";
import type { ConventionDuSite } from "./types";
import "./ConventionsDuSite.css";

// Vert = active, rouge = expirée (alerte), neutre pour le reste
const CLASSE_STATUT: Record<string, string> = {
  ACTIVE: "vert",
  EXPIREE: "rouge",
};

interface Props {
  partenaireId: number;
  siteId: number;
  conventions: ConventionDuSite[];
  chargement: boolean;
  erreur: string;
}

// Les conventions d'un site, dans sa ligne dépliée de la fiche d'un partenaire
export default function ConventionsDuSite({
  partenaireId,
  siteId,
  conventions,
  chargement,
  erreur,
}: Props) {
  // La création s'ouvre avec le partenaire et le site déjà choisis
  const lienCreation = `/conventions?nouvelle=1&partenaire=${partenaireId}&site=${siteId}`;
  const aucuneActive = !conventions.some((c) => c.statut === "ACTIVE");

  let contenu;

  if (erreur) {
    contenu = (
      <p className="pcs-message pcs-message--erreur" role="alert">
        {erreur}
      </p>
    );
  } else if (chargement) {
    contenu = <p className="pcs-message">Chargement des conventions…</p>;
  } else if (conventions.length === 0) {
    contenu = (
      <div className="pcs-pied">
        <p className="pcs-message">Aucune convention n'existe pour ce site.</p>
        <Link className="pcs-bouton" to={lienCreation}>
          Créer une convention
        </Link>
      </div>
    );
  } else {
    contenu = (
      <>
        <ul className="pcs-liste">
          {conventions.map((c) => (
            <li key={c.id} className="pcs-ligne">
              <span className={`pat-badge ${CLASSE_STATUT[c.statut] ?? "neutre"}`}>
                {c.statut_libelle}
              </span>
              <span className="pcs-texte">
                <strong>{c.reference}</strong>
                <small>
                  {formaterDate(c.date_debut)}
                  {c.date_fin ? ` → ${formaterDate(c.date_fin)}` : ""}
                </small>
              </span>
              <Link
                className="pcs-bouton"
                to={`/conventions?id=${c.id}`}
                aria-label={`Ouvrir la convention ${c.reference}`}
              >
                Ouvrir
              </Link>
            </li>
          ))}
        </ul>
        {aucuneActive && (
          <div className="pcs-pied">
            <Link className="pcs-bouton" to={lienCreation}>
              Nouvelle convention
            </Link>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="pcs">
      <h4 className="pcs-titre">Convention de ce site</h4>
      {contenu}
    </div>
  );
}