import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../../api/client";
import { IconeRefuser, IconeValider } from "../icones/Icones";
import { useFenetreModale } from "../hooks/useFenetreModale";
import type {
  ControleurLibre,
  DonneesAttribution,
  ReponseControleursLibres,
  ReponseSitesAControler,
  SiteAControler,
} from "./typesAControler";
import "./FicheAttribution.css";

// « 2026-12-06 », en heure locale
function jourLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function demain(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return jourLocal(d);
}

// « Jean Rakoto » → « JR »
function initialesDe(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2);
  return mots[0][0] + mots[mots.length - 1][0];
}

// Récupère tous les textes d'une réponse d'erreur de l'API (objets, listes, chaînes)
function messagesDe(donnees: unknown): string[] {
  if (typeof donnees === "string") return donnees.length <= 300 ? [donnees] : [];
  if (Array.isArray(donnees)) return donnees.flatMap(messagesDe);
  if (donnees && typeof donnees === "object") {
    return Object.values(donnees).flatMap(messagesDe);
  }
  return [];
}

function messagesErreur(err: unknown, parDefaut: string): string[] {
  const donnees = (err as { response?: { data?: unknown } } | null)?.response?.data;
  const messages = messagesDe(donnees);
  return messages.length > 0 ? messages : [parDefaut];
}

function detailSite(site: SiteAControler): string {
  return [site.region_libelle || site.localisation, site.service_libelle]
    .filter(Boolean)
    .join(" · ");
}

