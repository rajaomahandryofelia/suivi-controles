// Adresses de l'API
export const URL_PARTENAIRES = "/referentiels/partenaires/";
export const URL_SITES = "/referentiels/sites/";
export const URL_CONVENTIONS = "/conventions/conventions/";

export type ModePanneau = "voir" | "creer" | "modifier";

export interface Partenaire {
  id: number;
  nom: string;
  contact: string;
  telephone: string;
  email: string;
  nombre_sites?: number;
}

export interface DonneesPartenaire {
  nom: string;
  contact: string;
  telephone: string;
  email: string;
}

// Un site du partenaire (version légère de la liste des sites)
export interface SitePartenaire {
  id: number;
  nom: string;
  localisation: string;
  est_actif: boolean;
  partenaire: number | null;
  type_site_libelle: string;
  nombre_controles?: number;
  non_conformites_ouvertes?: number;
  dernier_controle?: string | null;
}

// Une convention d'un site, telle que la renvoie GET /api/conventions/conventions/
export interface ConventionDuSite {
  id: number;
  reference: string;
  statut: string;
  statut_libelle: string;
  partenaire: number;
  site: number;
  date_debut: string;
  date_fin: string | null;
}