import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { isCancel } from "axios";
import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import BoutonRetour from "../../components/BoutonRetour";
import { formaterDate, lienCarte, messagesErreur } from "../Missions/outils";
import "./PageTracabilite.css";

interface Visite {
  mission: number;
  controleur_id: number;
  controleur: string;
  site: string;
  localisation: string;
  statut: string;
  statut_libelle: string;
  date_prevue: string;
  creneau: string;
  debut: string | null;
  fin: string | null;
  duree_min: number | null;
  latitude_debut: string | null;
  longitude_debut: string | null;
  latitude_fin: string | null;
  longitude_fin: string | null;
  debut_auto: boolean;
  fin_auto: boolean;
  ecart_debut_m: number | null;
  ecart_fin_m: number | null;
  debut_loin: boolean;
  fin_loin: boolean;
  nb_criteres: number;
  nb_reponses: number;
  nb_photos: number;
  nb_non_conformites: number;
  rapport: { statut: string; statut_libelle: string; score: string | number } | null;
}

interface Synthese {
  visites: number;
  cloturees: number;
  en_cours: number;
  duree_totale_min: number;
  sans_position: number;
  eloignees: number;
}

interface Reponse {
  visites: Visite[];
  synthese: Synthese;
  seuil_ecart_m: number;
  controleurs?: { id: number; nom: string }[];
}

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const jourISO = (decalage = 0) =>
  new Date(Date.now() + decalage * 86400000).toLocaleDateString("sv-SE");

const PERIODES = [
  { jours: 7, texte: "7 jours" },
  { jours: 30, texte: "30 jours" },
  { jours: 90, texte: "3 mois" },
  { jours: 365, texte: "1 an" },
];

