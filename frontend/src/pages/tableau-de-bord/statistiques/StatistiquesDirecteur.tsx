import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "../../../api/client";
import { URL_STATS } from "./types";
import type {
  Kpis,
  RegionStat,
  SiteProbleme,
  StatsAnomalies,
  StatsMois,
} from "./types";
import "./Statistiques.css";

// Palette de l'application
const VERT = "#007A3D";
const ROUGE = "#ED1C24";
const GRIS = "#343434";
const GRIS_MOYEN = "#6B7280";
const GRIS_CLAIR = "#B6BCC4";
const BORDURE = "#E5E7EB";

// Vert = conforme, rouge = critique ; entre les deux, des gris de plus en plus sombres
const COULEUR_PART: Record<string, string> = {
  SANS_ANOMALIE: VERT,
  MINEURE: GRIS_CLAIR,
  MAJEURE: GRIS_MOYEN,
  CRITIQUE: ROUGE,
};

const STYLE_INFOBULLE = {
  borderRadius: 12,
  border: `1px solid ${BORDURE}`,
  boxShadow: "0 8px 24px rgba(16, 24, 40, 0.12)",
  fontSize: 13,
};

function nombre(n: number): string {
  return n.toLocaleString("fr-FR");
}

// Les animations des graphiques respectent « réduire les animations »
function useMouvementReduit(): boolean {
  const [reduit] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  return reduit;
}

interface CarteProps {
  titre: string;
  sousTitre?: string;
  droite?: ReactNode;
  children: ReactNode;
}

function Carte({ titre, sousTitre, droite, children }: CarteProps) {
  return (
    <section className="sta-carte">
      <header className="sta-carte-tete">
        <div>
          <h3>{titre}</h3>
          {sousTitre && <p>{sousTitre}</p>}
        </div>
        {droite}
      </header>
      {children}
    </section>
  );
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

interface InfoBulleSiteProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: SiteProbleme }>;
}

