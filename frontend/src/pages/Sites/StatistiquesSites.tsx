import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { formaterDate } from "../outilsListe";
import { Compteur } from "../../components/joge/Progression";
import type { Site } from "./types";
import "./StatistiquesSites.css";

type Metrique = "sites" | "nc";

interface Props {
  ouvert: boolean;
  sites: Site[];
  onFermer: () => void;
  onOuvrirSite: (site: Site) => void;
}

const indice = (i: number) => ({ "--i": i }) as CSSProperties;

/* ---------- Jauge en demi-cercle animée ---------- */
function Jauge({ pct, pret }: { pct: number; pret: boolean }) {
  const total = 28;
  const traits = Array.from({ length: total }, (_, i) => {
    const part = i / (total - 1);
    const a = Math.PI + part * Math.PI;
    const allume = pret && part * 100 <= pct;
    return (
      <line
        key={i}
        x1={100 + Math.cos(a) * 86}
        y1={100 + Math.sin(a) * 86}
        x2={100 + Math.cos(a) * 97}
        y2={100 + Math.sin(a) * 97}
        className={`spg-tick${allume ? " on" : ""}`}
        style={{ transitionDelay: `${180 + i * 24}ms` }}
      />
    );
  });

  return (
    <svg viewBox="0 0 200 108" className="spg-jauge-svg" aria-hidden="true">
      <defs>
        <linearGradient id="spgGradPopup" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#007a3d" />
          <stop offset="100%" stopColor="#008a45" />
        </linearGradient>
      </defs>
      {traits}
      <path d="M 32 100 A 68 68 0 0 1 168 100" pathLength={100} className="spg-jauge-fond" />
      <path
        d="M 32 100 A 68 68 0 0 1 168 100"
        pathLength={100}
        className="spg-jauge-val"
        style={{ strokeDashoffset: 100 - (pret ? pct : 0) }}
      />
    </svg>
  );
}