// Fiche d'attribution : le Directeur choisit un contrôleur libre pour un site jamais contrôlé.
// L'enveloppe (fond, fenêtre, en-tête, pied) vient de FicheDemande.css (« tdb- »).
export default function FicheAttribution({
  site,
  onFermer,
  onAttribuee,
}: {
  site: SiteAControler;
  onFermer: () => void;
  onAttribuee: (nomControleur: string) => void;
}) {
  const [date, setDate] = useState(demain);
  const [heureDebut, setHeureDebut] = useState("08:00");
  const [heureFin, setHeureFin] = useState("16:00");

  const [controleurs, setControleurs] = useState<ControleurLibre[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreurListe, setErreurListe] = useState<string[]>([]);
  const [choisi, setChoisi] = useState<number | null>(null);

  const [depart, setDepart] = useState("");
  const [transport, setTransport] = useState("");

  const [derogationNecessaire, setDerogationNecessaire] = useState(site.derogation_necessaire);
  const [derogation, setDerogation] = useState(false);
  const [motif, setMotif] = useState("");

  const [envoi, setEnvoi] = useState(false);
  const [erreurs, setErreurs] = useState<string[]>([]);

  // Pendant l'envoi, la fiche ne se ferme pas (la fonction reste la même d'un rendu à l'autre)
  const envoiRef = useRef(false);
  const fermer = useCallback(() => {
    if (!envoiRef.current) onFermer();
  }, [onFermer]);

  const { boite, pieger } = useFenetreModale(fermer);
  const titreId = `fiche-attribution-${site.id}`;

  // À chaque changement de date : contrôleurs libres ce jour-là, et besoin d'une dérogation
  useEffect(() => {
    if (!date) {
      setControleurs([]);
      setChoisi(null);
      setErreurListe(["Indiquez la date de la mission."]);
      setChargement(false);
      return;
    }

    let actif = true;
    setChargement(true);
    setErreurListe([]);

    const charger = async () => {
      try {
        const [libres, sites] = await Promise.all([
          api.get<ReponseControleursLibres>("/controles/a-controler/controleurs/", {
            params: { date },
          }),
          api.get<ReponseSitesAControler>("/controles/a-controler/sites/", {
            params: { date },
          }),
        ]);
        if (!actif) return;

        setControleurs(libres.data.controleurs);
        // Le contrôleur choisi n'est gardé que s'il est encore libre à cette date
        setChoisi((actuel) =>
          libres.data.controleurs.some((c) => c.id === actuel) ? actuel : null
        );

        const aJour = sites.data.sites.find((s) => s.id === site.id);
        if (aJour) setDerogationNecessaire(aJour.derogation_necessaire);
      } catch (err) {
        if (!actif) return;
        setControleurs([]);
        setChoisi(null);
        setErreurListe(messagesErreur(err, "Impossible de charger les contrôleurs libres."));
      } finally {
        if (actif) setChargement(false);
      }
    };

    charger();
    return () => {
      actif = false;
    };
  }, [date, site.id]);

  const controleurChoisi = controleurs.find((c) => c.id === choisi) ?? null;
  const finApresDebut = heureFin > heureDebut;
  const derogationOk = !derogationNecessaire || (derogation && motif.trim() !== "");
  const pret =
    date !== "" &&
    finApresDebut &&
    controleurChoisi !== null &&
    depart.trim() !== "" &&
    transport.trim() !== "" &&
    derogationOk &&
    !envoi;

  const attribuer = async () => {
    if (!pret || !controleurChoisi) return;

    envoiRef.current = true;
    setEnvoi(true);
    setErreurs([]);

    const donnees: DonneesAttribution = {
      controleur: controleurChoisi.id,
      date_prevue: date,
      heure_prevue: heureDebut,
      date_fin_prevue: date,
      heure_fin_prevue: heureFin,
      etapes: [{ site: site.id }],
      derogation_convention: derogationNecessaire && derogation,
      motif_derogation: derogationNecessaire && derogation ? motif.trim() : "",
      depart: depart.trim(),
      transport: transport.trim(),
    };

    try {
      await api.post("/controles/missions/attribuer/", donnees);
      onAttribuee(controleurChoisi.nom);
    } catch (err) {
      setErreurs(messagesErreur(err, "L'attribution a échoué. Réessayez."));
      envoiRef.current = false;
      setEnvoi(false);
    }
  };

  return (
    <div
      className="tdb-fond"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) fermer();
      }}
    >
      <div
        className="tdb-fiche"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titreId}
        tabIndex={-1}
        ref={boite}
        onKeyDown={pieger}
      >
        <div className="tdb-fiche-tete">
          <div className="tdb-fiche-titres">
            <h2 id={titreId}>Choisir un contrôleur</h2>
            <span className="fat-site">
              {site.nom}
              {detailSite(site) && ` · ${detailSite(site)}`}
            </span>
          </div>
          <button
            type="button"
            className="tdb-fiche-fermer"
            aria-label="Fermer la fiche"
            onClick={fermer}
          >
            <IconeRefuser />
          </button>
        </div>

        <form
          className="fat-formulaire"
          onSubmit={(e) => {
            e.preventDefault();
            attribuer();
          }}
        >
          <div className="fat-corps">
            {/* ---- Quand ---- */}
            <section className="fat-section">
              <h3 className="fat-titre">Quand</h3>
              <div className="fat-grille">
                <label className="fat-champ fat-champ--large">
                  <span className="fat-etiquette">Date de la mission</span>
                  <input
                    type="date"
                    className="fat-entree"
                    value={date}
                    min={jourLocal(new Date())}
                    onChange={(e) => setDate(e.target.value)}
                    required
                  />
                </label>
                <label className="fat-champ">
                  <span className="fat-etiquette">Début</span>
                  <input
                    type="time"
                    className="fat-entree"
                    value={heureDebut}
                    onChange={(e) => setHeureDebut(e.target.value)}
                    required
                  />
                </label>
                <label className="fat-champ">
                  <span className="fat-etiquette">Fin</span>
                  <input
                    type="time"
                    className="fat-entree"
                    value={heureFin}
                    onChange={(e) => setHeureFin(e.target.value)}
                    required
                  />
                </label>
              </div>
              {heureDebut && heureFin && !finApresDebut && (
                <p className="fat-erreur-champ">L'heure de fin doit être après l'heure de début.</p>
              )}
            </section>

            {/* ---- Contrôleurs libres ---- */}
            <section className="fat-section">
              <h3 className="fat-titre">
                <span>Contrôleur libre ce jour-là</span>
                {!chargement && erreurListe.length === 0 && (
                  <span className="fat-compte">
                    {controleurs.length} libre{controleurs.length > 1 ? "s" : ""}
                  </span>
                )}
              </h3>

              {chargement && (
                <div className="fat-info">
                  <span className="tdb-spinner" aria-hidden="true" />
                  Recherche des contrôleurs libres…
                </div>
              )}

              {!chargement && erreurListe.length > 0 && (
                <div className="fat-alerte" role="alert">
                  {erreurListe.join(" ")}
                </div>
              )}

              {!chargement && erreurListe.length === 0 && controleurs.length === 0 && (
                <p className="fat-vide fat-vide--alerte">
                  Aucun contrôleur n'est libre à cette date. Choisissez une autre date.
                </p>
              )}

              {!chargement && controleurs.length > 0 && (
                <ul className="fat-liste" aria-label="Contrôleurs libres">
                  {controleurs.map((c) => {
                    const selectionne = c.id === choisi;
                    const details = [
                      c.matricule ? `Matricule ${c.matricule}` : null,
                      `${c.nombre_missions} contrôle${c.nombre_missions > 1 ? "s" : ""}`,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          className={`fat-controleur${selectionne ? " fat-controleur--choisi" : ""}`}
                          aria-pressed={selectionne}
                          onClick={() => setChoisi(c.id)}
                        >
                          <span className="fat-avatar" aria-hidden="true">
                            {c.photo ? <img src={c.photo} alt="" /> : initialesDe(c.nom)}
                          </span>
                          <span className="fat-controleur-texte">
                            <strong>{c.nom}</strong>
                            <small>{details}</small>
                          </span>
                          <span className="fat-coche" aria-hidden="true">
                            {selectionne && <IconeValider />}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* ---- Déplacement ---- */}
            <section className="fat-section">
              <h3 className="fat-titre">Déplacement</h3>
              <div className="fat-grille">
                <label className="fat-champ">
                  <span className="fat-etiquette">Point de départ</span>
                  <input
                    type="text"
                    className="fat-entree"
                    value={depart}
                    maxLength={255}
                    placeholder="Ex. : Antananarivo"
                    onChange={(e) => setDepart(e.target.value)}
                    required
                  />
                </label>
                <label className="fat-champ">
                  <span className="fat-etiquette">Moyen de transport</span>
                  <input
                    type="text"
                    className="fat-entree"
                    value={transport}
                    maxLength={100}
                    placeholder="Ex. : Véhicule de service"
                    onChange={(e) => setTransport(e.target.value)}
                    required
                  />
                </label>
              </div>
            </section>

            {/* ---- Dérogation : seulement si le partenaire n'a pas de convention active ---- */}
            {derogationNecessaire && (
              <section className="fat-derogation">
                <p>
                  <strong>Convention absente.</strong> Le partenaire
                  {site.partenaire_nom ? ` (${site.partenaire_nom})` : ""} n'a pas de convention
                  active à cette date. Une dérogation motivée est nécessaire.
                </p>
                <label className="fat-case">
                  <input
                    type="checkbox"
                    checked={derogation}
                    onChange={(e) => setDerogation(e.target.checked)}
                  />
                  <span>Accorder une dérogation</span>
                </label>
                {derogation && (
                  <input
                    type="text"
                    className="fat-entree"
                    value={motif}
                    maxLength={500}
                    placeholder="Motif de la dérogation"
                    aria-label="Motif de la dérogation"
                    onChange={(e) => setMotif(e.target.value)}
                    required
                  />
                )}
              </section>
            )}
          </div>

          {erreurs.length > 0 && (
            <div className="fat-alerte fat-alerte--pied" role="alert">
              <ul>
                {erreurs.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="tdb-fiche-pied">
            <button
              type="button"
              className="tdb-fiche-bouton fat-annuler"
              disabled={envoi}
              onClick={fermer}
            >
              Annuler
            </button>
            <button type="submit" className="tdb-fiche-bouton accepter" disabled={!pret}>
              <IconeValider />
              {envoi ? "Attribution…" : "Attribuer la mission"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}