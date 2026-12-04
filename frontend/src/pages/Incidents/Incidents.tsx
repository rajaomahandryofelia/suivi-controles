import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import api from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import BoutonRetour from "../../components/BoutonRetour";
import Notification from "../../components/layout/Notification";
import { AttenteCentre } from "../../components/joge/Progression";

import DetailIncident from "./DetailIncident";
import FormulaireIncident from "./FormulaireIncident";
import {
  SEGMENTS,
  formaterDateHeure,
  formaterDuree,
  messageErreur,
} from "./outils";
import type {
  DonneesIncident,
  DonneesRetablissement,
  Incident,
  SiteChoix,
} from "./types";

import Modale from "../Sites/Modale";
import "../Sites/Sites.css";
import "./incidents.css";

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

const DUREE_MINI_ATTENTE = 1000;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const ENTETE_FICHIER = { headers: { "Content-Type": "multipart/form-data" } };

async function envoyerPiece(idIncident: number, fichier: File) {
  const donnees = new FormData();
  donnees.append("fichier", fichier);
  await api.post(`/incidents/${idIncident}/pieces/`, donnees, ENTETE_FICHIER);
}

function initialesSite(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function Svg({ taille = 16, epaisseur = 2.4, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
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

function IconeEtatIncident({ enCours }: { enCours: boolean }) {
  return (
    <Svg taille={14} epaisseur={2.6}>
      {enCours ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5M12 16h.01" />
        </>
      ) : (
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      )}
    </Svg>
  );
}

// ---------- Dynamic Island ----------

function IleIncidents({ enCours, chargement }: { enCours: Incident[]; chargement: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && enCours.length > 0;
  const n = enCours.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? `${n} incident${n > 1 ? "s" : ""} en cours`
      : "Aucun incident en cours";

  return (
    <div className={`sit-ile${deploye ? " ouverte" : ""}`} onKeyDown={(e) => e.key === "Escape" && setOuverte(false)}>
      <button type="button" className="sit-ile-tete" onClick={() => setOuverte((o) => !o)} aria-expanded={deploye}>
        <span className={`sit-ile-point${n > 0 ? " alerte" : ""}`} aria-hidden="true" />
        <span key={texte} className="sit-ile-texte" role="status">
          {texte}
        </span>
        {n > 0 && <span className="sit-ile-chevron" aria-hidden="true" />}
      </button>

      <div className="sit-ile-corps">
        <ul>
          {enCours.map((inc) => (
            <li key={inc.id}>
              <Link to={`?id=${inc.id}`} onClick={() => setOuverte(false)}>
                <span className="spg-photo" aria-hidden="true">
                  {initialesSite(inc.site_nom)}
                </span>
                <strong>{inc.site_nom}</strong>
                <span>{formaterDuree(inc.duree_minutes)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------- Badge cliquable (identique à Rond dans ListeControleurs) ----------

function RondIncident({ inc, rang }: { inc: Incident; rang: number }) {
  const enCours = inc.statut === "EN_COURS";
  const classeEtat = enCours ? "alerte" : "valide";

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={`?id=${inc.id}`}
        className={`spg-rond spg-rond-${classeEtat}`}
        aria-label={`${inc.type_libelle}, ${inc.site_nom}, ${inc.statut_libelle}`}
        title={`${inc.site_nom} · ${inc.type_libelle} · Début le ${formaterDateHeure(inc.date_debut)}`}
      >
        <span className="spg-rond-bande" aria-hidden="true" />
        <span className="spg-rond-cercle">
          <span className={`spg-photo inc-gravite-cercle ${inc.gravite}`} aria-hidden="true">
            {initialesSite(inc.site_nom)}
          </span>
          <span className={`spg-etat spg-etat-${classeEtat}`} aria-hidden="true">
            <IconeEtatIncident enCours={enCours} />
          </span>
        </span>
        <span className="spg-rond-nom">{inc.site_nom}</span>
        <span className="spg-rond-sub">
          {inc.type_libelle} · {inc.service_libelle}
        </span>
        <span className="spg-rond-delai">
          {enCours ? formaterDuree(inc.duree_minutes) : inc.statut_libelle}
        </span>
      </Link>
    </li>
  );
}

// ---------- Page ----------

export default function Incidents() {
  const { estDirecteur, utilisateur } = useAuth();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const idOuvert = params.get("id");

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [sites, setSites] = useState<SiteChoix[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");

  const [segment, setSegment] = useState("");
  const [recherche, setRecherche] = useState("");

  const [creerOuvert, setCreerOuvert] = useState(false);
  const [modaleMontee, setModaleMontee] = useState(false);

  const [notification, setNotification] = useState<EtatNotification | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);

  const fermerModale = useCallback(() => setCreerOuvert(false), []);
  const apresSortie = useCallback(() => setModaleMontee(false), []);

  const chargerIncidents = useCallback(async (silencieux = false) => {
    try {
      const reponse = await api.get("/incidents/");
      setIncidents(reponse.data);
      setErreur("");
    } catch {
      if (!silencieux) setErreur("Impossible de charger les incidents.");
    } finally {
      if (!silencieux) setChargement(false);
    }
  }, []);

  const chargerSites = useCallback(async () => {
    try {
      const reponse = await api.get("/referentiels/sites/");
      setSites((reponse.data as SiteChoix[]).filter((s) => s.est_actif));
    } catch {
      // Silencieux
    }
  }, []);

  useEffect(() => {
    chargerIncidents();
    chargerSites();
  }, [chargerIncidents, chargerSites]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

  useEffect(() => {
    const rafraichir = () => {
      if (document.visibilityState === "visible") chargerIncidents(true);
    };
    const minuteur = window.setInterval(rafraichir, 30000);
    document.addEventListener("visibilitychange", rafraichir);
    window.addEventListener("focus", rafraichir);
    return () => {
      window.clearInterval(minuteur);
      document.removeEventListener("visibilitychange", rafraichir);
      window.removeEventListener("focus", rafraichir);
    };
  }, [chargerIncidents]);

  async function executer(libelle: string, action: () => Promise<void>) {
    const debut = Date.now();
    setLibelleTache(libelle);
    setIssue("ok");
    setOccupe(true);
    try {
      await action();
      const reste = DUREE_MINI_ATTENTE - (Date.now() - debut);
      if (reste > 0) await pause(reste);
    } catch (e) {
      setIssue("echec");
      throw e;
    } finally {
      setOccupe(false);
    }
  }

  async function declarer(donnees: DonneesIncident, fichiers: File[]) {
    let echecs = 0;

    await executer("Déclaration de l'incident…", async () => {
      const reponse = await api.post("/incidents/", donnees);
      const id = (reponse.data as Incident).id;

      for (const fichier of fichiers) {
        try {
          await envoyerPiece(id, fichier);
        } catch {
          echecs += 1;
        }
      }

      await chargerIncidents(true);
    });

    if (echecs > 0) {
      notifier(
        "erreur",
        `L'incident a été déclaré, mais ${echecs} fichier${echecs > 1 ? "s n'ont" : " n'a"} pas pu être envoyé${echecs > 1 ? "s" : ""}.`
      );
    } else {
      notifier("succes", "L'incident a été déclaré.");
    }

    fermerModale();
  }

  async function retablir(id: number, donnees: DonneesRetablissement) {
    try {
      await executer("Rétablissement du service…", async () => {
        await api.post(`/incidents/${id}/retablir/`, donnees);
        await chargerIncidents(true);
      });
      notifier("succes", "L'incident a été marqué comme rétabli.");
    } catch (e) {
      notifier("erreur", messageErreur(e, "Impossible de rétablir l'incident."));
    }
  }

  async function ajouterPreuves(id: number, fichiers: File[]) {
    let echecs = 0;

    await executer("Envoi des preuves…", async () => {
      for (const fichier of fichiers) {
        try {
          await envoyerPiece(id, fichier);
        } catch {
          echecs += 1;
        }
      }
      await chargerIncidents(true);
    });

    if (echecs > 0) {
      notifier(
        "erreur",
        `${echecs} fichier${echecs > 1 ? "s" : ""} n'${echecs > 1 ? "ont" : "a"} pas pu être envoyé${echecs > 1 ? "s" : ""}.`
      );
    } else {
      notifier("succes", fichiers.length > 1 ? "Les preuves ont été ajoutées." : "La preuve a été ajoutée.");
    }
  }

  async function supprimer(id: number) {
    try {
      await executer("Suppression de l'incident…", async () => {
        await api.delete(`/incidents/${id}/`);
        await chargerIncidents(true);
      });
      notifier("succes", "L'incident a été supprimé.");
      navigate(pathname);
    } catch (e) {
      notifier("erreur", messageErreur(e, "Impossible de supprimer l'incident."));
    }
  }

  function ouvrirCreation() {
    chargerSites();
    setModaleMontee(true);
    setCreerOuvert(true);
  }

  const courant = incidents.find((i) => String(i.id) === idOuvert) ?? null;

  const terme = recherche.trim().toLowerCase();

  const filtreTexte = useMemo(
    () =>
      incidents.filter(
        (i) =>
          !terme ||
          [
            i.site_nom,
            i.type_libelle,
            i.service_libelle,
            i.element_description ?? "",
            i.cause_supposee ?? "",
          ]
            .join(" ")
            .toLowerCase()
            .includes(terme)
      ),
    [incidents, terme]
  );

  const nombrePour = (valeur: string) =>
    valeur ? filtreTexte.filter((i) => i.statut === valeur).length : filtreTexte.length;

  const visibles = useMemo(
    () =>
      filtreTexte
        .filter((i) => !segment || i.statut === segment)
        .sort((a, b) => {
          if (a.statut !== b.statut) return a.statut === "EN_COURS" ? -1 : 1;
          return b.date_debut.localeCompare(a.date_debut);
        }),
    [filtreTexte, segment]
  );

  const groupes = [
    {
      id: "surveiller",
      titre: "En cours",
      membres: visibles.filter((i) => i.statut === "EN_COURS"),
    },
    {
      id: "valides",
      titre: "Rétablis",
      membres: visibles.filter((i) => i.statut !== "EN_COURS"),
    },
  ].filter((g) => g.membres.length > 0);

  const incidentsEnCours = useMemo(
    () =>
      incidents
        .filter((i) => i.statut === "EN_COURS")
        .sort((a, b) => b.date_debut.localeCompare(a.date_debut)),
    [incidents]
  );

  const nombreEnCours = incidentsEnCours.length;
  const total = incidents.length;
  const filtresActifs = recherche.trim() !== "" || segment !== "";
  const indexSegment = Math.max(
    0,
    SEGMENTS.findIndex((s) => s.valeur === segment)
  );
  const prenom = utilisateur?.first_name || utilisateur?.username || "";

  return (
    <div className="spg-page inc-page">
      {idOuvert ? (
        <>
          <div className="sit-ile-zone">
            <IleIncidents enCours={incidentsEnCours} chargement={chargement} />
          </div>
          <div className="sit-retour">
            <BoutonRetour vers={pathname} texte="Retour aux incidents" />
          </div>
        </>
      ) : (
        <header className="spg-entete">
          <div className="spg-bulles" aria-hidden="true">
            <span className="spg-bulle spg-bulle-1" />
            <span className="spg-bulle spg-bulle-2" />
          </div>

          <div className="spg-entete-haut">
            <div>
              <h1 className="spg-titre">Incidents</h1>
              {!chargement && !erreur && (
                <p className="spg-sous-titre">
                  {total} incident{total > 1 ? "s" : ""} · Bonjour, {prenom}
                </p>
              )}
            </div>

            <div className="spg-topbar-right">
              {filtresActifs && (
                <button
                  type="button"
                  className="spg-btn-verre"
                  onClick={() => {
                    setRecherche("");
                    setSegment("");
                  }}
                >
                  Réinitialiser
                </button>
              )}

              {nombreEnCours > 0 && (
                <button
                  type="button"
                  className="spg-btn-stats"
                  onClick={() => setSegment("EN_COURS")}
                >
                  En cours
                  <span className="spg-btn-stats-badge">{nombreEnCours}</span>
                </button>
              )}
            </div>
          </div>

          <div className="sit-ile-zone">
            <IleIncidents enCours={incidentsEnCours} chargement={chargement} />
          </div>

          <div className="spg-filtres-zone">
            <div
              className="spg-pills inc-pills"
              style={{ "--n": indexSegment, "--nb": SEGMENTS.length } as CSSProperties}
              role="group"
              aria-label="Filtrer les incidents"
            >
              <span className="spg-pills-indic" aria-hidden="true" />
              {SEGMENTS.map((s) => (
                <button
                  type="button"
                  key={s.valeur || "tous"}
                  aria-pressed={segment === s.valeur}
                  className={`spg-pill${segment === s.valeur ? " active" : ""}`}
                  onClick={() => setSegment(s.valeur)}
                >
                  {s.libelle}
                  {s.valeur === "EN_COURS" && nombreEnCours > 0 && (
                    <span className="inc-point" aria-label="Il y a des incidents en cours" />
                  )}
                  <small>{nombrePour(s.valeur)}</small>
                </button>
              ))}
            </div>

            <div className="spg-barre">
              <label className="spg-recherche">
                <Svg taille={18} epaisseur={2}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </Svg>
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Site, type, service…"
                  aria-label="Rechercher un incident"
                />
              </label>
              <button
                type="button"
                className="spg-ajouter"
                onClick={ouvrirCreation}
                aria-label="Déclarer un incident"
                title="Déclarer un incident"
              >
                <Svg taille={20} epaisseur={2.8}>
                  <path d="M12 5v14M5 12h14" />
                </Svg>
              </button>
            </div>
          </div>
        </header>
      )}

      {erreur && (
        <div className="spg-erreur" role="alert">
          {erreur}
          <button type="button" onClick={() => chargerIncidents()}>
            Réessayer
          </button>
        </div>
      )}

      {chargement ? (
        <div className="spg-squelettes" aria-busy="true" aria-label="Chargement des incidents">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="spg-sq" />
          ))}
        </div>
      ) : idOuvert ? (
        courant ? (
          <DetailIncident
            key={courant.id}
            incident={courant}
            estDirecteur={estDirecteur}
            onRetablir={(donnees) => retablir(courant.id, donnees)}
            onAjouterPreuves={(fichiers) => ajouterPreuves(courant.id, fichiers)}
            onSupprimer={() => supprimer(courant.id)}
          />
        ) : (
          !erreur && (
            <div className="spg-vide">
              <strong>Incident introuvable</strong>
            </div>
          )
        )
      ) : groupes.length === 0 ? (
        !erreur && (
          <div className="spg-vide">
            <strong>Aucun incident trouvé</strong>
            <p>
              {incidents.length === 0
                ? "Aucun incident enregistré. Utilisez « Déclarer un incident » pour en signaler un."
                : "Essayez un autre mot-clé ou changez de filtre."}
            </p>
          </div>
        )
      ) : (
        groupes.map((g) => (
          <section key={g.id} className={`spg-groupe spg-groupe-${g.id}`}>
            <h2>
              {g.titre} <span>{g.membres.length}</span>
            </h2>
            <ul>
              {g.membres.map((inc, i) => (
                <RondIncident key={inc.id} inc={inc} rang={i} />
              ))}
            </ul>
          </section>
        ))
      )}

      {modaleMontee && (
        <Modale
          ouvert={creerOuvert}
          titre="Déclarer un incident"
          sousTitre="Signalez une interruption ou une panne sur un site."
          largeur={720}
          bloque={occupe}
          onDemandeFermer={fermerModale}
          onSortie={apresSortie}
        >
          <div className="modale-anim">
            <FormulaireIncident sites={sites} onEnvoyer={declarer} onAnnuler={fermerModale} />
          </div>
        </Modale>
      )}

      <AttenteCentre actif={occupe} libelle={libelleTache} succes={issue === "ok"} />

      {notification && (
        <Notification
          key={notification.cle}
          type={notification.type}
          texte={notification.texte}
          onFermer={fermerNotification}
        />
      )}
    </div>
  );
}