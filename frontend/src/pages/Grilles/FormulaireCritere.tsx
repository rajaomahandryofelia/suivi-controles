import { useState } from "react";
import type { FormEvent } from "react";
import { messagesErreur } from "../Missions/outils";
import { BarreProgression } from "../../components/joge/Progression";
import { LIBELLES_REPONSE } from "./types";
import type { Critere, DonneesCritere, TypeReponse } from "./types";

interface Props {
  critere?: Critere;
  onEnvoyer: (donnees: DonneesCritere) => Promise<void>;
  onSupprimer?: () => Promise<void>;
  onAnnuler: () => void;
}

const TYPES_REPONSE = Object.keys(LIBELLES_REPONSE) as TypeReponse[];

export default function FormulaireCritere({ critere, onEnvoyer, onSupprimer, onAnnuler }: Props) {
  const [libelle, setLibelle] = useState(critere?.libelle ?? "");
  const [typeReponse, setTypeReponse] = useState<TypeReponse>(critere?.type_reponse ?? "OUI_NON");
  const [ponderation, setPonderation] = useState(critere?.ponderation ?? "1");
  const [estObligatoire, setEstObligatoire] = useState(critere?.est_obligatoire ?? true);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [suppression, setSuppression] = useState(false);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);

  const modifie =
    !critere ||
    libelle.trim() !== critere.libelle ||
    typeReponse !== critere.type_reponse ||
    ponderation.trim() !== critere.ponderation ||
    estObligatoire !== critere.est_obligatoire;

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    if (suppression) return;
    setErreur("");
    setEnvoi(true);
    try {
      await onEnvoyer({
        libelle: libelle.trim(),
        type_reponse: typeReponse,
        ponderation: ponderation.trim(),
        est_obligatoire: estObligatoire,
      });
      setEnvoi(false);
    } catch (e) {
      setErreur(
        messagesErreur(
          e,
          critere ? "Le critère n'a pas pu être modifié." : "Le critère n'a pas pu être ajouté."
        )
      );
      setEnvoi(false);
    }
  }

  async function supprimer() {
    if (!onSupprimer) return;
    setErreur("");
    setSuppressionEnCours(true);
    try {
      await onSupprimer();
      setSuppressionEnCours(false);
      setSuppression(false);
    } catch (e) {
      setErreur(messagesErreur(e, "Le critère n'a pas pu être supprimé."));
      setSuppressionEnCours(false);
      setSuppression(false);
    }
  }

  return (
    <form
      onSubmit={soumettre}
      className="ctl-dos"
      onKeyDown={(e) => e.key === "Escape" && !envoi && onAnnuler()}
    >
      <h2>{critere ? "Modifier le critère" : "Nouveau critère"}</h2>
      <div className="gri-contenu">
        {erreur && (
          <div className="ctl-erreur" role="alert">
            {erreur}
          </div>
        )}

        <div className="gri-form">
          <div className="gri-col">
            <div className="ctl-champ">
              <label htmlFor="gri-critere-libelle">Libellé du critère</label>
              <input
                id="gri-critere-libelle"
                type="text"
                value={libelle}
                onChange={(e) => setLibelle(e.target.value)}
                maxLength={255}
                placeholder="Ex. Les haubans sont en bon état"
                required
              />
            </div>

            <div className="ctl-champ">
              <label htmlFor="gri-critere-type">Type de réponse</label>
              <select
                id="gri-critere-type"
                value={typeReponse}
                onChange={(e) => setTypeReponse(e.target.value as TypeReponse)}
                required
              >
                {TYPES_REPONSE.map((t) => (
                  <option key={t} value={t}>
                    {LIBELLES_REPONSE[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="gri-col">
            <div className="ctl-champ">
              <label htmlFor="gri-critere-ponderation">Pondération</label>
              <input
                id="gri-critere-ponderation"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={ponderation}
                onChange={(e) => setPonderation(e.target.value)}
                required
              />
              <p className="gri-aide">Poids de ce critère par rapport aux autres.</p>
            </div>

            <label className="gri-case">
              <input
                type="checkbox"
                checked={estObligatoire}
                onChange={(e) => setEstObligatoire(e.target.checked)}
              />
              <span>
                Réponse obligatoire
                <small>Le contrôleur devra répondre à ce critère.</small>
              </span>
            </label>
          </div>
        </div>
      </div>

      <BarreProgression actif={envoi || suppressionEnCours} libelle="Enregistrement" className="ctl-progression" />

      {suppression ? (
        <div className="gri-pied gri-confirmation">
          <p>Supprimer définitivement ce critère ? Cette action est irréversible.</p>
          <div className="ctl-actions">
            <button
              type="button"
              className="ctl-btn-annuler"
              onClick={() => setSuppression(false)}
              disabled={suppressionEnCours}
            >
              Non, le garder
            </button>
            <button
              type="button"
              className="ctl-btn-danger"
              onClick={supprimer}
              disabled={suppressionEnCours}
            >
              {suppressionEnCours ? "Suppression…" : "Oui, supprimer"}
            </button>
          </div>
        </div>
      ) : (
        <div className="gri-pied">
          <div className="ctl-actions">
            {critere && onSupprimer && (
              <button
                type="button"
                className="ctl-btn-annuler gri-btn-supprimer"
                style={{ marginRight: "auto" }}
                onClick={() => setSuppression(true)}
                disabled={envoi}
              >
                Supprimer
              </button>
            )}
            <button type="button" className="ctl-btn-annuler" onClick={onAnnuler} disabled={envoi}>
              Annuler
            </button>
            <button type="submit" className="ctl-btn-enregistrer" disabled={envoi || !modifie}>
              {envoi ? "Enregistrement…" : critere ? "Enregistrer" : "Ajouter le critère"}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}