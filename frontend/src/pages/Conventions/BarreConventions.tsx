import type { CSSProperties } from "react";
import { FILTRES_STATUT, formaterAr } from "./typesConventions";
import type { StatutConvention } from "./typesConventions";

interface Props {
  filtre: StatutConvention | "TOUTES";
  onFiltre: (valeur: StatutConvention | "TOUTES") => void;
  nombrePour: (valeur: StatutConvention | "TOUTES") => number;
  onNouvelle: () => void;
  recherche: string;
  onRecherche: (texte: string) => void;
  totalArrieres: number | null;
}

// Pilule de filtres + bouton d'ajout, puis recherche et total des arriérés
export default function BarreConventions({
  filtre,
  onFiltre,
  nombrePour,
  onNouvelle,
  recherche,
  onRecherche,
  totalArrieres,
}: Props) {
  const indexSegment = Math.max(
    0,
    FILTRES_STATUT.findIndex((choix) => choix.valeur === filtre)
  );

  return (
    <div className="cvg-entete">
      <div className="cvg-entete-haut">
        <label className="cvg-recherche">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={recherche}
            onChange={(e) => onRecherche(e.target.value)}
            placeholder="Partenaire, site, numéro…"
            aria-label="Rechercher une convention"
          />
        </label>

        <div className="cvg-topbar-right">
          {totalArrieres !== null && (
            <div
              className={`cvg-arrieres${totalArrieres > 0 ? " du" : ""}`}
              title="Somme des montants échus et non payés"
            >
              Arriérés
              <span className="cvg-arrieres-badge">{formaterAr(totalArrieres)}</span>
            </div>
          )}

          <button type="button" className="cvg-btn-primaire" onClick={onNouvelle}>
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
      </div>

      <div className="cvg-filtres-zone">
        <div
          className="cvg-pills"
          role="group"
          aria-label="Filtrer les conventions"
          style={{ "--n": indexSegment, "--total": FILTRES_STATUT.length } as CSSProperties}
        >
          <span className="cvg-pills-indic" aria-hidden="true" />
          {FILTRES_STATUT.map((choix) => {
            const nombre = nombrePour(choix.valeur);
            return (
              <button
                key={choix.valeur}
                type="button"
                aria-pressed={filtre === choix.valeur}
                className={`cvg-pill${filtre === choix.valeur ? " active" : ""}`}
                onClick={() => onFiltre(choix.valeur)}
                title={`${nombre} convention${nombre > 1 ? "s" : ""}`}
              >
                {choix.texte}
                <small>{nombre}</small>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}