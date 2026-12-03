import { useState } from "react";
import type { FormEvent } from "react";
import { messagesErreur } from "../Missions/outils";
import { BarreProgression } from "../../components/joge/Progression";
import { MODELES_TYPES } from "./modelesTypes";
import type { DonneesTypeSite, TypeSite } from "./types";

interface Props {
  typeSite?: TypeSite;
  onEnvoyer: (donnees: DonneesTypeSite) => Promise<void>;
  onSupprimer?: () => Promise<void>;
  onAnnuler: () => void;
}

const TYPES_SUGGERES: { libelle: string; description: string }[] = [
  ...MODELES_TYPES.map((m) => ({
    libelle: m.typeSite.libelle,
    description: m.typeSite.description,
  })),
  {
    libelle: "Centre de transmission",
    description: "Site de liaison et de distribution des signaux vers les stations",
  },
  {
    libelle: "Studio de production",
    description: "Studios, régies et salles de montage",
  },
];

export default function FormulaireTypeSite({ typeSite, onEnvoyer, onSupprimer, onAnnuler }: Props) {
  const [libelle, setLibelle] = useState(typeSite?.libelle ?? "");
  const [description, setDescription] = useState(typeSite?.description ?? "");
  const [estActif, setEstActif] = useState(typeSite?.est_actif ?? true);
  const [envoi, setEnvoi] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [erreur, setErreur] = useState("");

  const creation = !typeSite;

  const nombreSites = typeSite?.nombre_sites ?? 0;
  const nombreModeles = typeSite?.nombre_modeles ?? 0;
  const utilise = nombreSites > 0 || nombreModeles > 0;

  const modifie =
    creation ||
    libelle.trim() !== typeSite.libelle ||
    description.trim() !== typeSite.description ||
    estActif !== typeSite.est_actif;

  function appliquerSuggestion(suggestion: { libelle: string; description: string }) {
    setLibelle(suggestion.libelle);
    setDescription(suggestion.description);
  }

  async function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    setErreur("");
    setEnvoi(true);
    try {
      await onEnvoyer({
        libelle: libelle.trim(),
        description: description.trim(),
        est_actif: creation ? true : estActif,
      });
    } catch (e) {
      setErreur(
        messagesErreur(
          e,
          creation ? "Le type de site n'a pas pu être créé." : "Le type de site n'a pas pu être modifié."
        )
      );
      setEnvoi(false);
    }
  }

  async function supprimer() {
    if (!onSupprimer) return;
    setErreur("");
    setSuppression(true);
    try {
      await onSupprimer();
    } catch (e) {
      setErreur(messagesErreur(e, "Le type de site n'a pas pu être supprimé."));
      setConfirmation(false);
      setSuppression(false);
    }
  }

  return (
    <form onSubmit={soumettre} className="ctl-dos" onKeyDown={(e) => e.key === "Escape" && !envoi && onAnnuler()}>
      <h2>{creation ? "Nouveau type de site" : "Modifier le type de site"}</h2>
      <div className="gri-contenu">
        {erreur && (
          <div className="ctl-erreur" role="alert">
            {erreur}
          </div>
        )}

        {creation && (
          <div className="crm-section" style={{ marginTop: 0 }}>
            <p className="crm-titre">Types courants</p>
            <p className="crm-aide">Choisissez un type, puis adaptez son nom ou sa description.</p>
            <div className="crm-puces">
              {TYPES_SUGGERES.map((s) => (
                <button
                  key={s.libelle}
                  type="button"
                  className={`crm-puce${libelle.trim() === s.libelle ? " actif" : ""}`}
                  onClick={() => appliquerSuggestion(s)}
                  title={s.description}
                >
                  {s.libelle}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="gri-form crm-section">
          <div className="gri-col">
            <div className="ctl-champ">
              <label htmlFor="typ-libelle">Nom du type</label>
              <input
                id="typ-libelle"
                type="text"
                value={libelle}
                onChange={(e) => setLibelle(e.target.value)}
                maxLength={50}
                placeholder="Ex. Pylône, Station, Relais"
                required
              />
            </div>
          </div>

          <div className="gri-col">
            <div className="ctl-champ">
              <label htmlFor="typ-description">Description (facultatif)</label>
              <input
                id="typ-description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={255}
              />
            </div>

            {!creation && (
              <label className="gri-case">
                <input type="checkbox" checked={estActif} onChange={(e) => setEstActif(e.target.checked)} />
                <span>
                  Type actif
                  <small>
                    Un type inactif n'est plus proposé pour de nouveaux sites ou modèles.
                  </small>
                </span>
              </label>
            )}
          </div>
        </div>

        {!creation && utilise && (
          <p className="gri-aide">
            Ce type est utilisé par {nombreSites} site{nombreSites > 1 ? "s" : ""} et {nombreModeles} modèle
            {nombreModeles > 1 ? "s" : ""} de grille : il ne peut pas être supprimé. Désactivez-le pour ne
            plus le proposer.
          </p>
        )}
      </div>

      <BarreProgression actif={envoi || suppression} libelle="Enregistrement" className="ctl-progression" />

      {confirmation ? (
        <div className="gri-pied gri-confirmation">
          <p>Supprimer définitivement ce type de site ?</p>
          <div className="ctl-actions">
            <button
              type="button"
              className="ctl-btn-annuler"
              onClick={() => setConfirmation(false)}
              disabled={suppression}
            >
              Annuler
            </button>
            <button type="button" className="ctl-btn-danger" onClick={supprimer} disabled={suppression}>
              {suppression ? "Suppression…" : "Oui, supprimer"}
            </button>
          </div>
        </div>
      ) : (
        <div className="gri-pied">
          <div className="ctl-actions">
            <button type="button" className="ctl-btn-annuler" onClick={onAnnuler} disabled={envoi}>
              Annuler
            </button>
            {!creation && onSupprimer && (
              <button
                type="button"
                className="ctl-btn-annuler gri-btn-supprimer"
                onClick={() => setConfirmation(true)}
                disabled={envoi || utilise}
                title={utilise ? "Ce type est encore utilisé : désactivez-le" : undefined}
              >
                Supprimer
              </button>
            )}
            <button type="submit" className="ctl-btn-enregistrer" disabled={envoi || !modifie}>
              {envoi ? "Enregistrement…" : creation ? "Créer le type" : "Enregistrer"}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}