function dureeTexte(minutes: number | null) {
  if (minutes === null) return "-";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

function distanceTexte(metres: number) {
  return metres < 1000
    ? `${metres} m`
    : `${(metres / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km`;
}

function heure(iso: string) {
  return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function libelleJour(iso: string) {
  if (iso === jourISO()) return "Aujourd'hui";
  if (iso === jourISO(-1)) return "Hier";
  return formaterDate(iso);
}

function initiales(nom: string) {
  const mots = nom.split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return mots
    .slice(0, 2)
    .map((mot) => mot[0].toUpperCase())
    .join("");
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

function enAlerte(v: Visite) {
  const sansGps =
    Boolean(v.debut) &&
    (v.debut_auto || v.latitude_debut === null || v.longitude_debut === null);
  return v.debut_loin || v.fin_loin || sansGps;
}

function Svg({ taille = 18, epaisseur = 2, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
  return (
    <svg
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={epaisseur}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function IconeEtatVisite({ etat }: { etat: "valide" | "alerte" | "encours" }) {
  return (
    <Svg taille={14} epaisseur={2.6}>
      {etat === "valide" && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {etat === "encours" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {etat === "alerte" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5M12 16h.01" />
        </>
      )}
    </Svg>
  );
}

// ---------- Dynamic Island ----------

function IleTracabilite({ alertes, chargement }: { alertes: Visite[]; chargement: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && alertes.length > 0;
  const n = alertes.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? `${n} visite${n > 1 ? "s" : ""} avec alerte GPS`
      : "Aucune alerte GPS sur la période";

  return (
    <div className={`trp-ile${deploye ? " ouverte" : ""}`} onKeyDown={(e) => e.key === "Escape" && setOuverte(false)}>
      <button type="button" className="trp-ile-tete" onClick={() => setOuverte((o) => !o)} aria-expanded={deploye}>
        <span className={`trp-ile-point${n > 0 ? " alerte" : ""}`} aria-hidden="true" />
        <span key={texte} className="trp-ile-texte" role="status">
          {texte}
        </span>
        {n > 0 && <span className="trp-ile-chevron" aria-hidden="true" />}
      </button>

      <div className="trp-ile-corps">
        <ul>
          {alertes.map((v) => (
            <li key={v.mission}>
              <Link to={`?id=${v.mission}`} onClick={() => setOuverte(false)}>
                <span className="trp-photo" aria-hidden="true">
                  {initiales(v.controleur)}
                </span>
                <strong>{v.site}</strong>
                <span>{v.debut_loin || v.fin_loin ? "Éloigné" : "Sans GPS"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------- Badge cliquable (identique à Rond dans ListeControleurs) ----------

function RondVisite({
  v,
  rang,
  estDirecteur,
}: {
  v: Visite;
  rang: number;
  estDirecteur: boolean;
}) {
  const alerte = enAlerte(v);
  const etat: "valide" | "alerte" | "encours" = alerte
    ? "alerte"
    : v.statut === "EN_COURS"
      ? "encours"
      : "valide";

  const pilule = alerte
    ? v.debut_loin || v.fin_loin
      ? "Position éloignée"
      : "Sans GPS"
    : v.duree_min !== null
      ? dureeTexte(v.duree_min)
      : v.statut_libelle;

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={`?id=${v.mission}`}
        className={`trp-rond trp-rond-${etat}`}
        aria-label={`${v.site}, ${v.controleur}, ${pilule}`}
        title={`${v.site} · ${v.controleur} · ${v.debut ? heure(v.debut) : "—"} → ${v.fin ? heure(v.fin) : "En cours"}`}
      >
        <span className="trp-rond-bande" aria-hidden="true" />
        <span className="trp-rond-cercle">
          <span className="trp-photo" aria-hidden="true">
            {initiales(estDirecteur ? v.controleur : v.site)}
          </span>
          <span className={`trp-etat trp-etat-${etat}`} aria-hidden="true">
            <IconeEtatVisite etat={etat} />
          </span>
        </span>
        <span className="trp-rond-nom">{v.site}</span>
        <span className="trp-rond-delai">{pilule}</span>
      </Link>
    </li>
  );
}

// ---------- Ligne contact GPS (identique .ctl-contact) ----------

function ContactGps({
  titre,
  instant,
  latitude,
  longitude,
  auto,
  ecart,
  loin,
  absent,
}: {
  titre: string;
  instant: string | null;
  latitude: string | null;
  longitude: string | null;
  auto: boolean;
  ecart: number | null;
  loin: boolean;
  absent: string;
}) {
  if (!instant) {
    return (
      <div className="trp-contact absent">
        <span className="trp-contact-icone">
          <Svg taille={20}>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </Svg>
        </span>
        <div className="trp-contact-corps">
          <small>{titre}</small>
          <span>{absent}</span>
        </div>
      </div>
    );
  }

  if (auto || latitude === null || longitude === null) {
    return (
      <div className="trp-contact absent">
        <span className="trp-contact-icone">
          <Svg taille={20}>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </Svg>
        </span>
        <div className="trp-contact-corps">
          <small>{titre}</small>
          <strong>{heure(instant)} · Auto (sans GPS)</strong>
        </div>
      </div>
    );
  }

  const texteDist =
    ecart === null
      ? "Voir sur la carte"
      : loin
        ? `Éloigné · ${distanceTexte(ecart)}`
        : `à ${distanceTexte(ecart)} du site`;

  return (
    <a
      className={`trp-contact${loin ? " loin" : ""}`}
      href={lienCarte(latitude, longitude)}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span className="trp-contact-icone">
        <Svg taille={20}>
          <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
          <circle cx="12" cy="10" r="2.5" />
        </Svg>
      </span>
      <div className="trp-contact-corps">
        <small>{titre}</small>
        <strong>
          {heure(instant)} · {texteDist}
        </strong>
      </div>
    </a>
  );
}

// ---------- Détail sur page (identique à Detail dans ListeControleurs) ----------

function DetailVisite({ v, estDirecteur }: { v: Visite; estDirecteur: boolean }) {
  const cv = useRef<HTMLDivElement>(null);
  const alerte = enAlerte(v);
  const etat = alerte ? "alerte" : v.statut === "EN_COURS" ? "encours" : "valide";
  const ratio = v.nb_criteres > 0 ? Math.min(1, v.nb_reponses / v.nb_criteres) : 0;
  const R = 36;
  const C = 2 * Math.PI * R;
  const styleAnneau = { "--c": C, "--off": C * (1 - ratio) } as CSSProperties;

  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  function bougerCv(e: ReactPointerEvent<HTMLDivElement>) {
    const el = cv.current;
    if (!el || reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty("--rx", `${((0.5 - y) * 14).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((x - 0.5) * 18).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
  }

  function quitterCv() {
    const el = cv.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--mx", "30%");
    el.style.setProperty("--my", "0%");
  }

  return (
    <article className={`trp-detail${alerte ? " trp-detail-alerte" : ""}`} onPointerMove={suivre}>
      <div className="trp-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`trp-goutte trp-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche */}
      <div className="trp-detail-infos">
        <div className="trp-profil">
          <span className="trp-photo" aria-hidden="true">
            {initiales(estDirecteur ? v.controleur : v.site)}
          </span>
          <div>
            <h1>{v.site}</h1>
            <p>
              {v.localisation} · {libelleJour(v.date_prevue)}
            </p>
          </div>
        </div>

        <dl className="trp-stats">
          <div className="trp-stat">
            <dt>Contrôleur</dt>
            <dd>{v.controleur}</dd>
          </div>
          <div className="trp-stat">
            <dt>Créneau prévu</dt>
            <dd>{v.creneau || "—"}</dd>
          </div>
          <div className="trp-stat">
            <dt>Photos / NC</dt>
            <dd>
              {pluriel(v.nb_photos, "photo")} · {v.nb_non_conformites} NC
            </dd>
          </div>
        </dl>

        <div className="trp-contacts">
          <ContactGps
            titre="Arrivée sur site"
            instant={v.debut}
            latitude={v.latitude_debut}
            longitude={v.longitude_debut}
            auto={v.debut_auto}
            ecart={v.ecart_debut_m}
            loin={v.debut_loin}
            absent="Non démarrée"
          />

          <ContactGps
            titre="Fin du contrôle"
            instant={v.fin}
            latitude={v.latitude_fin}
            longitude={v.longitude_fin}
            auto={v.fin_auto}
            ecart={v.ecart_fin_m}
            loin={v.fin_loin}
            absent="En cours"
          />

          <Link className="trp-contact" to={`/missions?mission=${v.mission}`}>
            <span className="trp-contact-icone">
              <Svg taille={20}>
                <rect x="4" y="3" width="16" height="18" rx="3" />
                <path d="M8 8h8M8 12h8M8 16h5" />
              </Svg>
            </span>
            <div className="trp-contact-corps">
              <small>Mission associée</small>
              <strong>Ouvrir la fiche de la mission</strong>
            </div>
          </Link>
        </div>
      </div>

      {/* Colonne droite : Carte verre 3D + Anneau critères */}
      <div className="trp-detail-carte">
        <div className="trp-cv-scene" onPointerMove={bougerCv} onPointerLeave={quitterCv}>
          <div ref={cv} className={`trp-cv${alerte ? " trp-cv-alerte" : ""}`}>
            <span className="trp-cv-reflet" aria-hidden="true" />

            <div className="trp-cv-haut">
              <span className="trp-cv-titre">Visite de contrôle</span>
              <span className={`trp-badge trp-badge-${etat}`}>{v.statut_libelle}</span>
            </div>

            <div className="trp-cv-milieu">
              <div className="trp-cv-champs">
                <div>
                  <small>Grille</small>
                  <strong>
                    {v.nb_reponses}/{v.nb_criteres} critères
                  </strong>
                </div>
                <div>
                  <small>Rapport</small>
                  <strong>
                    {v.rapport
                      ? `${v.rapport.statut_libelle} · ${Math.round(Number(v.rapport.score))} %`
                      : "Pas encore envoyé"}
                  </strong>
                </div>
              </div>

              <div className={`trp-anneau${alerte ? " trp-anneau-alerte" : ""}`}>
                <svg viewBox="0 0 88 88" aria-hidden="true">
                  <circle className="trp-anneau-piste" cx="44" cy="44" r={R} />
                  <circle className="trp-anneau-arc" cx="44" cy="44" r={R} style={styleAnneau} />
                </svg>
                <div className="trp-anneau-texte">
                  <b>{Math.round(ratio * 100)}%</b>
                  <span>grille</span>
                </div>
              </div>
            </div>

            <div className="trp-cv-bas">
              <div>
                <small>Durée sur site</small>
                <strong>{dureeTexte(v.duree_min)}</strong>
              </div>
              <div>
                <small>Contrôle GPS</small>
                <strong>{alerte ? "À vérifier" : "Conforme"}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="trp-detail-actions">
          <Link to={`/trajets/${v.mission}`} className="trp-btn-enregistrer">
            Voir le trajet
          </Link>
        </div>
      </div>
    </article>
  );
}

// ---------- Page ----------

export default function Tracabilite() {
  const { estDirecteur } = useAuth();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const idOuvert = params.get("id");

  const [controleur, setControleur] = useState("");
  const [recherche, setRecherche] = useState("");
  const [du, setDu] = useState(jourISO(-30));
  const [au, setAu] = useState(jourISO());
  const [donnees, setDonnees] = useState<Reponse | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [tentative, setTentative] = useState(0);
  const [exportEnCours, setExportEnCours] = useState(false);

  const parametres = useCallback(
    () => ({
      controleur: controleur || undefined,
      du: du || undefined,
      au: au || undefined,
    }),
    [controleur, du, au]
  );

  useEffect(() => {
    const annulation = new AbortController();
    setChargement(true);
    setErreur("");
    api
      .get<Reponse>("/controles/tracabilite/", {
        params: parametres(),
        signal: annulation.signal,
      })
      .then((r) => {
        setDonnees(r.data);
        setChargement(false);
      })
      .catch((e) => {
        if (isCancel(e)) return;
        setChargement(false);
        setErreur(messagesErreur(e, "Impossible de charger le journal. Réessayez."));
      });
    return () => annulation.abort();
  }, [parametres, tentative]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

  async function exporter() {
    setExportEnCours(true);
    setErreur("");
    try {
      const r = await api.get("/controles/tracabilite/pdf/", {
        params: parametres(),
        responseType: "blob",
      });
      const url = URL.createObjectURL(new Blob([r.data], { type: "application/pdf" }));
      window.open(url, "_blank");
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setErreur("Le PDF n'a pas pu être généré. Réessayez.");
    } finally {
      setExportEnCours(false);
    }
  }

  const visites = useMemo(() => donnees?.visites ?? [], [donnees]);
  const synthese = donnees?.synthese;
  const courant = visites.find((v) => String(v.mission) === idOuvert) ?? null;

  const terme = recherche.trim().toLowerCase();
  const affichees = useMemo(() => {
    if (!terme) return visites;
    return visites.filter((v) =>
      [v.site, v.localisation, v.controleur].join(" ").toLowerCase().includes(terme)
    );
  }, [visites, terme]);

  const alertesListe = useMemo(() => visites.filter(enAlerte), [visites]);

  const jours = useMemo(() => {
    const parJour = new Map<string, Visite[]>();
    for (const v of affichees) {
      parJour.set(v.date_prevue, [...(parJour.get(v.date_prevue) ?? []), v]);
    }
    return [...parJour.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [affichees]);

  const indexActif = PERIODES.findIndex((p) => au === jourISO() && du === jourISO(-p.jours));

  return (
    <div className="trp-page">
      {idOuvert ? (
        <>
          <div className="trp-ile-zone">
            <IleTracabilite alertes={alertesListe} chargement={chargement} />
          </div>
          <div className="trp-retour">
            <BoutonRetour vers={pathname} texte="Retour à la traçabilité" />
          </div>
        </>
      ) : (
        <header className="trp-topbar">
          <div className="trp-bulles" aria-hidden="true">
            <span className="trp-bulle trp-bulle-1" />
            <span className="trp-bulle trp-bulle-2" />
          </div>

          <div className="trp-entete-haut">
            <div>
              <h1 className="trp-titre">{estDirecteur ? "Traçabilité" : "Mon journal"}</h1>
              <p className="trp-sous-titre">
                {synthese
                  ? `${pluriel(synthese.visites, "visite")} · ${synthese.cloturees} clôturée${
                      synthese.cloturees > 1 ? "s" : ""
                    } · ${dureeTexte(synthese.duree_totale_min)} sur le terrain`
                  : "Journal des contrôles"}
              </p>
            </div>

            <div className="trp-topbar-right">
              <label className="trp-recherche">
                <Svg taille={18} epaisseur={2}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </Svg>
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Site, contrôleur, lieu…"
                  aria-label="Rechercher une visite"
                />
              </label>

              {estDirecteur && (
                <Link to="/tracabilite/carte" className="trp-btn-stats">
                  Carte en direct
                </Link>
              )}

              <button
                type="button"
                className="trp-btn-primaire"
                onClick={exporter}
                disabled={exportEnCours || chargement || visites.length === 0}
              >
                {exportEnCours ? "Génération…" : "Exporter en PDF"}
                <span className="trp-btn-icone">
                  <Svg taille={13} epaisseur={3}>
                    <path d="M12 4v12" />
                    <path d="m7 11 5 5 5-5" />
                    <path d="M5 20h14" />
                  </Svg>
                </span>
              </button>
            </div>
          </div>

          <div className="trp-ile-zone">
            <IleTracabilite alertes={alertesListe} chargement={chargement} />
          </div>

          <div className="trp-filtres-zone">
            <div
              className="trp-pills"
              role="group"
              aria-label="Période"
              style={{ "--n": Math.max(indexActif, 0) } as CSSProperties}
            >
              {indexActif >= 0 && <span className="trp-pills-indic" aria-hidden="true" />}
              {PERIODES.map((p, i) => (
                <button
                  key={p.jours}
                  type="button"
                  className={`trp-pill${i === indexActif ? " active" : ""}`}
                  aria-pressed={i === indexActif}
                  onClick={() => {
                    setDu(jourISO(-p.jours));
                    setAu(jourISO());
                  }}
                >
                  {p.texte}
                </button>
              ))}
            </div>

            <div className="trp-sous-filtres">
              {estDirecteur && (
                <select
                  aria-label="Filtrer par contrôleur"
                  value={controleur}
                  onChange={(e) => setControleur(e.target.value)}
                >
                  <option value="">Tous les contrôleurs</option>
                  {(donnees?.controleurs ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nom}
                    </option>
                  ))}
                </select>
              )}
              <input
                type="date"
                aria-label="Date de début"
                value={du}
                max={au || undefined}
                onChange={(e) => setDu(e.target.value)}
              />
              <input
                type="date"
                aria-label="Date de fin"
                value={au}
                min={du || undefined}
                onChange={(e) => setAu(e.target.value)}
              />
            </div>
          </div>
        </header>
      )}

      {erreur && (
        <p className="trp-message erreur" role="alert">
          {erreur}
        </p>
      )}

      {erreur && donnees === null ? (
        <div className="trp-vide-page">
          <button type="button" className="trp-btn trp-btn-secondaire" onClick={() => setTentative((n) => n + 1)}>
            Réessayer
          </button>
        </div>
      ) : chargement && donnees === null ? (
        <div className="trp-squelettes" role="status" aria-busy="true" aria-label="Chargement du journal">
          {Array.from({ length: 6 }, (_, i) => (
            <span className="trp-sq" key={i} />
          ))}
        </div>
      ) : idOuvert ? (
        courant ? (
          <DetailVisite key={courant.mission} v={courant} estDirecteur={estDirecteur} />
        ) : (
          !erreur && (
            <div className="trp-vide-page">
              <strong>Visite introuvable</strong>
            </div>
          )
        )
      ) : affichees.length === 0 ? (
        <div className="trp-vide-page">
          <strong>Aucune visite trouvée</strong>
          <p>Aucun contrôle démarré sur cette période. Les visites apparaissent ici dès qu'un site est démarré.</p>
        </div>
      ) : (
        jours.map(([jour, liste]) => (
          <section key={jour} className="trp-groupe">
            <h2>
              {libelleJour(jour)} <span>{liste.length}</span>
            </h2>
            <ul>
              {liste.map((v, i) => (
                <RondVisite key={v.mission} v={v} rang={i} estDirecteur={estDirecteur} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}