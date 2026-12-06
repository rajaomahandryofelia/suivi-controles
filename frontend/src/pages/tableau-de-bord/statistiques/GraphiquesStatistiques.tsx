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
import type { RegionStat, SiteProbleme, StatsAnomalies, StatsMois } from "./types";
import "./GraphiquesStatistiques.css";

// Palette de l'application
const VERT = "#007A3D";
const ROUGE = "#ED1C24";
const ORANGE = "#F97316";
const AMBRE = "#FBBF24";
const GRIS = "#343434";
const GRIS_MOYEN = "#6B7280";
const BORDURE = "#E5E7EB";

// Feux tricolores : vert = conforme, ambre = mineure, orange = majeure, rouge = critique
const COULEUR_PART: Record<string, string> = {
  SANS_ANOMALIE: VERT,
  MINEURE: AMBRE,
  MAJEURE: ORANGE,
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
        <div className="sta-carte-titres">
          <h3>{titre}</h3>
          {sousTitre && <p>{sousTitre}</p>}
        </div>
        {droite}
      </header>
      <div className="sta-zone">{children}</div>
    </section>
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

// La vue « Statistiques » du Directeur : région, mois, anomalies, sites problématiques
export default function GraphiquesStatistiques() {
  const reduit = useMouvementReduit();

  const [regions, setRegions] = useState<RegionStat[]>([]);
  const [anomalies, setAnomalies] = useState<StatsAnomalies | null>(null);
  const [mois, setMois] = useState<StatsMois | null>(null);
  const [annee, setAnnee] = useState<number | null>(null);
  const [chargement, setChargement] = useState(true);
  const [chargementMois, setChargementMois] = useState(false);
  const [erreur, setErreur] = useState("");

  // Régions et anomalies : chargées une seule fois
  useEffect(() => {
    let actif = true;
    async function charger() {
      try {
        const [r, a] = await Promise.all([
          api.get<RegionStat[]>(`${URL_STATS}regions/`),
          api.get<StatsAnomalies>(`${URL_STATS}anomalies/`),
        ]);
        if (!actif) return;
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

  if (chargement) {
    return (
      <div className="tdb-chargement">
        <span className="tdb-spinner" aria-hidden="true" />
        Chargement des statistiques…
      </div>
    );
  }

  const meilleurMois = mois
    ? mois.mois.reduce((a, b) => (b.total > a.total ? b : a), mois.mois[0])
    : null;

  const parts = anomalies?.repartition ?? [];
  const totalControles = anomalies?.total_controles ?? 0;
  const topSites = anomalies?.top_sites ?? [];

  const sousTitreMois = mois
    ? `${nombre(mois.total)} contrôle${mois.total > 1 ? "s" : ""} en ${mois.annee}` +
      (meilleurMois && meilleurMois.total > 0 ? ` · pic en ${meilleurMois.libelle}` : "")
    : "Tendance annuelle";

  return (
    <>
      {erreur && (
        <div className="tdb-erreur" role="alert">
          {erreur}
        </div>
      )}

      <div className="sta-grille">
        {/* Contrôles par région */}
        <Carte titre="Contrôles par région" sousTitre="Du plus contrôlé au moins contrôlé">
          {regions.length === 0 ? (
            <p className="sta-vide">Aucun site enregistré pour l'instant.</p>
          ) : (
            <div
              className="sta-zone-interieur"
              role="img"
              aria-label="Diagramme en barres des contrôles par région"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={regions} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={BORDURE} />
                  <XAxis
                    dataKey="libelle"
                    interval={0}
                    angle={-40}
                    textAnchor="end"
                    height={66}
                    tick={{ fontSize: 10, fill: GRIS }}
                    tickLine={false}
                    axisLine={{ stroke: BORDURE }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: GRIS_MOYEN }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip cursor={{ fill: "rgba(0, 122, 61, 0.06)" }} contentStyle={STYLE_INFOBULLE} />
                  <Bar
                    dataKey="total"
                    name="Contrôles"
                    fill={VERT}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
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
          sousTitre={sousTitreMois}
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
              className={`sta-zone-interieur${chargementMois ? " en-cours" : ""}`}
              role="img"
              aria-label="Courbe des contrôles par mois"
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={mois.mois} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="sta-degrade" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={VERT} stopOpacity={0.22} />
                      <stop offset="100%" stopColor={VERT} stopOpacity={0} />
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
                    stroke={VERT}
                    strokeWidth={2.5}
                    fill="url(#sta-degrade)"
                    dot={{ r: 3, fill: "#ffffff", stroke: VERT, strokeWidth: 2 }}
                    activeDot={{ r: 5 }}
                    isAnimationActive={!reduit}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Carte>

        {/* Sites les plus problématiques */}
        <Carte
          titre="Sites les plus problématiques"
          sousTitre="Top 10 par nombre d'anomalies"
          droite={
            topSites.length > 0 && (
              <ul className="sta-puces" aria-label="Légende">
                {(["CRITIQUE", "MAJEURE", "MINEURE"] as const).map((g) => (
                  <li key={g}>
                    <span className="sta-pastille" style={{ background: COULEUR_PART[g] }} aria-hidden="true" />
                    {g === "CRITIQUE" ? "Critique" : g === "MAJEURE" ? "Majeure" : "Mineure"}
                  </li>
                ))}
              </ul>
            )
          }
        >
          {topSites.length === 0 ? (
            <p className="sta-vide">Aucune anomalie relevée sur les sites.</p>
          ) : (
            <div
              className="sta-zone-interieur"
              role="img"
              aria-label="Histogramme horizontal des sites les plus problématiques"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topSites}
                  layout="vertical"
                  margin={{ top: 2, right: 30, left: 4, bottom: 2 }}
                >
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="nom"
                    width={120}
                    interval={0}
                    tickFormatter={(v: string) => (v.length > 17 ? `${v.slice(0, 16)}…` : v)}
                    tick={{ fontSize: 11, fill: GRIS }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip cursor={{ fill: "rgba(52, 52, 52, 0.06)" }} content={<InfoBulleSite />} />
                  <Bar
                    dataKey="total_anomalies"
                    name="Anomalies"
                    radius={[0, 6, 6, 0]}
                    barSize={11}
                    isAnimationActive={!reduit}
                  >
                    {topSites.map((s) => (
                      <Cell key={s.id} fill={COULEUR_PART[s.criticite]} />
                    ))}
                    <LabelList dataKey="total_anomalies" position="right" fontSize={11} fill={GRIS} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Carte>

        {/* Taux d'anomalies */}
        <Carte titre="Taux d'anomalies" sousTitre="Chaque contrôle compte selon sa pire anomalie">
          {totalControles === 0 ? (
            <p className="sta-vide">Aucun contrôle clôturé pour l'instant.</p>
          ) : (
            <div className="sta-zone-interieur sta-donut-zone">
              <div
                className="sta-donut-graphe"
                role="img"
                aria-label="Répartition des contrôles par niveau d'anomalie"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip contentStyle={STYLE_INFOBULLE} />
                    <Pie
                      data={parts}
                      dataKey="total"
                      nameKey="libelle"
                      innerRadius="68%"
                      outerRadius="100%"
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
                <div className="sta-donut-centre" aria-hidden="true">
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
      </div>
    </>
  );
}