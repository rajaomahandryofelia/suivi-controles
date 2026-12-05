import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../../../api/client";
import { formaterDuree } from "../../Incidents/outils";
import { extraireListe, formaterDate } from "../../outilsListe";
import { URL_SITES } from "../../Sites/types";
import type { ElementInventaire, Site } from "../../Sites/types";
import Scene3D, { type ModeEtiquettes } from "./Scene3D";
import {
  EQUIPEMENTS,
  LIBELLE_ETAT,
  type EtatEquipement,
  type IdEquipement,
} from "./donnees";
import {
  etatsDepuis,
  incidentsParEquipement,
  inventairePourSite,
  type IncidentJumeau,
} from "./incidentsVersEtats";
import { IMPACT_ALERTE, calculerChaine, diagnostiquer } from "./chaineSignal";
import "./Jumeau.css";

// Le bouton d'étiquettes passe d'un mode au suivant : alertes → toutes → aucune
const LIBELLE_ETIQUETTES: Record<ModeEtiquettes, string> = {
  alertes: "Étiquettes : alertes",
  toutes: "Étiquettes : toutes",
  aucune: "Étiquettes : aucune",
};
const ETIQUETTES_SUIVANT: Record<ModeEtiquettes, ModeEtiquettes> = {
  alertes: "toutes",
  toutes: "aucune",
  aucune: "alertes",
};

