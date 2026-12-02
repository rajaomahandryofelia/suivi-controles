
import { useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { messagesErreur } from "../Missions/outils";
import CarteSite from "./CarteSite";
import { BarreProgression } from "../../components/joge/Progression";
import type { DonneesSite, Option, Site } from "./types";

interface Props {
  site?: Site;
  types: Option[];
  partenaires: Option[];
  onEnvoyer: (donnees: DonneesSite) => Promise<void>;
  onAnnuler: () => void;
}

// Animation progressive des champs
const champAnim = (i: number) =>
  ({ "--f-i": i }) as CSSProperties;

// Les services qu'un site peut diffuser
const SERVICES = [
  { valeur: "RADIO", libelle: "Radio" },
  { valeur: "TELEVISION", libelle: "Télévision" },
  { valeur: "RADIO_TELEVISION", libelle: "Radio et télévision" },
];

// Les 22 régions de Madagascar
const REGIONS = [
  { valeur: "ALAOTRA_MANGORO", libelle: "Alaotra-Mangoro" },
  { valeur: "AMORON_I_MANIA", libelle: "Amoron'i Mania" },
  { valeur: "ANALAMANGA", libelle: "Analamanga" },
  { valeur: "ANALANJIROFO", libelle: "Analanjirofo" },
  { valeur: "ANDROY", libelle: "Androy" },
  { valeur: "ANOSY", libelle: "Anosy" },
  { valeur: "ATSIMO_ANDREFANA", libelle: "Atsimo-Andrefana" },
  { valeur: "ATSIMO_ATSINANANA", libelle: "Atsimo-Atsinanana" },
  { valeur: "ATSINANANA", libelle: "Atsinanana" },
  { valeur: "BETSIBOKA", libelle: "Betsiboka" },
  { valeur: "BOENY", libelle: "Boeny" },
  { valeur: "BONGOLAVA", libelle: "Bongolava" },
  { valeur: "DIANA", libelle: "Diana" },
  { valeur: "HAUTE_MATSIATRA", libelle: "Haute Matsiatra" },
  { valeur: "IHOROMBE", libelle: "Ihorombe" },
  { valeur: "ITASY", libelle: "Itasy" },
  { valeur: "MELAKY", libelle: "Melaky" },
  { valeur: "MENABE", libelle: "Menabe" },
  { valeur: "SAVA", libelle: "Sava" },
  { valeur: "SOFIA", libelle: "Sofia" },
  { valeur: "VAKINANKARATRA", libelle: "Vakinankaratra" },
  { valeur: "VATOVAVY_FITOVINANY", libelle: "Vatovavy-Fitovinany" },
];

export default function FormulaireSite({
  site,
  types,
  partenaires,
  onEnvoyer,
  onAnnuler,
}: Props) {
  const [nom, setNom] = useState(site?.nom ?? "");
  const [typeId, setTypeId] = useState(
    site ? String(site.type_site) : ""
  );
  const [partenaireId, setPartenaireId] = useState(
    site?.partenaire ? String(site.partenaire) : ""
  );

  const [service, setService] = useState(site?.service ?? "");
  const [localisation, setLocalisation] = useState(
    site?.localisation ?? ""
  );
  const [region, setRegion] = useState(site?.region ?? "");
  const [latitude, setLatitude] = useState(site?.latitude ?? "");
  const [longitude, setLongitude] = useState(site?.longitude ?? "");
  const [estActif, setEstActif] = useState(
    site?.est_actif ?? true
  );

  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [localisationEnCours, setLocalisationEnCours] =
    useState(false);

  const [infoPosition, setInfoPosition] = useState<{
    texte: string;
    erreur: boolean;
  } | null>(null);

  // Vérifie si les données ont été modifiées
  const modifie =
    !site ||
    nom.trim() !== site.nom ||
    typeId !== String(site.type_site) ||
    partenaireId !== (site.partenaire ? String(site.partenaire) : "") ||
    service !== site.service ||
    localisation.trim() !== site.localisation ||
    region !== (site.region ?? "") ||
    Number(latitude) !== Number(site.latitude) ||
    Number(longitude) !== Number(site.longitude) ||
    estActif !== site.est_actif;

  // Récupération de la position GPS
  function utiliserMaPosition() {
    setInfoPosition(null);

    if (!window.isSecureContext || !navigator.geolocation) {
      setInfoPosition({
        texte:
          "La localisation n'est disponible qu'en HTTPS ou sur localhost, avec un navigateur compatible.",
        erreur: true,
      });
      return;
    }

    setLocalisationEnCours(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(6));
        setLongitude(position.coords.longitude.toFixed(6));

        setInfoPosition({
          texte: `Position récupérée (précision d'environ ${Math.round(
            position.coords.accuracy
          )} m).`,
          erreur: false,
        });

        setLocalisationEnCours(false);
      },
      (e) => {
        const messages: Record<number, string> = {
          1: "Localisation refusée. Autorisez-la pour ce site dans les paramètres du navigateur.",
          2: "Position indisponible. Vérifiez le GPS ou la connexion.",
          3: "Délai dépassé. Réessayez.",
        };

        setInfoPosition({
          texte:
            messages[e.code] ??
            "La position n'a pas pu être obtenue.",
          erreur: true,
        });

        setLocalisationEnCours(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  }

  // Vérification des coordonnées
  const latNombre = Number(latitude);
  const lonNombre = Number(longitude);

  const positionValide =
    latitude.trim() !== "" &&
    longitude.trim() !== "" &&
    Number.isFinite(latNombre) &&
    Number.isFinite(lonNombre) &&
    Math.abs(latNombre) <= 90 &&
    Math.abs(lonNombre) <= 180;

  // Soumission du formulaire
  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    setErreur("");

    const lat = Number(latitude);
    const lon = Number(longitude);

    if (
      latitude.trim() === "" ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90
    ) {
      setErreur("La latitude doit être comprise entre -90 et 90.");
      return;
    }

    if (
      longitude.trim() === "" ||
      !Number.isFinite(lon) ||
      lon < -180 ||
      lon > 180
    ) {
      setErreur("La longitude doit être comprise entre -180 et 180.");
      return;
    }

    if (!service) {
      setErreur(
        "Indiquez si le site diffuse de la radio, de la télévision ou les deux."
      );
      return;
    }

    if (!region) {
      setErreur("Choisissez la région du site.");
      return;
    }

    setEnvoi(true);

    try {
      await onEnvoyer({
        nom: nom.trim(),
        localisation: localisation.trim(),
        region,
        type_site: Number(typeId),
        partenaire: partenaireId
          ? Number(partenaireId)
          : null,
        service,
        latitude: lat.toFixed(6),
        longitude: lon.toFixed(6),
        est_actif: estActif,
      });
    } catch (e) {
      setErreur(
        messagesErreur(
          e,
          site
            ? "Le site n'a pas pu être modifié."
            : "Le site n'a pas pu être créé."
        )
      );
      setEnvoi(false);
    }
  }

  return (
    <form
      onSubmit={soumettre}
      className={`sit-modale-in${envoi ? " sit-occupe" : ""}`}
    >
      <div className="sit-contenu">
        {erreur && (
          <div className="ile-erreur" role="alert">
            {erreur}
          </div>
        )}

        <div className="sit-form">
          {/* Colonne de gauche : informations */}
          <div className="sit-form-col">
            <div className="champ sit-champ-anim" style={champAnim(0)}>
              <label htmlFor="sit-nom">Nom du site</label>
              <input
                id="sit-nom"
                type="text"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                maxLength={100}
                placeholder="Ex. Station Nord, Antenne Centre…"
                required
              />
            </div>

            <div className="sit-duo sit-champ-anim" style={champAnim(1)}>
              <div className="champ">
                <label htmlFor="sit-type">Type de site</label>
                <select
                  id="sit-type"
                  value={typeId}
                  onChange={(e) => setTypeId(e.target.value)}
                  required
                >
                  <option value="">— Choisir un type —</option>
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.libelle}
                    </option>
                  ))}
                </select>
              </div>

              <div className="champ">
                <label htmlFor="sit-partenaire">
                  Partenaire (facultatif)
                </label>
                <select
                  id="sit-partenaire"
                  value={partenaireId}
                  onChange={(e) =>
                    setPartenaireId(e.target.value)
                  }
                >
                  <option value="">— Aucun partenaire —</option>
                  {partenaires.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.libelle}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {types.length === 0 && (
              <p className="sit-aide alerte">
                Aucun type de site. Créez-en un d'abord dans
                l'administration.
              </p>
            )}

            <div className="champ sit-champ-anim" style={champAnim(2)}>
              <label htmlFor="sit-service">Service diffusé</label>
              <select
                id="sit-service"
                value={service}
                onChange={(e) => setService(e.target.value)}
                required
              >
                <option value="">— Choisir un service —</option>
                {SERVICES.map((s) => (
                  <option key={s.valeur} value={s.valeur}>
                    {s.libelle}
                  </option>
                ))}
              </select>
            </div>

            <div className="champ sit-champ-anim" style={champAnim(3)}>
              <label htmlFor="sit-region">Région</label>
              <select
                id="sit-region"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                required
              >
                <option value="">— Choisir une région —</option>
                {REGIONS.map((r) => (
                  <option key={r.valeur} value={r.valeur}>
                    {r.libelle}
                  </option>
                ))}
              </select>
            </div>

            <div className="champ sit-champ-anim" style={champAnim(4)}>
              <label htmlFor="sit-localisation">Localisation</label>
              <input
                id="sit-localisation"
                type="text"
                value={localisation}
                onChange={(e) => setLocalisation(e.target.value)}
                maxLength={255}
                placeholder="Commune, lieu-dit ou adresse"
                required
              />
            </div>

            <div className="sit-duo sit-champ-anim" style={champAnim(5)}>
              <div className="champ">
                <label htmlFor="sit-latitude">Latitude</label>
                <input
                  id="sit-latitude"
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="-18.879190"
                  required
                />
              </div>

              <div className="champ">
                <label htmlFor="sit-longitude">Longitude</label>
                <input
                  id="sit-longitude"
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="47.507905"
                  required
                />
              </div>
            </div>
          </div>

          {/* Colonne de droite : GPS, carte et statut */}
          <div className="sit-form-col">
            <div
              className="sit-gps-entete sit-champ-anim"
              style={champAnim(1)}
            >
              <p className="sit-groupe">Position GPS</p>

              <button
                type="button"
                className="bouton secondaire sit-gps-bouton"
                onClick={utiliserMaPosition}
                disabled={localisationEnCours || envoi}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="3" />
                  <circle cx="12" cy="12" r="8" />
                  <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                </svg>

                {localisationEnCours
                  ? "Localisation…"
                  : "Utiliser ma position"}
              </button>
            </div>

            {localisationEnCours && (
              <BarreProgression
                actif={localisationEnCours}
                libelle="Recherche du signal GPS…"
                className="prg-bloc"
              />
            )}

            {infoPosition && (
              <p
                className={`sit-info-position${
                  infoPosition.erreur ? " erreur" : ""
                }`}
                role={infoPosition.erreur ? "alert" : "status"}
              >
                {infoPosition.texte}
              </p>
            )}

            <div
              className="sit-champ-anim"
              style={champAnim(2)}
            >
              {positionValide ? (
                <CarteSite
                  latitude={latNombre}
                  longitude={lonNombre}
                />
              ) : (
                <div className="sit-carte-vide">
                  <svg
                    width="26"
                    height="26"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
                    <circle cx="12" cy="10" r="2.5" />
                  </svg>

                  La carte apparaît dès que la position est valide.
                </div>
              )}
            </div>

            <label
              className="sit-case sit-champ-anim"
              style={champAnim(3)}
            >
              <input
                type="checkbox"
                checked={estActif}
                onChange={(e) => setEstActif(e.target.checked)}
              />

              <span>
                Site suivi
                <small>
                  Un site suivi peut recevoir de nouvelles missions.
                </small>
              </span>
            </label>
          </div>
        </div>
      </div>

      <div className="sit-pied">
        <div className="sit-pied-boutons">
          <button
            type="button"
            className="bouton secondaire"
            onClick={onAnnuler}
            disabled={envoi}
          >
            Annuler
          </button>

          <button
            type="submit"
            className="bouton"
            disabled={envoi || !modifie}
          >
            {envoi
              ? "Enregistrement…"
              : site
                ? "Enregistrer"
                : "Créer le site"}
          </button>
        </div>
      </div>
    </form>
  );
}
