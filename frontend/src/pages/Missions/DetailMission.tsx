import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import type { Utilisateur } from "../../types";
import FormulaireMission from "./FormulaireMission";
import {
  dureeTexte,
  echeanceDe,
  formaterDate,
  formaterDateHeure,
  formaterHeure,
  joursDeRetard,
  lienCarte,
  messagesErreur,
  obtenirPosition,
} from "./outils";
import { libelleOuverture, missionOuverte } from "./horaire";
import type { DonneesMission, Mission, Modele, Site } from "./types";
import "./Ordre.css";

interface Props {
  mission: Mission;
  estDirecteur: boolean;
  aujourdhui: string;
  sites: Site[];
  modeles: Modele[];
  controleurs: Utilisateur[];
  onRemplir: () => void;
  onCloturer: () => void;
  onModifier: (donnees: DonneesMission) => Promise<void>;
  onSupprimer: () => Promise<void>;
  onNotifier: (type: "succes" | "erreur", texte: string) => void;
  onActualiser: () => Promise<void> | void;
}

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function initialesSite(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function Svg({ taille = 20, epaisseur = 2, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={epaisseur} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const IconePin = () => (
  <Svg>
    <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </Svg>
);

const IconeHorloge = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
);

export default function DetailMission({
  mission,
  estDirecteur,
  aujourdhui,
  sites,
  modeles,
  controleurs,
  onRemplir,
  onCloturer,
  onModifier,
  onSupprimer,
  onNotifier,
  onActualiser,
}: Props) {
  const cv = useRef<HTMLDivElement>(null);
  const [retournee, setRetournee] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [erreur, setErreur] = useState("");
  const [confirmerOrdre, setConfirmerOrdre] = useState(false);
  const [delivrance, setDelivrance] = useState(false);
  const [ouverturePdf, setOuverturePdf] = useState(false);
  const [arrivee, setArrivee] = useState(false);

  const ech = echeanceDe(mission, aujourdhui);
  const jours = ech === "retard" ? joursDeRetard(mission.date_prevue, aujourdhui) : 0;
  const planifiee = mission.statut === "PLANIFIEE";
  const enCours = mission.statut === "EN_COURS";

  const carte = mission.carte_professionnelle ?? null;
  const ordre = mission.ordre_mission ?? null;
  const ordrePropre = ordre?.propre === true;
  const dansTournee = Boolean(mission.tournee);
  const peutRecevoir = mission.peut_recevoir_ordre === true;
  const carteValide = carte?.valide === true;

  async function supprimer() {
    setErreur("");
    setSuppression(true);
    try {
      await onSupprimer();
    } catch (e) {
      setErreur(messagesErreur(e, "La mission n'a pas pu être supprimée."));
      setSuppression(false);
      setConfirmation(false);
    }
  }

  async function delivrerOrdre() {
    setErreur("");
    setDelivrance(true);
    try {
      const reponse = await api.post(`/controles/missions/${mission.id}/delivrer-ordre/`);
      const numero: string | undefined = reponse.data?.ordre_mission?.numero;
      onNotifier("succes", `L'ordre de mission${numero ? ` ${numero}` : ""} a été délivré. Le contrôleur a été notifié.`);
      await onActualiser();
    } catch (e) {
      setErreur(messagesErreur(e, "L'ordre de mission n'a pas pu être délivré."));
    } finally {
      setConfirmerOrdre(false);
      setDelivrance(false);
    }
  }

  async function signalerArrivee() {
    setErreur("");
    setArrivee(true);
    try {
      const position = await obtenirPosition();
      await api.post(`/controles/missions/${mission.id}/arrivee/`, position);
      onNotifier("succes", "Votre arrivée sur le site est enregistrée.");
      await onActualiser();
    } catch (e) {
      setErreur(messagesErreur(e, "L'arrivée n'a pas pu être enregistrée."));
    } finally {
      setArrivee(false);
    }
  }

  async function ouvrirPdf() {
    setErreur("");
    setOuverturePdf(true);
    try {
      const reponse = await api.get(`/controles/missions/${mission.id}/ordre-mission/`, { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([reponse.data], { type: "application/pdf" }));
      window.open(url, "_blank");
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setErreur("Le document n'a pas pu être ouvert.");
    } finally {
      setOuverturePdf(false);
    }
  }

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
    <article className={`mis-detail${ech === "retard" ? " mis-detail-retard" : ""}`} onPointerMove={suivre}>
      <div className="mis-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`mis-goutte mis-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche : Identité, Stats, Horaires, Pièces */}
      <div className="mis-detail-infos">
        <div className="mis-profil">
          <span className="mpg-photo" aria-hidden="true">
            {initialesSite(mission.site_nom)}
          </span>
          <div>
            <h1>{mission.site_nom}</h1>
            <p>{mission.site_localisation}</p>
            <div className="mis-badges-detail">
              <span className={`mis-statut ${mission.statut}`}>{mission.statut_libelle}</span>
              {ech === "retard" && (
                <span className="mis-echeance retard">
                  En retard de {jours} jour{jours > 1 ? "s" : ""}
                </span>
              )}
              {ech === "aujourdhui" && <span className="mis-echeance aujourdhui">Aujourd'hui</span>}
            </div>
          </div>
        </div>

        {erreur && (
          <div className="ile-erreur" role="alert">
            {erreur}
          </div>
        )}

        <dl className="mis-stats">
          <div className="mis-stat">
            <dt>Contrôleur</dt>
            <dd>{mission.controleur_nom}</dd>
          </div>
          <div className="mis-stat">
            <dt>Grille</dt>
            <dd>{mission.modele_grille_nom}</dd>
          </div>
          {mission.date_debut_reelle && mission.date_fin_reelle && (
            <div className="mis-stat">
              <dt>Durée réelle</dt>
              <dd>{dureeTexte(mission.date_debut_reelle, mission.date_fin_reelle)}</dd>
            </div>
          )}
        </dl>

        <div className="mis-contacts">
          <div className="mis-contact">
            <span className="mis-contact-icone">
              <IconeHorloge />
            </span>
            <div className="mis-contact-corps">
              <small>Créneau prévu</small>
              <strong>
                {formaterDate(mission.date_prevue)}
                {mission.heure_prevue ? ` à ${formaterHeure(mission.heure_prevue)}` : ""}
                {mission.date_fin_prevue
                  ? ` → ${formaterDate(mission.date_fin_prevue)}${mission.heure_fin_prevue ? ` à ${formaterHeure(mission.heure_fin_prevue)}` : ""}`
                  : ""}
              </strong>
            </div>
          </div>

          {mission.date_debut_reelle && (
            <div className="mis-contact">
              <span className="mis-contact-icone">
                <IconePin />
              </span>
              <div className="mis-contact-corps">
                <small>Début réel</small>
                <strong>{formaterDateHeure(mission.date_debut_reelle)}</strong>
                {mission.latitude_debut && mission.longitude_debut && (
                  <a href={lienCarte(mission.latitude_debut, mission.longitude_debut)} target="_blank" rel="noopener noreferrer">
                    Voir l'arrivée sur la carte
                  </a>
                )}
              </div>
            </div>
          )}

          {mission.date_fin_reelle && (
            <div className="mis-contact">
              <span className="mis-contact-icone">
                <IconePin />
              </span>
              <div className="mis-contact-corps">
                <small>Fin réelle</small>
                <strong>{formaterDateHeure(mission.date_fin_reelle)}</strong>
                {mission.latitude_fin && mission.longitude_fin && (
                  <a href={lienCarte(mission.latitude_fin, mission.longitude_fin)} target="_blank" rel="noopener noreferrer">
                    Voir la clôture sur la carte
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        <section className="mis-pieces" aria-labelledby={`pieces-${mission.id}`}>
          <h3 id={`pieces-${mission.id}`}>Pièces officielles</h3>
          <ul className="mis-pieces-liste">
            <li className={`mis-piece ${carte === null ? "manquant" : carteValide ? "ok" : "manquant"}`}>
              <span className="mis-piece-label">Carte professionnelle</span>
              <span className="mis-piece-valeur">
                {carte === null ? (
                  <strong>✖ Non enregistrée</strong>
                ) : carteValide ? (
                  <>
                    <strong>✔ Valide</strong>
                    <small>N° {carte.numero}</small>
                  </>
                ) : (
                  <>
                    <strong>✖ Expirée ou non valable à cette date</strong>
                    <small>N° {carte.numero}</small>
                  </>
                )}
              </span>
            </li>

            <li className={`mis-piece ${ordre ? "ok" : dansTournee ? "attente" : "manquant"}`}>
              <span className="mis-piece-label">Ordre de mission</span>
              <span className="mis-piece-valeur">
                {ordre ? (
                  <>
                    <strong>✔ {ordre.numero}</strong>
                    <small>
                      Délivré le {formaterDate(ordre.date_emission)}
                      {ordrePropre ? " · propre à cette mission" : " · avec la tournée"}
                    </small>
                  </>
                ) : dansTournee ? (
                  <strong>En attente de la validation de la tournée</strong>
                ) : (
                  <strong>✖ Non délivré</strong>
                )}
              </span>
            </li>
          </ul>

          {ordre && !ordrePropre && (
            <p className="mis-pieces-note">
              Cet ordre est celui de la tournée : il se télécharge depuis la page <Link to="/tournees">Tournées</Link>.
            </p>
          )}
          {estDirecteur && ordrePropre && planifiee && (
            <p className="mis-pieces-note">
              L'ordre de mission est délivré : le contrôleur, le site et la date sont verrouillés.
            </p>
          )}
          {!estDirecteur && planifiee && !ordre && !dansTournee && (
            <p className="mis-pieces-note">
              Vous ne pourrez pas démarrer tant que le Directeur n'a pas délivré l'ordre de mission.
            </p>
          )}
          {estDirecteur && peutRecevoir && !carteValide && (
            <p className="mis-pieces-note">
              Ordre impossible à délivrer : carte professionnelle absente ou expirée.
            </p>
          )}

          {estDirecteur && peutRecevoir && !confirmerOrdre && (
            <div className="mis-pieces-actions">
              <button type="button" className="mis-btn-enregistrer" onClick={() => setConfirmerOrdre(true)} disabled={!carteValide}>
                Délivrer l'ordre de mission
              </button>
            </div>
          )}

          {estDirecteur && peutRecevoir && confirmerOrdre && (
            <div className="mis-confirmation-bloc" style={{ marginTop: 10 }}>
              <p>Délivrer l'ordre de mission ? Le contrôleur sera prévenu et la mission verrouillée.</p>
              <div className="mis-detail-actions">
                <button type="button" className="mis-btn-annuler" onClick={() => setConfirmerOrdre(false)} disabled={delivrance}>
                  Annuler
                </button>
                <button type="button" className="mis-btn-enregistrer" onClick={delivrerOrdre} disabled={delivrance}>
                  {delivrance ? "Délivrance…" : "Oui, délivrer"}
                </button>
              </div>
            </div>
          )}

          {ordrePropre && (
            <div className="mis-pieces-actions">
              <button type="button" className="mis-btn-annuler" onClick={ouvrirPdf} disabled={ouverturePdf}>
                {ouverturePdf ? "Ouverture…" : "Ordre de mission (PDF)"}
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Colonne droite : Carte 3D qui pivote pour Modifier + Actions */}
      <div className="mis-detail-carte">
        <div className={`mis-pivot${retournee ? " retournee" : ""}`}>
          <div className="mis-face mis-face-avant">
            <div className="mis-cv-scene" onPointerMove={bougerCv} onPointerLeave={quitterCv}>
              <div ref={cv} className={`mis-cv${ech === "retard" ? " mis-cv-retard" : ""}`}>
                <span className="mis-cv-reflet" aria-hidden="true" />

                <div className="mis-cv-haut">
                  <span className="mis-cv-titre">Mission de contrôle</span>
                  <span className={`mis-statut ${mission.statut}`}>{mission.statut_libelle}</span>
                </div>

                <div className="mis-cv-milieu">
                  <div className="mis-cv-champs">
                    <div>
                      <small>Site</small>
                      <strong>{mission.site_nom}</strong>
                    </div>
                    <div>
                      <small>Contrôleur</small>
                      <strong>{mission.controleur_nom}</strong>
                    </div>
                  </div>
                </div>

                <div className="mis-cv-bas">
                  <div>
                    <small>Date prévue</small>
                    <strong>{formaterDate(mission.date_prevue)}</strong>
                  </div>
                  <div>
                    <small>Ordre</small>
                    <strong>{ordre ? ordre.numero : "En attente"}</strong>
                  </div>
                </div>
              </div>
            </div>

            {confirmation ? (
              <div className="mis-confirmation-bloc">
                <p>Supprimer définitivement cette mission ? Le contrôleur sera prévenu.</p>
                <div className="mis-detail-actions">
                  <button type="button" className="mis-btn-annuler" onClick={() => setConfirmation(false)} disabled={suppression}>
                    Annuler
                  </button>
                  <button type="button" className="mis-btn-annuler mis-btn-danger" onClick={supprimer} disabled={suppression}>
                    {suppression ? "Suppression…" : "Oui, supprimer"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mis-detail-actions">
                {estDirecteur && planifiee && (
                  <>
                    {!ordrePropre && (
                      <button type="button" className="mis-btn-annuler mis-btn-danger" onClick={() => setConfirmation(true)}>
                        Supprimer
                      </button>
                    )}
                    <button type="button" className="mis-btn-enregistrer" onClick={() => setRetournee(true)}>
                      Modifier
                    </button>
                  </>
                )}

                {!estDirecteur && (planifiee || (enCours && !missionOuverte(mission))) && (
                  <span className="mis-ouverture">{libelleOuverture(mission)}</span>
                )}

                {!estDirecteur && enCours && !mission.latitude_debut && (
                  <button type="button" className="mis-btn-enregistrer" onClick={signalerArrivee} disabled={arrivee}>
                    {arrivee ? "Localisation…" : "Je suis arrivé"}
                  </button>
                )}

                {!estDirecteur && enCours && missionOuverte(mission) && (
                  <>
                    <button type="button" className="mis-btn-annuler" onClick={onCloturer}>
                      Clôturer
                    </button>
                    <button type="button" className="mis-btn-enregistrer" onClick={onRemplir}>
                      Remplir la grille
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="mis-face mis-face-arriere">
            <div className="mis-dos" onKeyDown={(e) => e.key === "Escape" && setRetournee(false)}>
              <h2>Modifier la mission</h2>
              <FormulaireMission
                mission={mission}
                sites={sites}
                modeles={modeles}
                controleurs={controleurs}
                aujourdhui={aujourdhui}
                onEnvoyer={async (donnees) => {
                  await onModifier(donnees);
                  setRetournee(false);
                }}
                onAnnuler={() => setRetournee(false)}
              />
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}