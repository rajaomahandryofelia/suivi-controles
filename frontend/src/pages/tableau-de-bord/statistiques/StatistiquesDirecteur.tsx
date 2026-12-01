import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import api from "../../../api/client";
import { URL_STATS } from "./types";
import type { Kpis } from "./types";
import "./Statistiques.css";

function nombre(n: number): string {
  return n.toLocaleString("fr-FR");
}

interface KpiProps {
  libelle: string;
  valeur: string;
  detail?: string;
  ton?: "neutre" | "vert" | "rouge";
  icone: ReactNode;
  barre?: number | null;
}

function CarteKpi({ libelle, valeur, detail, ton = "neutre", icone, barre }: KpiProps) {
  return (
    <div className="sta-kpi">
      <span className={`sta-kpi-icone ${ton}`} aria-hidden="true">
        {icone}
      </span>
      <div className="sta-kpi-corps">
        <p className="sta-kpi-libelle">{libelle}</p>
        <p className="sta-kpi-valeur">{valeur}</p>
        {detail && <p className="sta-kpi-detail">{detail}</p>}
        {barre !== undefined && barre !== null && (
          <div className="sta-kpi-barre" aria-hidden="true">
            <span style={{ width: `${Math.max(0, Math.min(100, barre))}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

const ICONES = {
  sites: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z" />
      <circle cx="12" cy="11" r="2.2" />
    </svg>
  ),
  controles: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="4" width="14" height="17" rx="2.5" />
      <path d="M9 4.5h6M9 13l2 2 4-4.5" />
    </svg>
  ),
  anomalies: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4l9 15.5H3L12 4z" />
      <path d="M12 10v4.5M12 17.2v.1" />
    </svg>
  ),
  conformite: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V6L12 3z" />
      <path d="M8.8 12l2.2 2.2 4.2-4.4" />
    </svg>
  ),
};

// Les quatre chiffres clés du Directeur
export default function StatistiquesDirecteur() {
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    let actif = true;
    async function charger() {
      try {
        const reponse = await api.get<Kpis>(`${URL_STATS}kpis/`);
        if (!actif) return;
        setKpis(reponse.data);
        setErreur("");
      } catch {
        if (actif) setErreur("Impossible de charger les chiffres clés.");
      } finally {
        if (actif) setChargement(false);
      }
    }
    charger();
    return () => {
      actif = false;
    };
  }, []);

  return (
    <>
      {erreur && (
        <div className="sta-erreur" role="alert">
          {erreur}
        </div>
      )}

      {chargement && (
        <div className="sta-chargement">
          <span className="sta-spinner" aria-hidden="true" />
          Chargement…
        </div>
      )}

      {kpis && (
        <section className="sta-kpis" aria-label="Chiffres clés">
          <CarteKpi
            libelle="Sites suivis"
            valeur={nombre(kpis.sites_suivis)}
            detail={`${nombre(kpis.total_sites)} au total`}
            icone={ICONES.sites}
          />
          <CarteKpi
            libelle="Contrôles réalisés"
            valeur={nombre(kpis.total_controles)}
            detail="Missions clôturées"
            icone={ICONES.controles}
          />
          <CarteKpi
            libelle="Anomalies détectées"
            valeur={nombre(kpis.total_anomalies)}
            detail={`${nombre(kpis.anomalies_ouvertes)} ouverte${kpis.anomalies_ouvertes > 1 ? "s" : ""}`}
            ton={kpis.anomalies_ouvertes > 0 ? "rouge" : "neutre"}
            icone={ICONES.anomalies}
          />
          <CarteKpi
            libelle="Conformité globale"
            valeur={kpis.taux_conformite === null ? "—" : `${kpis.taux_conformite.toLocaleString("fr-FR")} %`}
            detail={kpis.taux_conformite === null ? "Aucun rapport pour l'instant" : "Score moyen des rapports"}
            ton="vert"
            icone={ICONES.conformite}
            barre={kpis.taux_conformite}
          />
        </section>
      )}
    </>
  );
}