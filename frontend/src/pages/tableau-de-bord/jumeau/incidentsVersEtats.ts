import type { ElementInventaire } from "../../Sites/types";
import {
  EQUIPEMENTS,
  type EtatEquipement,
  type IdEquipement,
} from "./donnees";

// Ce dont le jumeau a besoin dans un incident (renvoyé par GET /api/incidents/)
export interface IncidentJumeau {
  id: number;
  site: number;
  type: string;
  type_libelle: string;
  gravite_libelle: string;
  element_description: string | null; // « type - description » ou null
  date_debut: string;
  cause_supposee: string | null;
  est_recurrent: boolean;
}

export type EtatDiffusion = "normale" | "degradee" | "interrompue";

export const LIBELLE_DIFFUSION: Record<EtatDiffusion, string> = {
  normale: "Diffusion normale",
  degradee: "Diffusion dégradée",
  interrompue: "Diffusion interrompue",
};

// Mot cherché dans le type de l'équipement → objet 3D (premier trouvé)
const MOTS_EQUIPEMENT: [string, IdEquipement][] = [
  ["onduleur", "onduleur"],
  ["batterie", "batteries"],
  ["groupe", "groupe"],
  ["emetteur", "emetteur"],
  ["antenne", "antenne"],
  ["pylone", "pylone"],
  ["batiment", "batiment"],
];

// Quand l'incident n'a pas d'équipement : on déduit les objets du type d'incident
const EQUIPEMENTS_PAR_TYPE: Record<string, IdEquipement[]> = {
  PROBLEME_ANTENNE: ["antenne", "pylone"],
  PANNE_EMETTEUR: ["emetteur"],
  COUPURE_ELECTRIQUE: ["onduleur", "batteries"],
  DEFAILLANCE_GROUPE: ["groupe"],
};

const TOUS: IdEquipement[] = EQUIPEMENTS.map((e) => e.id);

function sansAccents(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function trouverEquipement(texte: string): IdEquipement | null {
  const propre = sansAccents(texte);
  const trouve = MOTS_EQUIPEMENT.find(([mot]) => propre.includes(mot));
  return trouve ? trouve[1] : null;
}

function equipementsTouches(incident: IncidentJumeau): IdEquipement[] {
  if (incident.element_description) {
    // Le début du texte est le type de l'équipement : on le regarde d'abord
    const [typeElement] = incident.element_description.split(" - ");
    const id =
      trouverEquipement(typeElement) ??
      trouverEquipement(incident.element_description);
    if (id) return [id];
  }
  // INTERRUPTION, AUTRE ou type inconnu : tout le site est en alerte
  return EQUIPEMENTS_PAR_TYPE[incident.type] ?? TOUS;
}

/** Pour chacun des 7 équipements, ses incidents en cours */
export function incidentsParEquipement(
  incidents: IncidentJumeau[]
): Record<IdEquipement, IncidentJumeau[]> {
  const resultat = Object.fromEntries(
    EQUIPEMENTS.map((e) => [e.id, [] as IncidentJumeau[]])
  ) as Record<IdEquipement, IncidentJumeau[]>;

  for (const incident of incidents) {
    for (const id of equipementsTouches(incident)) {
      resultat[id].push(incident);
    }
  }
  return resultat;
}

/** Alerte dès qu'un équipement a au moins un incident en cours */
export function etatsDepuis(
  parEquipement: Record<IdEquipement, IncidentJumeau[]>
): Record<IdEquipement, EtatEquipement> {
  return Object.fromEntries(
    EQUIPEMENTS.map((e) => [
      e.id,
      parEquipement[e.id].length > 0 ? "alerte" : "conforme",
    ])
  ) as Record<IdEquipement, EtatEquipement>;
}

/** Aucun incident : normale · un incident INTERRUPTION : interrompue · sinon dégradée */
export function etatDiffusion(incidents: IncidentJumeau[]): EtatDiffusion {
  if (incidents.length === 0) return "normale";
  return incidents.some((i) => i.type === "INTERRUPTION")
    ? "interrompue"
    : "degradee";
}

/* ───────── Inventaire du site ───────── */

export interface InventaireJumeau {
  /** Éléments enregistrés, rangés sur l'objet 3D qui leur correspond */
  parEquipement: Record<IdEquipement, ElementInventaire[]>;
  /** Éléments dont le type ne correspond à aucun des 7 objets */
  autres: ElementInventaire[];
}

/** Range les éléments d'inventaire d'un site, avec les mêmes mots-clés que les incidents */
export function inventairePourSite(
  elements: ElementInventaire[]
): InventaireJumeau {
  const parEquipement = Object.fromEntries(
    EQUIPEMENTS.map((e) => [e.id, [] as ElementInventaire[]])
  ) as Record<IdEquipement, ElementInventaire[]>;
  const autres: ElementInventaire[] = [];

  for (const element of elements) {
    const id =
      trouverEquipement(element.type) ?? trouverEquipement(element.description);
    if (id) parEquipement[id].push(element);
    else autres.push(element);
  }
  return { parEquipement, autres };
}