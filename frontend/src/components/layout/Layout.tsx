import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import Cloche from "../Cloche";
import PanneauMaki from "../../maki/PanneauMaki";
import { NOM_INSTITUTION } from "../identite";
import {
  ICONES,
  SECTIONS_CONTROLEUR,
  SECTIONS_DIRECTEUR,
  Svg,
  estActif,
  sectionDeLaPage,
} from "./Menu";
import { FournisseurBarreHaut, SlotBarreHaut } from "./SlotBarreHaut";
import "./Layout.css";

const LOGO_SRC = "/1.jpeg";

const ICONE_SORTIE = (
  <Svg>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="M16 17l5-5-5-5" />
    <path d="M21 12H9" />
  </Svg>
);

const ICONE_ECLAIR = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
  </svg>
);

const CHEVRON = (
  <svg className="ortm-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9l6 6 6-6" />
  </svg>
);

const ICONE_MENU = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

const ICONE_FERMER = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

export default function Layout() {
  const { utilisateur, estDirecteur, seDeconnecter } = useAuth();
  const { pathname } = useLocation();
  const sections = estDirecteur ? SECTIONS_DIRECTEUR : SECTIONS_CONTROLEUR;
  const activeSection = sectionDeLaPage(sections, pathname);

  const [ouvertes, setOuvertes] = useState<Record<string, boolean>>({});
  const [profilOuvert, setProfilOuvert] = useState(false);
  const [sidebarMobile, setSidebarMobile] = useState(false);

  // Déplie automatiquement la section contenant la page active
  useEffect(() => {
    if (activeSection?.id) {
      setOuvertes((prev) => ({ ...prev, [activeSection.id]: true }));
    }
    setSidebarMobile(false);
    setProfilOuvert(false);
  }, [pathname, activeSection?.id]);

  // Ferme le menu profil au clic extérieur ou avec Échap
  useEffect(() => {
    const clic = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-profil]")) {
        setProfilOuvert(false);
      }
    };
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setProfilOuvert(false);
        setSidebarMobile(false);
      }
    };
    document.addEventListener("mousedown", clic);
    document.addEventListener("keydown", touche);
    return () => {
      document.removeEventListener("mousedown", clic);
      document.removeEventListener("keydown", touche);
    };
  }, []);

  function basculerSection(id: string) {
    setOuvertes((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const nom = `${utilisateur?.first_name ?? ""} ${utilisateur?.last_name ?? ""}`.trim();
  const nomAffiche = nom || utilisateur?.username || "";
  const initiales = `${(utilisateur?.first_name || utilisateur?.username || "?").charAt(0)}${(utilisateur?.last_name || "").charAt(0)}`.toUpperCase();
  const role = utilisateur?.role === "CONTROLEUR" ? "Contrôleur" : "Directeur";

  return (
    <FournisseurBarreHaut>
      <div className="ortm-app">
        {sidebarMobile && (
          <div
            className="ortm-voile"
            aria-hidden="true"
            onClick={() => setSidebarMobile(false)}
          />
        )}

        {/* Colonne de navigation verticale à gauche */}
        <aside className={`ortm-sidebar${sidebarMobile ? " ouvert" : ""}`} aria-label="Navigation principale">
          <div className="ortm-sidebar-tete">
            <Link to="/" className="ortm-marque" aria-label="Accueil">
              <span className="ortm-logo">
                <img src={LOGO_SRC} alt="" onError={(e) => ((e.currentTarget.style.display = "none"))} />
                <span className="ortm-logo-secours">{ICONE_ECLAIR}</span>
              </span>
              <span className="ortm-marque-texte">
                <strong>Suivi des contrôles</strong>
                <span>{NOM_INSTITUTION}</span>
              </span>
            </Link>
            <button
              type="button"
              className="ortm-mobile-fermer"
              aria-label="Fermer le menu"
              onClick={() => setSidebarMobile(false)}
            >
              {ICONE_FERMER}
            </button>
          </div>

          <nav className="ortm-nav-verticale">
            {sections.map((s) => {
              if (!s.titre) {
                return (
                  <div key={s.id} className="ortm-groupe-simple">
                    {s.liens.map((lien) => {
                      const actif = estActif(pathname, lien.vers);
                      return (
                        <Link
                          key={lien.vers}
                          to={lien.vers}
                          className={`ortm-lien${actif ? " actif" : ""}`}
                          aria-current={actif ? "page" : undefined}
                        >
                          {ICONES[lien.vers]}
                          <span>{lien.texte}</span>
                        </Link>
                      );
                    })}
                  </div>
                );
              }

              const estOuverte = Boolean(ouvertes[s.id]);
              const contientPage = activeSection?.id === s.id;

              return (
                <div key={s.id} className={`ortm-section${estOuverte ? " ouverte" : ""}`}>
                  <button
                    type="button"
                    className={`ortm-section-btn${contientPage ? " contient" : ""}`}
                    aria-expanded={estOuverte}
                    onClick={() => basculerSection(s.id)}
                  >
                    <span className="ortm-section-gauche">
                      {s.icone}
                      <span>{s.titre}</span>
                    </span>
                    {CHEVRON}
                  </button>

                  {estOuverte && (
                    <div className="ortm-sous-liens">
                      {s.liens.map((lien) => {
                        const actif = estActif(pathname, lien.vers);
                        return (
                          <Link
                            key={lien.vers}
                            to={lien.vers}
                            className={`ortm-sous-lien${actif ? " actif" : ""}`}
                            aria-current={actif ? "page" : undefined}
                          >
                            <span className="ortm-puce" aria-hidden="true" />
                            <span>{lien.texte}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </aside>

        {/* Colonne droite : barre utilitaire blanche + contenu vertical */}
        <div className="ortm-colonne-droite">
          <header className="ortm-haut">
            <div className="ortm-haut-in">
              <div className="ortm-haut-gauche">
                <button
                  type="button"
                  className="ortm-mobile-ouvrir"
                  aria-label="Ouvrir le menu"
                  onClick={() => setSidebarMobile(true)}
                >
                  {ICONE_MENU}
                </button>
                <span className="ortm-fil-ariane">
                  {activeSection ? `${activeSection.titre}` : "Espace principal"}
                </span>
              </div>

              {/* Emplacement où les pages projettent leurs filtres et boutons */}
              <SlotBarreHaut />

              <div className="ortm-actions">
                <div className="ortm-cloche">
                  <Cloche />
                </div>

                <div className="ortm-profil" data-profil>
                  <button
                    type="button"
                    className="ortm-avatar"
                    onClick={() => setProfilOuvert((o) => !o)}
                    aria-expanded={profilOuvert}
                    aria-label="Mon compte"
                  >
                    {initiales}
                  </button>
                  {profilOuvert && (
                    <div className="ortm-profil-pop" role="menu">
                      <div className="ortm-profil-id">
                        <span className="ortm-avatar grand" aria-hidden="true">{initiales}</span>
                        <span className="ortm-profil-texte">
                          <strong>{nomAffiche}</strong>
                          <span>{role}</span>
                        </span>
                      </div>
                      <button type="button" className="ortm-deconnexion" onClick={seDeconnecter} role="menuitem">
                        {ICONE_SORTIE}
                        Se déconnecter
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </header>

          <main key={pathname} className="contenu ortm-main">
            <Outlet />
          </main>
        </div>

        <PanneauMaki />
      </div>
    </FournisseurBarreHaut>
  );
}