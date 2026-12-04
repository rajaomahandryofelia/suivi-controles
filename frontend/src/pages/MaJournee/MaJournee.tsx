import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import IndicateurTrajet from "../../suivi/IndicateurTrajet";
import { creneauCourt, formaterDate, messagesErreur, obtenirPosition } from "../Missions/outils";
import { libelleOuverture, missionOuverte } from "../Missions/horaire";
import type { Mission } from "../Missions/types";
import "./MaJournee.css";

const jourISO = (d: Date = new Date()) => d.toLocaleDateString("sv-SE");

// Ordre de passage : l'heure prévue, puis le numéro
function parHeure(a: Mission, b: Mission) {
  return (
    a.date_prevue.localeCompare(b.date_prevue) ||
    (a.heure_prevue ?? "").localeCompare(b.heure_prevue ?? "") ||
    a.id - b.id
  );
}

function enRetard(m: Mission) {
  return m.statut === "PLANIFIEE" && m.date_prevue < jourISO();
}

function etatTexte(m: Mission) {
  if (m.statut === "CLOTUREE") return { classe: "fini", texte: "Terminée" };
  if (m.statut === "EN_COURS")
    return m.latitude_debut
      ? { classe: "place", texte: "Sur place" }
      : { classe: "attente", texte: "À rejoindre" };
  if (enRetard(m)) return { classe: "retard", texte: "En retard" };
  return { classe: "prevu", texte: "Prévue" };
}

// Étape atteinte : 0 = prévue, 1 = arrivée à signaler, 2 = sur place (grille à remplir)
function etapeActuelle(m: Mission) {
  if (m.statut === "EN_COURS") return m.latitude_debut ? 2 : 1;
  return 0;
}

const ETAPES = ["Prévue", "Arrivée", "Grille"];

type Onglet = "retard" | "aujourdhui" | "terminees" | "avenir";

function detailPour(cle: Onglet, m: Mission) {
  if (cle === "aujourdhui") return creneauCourt(m) || formaterDate(m.date_prevue);
  if (cle === "terminees") return m.site_localisation;
  if (cle === "retard") return formaterDate(m.date_prevue);
  return `${formaterDate(m.date_prevue)}${creneauCourt(m) ? ` · ${creneauCourt(m)}` : ""}`;
}

/* ---------- Icônes (SVG en ligne, aucune dépendance) ---------- */

