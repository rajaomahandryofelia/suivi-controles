import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  formaterDateHeure,
  formaterDuree,
  localVersIso,
  maintenantLocal,
} from "./outils";
import type { DonneesRetablissement, Incident } from "./types";

interface Props {
  incident: Incident;
  estDirecteur: boolean;
  onRetablir: (donnees: DonneesRetablissement) => Promise<void>;
  onAjouterPreuves: (fichiers: File[]) => Promise<void>;
  onSupprimer: () => Promise<void>;
  onFermer: () => void;
}

const estPdf = (url: string) => /\.pdf(\?|$)/i.test(url);

function Info({
  label,
  index,
  large = false,
  children,
}: {
  label: string;
  index: number;
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`sit-info${large ? " inc-info-large" : ""}`}
      style={{ "--i": index } as CSSProperties}
    >
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

// La fiche d'un incident. Le Directeur peut le rétablir ou le supprimer ;
// tout le monde peut ajouter des preuves.
export default function DetailIncident({
  incident,
  estDirecteur,
  onRetablir,
  onAjouterPreuves,
  onSupprimer,
  onFermer,
}: Props) {
  const [retablissementOuvert, setRetablissementOuvert] = useState(false);
  const [dateRetablissement, setDateRetablissement] = useState(
    maintenantLocal()
  );
  const [observations, setObservations] = useState(incident.observations);
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [confirmerSuppression, setConfirmerSuppression] = useState(false);
  const [occupe, setOccupe] = useState(false);

  const enCours = incident.statut === "EN_COURS";

  async function executer(action: () => Promise<void>) {
    setOccupe(true);
    try {
      await action();
    } finally {
      setOccupe(false);
    }
  }

  async function validerRetablissement() {
    await executer(async () => {
      await onRetablir({
        date_retablissement: dateRetablissement
          ? localVersIso(dateRetablissement)
          : undefined,
        observations: observations.trim(),
      });
      setRetablissementOuvert(false);
    });
  }

  async function envoyerPreuves() {
    await executer(async () => {
      await onAjouterPreuves(fichiers);
      setFichiers([]);
    });
  }

  let index = 0;
  const suivant = () => index++;

  return (
    <div className={`sit-modale-in${occupe ? " sit-occupe" : ""}`}>
      <div className="sit-contenu">
        {/* Badges */}
        <div className="sit-badges">
          <span className={`inc-statut ${incident.statut}`}>
            {incident.statut_libelle}
          </span>

          <span className={`inc-gravite ${incident.gravite}`}>
            {incident.gravite_libelle}
          </span>

          {incident.est_recurrent && (
            <span className="inc-recurrent">Récurrent</span>
          )}
        </div>

        {/* Informations */}
        <dl className="sit-infos inc-infos">
          <Info label="Site" index={suivant()}>
            {incident.site_nom}
          </Info>

          {incident.element_description && (
            <Info label="Équipement" index={suivant()}>
              {incident.element_description}
            </Info>
          )}

          <Info label="Service affecté" index={suivant()}>
            {incident.service_libelle}
          </Info>

          <Info label="Type d'incident" index={suivant()}>
            {incident.type_libelle}
          </Info>

          <Info label="Début" index={suivant()}>
            {formaterDateHeure(incident.date_debut)}
          </Info>

          <Info label="Rétablissement" index={suivant()}>
            {incident.date_retablissement ? (
              formaterDateHeure(incident.date_retablissement)
            ) : (
              <span className="lst-absent">Pas encore rétabli</span>
            )}
          </Info>

          <Info
            label={
              enCours ? "Durée jusqu'à maintenant" : "Durée de l'interruption"
            }
            index={suivant()}
          >
            {formaterDuree(incident.duree_minutes)}
          </Info>

          <Info label="Déclaré par" index={suivant()}>
            {incident.declare_par_nom ?? "—"}
          </Info>

          {incident.retabli_par_nom && (
            <Info label="Rétabli par" index={suivant()}>
              {incident.retabli_par_nom}
            </Info>
          )}

          {incident.cause_supposee && (
            <Info label="Cause supposée" index={suivant()} large>
              {incident.cause_supposee}
            </Info>
          )}
        </dl>

        {incident.observations && (
          <section className="inc-bloc">
            <h3>Observations</h3>
            <p className="inc-texte">{incident.observations}</p>
          </section>
        )}

        {/* Preuves */}
        <section className="inc-bloc">
          <h3>
            Preuves <small>{incident.pieces_jointes.length}</small>
          </h3>

          {incident.pieces_jointes.length === 0 ? (
            <p className="inc-aide">Aucune preuve jointe pour l'instant.</p>
          ) : (
            <ul className="inc-preuves">
              {incident.pieces_jointes.map((p) => (
                <li key={p.id}>
                  <a
                    href={p.fichier}
                    target="_blank"
                    rel="noreferrer"
                    title={p.legende || undefined}
                  >
                    {estPdf(p.fichier) ? (
                      <span className="inc-preuve-pdf">PDF</span>
                    ) : (
                      <img
                        src={p.fichier}
                        alt={p.legende || "Preuve de l'incident"}
                        loading="lazy"
                      />
                    )}
                  </a>
                </li>
              ))}
            </ul>
          )}

          <div className="inc-ajout-preuves">
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setFichiers(Array.from(e.target.files ?? []))}
              key={incident.pieces_jointes.length}
              disabled={occupe}
            />

            {fichiers.length > 0 && (
              <button
                type="button"
                className="bouton secondaire"
                onClick={envoyerPreuves}
                disabled={occupe}
              >
                {occupe
                  ? "Envoi…"
                  : `Ajouter ${fichiers.length} fichier${
                      fichiers.length > 1 ? "s" : ""
                    }`}
              </button>
            )}
          </div>
        </section>

        {/* Rétablissement du service */}
        {estDirecteur && enCours && retablissementOuvert && (
          <section className="inc-bloc inc-retablissement">
            <h3>Rétablissement du service</h3>

            <label className="inc-champ">
              <span>Date et heure du rétablissement</span>
              <input
                type="datetime-local"
                value={dateRetablissement}
                min={incident.date_debut.slice(0, 16)}
                max={maintenantLocal()}
                onChange={(e) => setDateRetablissement(e.target.value)}
                disabled={occupe}
              />
            </label>

            <label className="inc-champ">
              <span>Observations</span>
              <textarea
                rows={3}
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                disabled={occupe}
              />
            </label>
          </section>
        )}
      </div>

      {/* Pied du pop-up */}
      {confirmerSuppression ? (
        <div className="sit-pied sit-confirmation">
          <p>Supprimer définitivement cet incident et ses preuves ?</p>

          <div className="sit-pied-boutons">
            <button
              type="button"
              className="bouton secondaire"
              onClick={() => setConfirmerSuppression(false)}
              disabled={occupe}
            >
              Non
            </button>

            <button
              type="button"
              className="bouton danger"
              onClick={() => executer(onSupprimer)}
              disabled={occupe}
            >
              {occupe ? "Suppression…" : "Oui, supprimer"}
            </button>
          </div>
        </div>
      ) : (
        <div className="sit-pied">
          <div className="sit-pied-boutons">
            {retablissementOuvert ? (
              <>
                <button
                  type="button"
                  className="bouton secondaire"
                  onClick={() => setRetablissementOuvert(false)}
                  disabled={occupe}
                >
                  Annuler
                </button>

                <button
                  type="button"
                  className="bouton"
                  onClick={validerRetablissement}
                  disabled={occupe}
                >
                  {occupe ? "Enregistrement…" : "Confirmer le rétablissement"}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="bouton secondaire"
                  onClick={onFermer}
                  disabled={occupe}
                >
                  Fermer
                </button>

                {estDirecteur && (
                  <button
                    type="button"
                    className="bouton secondaire sit-bouton-suppression"
                    onClick={() => setConfirmerSuppression(true)}
                    disabled={occupe}
                  >
                    Supprimer
                  </button>
                )}

                {estDirecteur && enCours && (
                  <button
                    type="button"
                    className="bouton"
                    onClick={() => setRetablissementOuvert(true)}
                    disabled={occupe}
                  >
                    Marquer comme rétabli
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}