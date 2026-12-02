import type { ReactNode } from "react";

export interface Lien {
  vers: string;
  texte: string;
}

export interface Section {
  id: string;
  titre?: string;
  icone?: ReactNode;
  liens: Lien[];
}

export function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const SECTIONS_DIRECTEUR: Section[] = [
  {
    id: "accueil",
    liens: [{ vers: "/", texte: "Tableau de bord" }],
  },
  {
    id: "operations",
    titre: "Opérations",
    icone: (
      <Svg>
        <path d="M22 2 11 13" />
        <path d="M22 2l-7 20-4-9-9-4z" />
      </Svg>
    ),
    liens: [
      { vers: "/missions", texte: "Missions" },
      { vers: "/ordres", texte: "Ordres délivrés" },
    ],
  },
  {
    id: "suivi",
    titre: "Suivi",
    icone: (
      <Svg>
        <path d="M3 12h4l3-8 4 16 3-8h4" />
      </Svg>
    ),
    liens: [
      { vers: "/rapports", texte: "Rapports" },
      { vers: "/non-conformites", texte: "Non-conformités" },
      { vers: "/incidents", texte: "Incidents" },
      { vers: "/conventions", texte: "Conventions" },
      { vers: "/trajets", texte: "Traçabilité" },
      { vers: "/trajets/direct", texte: "Carte en direct" },
    ],
  },
  {
    id: "referentiels",
    titre: "Référentiels",
    icone: (
      <Svg>
        <path d="M12 2 2 7l10 5 10-5z" />
        <path d="M2 17l10 5 10-5" />
        <path d="M2 12l10 5 10-5" />
      </Svg>
    ),
    liens: [
      { vers: "/sites", texte: "Sites" },
      { vers: "/partenaires", texte: "Partenaires" },
      { vers: "/grilles", texte: "Grilles" },
      { vers: "/controleurs", texte: "Contrôleurs" },
    ],
  },
];

export const SECTIONS_CONTROLEUR: Section[] = [
  {
    id: "controleur",
    liens: [
      { vers: "/", texte: "Accueil" },
      { vers: "/missions", texte: "Mes missions" },
      { vers: "/rapports", texte: "Mes rapports" },
      { vers: "/incidents", texte: "Incidents" },
      { vers: "/trajets", texte: "Mon journal" },
    ],
  },
];

export const ICONES: Record<string, ReactNode> = {
  "/": (
    <Svg>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </Svg>
  ),
  "/missions": (
    <Svg>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 3v2h6V3" />
      <path d="M9 12l2 2 4-4" />
    </Svg>
  ),
  "/partenaires": (
    <Svg>
      <path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11.5 4.43" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07l1.33-1.33" />
    </Svg>
  ),
  "/controleurs": (
    <Svg>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
    </Svg>
  ),
  "/ordres": (
    <Svg>
      <circle cx="12" cy="9" r="5" />
      <path d="M9.5 13.5L8 21l4-2 4 2-1.5-7.5" />
      <path d="M10 9l1.5 1.5L14 8" />
    </Svg>
  ),
  "/rapports": (
    <Svg>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6M9 17h6" />
    </Svg>
  ),
  "/non-conformites": (
    <Svg>
      <path d="M12 3 2 20h20z" />
      <path d="M12 10v4" />
      <path d="M12 17h.01" />
    </Svg>
  ),
  "/incidents": (
    <Svg>
      <circle cx="12" cy="11" r="1.6" />
      <path d="M12 12.6V21" />
      <path d="M8.5 21h7" />
      <path d="M8.6 7.6a4.9 4.9 0 0 0 0 6.8" />
      <path d="M15.4 7.6a4.9 4.9 0 0 1 0 6.8" />
      <path d="M5.8 4.8a8.8 8.8 0 0 0 0 12.4" />
      <path d="M18.2 4.8a8.8 8.8 0 0 1 0 12.4" />
    </Svg>
  ),
  "/trajets": (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Svg>
  ),
  "/trajets/direct": (
    <Svg>
      <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
      <path d="M4 21h16" />
    </Svg>
  ),
  "/conventions": (
    <Svg>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M9.5 15.5l1.7 1.7 3.3-3.4" />
    </Svg>
  ),
  "/sites": (
    <Svg>
      <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </Svg>
  ),
  "/grilles": (
    <Svg>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />
    </Svg>
  ),
};

export function lienActif(chemin: string, vers: string): boolean {
  return vers === "/" ? chemin === "/" : chemin === vers || chemin.startsWith(`${vers}/`);
}

export function estActif(chemin: string, vers: string): boolean {
  if (vers === "/trajets") {
    return lienActif(chemin, vers) && !lienActif(chemin, "/trajets/direct");
  }
  return lienActif(chemin, vers);
}

export function sectionDeLaPage(sections: Section[], chemin: string): Section | null {
  return sections.find((s) => s.titre && s.liens.some((l) => lienActif(chemin, l.vers))) ?? null;
}