function InfoBulleSite({ active, payload }: InfoBulleSiteProps) {
  const site = payload?.[0]?.payload;
  if (!active || !site) return null;
  return (
    <div className="sta-infobulle">
      <strong>{site.nom}</strong>
      <span>{site.region}</span>
      <span>
        {site.total_anomalies} anomalie{site.total_anomalies > 1 ? "s" : ""} · {site.criticite_libelle}
      </span>
      <span className="sta-infobulle-detail">
        {site.critiques} critique{site.critiques > 1 ? "s" : ""} · {site.majeures} majeure
        {site.majeures > 1 ? "s" : ""} · {site.mineures} mineure{site.mineures > 1 ? "s" : ""}
      </span>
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

interface Props {
  // Affiché entre les cartes KPI et les graphiques (ici : la supervision des incidents)
  apresIndicateurs?: ReactNode;
}

export default function StatistiquesDirecteur({ apresIndicateurs }: Props) {
  const reduit = useMouvementReduit();

  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [regions, setRegions] = useState<RegionStat[]>([]);
  const [anomalies, setAnomalies] = useState<StatsAnomalies | null>(null);
  const [mois, setMois] = useState<StatsMois | null>(null);
  const [annee, setAnnee] = useState<number | null>(null);
  const [chargement, setChargement] = useState(true);
  const [chargementMois, setChargementMois] = useState(false);
  const [erreur, setErreur] = useState("");

  // Kpi, régions, anomalies : chargés une seule fois
  useEffect(() => {
    let actif = true;
    async function charger() {
      try {
        const [k, r, a] = await Promise.all([
          api.get<Kpis>(`${URL_STATS}kpis/`),
          api.get<RegionStat[]>(`${URL_STATS}regions/`),
          api.get<StatsAnomalies>(`${URL_STATS}anomalies/`),
        ]);
        if (!actif) return;
        setKpis(k.data);
        setRegions(r.data);
        setAnomalies(a.data);
        setErreur("");
      } catch {
        if (actif) setErreur("Impossible de charger les statistiques.");
      } finally {
        if (actif) setChargement(false);
      }
    }
    charger();
    return () => {
      actif = false;
    };
  }, []);

  // Courbe mensuelle : rechargée quand on change d'année
  useEffect(() => {
    let actif = true;
    async function charger() {
      setChargementMois(true);
      try {
        const reponse = await api.get<StatsMois>(`${URL_STATS}mois/`, {
          params: annee ? { annee } : undefined,
        });
        if (actif) setMois(reponse.data);
      } catch {
        if (actif) setErreur("Impossible de charger les contrôles par mois.");
      } finally {
        if (actif) setChargementMois(false);
      }
    }
    charger();
    return () => {
      actif = false;
    };
  }, [annee]);

  const meilleurMois = mois
    ? mois.mois.reduce((a, b) => (b.total > a.total ? b : a), mois.mois[0])
    : null;

  const parts = anomalies?.repartition ?? [];
  const totalControles = anomalies?.total_controles ?? 0;
  const topSites = anomalies?.top_sites ?? [];

  return (
    <>
      {erreur && (
        <div className="sta-erreur" role="alert">
          {erreur}
        </div>
      )}

      {/* ---------- Vue d'ensemble : cartes KPI ---------- */}
      {(chargement || kpis) && (
        <section className="sta-section" aria-label="Vue d'ensemble">
          <h2 className="sta-section-titre">Vue d'ensemble</h2>
          {chargement ? (
            <div className="sta-chargement">
              <span className="sta-spinner" aria-hidden="true" />
              Chargement des statistiques…
            </div>
          ) : (
            kpis && (
              <div className="sta-kpis">
                <CarteKpi
                  libelle="Sites"
                  valeur={nombre(kpis.total_sites)}
                  detail={`${nombre(kpis.sites_suivis)} suivi${kpis.sites_suivis > 1 ? "s" : ""}`}
                  icone={ICONES.sites}
                />
                <CarteKpi
                  libelle="Contrôles réalisés"
                  valeur={nombre(kpis.total_controles)}
                  detail="Missions clôturées"
                  icone={ICONES.controles}
                />
                <CarteKpi
                  libelle="Anomalies"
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
              </div>
            )
          )}
        </section>
      )}

      {apresIndicateurs}

      {/* ---------- Analyse des contrôles : graphiques ---------- */}
      {!chargement && (
        <section className="sta-section" aria-label="Analyse des contrôles">
          <h2 className="sta-section-titre">Analyse des contrôles</h2>

          <div className="sta-grille">
            {/* Contrôles par région */}
            <Carte titre="Contrôles par région" sousTitre="Du plus contrôlé au moins contrôlé">
              {regions.length === 0 ? (
                <p className="sta-vide">Aucun site enregistré pour l'instant.</p>
              ) : (
                <div className="sta-graphique" role="img" aria-label="Diagramme en barres des contrôles par région">
                  <ResponsiveContainer width="100%" height={320}>
                    <BarChart data={regions} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={BORDURE} />
                      <XAxis
                        dataKey="libelle"
                        interval={0}
                        angle={-35}
                        textAnchor="end"
                        height={78}
                        tick={{ fontSize: 11, fill: GRIS }}
                        tickLine={false}
                        axisLine={{ stroke: BORDURE }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: GRIS_MOYEN }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip cursor={{ fill: "rgba(52, 52, 52, 0.06)" }} contentStyle={STYLE_INFOBULLE} />
                      <Bar
                        dataKey="total"
                        name="Contrôles"
                        fill={GRIS}
                        radius={[8, 8, 0, 0]}
                        maxBarSize={34}
                        isAnimationActive={!reduit}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Carte>

            {/* Contrôles par mois */}
            <Carte
              titre="Contrôles par mois"
              sousTitre={
                mois
                  ? `${nombre(mois.total)} contrôle${mois.total > 1 ? "s" : ""} en ${mois.annee}`
                  : "Tendance annuelle"
              }
              droite={
                mois && (
                  <select
                    className="sta-select"
                    value={mois.annee}
                    onChange={(e) => setAnnee(Number(e.target.value))}
                    disabled={chargementMois}
                    aria-label="Choisir l'année"
                  >
                    {mois.annees_disponibles.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                )
              }
            >
              {!mois ? (
                <p className="sta-vide">Chargement…</p>
              ) : (
                <div
                  className={`sta-graphique${chargementMois ? " en-cours" : ""}`}
                  role="img"
                  aria-label="Courbe des contrôles par mois"
                >
                  <ResponsiveContainer width="100%" height={320}>
                    <AreaChart data={mois.mois} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="sta-degrade" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={GRIS} stopOpacity={0.22} />
                          <stop offset="100%" stopColor={GRIS} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid vertical={false} stroke={BORDURE} />
                      <XAxis
                        dataKey="libelle"
                        tick={{ fontSize: 11, fill: GRIS }}
                        tickLine={false}
                        axisLine={{ stroke: BORDURE }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: GRIS_MOYEN }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip contentStyle={STYLE_INFOBULLE} />
                      <Area
                        type="monotone"
                        dataKey="total"
                        name="Contrôles"
                        stroke={GRIS}
                        strokeWidth={2.5}
                        fill="url(#sta-degrade)"
                        dot={{ r: 3, fill: "#ffffff", stroke: GRIS, strokeWidth: 2 }}
                        activeDot={{ r: 5 }}
                        isAnimationActive={!reduit}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
              {mois && meilleurMois && meilleurMois.total > 0 && (
                <p className="sta-note">
                  Mois le plus actif : <strong>{meilleurMois.libelle}</strong> ({nombre(meilleurMois.total)})
                </p>
              )}
            </Carte>

            {/* Taux d'anomalies */}
            <Carte titre="Taux d'anomalies" sousTitre="Chaque contrôle compte selon sa pire anomalie">
              {totalControles === 0 ? (
                <p className="sta-vide">Aucun contrôle clôturé pour l'instant.</p>
              ) : (
                <div className="sta-camembert">
                  <div
                    className="sta-camembert-graphe"
                    role="img"
                    aria-label="Répartition des contrôles par niveau d'anomalie"
                  >
                    <ResponsiveContainer width="100%" height={240}>
                      <PieChart>
                        <Tooltip contentStyle={STYLE_INFOBULLE} />
                        <Pie
                          data={parts}
                          dataKey="total"
                          nameKey="libelle"
                          innerRadius={70}
                          outerRadius={102}
                          paddingAngle={2}
                          stroke="none"
                          isAnimationActive={!reduit}
                        >
                          {parts.map((p) => (
                            <Cell key={p.cle} fill={COULEUR_PART[p.cle]} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="sta-camembert-centre" aria-hidden="true">
                      <strong>{nombre(totalControles)}</strong>
                      <span>contrôles</span>
                    </div>
                  </div>

                  <ul className="sta-legende">
                    {parts.map((p) => (
                      <li key={p.cle}>
                        <span className="sta-pastille" style={{ background: COULEUR_PART[p.cle] }} aria-hidden="true" />
                        <span className="sta-legende-nom">{p.libelle}</span>
                        <span className="sta-legende-valeur">
                          {nombre(p.total)}
                          <small>{Math.round((p.total / totalControles) * 100)} %</small>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Carte>

            {/* Sites les plus problématiques */}
            <Carte titre="Sites les plus problématiques" sousTitre="Top 10 par nombre d'anomalies">
              {topSites.length === 0 ? (
                <p className="sta-vide">Aucune anomalie relevée sur les sites.</p>
              ) : (
                <>
                  <div
                    className="sta-graphique"
                    role="img"
                    aria-label="Histogramme horizontal des sites les plus problématiques"
                  >
                    <ResponsiveContainer width="100%" height={Math.max(260, topSites.length * 40)}>
                      <BarChart
                        data={topSites}
                        layout="vertical"
                        margin={{ top: 4, right: 34, left: 4, bottom: 4 }}
                      >
                        <XAxis type="number" hide allowDecimals={false} />
                        <YAxis
                          type="category"
                          dataKey="nom"
                          width={132}
                          tick={{ fontSize: 12, fill: GRIS }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip cursor={{ fill: "rgba(52, 52, 52, 0.06)" }} content={<InfoBulleSite />} />
                        <Bar
                          dataKey="total_anomalies"
                          name="Anomalies"
                          radius={[0, 8, 8, 0]}
                          barSize={18}
                          isAnimationActive={!reduit}
                        >
                          {topSites.map((s) => (
                            <Cell key={s.id} fill={COULEUR_PART[s.criticite]} />
                          ))}
                          <LabelList dataKey="total_anomalies" position="right" fontSize={12} fill={GRIS} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="sta-legende horizontale">
                    {(["CRITIQUE", "MAJEURE", "MINEURE"] as const).map((g) => (
                      <li key={g}>
                        <span className="sta-pastille" style={{ background: COULEUR_PART[g] }} aria-hidden="true" />
                        {g === "CRITIQUE" ? "Critique" : g === "MAJEURE" ? "Majeure" : "Mineure"}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Carte>
          </div>
        </section>
      )}
    </>
  );
}