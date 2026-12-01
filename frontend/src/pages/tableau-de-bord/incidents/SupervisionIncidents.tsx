import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "../../../api/client";
import CarteMadagascar from "./CarteMadagascar";
import JumeauNumerique from "./JumeauNumerique";
import type { PartGravite, PointEvolution, TableauIncidents } from "./typesSupervision";
import "./SupervisionIncidents.css";

// Palette de l'application
const VERT = "#007A3D";
const ROUGE = "#ED1C24";
const GRIS = "#343434";
const GRIS_MOYEN = "#6B7280";
const GRIS_CLAIR = "#B6BCC4";
const BORDURE = "#E5E7EB";

// Rouge = critique ; entre les deux, des gris de plus en plus sombres
const COULEUR_GRAVITE: Record<string, string> = {
  CRITIQUE: ROUGE,
  MAJEURE: GRIS_MOYEN,
  MINEURE: GRIS_CLAIR,
};

const STYLE_INFOBULLE = {
  borderRadius: 12,
  border: `1px solid ${BORDURE}`,
  boxShadow: "0 8px 24px rgba(16, 24, 40, 0.12)",
  fontSize: 13,
};

// Les animations des graphiques respectent « réduire les animations »
function useMouvementReduit(): boolean {
  const [reduit] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  return reduit;
}

// Les 12 derniers mois, le plus récent d'abord : « 2026-11 » → « Novembre 2026 »
function optionsMois() {
  const maintenant = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(maintenant.getFullYear(), maintenant.getMonth() - i, 1);
    const texte = d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    return {
      valeur: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      libelle: texte.charAt(0).toUpperCase() + texte.slice(1),
    };
  });
}

function EvolutionIncidents({ points }: { points: PointEvolution[] }) {
  const reduit = useMouvementReduit();
  return (
    <div className="sup-zone">
      <div
        className="sup-zone-interieur"
        role="img"
        aria-label="Courbes des incidents radio et télévision sur les derniers mois"
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 4, right: 12, left: -18, bottom: 0 }}>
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
            <Legend
              verticalAlign="top"
              align="right"
              iconType="circle"
              iconSize={8}
              height={22}
              wrapperStyle={{ fontSize: 12, color: GRIS }}
            />
            <Area
              type="monotone"
              dataKey="radio"
              name="Radio"
              stroke={VERT}
              strokeWidth={2.5}
              fill={VERT}
              fillOpacity={0.08}
              dot={{ r: 3, fill: "#ffffff", stroke: VERT, strokeWidth: 2 }}
              activeDot={{ r: 5 }}
              isAnimationActive={!reduit}
            />
            <Area
              type="monotone"
              dataKey="television"
              name="Télévision"
              stroke={GRIS}
              strokeWidth={2.5}
              fill={GRIS}
              fillOpacity={0.06}
              dot={{ r: 3, fill: "#ffffff", stroke: GRIS, strokeWidth: 2 }}
              activeDot={{ r: 5 }}
              isAnimationActive={!reduit}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function RepartitionGravite({ total, parts }: { total: number; parts: PartGravite[] }) {
  const reduit = useMouvementReduit();

  if (total === 0) {
    return (
      <div className="sup-zone">
        <p className="sup-vide">Aucun incident ce mois-ci.</p>
      </div>
    );
  }

  return (
    <div className="sup-zone">
      <div className="sup-zone-interieur sup-donut-zone">
        <div
          className="sup-donut-graphe"
          role="img"
          aria-label="Répartition des incidents par gravité"
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Tooltip contentStyle={STYLE_INFOBULLE} />
              <Pie
                data={parts}
                dataKey="nombre"
                nameKey="libelle"
                innerRadius="68%"
                outerRadius="100%"
                paddingAngle={2}
                stroke="none"
                isAnimationActive={!reduit}
              >
                {parts.map((p) => (
                  <Cell key={p.gravite} fill={COULEUR_GRAVITE[p.gravite] ?? GRIS_MOYEN} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="sup-donut-centre" aria-hidden="true">
            <strong>{total.toLocaleString("fr-FR")}</strong>
            <span>incident{total > 1 ? "s" : ""}</span>
          </div>
        </div>

        <ul className="sup-donut-legende">
          {parts.map((p) => (
            <li key={p.gravite}>
              <span
                className="sup-pastille"
                style={{ background: COULEUR_GRAVITE[p.gravite] ?? GRIS_MOYEN }}
                aria-hidden="true"
              />
              <span className="sup-donut-nom">{p.libelle}</span>
              <span className="sup-donut-valeur">
                {p.nombre}
                <small>{Math.round(p.pourcentage)} %</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// La vue « Ensemble » du Directeur : jumeau numérique, carte de Madagascar, évolution et gravité
export default function SupervisionIncidents() {
  const options = useMemo(optionsMois, []);
  const [mois, setMois] = useState(options[0].valeur);
  const [donnees, setDonnees] = useState<TableauIncidents | null>(null);
  const [erreur, setErreur] = useState(false);

  // Chargement à chaque changement de mois, puis une fois par minute
  useEffect(() => {
    let actif = true;
    const charger = async () => {
      try {
        const reponse = await api.get("/incidents/tableau-de-bord/", { params: { mois } });
        if (actif) {
          setDonnees(reponse.data);
          setErreur(false);
        }
      } catch {
        if (actif) setErreur(true);
      }
    };
    charger();
    const minuteur = window.setInterval(charger, 60000);
    return () => {
      actif = false;
      window.clearInterval(minuteur);
    };
  }, [mois]);

  if (!donnees) {
    return (
      <section className="sup" aria-label="Vue d'ensemble">
        {erreur ? (
          <div className="tdb-erreur" role="alert">
            Impossible de charger la supervision des incidents.
          </div>
        ) : (
          <div className="tdb-chargement">
            <span className="tdb-spinner" aria-hidden="true" />
            Chargement…
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="sup" aria-label="Vue d'ensemble">
      {erreur && (
        <div className="tdb-erreur" role="alert">
          Actualisation impossible : les chiffres affichés peuvent ne pas être à jour.
        </div>
      )}

      {/* ---- Jumeau numérique (place réservée) et carte de Madagascar ---- */}
      <div className="sup-rangee sup-rangee--haut">
        <JumeauNumerique />

        <article className="sup-carte-bloc">
          <div className="sup-bloc-tete">
            <h3>Carte des sites</h3>
          </div>
          <CarteMadagascar sites={donnees.sites} />
        </article>
      </div>

      {/* ---- Évolution et répartition des incidents ---- */}
      <div className="sup-rangee sup-rangee--bas">
        <article className="sup-carte-bloc">
          <div className="sup-bloc-tete">
            <h3>Évolution des incidents</h3>
            <select
              className="sup-mois"
              value={mois}
              onChange={(e) => setMois(e.target.value)}
              aria-label="Mois affiché"
            >
              {options.map((o) => (
                <option key={o.valeur} value={o.valeur}>
                  {o.libelle}
                </option>
              ))}
            </select>
          </div>
          <EvolutionIncidents points={donnees.evolution} />
        </article>

        <article className="sup-carte-bloc">
          <div className="sup-bloc-tete">
            <h3>Répartition par gravité</h3>
          </div>
          <RepartitionGravite total={donnees.repartition.total} parts={donnees.repartition.parts} />
        </article>
      </div>
    </section>
  );
}