const Icone = ({ children }: { children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    width="22"
    height="22"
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

const IconeLieu = () => (
  <Icone>
    <path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11Z" />
    <circle cx="12" cy="10" r="2.5" />
  </Icone>
);
const IconeHorloge = () => (
  <Icone>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Icone>
);
const IconeListe = () => (
  <Icone>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <path d="M4 6h.01M4 12h.01M4 18h.01" />
  </Icone>
);
const IconeRapport = () => (
  <Icone>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
    <path d="M14 3v5h5M9 13h6M9 17h6" />
  </Icone>
);
const IconeTrajet = () => (
  <Icone>
    <circle cx="6" cy="18" r="2" />
    <circle cx="18" cy="6" r="2" />
    <path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" />
  </Icone>
);
const IconeAFaire = () => (
  <Icone>
    <rect x="4" y="5" width="16" height="16" rx="3" />
    <path d="M8 3v4M16 3v4M4 11h16" />
  </Icone>
);
const IconeValide = () => (
  <Icone>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.5 12.5 2.5 2.5 4.5-5" />
  </Icone>
);
const IconeAlerte = () => (
  <Icone>
    <path d="M12 3 2.5 20h19L12 3Z" />
    <path d="M12 10v4M12 17h.01" />
  </Icone>
);
const IconeCible = () => (
  <Icone>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1" />
  </Icone>
);

/* ---------- Petits blocs réutilisables ---------- */

function Kpi({
  icone,
  valeur,
  libelle,
  ton = "vert",
}: {
  icone: ReactNode;
  valeur: string | number;
  libelle: string;
  ton?: "vert" | "alerte" | "neutre";
}) {
  return (
    <div className={`mj-kpi ${ton}`}>
      <span className="mj-kpi-icone">{icone}</span>
      <strong>{valeur}</strong>
      <span className="mj-kpi-libelle">{libelle}</span>
    </div>
  );
}

function Ligne({ m, detail, etat }: { m: Mission; detail: string; etat?: boolean }) {
  const e = etatTexte(m);
  return (
    <li>
      <Link to={`/missions?mission=${m.id}`}>
        <span className={`mj-puce ${e.classe}`} aria-hidden="true" />
        <span className="mj-liste-texte">
          <strong>{m.site_nom}</strong>
          <span>{detail}</span>
        </span>
        {etat && <span className={`mj-liste-etat ${e.classe}`}>{e.texte}</span>}
        <span className="mj-chevron" aria-hidden="true" />
      </Link>
    </li>
  );
}

export default function MaJournee() {
  const { utilisateur } = useAuth();
  const [missions, setMissions] = useState<Mission[] | null>(null);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [arrivee, setArrivee] = useState<number | null>(null);
  const [choix, setChoix] = useState<Onglet | null>(null);

  const charger = useCallback(async () => {
    try {
      const r = await api.get<Mission[]>("/controles/missions/");
      setMissions(r.data);
      setErreur("");
    } catch (e) {
      setErreur(messagesErreur(e, "Impossible de charger vos missions. Réessayez."));
    }
  }, []);

  useEffect(() => {
    charger();
    const minuteur = window.setInterval(() => {
      if (document.visibilityState === "visible") charger();
    }, 30000);
    return () => window.clearInterval(minuteur);
  }, [charger]);

  async function signalerArrivee(m: Mission) {
    setArrivee(m.id);
    setMessage("");
    setErreur("");
    try {
      const position = await obtenirPosition();
      await api.post(`/controles/missions/${m.id}/arrivee/`, position);
      setMessage(`Arrivée enregistrée à « ${m.site_nom} ». Vous pouvez remplir la grille.`);
      await charger();
    } catch (e) {
      setErreur(messagesErreur(e, "L'arrivée n'a pas pu être enregistrée."));
    } finally {
      setArrivee(null);
    }
  }

  const aujourdhui = jourISO();
  const prenom = utilisateur?.first_name || utilisateur?.username || "";
  const toutes = (missions ?? []).slice().sort(parHeure);

  // À faire maintenant : ce qui est en cours (même d'un jour passé) et ce qui est prévu aujourd'hui
  const duJour = toutes.filter(
    (m) => m.statut !== "CLOTUREE" && (m.statut === "EN_COURS" || m.date_prevue === aujourdhui)
  );
  const terminees = toutes.filter((m) => m.statut === "CLOTUREE" && m.date_prevue === aujourdhui);
  const aVenir = toutes.filter((m) => m.statut === "PLANIFIEE" && m.date_prevue > aujourdhui).slice(0, 8);
  const retards = toutes.filter(enRetard);

  // La mission du jour : en cours d'abord, sinon la prochaine
  const enCours = duJour.filter((m) => m.statut === "EN_COURS");
  const principale = enCours[0] ?? duJour[0] ?? null;
  const suivantes = duJour.filter((m) => m.id !== principale?.id);

  // Progression de la journée (anneau du bandeau)
  const totalJour = duJour.length + terminees.length;
  const pctJour = totalJour > 0 ? Math.round((terminees.length / totalJour) * 100) : 0;
  const RJ = 28;
  const CJ = 2 * Math.PI * RJ;

  // Semaine en cours (lundi → dimanche)
  const lundi = new Date();
  lundi.setHours(12, 0, 0, 0);
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
  const semaine = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(lundi);
    d.setDate(lundi.getDate() + i);
    const iso = jourISO(d);
    const delJour = toutes.filter((m) => m.date_prevue === iso);
    return {
      iso,
      nom: d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", ""),
      numero: d.getDate(),
      total: delJour.length,
      faites: delJour.filter((m) => m.statut === "CLOTUREE").length,
      auj: iso === aujourdhui,
    };
  });
  const maxJour = Math.max(1, ...semaine.map((j) => j.total));
  const totalSemaine = semaine.reduce((s, j) => s + j.total, 0);
  const faitesSemaine = semaine.reduce((s, j) => s + j.faites, 0);
  const tauxSemaine = totalSemaine > 0 ? Math.round((faitesSemaine / totalSemaine) * 100) : 0;

  // Répartition par statut (anneau)
  const nbFinies = toutes.filter((m) => m.statut === "CLOTUREE").length;
  const nbEnCours = toutes.filter((m) => m.statut === "EN_COURS").length;
  const nbPrevues = toutes.filter((m) => m.statut === "PLANIFIEE").length;
  const totalMissions = toutes.length;
  const RD = 54;
  const CD = 2 * Math.PI * RD;
  const segments = [
    { cle: "fini", nom: "Terminées", n: nbFinies },
    { cle: "cours", nom: "En cours", n: nbEnCours },
    { cle: "prevu", nom: "Prévues", n: nbPrevues },
  ];
  let cumul = 0;
  const arcs = segments.map((s) => {
    const longueur = totalMissions > 0 ? (s.n / totalMissions) * CD : 0;
    const arc = { ...s, longueur, decalage: -cumul };
    cumul += longueur;
    return arc;
  });

  // Planning à onglets (remplace les listes empilées)
  const onglets: { cle: Onglet; nom: string; liste: Mission[] }[] = [
    ...(retards.length > 0 ? [{ cle: "retard" as Onglet, nom: "Retard", liste: retards }] : []),
    { cle: "aujourdhui", nom: "Ensuite", liste: suivantes },
    { cle: "terminees", nom: "Terminées", liste: terminees },
    { cle: "avenir", nom: "À venir", liste: aVenir },
  ];
  const actif = onglets.find((o) => o.cle === choix) ?? onglets.find((o) => o.liste.length > 0) ?? onglets[0];

  const heure = new Date().getHours();
  const salutation = heure >= 18 || heure < 5 ? "Bonsoir" : "Bonjour";

  function boutonPrincipal(m: Mission) {
    if (m.statut === "EN_COURS" && !m.latitude_debut) {
      return (
        <button type="button" className="mj-gros" onClick={() => signalerArrivee(m)} disabled={arrivee !== null}>
          <IconeLieu />
          {arrivee === m.id ? "Localisation…" : "Je suis arrivé"}
        </button>
      );
    }
    if (m.statut === "EN_COURS") {
      return (
        <Link className="mj-gros" to={`/missions?mission=${m.id}&action=grille`}>
          <IconeRapport />
          Remplir la grille
        </Link>
      );
    }
    return (
      <p className="mj-attente">
        <IconeHorloge />
        {missionOuverte(m) ? "La mission va démarrer" : libelleOuverture(m)}
      </p>
    );
  }

  return (
    <div className="mj-page">
      {/* ---------- Bandeau : accueil + raccourcis + progression ---------- */}
      <header className="mj-banniere">
        <div className="mj-banniere-texte">
          <p className="mj-date">
            {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <h1>
            {salutation}
            {prenom ? `, ${prenom}` : ""}
          </h1>
        </div>

        <nav className="mj-raccourcis" aria-label="Raccourcis">
          <Link to="/missions" aria-label="Missions">
            <IconeListe />
            <span>Missions</span>
          </Link>
          <Link to="/rapports" aria-label="Rapports">
            <IconeRapport />
            <span>Rapports</span>
          </Link>
          <Link to="/trajets" aria-label="Trajets">
            <IconeTrajet />
            <span>Trajets</span>
          </Link>
        </nav>

        {missions !== null && (
          <div
            className="mj-anneau"
            role="img"
            aria-label={`${terminees.length} mission(s) terminée(s) sur ${totalJour} aujourd'hui`}
          >
            <svg viewBox="0 0 64 64" aria-hidden="true">
              <circle className="mj-anneau-fond" cx="32" cy="32" r={RJ} />
              <circle
                className="mj-anneau-barre"
                cx="32"
                cy="32"
                r={RJ}
                strokeDasharray={CJ}
                strokeDashoffset={CJ * (1 - pctJour / 100)}
              />
            </svg>
            <span>
              <strong>{terminees.length}</strong>/{totalJour}
            </span>
          </div>
        )}
      </header>

      <IndicateurTrajet />

      {erreur && (
        <p className="mj-message erreur" role="alert">
          {erreur}
        </p>
      )}
      {message && (
        <p className="mj-message ok" role="status">
          {message}
        </p>
      )}

      {missions === null && !erreur && (
        <div className="mj-squelette" aria-busy="true" aria-label="Chargement">
          <span />
          <span />
          <span />
        </div>
      )}

      {missions !== null && (
        <>
          {/* ---------- Indicateurs ---------- */}
          <div className="mj-kpis">
            <Kpi icone={<IconeAFaire />} valeur={duJour.length} libelle="À faire" />
            <Kpi icone={<IconeValide />} valeur={faitesSemaine} libelle="Faites (semaine)" />
            <Kpi
              icone={<IconeAlerte />}
              valeur={retards.length}
              libelle="En retard"
              ton={retards.length > 0 ? "alerte" : "neutre"}
            />
            <Kpi icone={<IconeCible />} valeur={`${tauxSemaine}%`} libelle="Taux semaine" />
          </div>

          <div className="mj-grille">
            {/* ---------- Colonne 1 : la mission du jour ---------- */}
            <div className="mj-colonne">
              {principale ? (
                <section className="mj-hero" aria-labelledby="mj-hero-titre">
                  <span className={`mj-etiquette ${etatTexte(principale).classe}`}>
                    {principale.statut === "EN_COURS" && <i className="mj-pulse" aria-hidden="true" />}
                    {principale.statut === "EN_COURS" ? "En cours" : "Prochaine visite"}
                  </span>

                  <h2 id="mj-hero-titre">{principale.site_nom}</h2>

                  <ul className="mj-infos">
                    {principale.site_localisation && (
                      <li>
                        <IconeLieu />
                        <span>{principale.site_localisation}</span>
                      </li>
                    )}
                    <li>
                      <IconeHorloge />
                      <span>
                        {principale.date_prevue === aujourdhui ? "Aujourd'hui" : formaterDate(principale.date_prevue)}
                        {creneauCourt(principale) ? ` · ${creneauCourt(principale)}` : ""}
                      </span>
                    </li>
                  </ul>

                  <ol className="mj-etapes" aria-label="Avancement de la mission">
                    {ETAPES.map((nom, i) => {
                      const actuelle = etapeActuelle(principale);
                      const classe = i < actuelle ? "fait" : i === actuelle ? "actif" : "";
                      return (
                        <li key={nom} className={classe} aria-current={i === actuelle ? "step" : undefined}>
                          <span className="mj-etape-point" aria-hidden="true" />
                          <span>{nom}</span>
                        </li>
                      );
                    })}
                  </ol>

                  {boutonPrincipal(principale)}

                  <Link className="mj-lien" to={`/missions?mission=${principale.id}`}>
                    Détail de la mission
                  </Link>
                </section>
              ) : (
                <section className="mj-hero repos">
                  <h2>Rien de prévu aujourd'hui</h2>
                  <p className="mj-lieu">
                    {aVenir[0]
                      ? `Prochaine visite : ${formaterDate(aVenir[0].date_prevue)}, ${aVenir[0].site_nom}.`
                      : "Aucune mission ne vous a encore été attribuée."}
                  </p>
                </section>
              )}
            </div>

            {/* ---------- Colonne 2 : graphiques ---------- */}
            <div className="mj-colonne centre">
              <section className="mj-carte semaine" aria-labelledby="mj-semaine-titre">
                <div className="mj-carte-tete">
                  <h2 id="mj-semaine-titre">Cette semaine</h2>
                  <span className="mj-carte-meta">
                    {faitesSemaine}/{totalSemaine} terminées
                  </span>
                </div>

                <div className="mj-barres" role="img" aria-label="Missions par jour cette semaine">
                  {semaine.map((j) => {
                    const h = j.total > 0 ? (j.total / maxJour) * 78 : 0;
                    return (
                      <div key={j.iso} className={`mj-jour${j.auj ? " auj" : ""}`}>
                        <div className="mj-colbarre">
                          {j.total > 0 ? (
                            <>
                              <span className="mj-valeur" style={{ bottom: `calc(${h}% + 4px)` }}>
                                {j.total}
                              </span>
                              <div className="mj-pile" style={{ height: `${h}%` }}>
                                <div className="mj-pile-fait" style={{ height: `${(j.faites / j.total) * 100}%` }} />
                              </div>
                            </>
                          ) : (
                            <div className="mj-pile vide" />
                          )}
                        </div>
                        <span className="mj-jour-nom">{j.nom}</span>
                        <span className="mj-jour-num">{j.numero}</span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="mj-carte repart" aria-labelledby="mj-repart-titre">
                <div className="mj-carte-tete">
                  <h2 id="mj-repart-titre">Répartition</h2>
                </div>
                <div className="mj-repartition">
                  <div className="mj-donut">
                    <svg viewBox="0 0 140 140" aria-hidden="true">
                      <circle className="mj-donut-fond" cx="70" cy="70" r={RD} />
                      {arcs
                        .filter((a) => a.n > 0)
                        .map((a) => (
                          <circle
                            key={a.cle}
                            className={`mj-donut-arc ${a.cle}`}
                            cx="70"
                            cy="70"
                            r={RD}
                            strokeDasharray={`${Math.max(a.longueur - 3, 0.5)} ${CD}`}
                            strokeDashoffset={a.decalage}
                          />
                        ))}
                    </svg>
                    <div className="mj-donut-centre">
                      <strong>{totalMissions}</strong>
                      <span>missions</span>
                    </div>
                  </div>

                  <ul className="mj-legende">
                    {segments.map((s) => (
                      <li key={s.cle}>
                        <i className={`mj-pastille ${s.cle}`} />
                        <span>{s.nom}</span>
                        <strong>{s.n}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>

            {/* ---------- Colonne 3 : planning à onglets ---------- */}
            <div className="mj-colonne">
              <section className="mj-carte planning" aria-label="Planning">
                <div className="mj-onglets" role="tablist">
                  {onglets.map((o) => (
                    <button
                      key={o.cle}
                      type="button"
                      role="tab"
                      aria-selected={actif.cle === o.cle}
                      className={`mj-onglet${actif.cle === o.cle ? " actif" : ""}${o.cle === "retard" ? " alerte" : ""}`}
                      onClick={() => setChoix(o.cle)}
                    >
                      {o.nom}
                      <b>{o.liste.length}</b>
                    </button>
                  ))}
                </div>

                {actif.liste.length > 0 ? (
                  <ul className="mj-liste" role="tabpanel">
                    {actif.liste.map((m) => (
                      <Ligne key={m.id} m={m} detail={detailPour(actif.cle, m)} etat={actif.cle !== "avenir"} />
                    ))}
                  </ul>
                ) : (
                  <p className="mj-vide">Rien ici pour le moment.</p>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}