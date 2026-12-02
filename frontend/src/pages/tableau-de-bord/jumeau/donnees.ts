export type EtatEquipement = "conforme" | "alerte";

export type IdEquipement =
  | "antenne"
  | "pylone"
  | "batiment"
  | "emetteur"
  | "onduleur"
  | "batteries"
  | "groupe";

export interface Equipement {
  id: IdEquipement;
  nom: string;
  categorie: string;
  /** État de démonstration, remplaçable par les vrais états */
  etat: EtatEquipement;
  description: string;
}

export const LIBELLE_ETAT: Record<EtatEquipement, string> = {
  conforme: "Conforme",
  alerte: "Alerte",
};

export const EQUIPEMENTS: Equipement[] = [
  {
    id: "antenne",
    nom: "Antenne de diffusion",
    categorie: "Rayonnement",
    etat: "conforme",
    description: "Rayonne le signal de diffusion depuis le sommet du pylône.",
  },
  {
    id: "pylone",
    nom: "Pylône métallique",
    categorie: "Structure",
    etat: "conforme",
    description: "Structure métallique en treillis qui porte l'antenne.",
  },
  {
    id: "batiment",
    nom: "Bâtiment technique",
    categorie: "Infrastructure",
    etat: "conforme",
    description: "Abrite l'émetteur et l'onduleur à l'abri des intempéries.",
  },
  {
    id: "emetteur",
    nom: "Émetteur",
    categorie: "Équipement radio",
    etat: "conforme",
    description: "Produit et amplifie le signal envoyé à l'antenne.",
  },
  {
    id: "onduleur",
    nom: "Onduleur",
    categorie: "Énergie",
    etat: "alerte",
    description:
      "Alimente l'émetteur sans coupure en cas de défaillance du secteur.",
  },
  {
    id: "batteries",
    nom: "Parc de batteries",
    categorie: "Énergie",
    etat: "conforme",
    description: "Stocke l'énergie qui alimente l'onduleur en cas de coupure.",
  },
  {
    id: "groupe",
    nom: "Groupe électrogène",
    categorie: "Énergie",
    etat: "conforme",
    description: "Produit l'électricité lors d'une coupure prolongée.",
  },
];