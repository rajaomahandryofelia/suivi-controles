// Où en est la grille d'un site : prête, ou ce qui manque
export type EtatGrille = "prete" | "aucun_modele" | "modele_inactif" | "modele_sans_critere";

// Où en est la convention du partenaire d'un site
export type EtatConvention = "sans_partenaire" | "active" | "absente";

export interface GrilleSite {
  etat: EtatGrille;
  // Le modèle à ouvrir pour corriger (vide s'il n'existe aucun modèle pour ce type)
  modele_id: number | null;
}

// Un site jamais contrôlé, tel que le renvoie GET /api/controles/a-controler/sites/
export interface SiteAControler {
  id: number;
  nom: string;
  localisation: string;
  region: string;
  region_libelle: string;
  service: string;
  service_libelle: string;
  type_site_libelle: string;
  // Le partenaire qui contient le site (vide : site sans partenaire)
  partenaire_id: number | null;
  partenaire_nom: string | null;
  convention: EtatConvention;
  // La convention à ouvrir : l'active, sinon la plus récente du site (vide : aucune n'existe)
  convention_id: number | null;
  // Pourquoi elle n'est pas active, par exemple « Convention expirée » (vide si active)
  convention_motif: string | null;
  // Le partenaire n'a pas de convention active : une dérogation serait nécessaire
  derogation_necessaire: boolean;
  grille: GrilleSite;
  // Faux : l'attribution serait refusée tant que la grille n'est pas prête
  grille_disponible: boolean;
}

export interface ReponseSitesAControler {
  date: string;
  nombre: number;
  sites: SiteAControler[];
}

// Un contrôleur libre, tel que le renvoie GET /api/controles/a-controler/controleurs/
export interface ControleurLibre {
  id: number;
  nom: string;
  matricule: string | null;
  telephone: string;
  // Nombre de contrôles déjà effectués (missions clôturées)
  nombre_missions: number;
  carte_expire_le: string;
  photo: string | null;
}

export interface ReponseControleursLibres {
  date: string;
  nombre: number;
  controleurs: ControleurLibre[];
}

// Les données envoyées à POST /api/controles/missions/attribuer/
export interface DonneesAttribution {
  controleur: number;
  date_prevue: string;
  heure_prevue: string;
  date_fin_prevue: string;
  heure_fin_prevue: string;
  etapes: { site: number }[];
  derogation_convention: boolean;
  motif_derogation: string;
  depart: string;
  transport: string;
}