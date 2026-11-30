// Adresse de l'API (app « controles »), réservée au Directeur
export const URL_STATS = "/controles/statistiques/";

export type Gravite = "MINEURE" | "MAJEURE" | "CRITIQUE";

export interface Kpis {
  total_sites: number;
  sites_suivis: number;
  total_controles: number;
  total_anomalies: number;
  anomalies_ouvertes: number;
  // Null tant qu'aucun rapport n'existe
  taux_conformite: number | null;
}

export interface RegionStat {
  region: string;
  libelle: string;
  total: number;
  nombre_sites: number;
}

export interface MoisStat {
  mois: number;
  libelle: string;
  total: number;
}

export interface StatsMois {
  annee: number;
  annees_disponibles: number[];
  total: number;
  mois: MoisStat[];
}

export interface PartAnomalie {
  cle: "SANS_ANOMALIE" | Gravite;
  libelle: string;
  total: number;
}

export interface SiteProbleme {
  id: number;
  nom: string;
  region: string;
  total_anomalies: number;
  critiques: number;
  majeures: number;
  mineures: number;
  criticite: Gravite;
  criticite_libelle: string;
}

export interface StatsAnomalies {
  total_controles: number;
  repartition: PartAnomalie[];
  top_sites: SiteProbleme[];
}