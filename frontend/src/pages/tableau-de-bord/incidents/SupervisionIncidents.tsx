import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "../../../api/client";
import SitesAControler from "./SitesAControler";
import type {
  Alerte,
  EtatSite,
  IncidentRecent,
  PointEvolution,
  SiteCarte,
  TableauIncidents,
} from "./typesSupervision";
import "./SupervisionIncidents.css";

// Palette de l'application
const VERT = "#007A3D";
const ROUGE = "#ED1C24";
const ORANGE = "#F59E0B";
const GRIS = "#343434";
const GRIS_MOYEN = "#6B7280";
const BORDURE = "#E5E7EB";

// Vert = normal, orange = à surveiller, rouge = critique
const ETATS: { etat: EtatSite; libelle: string; couleur: string }[] = [
  { etat: "NORMAL", libelle: "Normal", couleur: VERT },
  { etat: "A_SURVEILLER", libelle: "À surveiller", couleur: ORANGE },
  { etat: "CRITIQUE", libelle: "Critique", couleur: ROUGE },
];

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

// « 2026-11-28T14:05:00Z » → « 28 nov., 14:05 »
function formaterDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// 45 → « 45 min » ; 135 → « 2 h 15 » ; 3000 → « 2 j 2 h »
function formaterDuree(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 1) return "< 1 min";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const heures = Math.floor(minutes / 60);
  if (heures < 24) {
    const reste = Math.round(minutes % 60);
    return reste > 0 ? `${heures} h ${String(reste).padStart(2, "0")}` : `${heures} h`;
  }
  const jours = Math.floor(heures / 24);
  const heuresRestantes = heures % 24;
  return heuresRestantes > 0 ? `${jours} j ${heuresRestantes} h` : `${jours} j`;
}

