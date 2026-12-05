import {
    EQUIPEMENTS,
    type EtatEquipement,
    type IdEquipement,
  } from "./donnees";
  
  export type StatutCable = "circule" | "alerte" | "coupe";
  export type EtatsEquipements = Record<IdEquipement, EtatEquipement>;
  
  export interface StatutsChaine {
    groupe: StatutCable;
    batteries: StatutCable;
    onduleur: StatutCable;
    antenne: StatutCable;
    /** Vrai si le groupe OU les batteries peuvent encore alimenter l'onduleur */
    alimentation: boolean;
  }
  
  /**
   * Groupe et batteries alimentent chacun leur câble tant qu'ils sont conformes.
   * L'onduleur est alimenté si le groupe OU les batteries sont conformes.
   * Le signal continue jusqu'à l'antenne tant que rien ne l'interrompt.
   */
  export function calculerChaine(etats: EtatsEquipements): StatutsChaine {
    const alimentation =
      etats.groupe === "conforme" || etats.batteries === "conforme";
  
    const groupe: StatutCable = etats.groupe === "conforme" ? "circule" : "alerte";
    const batteries: StatutCable =
      etats.batteries === "conforme" ? "circule" : "alerte";
  
    let onduleur: StatutCable = "circule";
    if (etats.onduleur === "alerte") onduleur = "alerte";
    else if (!alimentation) onduleur = "coupe";
  
    let antenne: StatutCable = "circule";
    if (etats.emetteur === "alerte") antenne = "alerte";
    else if (onduleur !== "circule") antenne = "coupe";
  
    return { groupe, batteries, onduleur, antenne, alimentation };
  }
  
  /* ───────── Diagnostic en une phrase ───────── */
  
  export type NiveauDiagnostic = "ok" | "degrade" | "coupe";
  
  export interface Diagnostic {
    niveau: NiveauDiagnostic;
    titre: string;
    detail: string;
  }
  
  export function diagnostiquer(etats: EtatsEquipements): Diagnostic {
    const statuts = calculerChaine(etats);
    const enAlerte = EQUIPEMENTS.filter((e) => etats[e.id] === "alerte");
  
    // Le signal n'arrive plus jusqu'au public
    if (statuts.antenne !== "circule" || etats.antenne === "alerte") {
      let cause: string;
      if (etats.antenne === "alerte") cause = "l'antenne est en défaut";
      else if (etats.emetteur === "alerte") cause = "l'émetteur est en défaut";
      else if (etats.onduleur === "alerte") cause = "l'onduleur est en défaut";
      else cause = "le groupe et les batteries sont tous deux en défaut";
      return {
        niveau: "coupe",
        titre: "Signal interrompu",
        detail: `Le signal n'atteint plus le public : ${cause}.`,
      };
    }
  
    // Le signal passe encore, mais quelque chose est à corriger
    if (enAlerte.length > 0) {
      const noms = enAlerte.map((e) => e.nom.toLowerCase()).join(", ");
      return {
        niveau: "degrade",
        titre: "Diffusion maintenue",
        detail: `Le signal circule encore, mais une intervention est nécessaire : ${noms}.`,
      };
    }
  
    return {
      niveau: "ok",
      titre: "Tout est conforme",
      detail: "Le signal circule de l'énergie jusqu'à l'antenne.",
    };
  }
  
  /** Ce que provoque une alerte sur chaque équipement, en langage simple */
  export const IMPACT_ALERTE: Record<IdEquipement, string> = {
    antenne: "Le signal n'est plus rayonné vers le public.",
    pylone: "La tenue de l'antenne est menacée : une intervention sur la structure est à prévoir.",
    batiment: "Les équipements abrités ne sont plus protégés correctement.",
    emetteur: "Le signal n'est plus produit : plus rien n'arrive à l'antenne.",
    onduleur: "L'émetteur n'est plus alimenté de façon sûre : le signal est coupé.",
    batteries: "Plus de secours en cas de coupure du secteur : risque d'arrêt de la diffusion.",
    groupe: "Plus d'énergie de remplacement lors d'une coupure prolongée.",
  };