export default function StatistiquesSites({ ouvert, sites, onFermer, onOuvrirSite }: Props) {
  const [visible, setVisible] = useState(ouvert);
  const [fermeture, setFermeture] = useState(false);
  const [anime, setAnime] = useState(false);
  const [metrique, setMetrique] = useState<Metrique>("sites");
  const fenetreRef = useRef<HTMLDivElement>(null);

  // Gestion fluide de l'ouverture / fermeture + déclenchement des barres et jauges
  useEffect(() => {
    if (ouvert) {
      setVisible(true);
      setFermeture(false);
      setAnime(false);
      const t = window.setTimeout(() => setAnime(true), 140);
      return () => window.clearTimeout(t);
    }
    if (visible) {
      setFermeture(true);
      setAnime(false);
      const t = window.setTimeout(() => {
        setVisible(false);
        setFermeture(false);
      }, 320);
      return () => window.clearTimeout(t);
    }
  }, [ouvert, visible]);

  // Fermeture avec Échap + blocage du scroll arrière-plan
  useEffect(() => {
    if (!visible) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    const ancienOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", surTouche);
    fenetreRef.current?.focus();
    return () => {
      document.body.style.overflow = ancienOverflow;
      window.removeEventListener("keydown", surTouche);
    };
  }, [visible, onFermer]);

  /* ---------- Calculs statistiques ---------- */
  const total = sites.length;
  const suivis = sites.filter((s) => s.est_actif).length;
  const nonSuivis = total - suivis;
  const totalNC = sites.reduce((n, s) => n + (s.non_conformites_ouvertes ?? 0), 0);
  const sitesAvecNC = sites.filter((s) => (s.non_conformites_ouvertes ?? 0) > 0).length;
  const jamaisControles = sites.filter((s) => !s.dernier_controle).length;

  const tauxSuivi = total ? Math.round((suivis / total) * 100) : 0;
  const tauxSansNC = total ? Math.round(((total - sitesAvecNC) / total) * 100) : 0;
  const tauxControles = total ? Math.round(((total - jamaisControles) / total) * 100) : 0;

  const parType = useMemo(() => {
    const m = new Map<string, { sites: number; nc: number }>();
    sites.forEach((s) => {
      const cle = s.type_site_libelle || "Autre";
      const e = m.get(cle) ?? { sites: 0, nc: 0 };
      e.sites += 1;
      e.nc += s.non_conformites_ouvertes ?? 0;
      m.set(cle, e);
    });
    return [...m.entries()]
      .map(([libelle, v]) => ({ libelle, ...v }))
      .sort((a, b) => b.sites - a.sites)
      .slice(0, 6);
  }, [sites]);

  const maxBarre = Math.max(1, ...parType.map((t) => (metrique === "sites" ? t.sites : t.nc)));

  const prioritaire = useMemo(() => {
    const avecNC = sites
      .filter((s) => (s.non_conformites_ouvertes ?? 0) > 0)
      .sort((a, b) => (b.non_conformites_ouvertes ?? 0) - (a.non_conformites_ouvertes ?? 0))[0];
    return avecNC ?? sites.find((s) => s.est_actif && !s.dernier_controle) ?? null;
  }, [sites]);

  const aTraiter = sites.filter((s) => (s.non_conformites_ouvertes ?? 0) > 0 || !s.dernier_controle).length;

  if (!visible) return null;

  return createPortal(
    <div
      className={`sts-fond${fermeture ? " sortie" : ""}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sts-titre-modale"
    >
      <div className="sts-fenetre" ref={fenetreRef} tabIndex={-1}>
        {/* En-tête de la modale */}
        <header className="sts-tete">
          <div className="sts-tete-gauche">
            <span className="sts-badge-live">
              <i />
              Tableau analytique · {total} site{total > 1 ? "s" : ""}
            </span>
            <h2 id="sts-titre-modale">Statistiques & indicateurs de suivi</h2>
            <p>Vue consolidée de la conformité, de la répartition et des priorités de contrôle.</p>
          </div>
          <button type="button" className="sts-fermer" onClick={onFermer} aria-label="Fermer les statistiques">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        {/* Corps défilant */}
        <div className="sts-corps">
          {/* Ligne 1 : 4 cartes KPI */}
          <div className="sts-stats">
            <div className="sts-stat" style={indice(0)}>
              <div className="sts-stat-haut">
                <span className="sts-stat-icone">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
                    <circle cx="12" cy="10" r="2.5" />
                  </svg>
                </span>
                <span className="sts-chip vert">{suivis} suivi{suivis > 1 ? "s" : ""}</span>
              </div>
              <p className="sts-stat-valeur">{anime ? <Compteur valeur={total} zeros={2} /> : "00"}</p>
              <p className="sts-stat-lib">Sites répertoriés</p>
              <div className="sts-fil"><span style={{ width: anime ? `${tauxSuivi}%` : "0%" }} /></div>
            </div>

            <div className="sts-stat" style={indice(1)}>
              <div className="sts-stat-haut">
                <span className="sts-stat-icone">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M8.5 12.5l2.5 2.5 4.5-5" />
                  </svg>
                </span>
                <span className={`sts-chip ${tauxSansNC === 100 ? "vert" : "ambre"}`}>
                  {tauxSansNC === 100 ? "Tout est conforme" : `${sitesAvecNC} à revoir`}
                </span>
              </div>
              <p className="sts-stat-valeur">{anime ? <Compteur valeur={tauxSansNC} suffixe=" %" /> : "0 %"}</p>
              <p className="sts-stat-lib">Sites sans non-conformité</p>
              <div className="sts-fil"><span style={{ width: anime ? `${tauxSansNC}%` : "0%" }} /></div>
            </div>

            <div className="sts-stat" style={indice(2)}>
              <div className="sts-stat-haut">
                <span className="sts-stat-icone">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 3 2 20h20z" />
                    <path d="M12 10v4M12 17h.01" />
                  </svg>
                </span>
                {totalNC > 0 ? <span className="sts-chip rouge">À traiter</span> : <span className="sts-chip vert">Aucune</span>}
              </div>
              <p className="sts-stat-valeur">{anime ? <Compteur valeur={totalNC} zeros={2} /> : "00"}</p>
              <p className="sts-stat-lib">Non-conformités ouvertes</p>
              <div className="sts-fil rouge"><span style={{ width: anime ? `${100 - tauxSansNC}%` : "0%" }} /></div>
            </div>

            <div className="sts-stat" style={indice(3)}>
              <div className="sts-stat-haut">
                <span className="sts-stat-icone">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                </span>
                {jamaisControles > 0 ? (
                  <span className="sts-chip rouge">{jamaisControles} urgent{jamaisControles > 1 ? "s" : ""}</span>
                ) : (
                  <span className="sts-chip vert">À jour</span>
                )}
              </div>
              <p className="sts-stat-valeur">{anime ? <Compteur valeur={jamaisControles} zeros={2} /> : "00"}</p>
              <p className="sts-stat-lib">Jamais contrôlés</p>
              <div className="sts-fil bleu"><span style={{ width: anime ? `${tauxControles}%` : "0%" }} /></div>
            </div>
          </div>

          {/* Ligne 2 : 3 panneaux graphiques */}
          <div className="sts-dash">
            <section className="sts-panneau" style={indice(4)}>
              <div className="sts-panneau-tete">
                <div>
                  <h3>Répartition par type</h3>
                  <p>Les types de sites les plus présents</p>
                </div>
                <div className="sts-onglets" style={{ "--n": metrique === "sites" ? 0 : 1 } as CSSProperties}>
                  <span className="sts-onglets-indic" />
                  <button type="button" className={metrique === "sites" ? "actif" : ""} onClick={() => setMetrique("sites")}>
                    Sites
                  </button>
                  <button type="button" className={metrique === "nc" ? "actif" : ""} onClick={() => setMetrique("nc")}>
                    NC
                  </button>
                </div>
              </div>
              {parType.length === 0 ? (
                <p className="sts-panneau-vide">Les barres apparaîtront dès le premier site enregistré.</p>
              ) : (
                <div className="sts-barres">
                  {parType.map((t, i) => {
                    const v = metrique === "sites" ? t.sites : t.nc;
                    const h = (v / maxBarre) * 100;
                    return (
                      <div className="sts-barre-col" key={t.libelle}>
                        <span className="sts-barre-val" style={{ opacity: anime ? 1 : 0, transitionDelay: `${280 + i * 80}ms` }}>
                          {v}
                        </span>
                        <div className="sts-barre-piste">
                          <div
                            className={`sts-barre c${i % 5}`}
                            style={{
                              height: anime ? `${v > 0 ? Math.max(h, 8) : 3}%` : "0%",
                              transitionDelay: `${160 + i * 80}ms`,
                            }}
                          />
                        </div>
                        <span className="sts-barre-lib" title={t.libelle}>{t.libelle}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="sts-panneau" style={indice(5)}>
              <div className="sts-panneau-tete">
                <div>
                  <h3>Taux de suivi</h3>
                  <p>Sites actuellement suivis</p>
                </div>
              </div>
              <div className="sts-jauge">
                <Jauge pct={tauxSuivi} pret={anime} />
                <div className="sts-jauge-centre">
                  <strong>{anime ? <Compteur valeur={tauxSuivi} suffixe="%" /> : "0%"}</strong>
                  <span>des sites</span>
                </div>
              </div>
              <div className="sts-jauge-pied">
                <div><strong>{anime ? <Compteur valeur={suivis} /> : 0}</strong><span>Suivis</span></div>
                <div><strong>{anime ? <Compteur valeur={nonSuivis} /> : 0}</strong><span>Non suivis</span></div>
                <div><strong>{anime ? <Compteur valeur={totalNC} /> : 0}</strong><span>NC ouvertes</span></div>
              </div>
            </section>

            <section className="sts-panneau accent" style={indice(6)}>
              <div className="sts-panneau-tete">
                <div>
                  <h3>Contrôle prioritaire</h3>
                  <p>Le site qui demande votre attention</p>
                </div>
                {prioritaire && <span className="sts-chip rouge live"><i />À voir</span>}
              </div>

              {prioritaire ? (
                <>
                  <div className="sts-prio-tuiles">
                    <div className="sts-prio-tuile">
                      <span>Site</span>
                      <strong title={prioritaire.nom}>{prioritaire.nom}</strong>
                      <small>{prioritaire.localisation}</small>
                    </div>
                    <div className="sts-prio-tuile alerte">
                      <span>État</span>
                      <strong>
                        {(prioritaire.non_conformites_ouvertes ?? 0) > 0
                          ? `${prioritaire.non_conformites_ouvertes} NC ouverte${(prioritaire.non_conformites_ouvertes ?? 0) > 1 ? "s" : ""}`
                          : "Non contrôlé"}
                      </strong>
                      <small>
                        {prioritaire.dernier_controle
                          ? `Contrôlé le ${formaterDate(prioritaire.dernier_controle)}`
                          : "Visite sur site requise"}
                      </small>
                    </div>
                  </div>
                  <div className="sts-prio-barres">
                    <div className="sts-prio-ligne"><span>Sites suivis</span><b>{tauxSuivi} %</b></div>
                    <div className="sts-fil"><span style={{ width: anime ? `${tauxSuivi}%` : "0%" }} /></div>
                    <div className="sts-prio-ligne"><span>Sites déjà contrôlés</span><b>{tauxControles} %</b></div>
                    <div className="sts-fil bleu"><span style={{ width: anime ? `${tauxControles}%` : "0%" }} /></div>
                  </div>
                  <div className="sts-prio-pied">
                    <div>
                      <strong>{aTraiter} site{aTraiter > 1 ? "s" : ""} à traiter</strong>
                      <span>Avec alerte ou jamais contrôlés</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onFermer();
                        window.setTimeout(() => onOuvrirSite(prioritaire), 180);
                      }}
                    >
                      Ouvrir la fiche
                    </button>
                  </div>
                </>
              ) : (
                <div className="sts-prio-ok">
                  <span>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                  <strong>Rien d'urgent</strong>
                  <p>Aucun site n'a d'alerte ouverte ou de contrôle en attente.</p>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}