function ListeAlertes({ alertes }: { alertes: Alerte[] }) {
  if (alertes.length === 0) {
    return (
      <div className="sup-zone">
        <div className="sup-conforme">
          <span className="sup-conforme-icone" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <strong>Tout est conforme</strong>
          <p>Aucune alerte à traiter pour le moment.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="sup-zone">
      <ul className="sup-liste" tabIndex={0} aria-label="Liste des alertes">
        {alertes.map((a) => (
          <li
            key={a.cle}
            className={`sup-ligne${a.niveau === "critique" ? " sup-ligne--alerte" : ""}`}
          >
            <span className="sup-pastille sup-ligne-pastille" aria-hidden="true" />
            <div className="sup-ligne-corps">
              <strong className="sup-ligne-titre">{a.titre}</strong>
              <span className="sup-ligne-detail">{a.detail}</span>
            </div>
            <span className="sup-etiquette">{a.etiquette}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ListeRecents({ incidents }: { incidents: IncidentRecent[] }) {
  if (incidents.length === 0) {
    return (
      <div className="sup-zone">
        <p className="sup-vide">Aucun incident récent.</p>
      </div>
    );
  }

  return (
    <div className="sup-zone">
      <ul className="sup-liste" tabIndex={0} aria-label="Liste des incidents récents">
        {incidents.map((i) => (
          <li key={i.id} className="sup-ligne sup-ligne--recent">
            <div className="sup-ligne-corps">
              <div className="sup-ligne-haut">
                <strong className="sup-ligne-titre">{i.site_nom}</strong>
                <span className="sup-ligne-date">{formaterDate(i.date_debut)}</span>
              </div>
              <span className="sup-ligne-detail">
                {i.type_libelle} · {formaterDuree(i.duree_minutes)}
              </span>
              <div className="sup-badges">
                <span
                  className={`sup-badge${i.gravite === "CRITIQUE" ? " sup-badge--rouge" : ""}`}
                >
                  {i.gravite_libelle}
                </span>
                <span
                  className={`sup-badge${i.statut === "RETABLI" ? " sup-badge--vert" : ""}`}
                >
                  {i.statut_libelle}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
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

// Demi-cercle de la jauge : de (20, 100) à (180, 100), rayon 80
const ARC_JAUGE = "M 20 100 A 80 80 0 0 1 180 100";

// Écart visuel entre deux parts de la jauge (sur 100)
const ECART_PARTS = 1.2;

function EtatDesSites({ sites }: { sites: SiteCarte[] }) {
  const total = sites.length;

  if (total === 0) {
    return (
      <div className="sup-zone">
        <p className="sup-vide">Aucun site suivi.</p>
      </div>
    );
  }

  const comptes = ETATS.map((e) => ({
    ...e,
    nombre: sites.filter((s) => s.etat === e.etat).length,
  }));

  const nbNormaux = comptes[0].nombre;
  const pourcentage = Math.round((nbNormaux / total) * 100);

  // Position de chaque part sur l'arc (0 à 100)
  const presents = comptes.filter((c) => c.nombre > 0);
  let debut = 0;
  const parts = presents.map((c) => {
    const taille = (c.nombre / total) * 100;
    const ecart = presents.length > 1 ? ECART_PARTS : 0;
    const visible = Math.max(taille - ecart, 0.8);
    const part = {
      etat: c.etat,
      couleur: c.couleur,
      visible,
      decalage: -(debut + (taille - visible) / 2),
    };
    debut += taille;
    return part;
  });

  const resume = comptes.map((c) => `${c.nombre} ${c.libelle.toLowerCase()}`).join(", ");

  return (
    <div className="sup-zone">
      <div className="sup-etat">
        <div
          className="sup-jauge"
          role="img"
          aria-label={`${pourcentage} % des ${total} sites sont normaux : ${resume}`}
        >
          <svg className="sup-jauge-arc" viewBox="0 0 200 104" aria-hidden="true">
            <path
              d={ARC_JAUGE}
              pathLength={100}
              fill="none"
              stroke="#F3F4F6"
              strokeWidth={16}
            />
            {parts.map((p) => (
              <path
                key={p.etat}
                d={ARC_JAUGE}
                pathLength={100}
                fill="none"
                stroke={p.couleur}
                strokeWidth={16}
                strokeDasharray={`${p.visible} ${100 - p.visible}`}
                strokeDashoffset={p.decalage}
              />
            ))}
          </svg>
          <div className="sup-jauge-centre" aria-hidden="true">
            <strong>
              {pourcentage}
              <small> %</small>
            </strong>
            <span>de sites normaux</span>
          </div>
        </div>

        <ul className="sup-etat-tuiles">
          {comptes.map((c) => {
            let accent = "";
            if (c.etat === "CRITIQUE" && c.nombre > 0) accent = " sup-etat-tuile--alerte";
            if (c.etat === "A_SURVEILLER" && c.nombre > 0) accent = " sup-etat-tuile--attention";
            return (
              <li key={c.etat} className={`sup-etat-tuile${accent}`}>
                <span className="sup-etat-nom">
                  <span
                    className="sup-pastille"
                    style={{ background: c.couleur }}
                    aria-hidden="true"
                  />
                  {c.libelle}
                </span>
                <strong className="sup-etat-nombre">{c.nombre}</strong>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

// La vue « Ensemble » du Directeur : alertes, incidents récents, sites à contrôler,
// évolution et état des sites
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

      {/* ---- Alertes, incidents récents et sites à contrôler ---- */}
      <div className="sup-rangee sup-rangee--haut">
        <article className="sup-carte-bloc">
          <div className="sup-bloc-tete">
            <h3>Alertes</h3>
          </div>
          <ListeAlertes alertes={donnees.alertes} />
        </article>

        <article className="sup-carte-bloc">
          <div className="sup-bloc-tete">
            <h3>Incidents récents</h3>
          </div>
          <ListeRecents incidents={donnees.recents} />
        </article>

        <SitesAControler />
      </div>

      {/* ---- Évolution des incidents et état des sites ---- */}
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
            <h3>État des sites</h3>
          </div>
          <EtatDesSites sites={donnees.sites} />
        </article>
      </div>
    </section>
  );
}