// « 2 décembre, 08:30 »
function formaterDebut(valeur: string): string {
  const date = new Date(valeur);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("fr-FR", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Liste des éléments d'inventaire : type, description, date d'ajout
function ListeElements({ elements }: { elements: ElementInventaire[] }) {
  return (
    <ul className="jum-elements">
      {elements.map((element) => (
        <li key={element.id} className="jum-element">
          <span className="jum-element-type">{element.type}</span>
          <p className="jum-element-detail">{element.description}</p>
          <p className="jum-element-detail">
            Ajouté le {formaterDate(element.date_ajout)}
          </p>
        </li>
      ))}
    </ul>
  );
}

/* ───────── Schéma de la chaîne du signal ───────── */

interface NoeudProps {
  id: IdEquipement;
  libelle: string;
  etat: EtatEquipement;
  selectionne: boolean;
  onChoisir: (id: IdEquipement) => void;
}

function NoeudChaine({ id, libelle, etat, selectionne, onChoisir }: NoeudProps) {
  return (
    <button
      type="button"
      className={`jum-noeud jum-noeud--${etat}${selectionne ? " actif" : ""}`}
      aria-pressed={selectionne}
      onClick={() => onChoisir(id)}
    >
      <i className={`jum-point jum-point--${etat}`} aria-hidden="true" />
      {libelle}
      <span className="jum-sr"> : {LIBELLE_ETAT[etat]}</span>
    </button>
  );
}

function Lien({ passe }: { passe: boolean }) {
  return (
    <li
      className={`jum-lien jum-lien--${passe ? "circule" : "coupe"}`}
      aria-hidden="true"
    />
  );
}

export default function JumeauNumerique() {
  const [selection, setSelection] = useState<IdEquipement | null>(null);
  const [toitVisible, setToitVisible] = useState(true);
  const [etiquettes, setEtiquettes] = useState<ModeEtiquettes>("alertes");
  const [mouvementReduit] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  const [sites, setSites] = useState<Site[]>([]);
  const [incidents, setIncidents] = useState<IncidentJumeau[]>([]);
  const [siteChoisi, setSiteChoisi] = useState<number | null>(null);
  const [chargement, setChargement] = useState(true);
  const [donneesReelles, setDonneesReelles] = useState(false);
  // Heure du dernier chargement : sert à calculer la durée des incidents en cours
  const [maintenant, setMaintenant] = useState(() => Date.now());

  // Chargement au départ, puis une fois par minute
  const charger = useCallback(async () => {
    try {
      const [reponseSites, reponseIncidents] = await Promise.all([
        api.get(URL_SITES),
        api.get("/incidents/", { params: { statut: "EN_COURS" } }),
      ]);
      const actifs = extraireListe<Site>(reponseSites.data).filter(
        (s) => s.est_actif
      );
      const enCours = extraireListe<IncidentJumeau>(reponseIncidents.data);

      setSites(actifs);
      setIncidents(enCours);
      setMaintenant(Date.now());
      setDonneesReelles(true);

      // Au premier chargement : le premier site qui a un incident, sinon le premier
      const parDefaut =
        actifs.find((s) => enCours.some((i) => i.site === s.id)) ?? actifs[0];
      setSiteChoisi((precedent) => precedent ?? parDefaut?.id ?? null);
    } catch {
      // Silencieux : on garde les dernières données reçues
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
    const minuteur = window.setInterval(charger, 60000);
    return () => window.clearInterval(minuteur);
  }, [charger]);

  const siteActuel = sites.find((s) => s.id === siteChoisi) ?? null;

  const incidentsDuSite = useMemo(
    () => incidents.filter((i) => i.site === siteChoisi),
    [incidents, siteChoisi]
  );

  const parEquipement = useMemo(
    () => incidentsParEquipement(incidentsDuSite),
    [incidentsDuSite]
  );

  // Inventaire enregistré pour le site, rangé sur les objets 3D
  const elementsDuSite = useMemo(
    () => siteActuel?.elements ?? [],
    [siteActuel]
  );
  const inventaire = useMemo(
    () => inventairePourSite(elementsDuSite),
    [elementsDuSite]
  );

  // Données réelles si elles sont chargées, sinon états de démonstration
  const etatsActuels = useMemo(() => {
    if (donneesReelles) return etatsDepuis(parEquipement);
    const demo = {} as Record<IdEquipement, EtatEquipement>;
    for (const equipement of EQUIPEMENTS) demo[equipement.id] = equipement.etat;
    return demo;
  }, [donneesReelles, parEquipement]);

  // Un équipement du bâtiment passe en alerte : on retire le toit pour le montrer
  const interieurEnAlerte =
    etatsActuels.onduleur === "alerte" || etatsActuels.emetteur === "alerte";
  useEffect(() => {
    if (interieurEnAlerte) setToitVisible(false);
  }, [interieurEnAlerte]);

  // Chaîne du signal et diagnostic, calculés une seule fois pour la 3D et pour le schéma
  const statuts = useMemo(() => calculerChaine(etatsActuels), [etatsActuels]);
  const diagnostic = useMemo(() => diagnostiquer(etatsActuels), [etatsActuels]);

  // Phrase courte pour la bulle d'alerte de chaque équipement
  const messages = useMemo(() => {
    const resultat: Partial<Record<IdEquipement, string>> = {};
    for (const equipement of EQUIPEMENTS) {
      const liste = parEquipement[equipement.id];
      if (liste.length === 0) continue;
      resultat[equipement.id] =
        liste[0].type_libelle +
        (liste.length > 1 ? ` (+${liste.length - 1})` : "");
    }
    return resultat;
  }, [parEquipement]);

  // Choisir un équipement ; ceux du bâtiment s'ouvrent en retirant le toit
  const choisir = useCallback((id: IdEquipement | null) => {
    setSelection(id);
    if (id === "emetteur" || id === "onduleur") setToitVisible(false);
  }, []);

  const choisi = EQUIPEMENTS.find((e) => e.id === selection) ?? null;
  const incidentsChoisi = choisi ? parEquipement[choisi.id] : [];
  const elementsChoisi = choisi ? inventaire.parEquipement[choisi.id] : [];

  let sousTitre = "Site de démonstration · touchez un équipement";
  if (chargement) sousTitre = "Chargement des sites…";
  else if (donneesReelles) sousTitre = "Touchez un équipement";

  const nbOuvertes = siteActuel?.non_conformites_ouvertes ?? 0;
  const nbElements = elementsDuSite.length;

  return (
    <section className="jum-page" aria-label="Jumeau numérique du site de diffusion">
      <div className="jum-scene">
        <Scene3D
          etats={etatsActuels}
          selection={selection}
          onSelection={choisir}
          toitVisible={toitVisible}
          rotationAuto={!mouvementReduit}
          signalAnime={!mouvementReduit}
          messages={messages}
          etiquettes={etiquettes}
        />
      </div>

      <div className="jum-haut">
        <div className="jum-verre jum-entete">
          <p className="jum-titre">Jumeau numérique</p>
          <p className="jum-sous-titre">{sousTitre}</p>

          {sites.length > 0 && (
            <select
              className="jum-verre jum-select"
              value={siteChoisi ?? ""}
              onChange={(e) => {
                setSiteChoisi(Number(e.target.value));
                setSelection(null);
              }}
              aria-label="Choisir le site affiché"
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nom}
                </option>
              ))}
            </select>
          )}

          <div className={`jum-diag jum-diag--${diagnostic.niveau}`} role="status">
            <span className="jum-diag-icone" aria-hidden="true">
              {diagnostic.niveau === "ok" ? "✓" : "!"}
            </span>
            <div>
              <p className="jum-diag-titre">{diagnostic.titre}</p>
              <p className="jum-diag-detail">{diagnostic.detail}</p>
            </div>
          </div>

          {donneesReelles && siteActuel && (
            <ul className="jum-infos">
              <li>{siteActuel.service_libelle}</li>
              <li>
                {siteActuel.dernier_controle
                  ? `Contrôlé le ${formaterDate(siteActuel.dernier_controle)}`
                  : "Jamais contrôlé"}
              </li>
              <li>
                {nbOuvertes} non-conformité{nbOuvertes > 1 ? "s" : ""} ouverte
                {nbOuvertes > 1 ? "s" : ""}
              </li>
              <li>
                {nbElements} élément{nbElements > 1 ? "s" : ""} enregistré
                {nbElements > 1 ? "s" : ""}
              </li>
            </ul>
          )}

          <div className="jum-legende">
            <span>
              <i className="jum-point jum-point--conforme" aria-hidden="true" />
              Conforme
            </span>
            <span>
              <i className="jum-point jum-point--alerte" aria-hidden="true" />
              Alerte
            </span>
          </div>
        </div>

        <div className="jum-outils">
          <div className="jum-verre jum-chaine-carte">
            <p className="jum-chaine-titre">Chaîne du signal</p>
            <ol
              className="jum-chaine"
              aria-label="Chaîne du signal, de l'énergie jusqu'à l'antenne"
            >
              <li className="jum-chaine-lot">
                <NoeudChaine
                  id="groupe"
                  libelle="Groupe"
                  etat={etatsActuels.groupe}
                  selectionne={selection === "groupe"}
                  onChoisir={choisir}
                />
                <NoeudChaine
                  id="batteries"
                  libelle="Batteries"
                  etat={etatsActuels.batteries}
                  selectionne={selection === "batteries"}
                  onChoisir={choisir}
                />
              </li>
              <Lien passe={statuts.alimentation} />
              <li>
                <NoeudChaine
                  id="onduleur"
                  libelle="Onduleur"
                  etat={etatsActuels.onduleur}
                  selectionne={selection === "onduleur"}
                  onChoisir={choisir}
                />
              </li>
              <Lien passe={statuts.onduleur === "circule"} />
              <li>
                <NoeudChaine
                  id="emetteur"
                  libelle="Émetteur"
                  etat={etatsActuels.emetteur}
                  selectionne={selection === "emetteur"}
                  onChoisir={choisir}
                />
              </li>
              <Lien passe={statuts.antenne === "circule"} />
              <li>
                <NoeudChaine
                  id="antenne"
                  libelle="Antenne"
                  etat={etatsActuels.antenne}
                  selectionne={selection === "antenne"}
                  onChoisir={choisir}
                />
              </li>
            </ol>
          </div>

          <div className="jum-boutons">
            <button
              type="button"
              className="jum-verre jum-bouton"
              aria-pressed={!toitVisible}
              onClick={() => setToitVisible((v) => !v)}
            >
              {toitVisible ? "Voir l'intérieur" : "Remettre le toit"}
            </button>
            <button
              type="button"
              className="jum-verre jum-bouton"
              aria-label="Changer les étiquettes affichées dans la scène"
              onClick={() => setEtiquettes((m) => ETIQUETTES_SUIVANT[m])}
            >
              {LIBELLE_ETIQUETTES[etiquettes]}
            </button>
          </div>
        </div>
      </div>

      <div className="jum-bas">
        {choisi && (
          <aside className="jum-verre jum-fiche" aria-live="polite">
            <button
              type="button"
              className="jum-fermer"
              aria-label="Fermer la fiche"
              onClick={() => choisir(null)}
            >
              ×
            </button>
            <h3 className="jum-fiche-titre">{choisi.nom}</h3>
            <p className="jum-fiche-categorie">{choisi.categorie}</p>
            <span className={`jum-badge jum-badge--${etatsActuels[choisi.id]}`}>
              <i
                className={`jum-point jum-point--${etatsActuels[choisi.id]}`}
                aria-hidden="true"
              />
              {LIBELLE_ETAT[etatsActuels[choisi.id]]}
            </span>
            <p className="jum-fiche-texte">{choisi.description}</p>

            {etatsActuels[choisi.id] === "alerte" && (
              <p className="jum-impact">
                <strong>Conséquence</strong>
                {IMPACT_ALERTE[choisi.id]}
              </p>
            )}

            {incidentsChoisi.length > 0 && (
              <div className="jum-section">
                <p className="jum-section-titre">
                  Incident{incidentsChoisi.length > 1 ? "s" : ""} en cours
                </p>
                <ul className="jum-incidents-liste">
                  {incidentsChoisi.map((incident) => {
                    const minutes = Math.max(
                      0,
                      Math.round(
                        (maintenant - new Date(incident.date_debut).getTime()) / 60000
                      )
                    );
                    return (
                      <li key={incident.id} className="jum-incident">
                        <div className="jum-incident-tete">
                          <span>
                            {incident.type_libelle} · {incident.gravite_libelle}
                          </span>
                          {incident.est_recurrent && (
                            <span className="jum-recurrent">Récurrent</span>
                          )}
                        </div>
                        <p className="jum-incident-detail">
                          Depuis le {formaterDebut(incident.date_debut)} ·{" "}
                          {formaterDuree(minutes)}
                        </p>
                        {incident.cause_supposee && (
                          <p className="jum-incident-detail">
                            Cause supposée : {incident.cause_supposee}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {donneesReelles && siteActuel && (
              <div className="jum-section">
                <p className="jum-section-titre">Inventaire</p>
                {elementsChoisi.length === 0 ? (
                  <p className="jum-vide">
                    Aucun élément enregistré pour cet équipement.
                  </p>
                ) : (
                  <ListeElements elements={elementsChoisi} />
                )}
              </div>
            )}

            {donneesReelles &&
              siteActuel &&
              choisi.id === "batiment" &&
              inventaire.autres.length > 0 && (
                <div className="jum-section">
                  <p className="jum-section-titre">Autres éléments du site</p>
                  <ListeElements elements={inventaire.autres} />
                </div>
              )}
          </aside>
        )}

        <ul className="jum-liste">
          {EQUIPEMENTS.map((equipement) => {
            const actif = selection === equipement.id;
            const etat = etatsActuels[equipement.id];
            return (
              <li key={equipement.id}>
                <button
                  type="button"
                  className={`jum-verre jum-puce${actif ? " actif" : ""}${
                    etat === "alerte" ? " jum-puce--alerte" : ""
                  }`}
                  aria-pressed={actif}
                  onClick={() => choisir(actif ? null : equipement.id)}
                >
                  <i className={`jum-point jum-point--${etat}`} aria-hidden="true" />
                  {equipement.nom}
                  {etat === "alerte" && (
                    <span className="jum-puce-alerte">Alerte</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}