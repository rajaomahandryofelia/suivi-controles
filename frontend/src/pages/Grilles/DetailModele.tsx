import { useState } from "react";
import type { ReactNode } from "react";
import { messagesErreur } from "../Missions/outils";
import { BarreProgression } from "../../components/joge/Progression";
import { Maki, Scene } from "./Scene";
import type { Etat, Humeur } from "./Scene";
import { LIBELLES_REPONSE } from "./types";
import type { Critere, Modele } from "./types";
import "./DetailModeleBoutons.css";

interface Props {
  modele: Modele;
  onModifier: () => void;
  onChangerStatut: (actif: boolean) => Promise<void>;
  onSupprimer: () => Promise<void>;
  onAjouterCritere: () => void;
  onModifierCritere: (critere: Critere) => void;
  onReordonner: (ids: number[]) => Promise<void>;
  retournee: boolean;
  dos: ReactNode;
  fete: boolean;
}

type Confirmation = "desactiver" | "supprimer" | null;

function Icone({ children, taille = 18 }: { children: ReactNode; taille?: number }) {
  return (
    <svg
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export default function DetailModele({
  modele,
  onModifier,
  onChangerStatut,
  onSupprimer,
  onAjouterCritere,
  onModifierCritere,
  onReordonner,
  retournee,
  dos,
  fete,
}: Props) {
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  const criteres = [...modele.criteres].sort((a, b) => a.ordre - b.ordre || a.id - b.id);
  const nombreMissions = modele.nombre_missions ?? 0;
  const totalPonderation =
    Math.round(criteres.reduce((somme, c) => somme + Number(c.ponderation), 0) * 100) / 100;

  async function executer(action: () => Promise<void>, defaut: string) {
    setErreur("");
    setEnCours(true);
    try {
      await action();
      setConfirmation(null);
    } catch (e) {
      setErreur(messagesErreur(e, defaut));
    } finally {
      setEnCours(false);
    }
  }

  function deplacer(index: number, sens: -1 | 1) {
    const ids = criteres.map((c) => c.id);
    const cible = index + sens;
    if (cible < 0 || cible >= ids.length) return;
    [ids[index], ids[cible]] = [ids[cible], ids[index]];
    executer(() => onReordonner(ids), "L'ordre des critères n'a pas pu être modifié.");
  }

  const incomplet = criteres.length === 0;
  const etat: Etat = !modele.est_actif ? "aucune" : incomplet ? "bientot" : "valide";
  const humeur: Humeur = !modele.est_actif ? "neutre" : incomplet ? "attentif" : "content";
  const message = fete
    ? "Youpi, c'est enregistré !"
    : !modele.est_actif
      ? "Ce modèle est désactivé."
      : incomplet
        ? "Il manque des critères !"
        : "Ce modèle est prêt !";

  return (
    <Scene etat={etat}>
      <div className="ctl-detail-infos">
        <div className="ctl-profil">
          <div className="ctl-photo-bloc">
            <span className="ctl-photo" aria-hidden="true">
              {modele.nom.slice(0, 2).toUpperCase()}
            </span>
          </div>
          <div>
            <h1>{modele.nom}</h1>
            <p>{modele.description || "Aucune description"}</p>
          </div>
        </div>

        <dl className="ctl-stats">
          <div className="ctl-stat">
            <dt>Type de site</dt>
            <dd>{modele.type_site_libelle}</dd>
          </div>
          <div className="ctl-stat">
            <dt>Critères</dt>
            <dd>{criteres.length}</dd>
          </div>
          <div className="ctl-stat">
            <dt>Mission{nombreMissions > 1 ? "s" : ""}</dt>
            <dd>{nombreMissions}</dd>
          </div>
          <div className="ctl-stat">
            <dt>Statut</dt>
            <dd>{modele.est_actif ? "Actif" : "Inactif"}</dd>
          </div>
        </dl>

        {erreur && (
          <div className="ctl-erreur" role="alert">
            {erreur}
          </div>
        )}

        {nombreMissions > 0 && (
          <p className="gri-aide">
            Ce modèle est utilisé par des missions : il ne peut pas être supprimé, mais vous pouvez le désactiver pour
            ne plus le proposer.
          </p>
        )}

        <BarreProgression actif={enCours} libelle="Enregistrement" className="ctl-progression" />

        {confirmation ? (
          <div className="gri-confirmation gri-verre" role="alertdialog" aria-live="polite">
            <p>
              {confirmation === "desactiver"
                ? "Désactiver ce modèle ? Il ne sera plus proposé pour les nouvelles missions."
                : "Supprimer définitivement ce modèle et tous ses critères ?"}
            </p>
            <div className="gri-boutons">
              <button
                type="button"
                className="gri-btn gri-btn-secondaire"
                onClick={() => setConfirmation(null)}
                disabled={enCours}
              >
                Annuler
              </button>
              <button
                type="button"
                className={`gri-btn ${confirmation === "supprimer" ? "gri-btn-danger-plein" : "gri-btn-principal"}`}
                disabled={enCours}
                aria-busy={enCours}
                onClick={() =>
                  confirmation === "desactiver"
                    ? executer(() => onChangerStatut(false), "Le changement de statut a échoué.")
                    : executer(onSupprimer, "Le modèle n'a pas pu être supprimé.")
                }
              >
                {confirmation === "desactiver"
                  ? enCours
                    ? "Désactivation…"
                    : "Oui, désactiver"
                  : enCours
                    ? "Suppression…"
                    : "Oui, supprimer"}
              </button>
            </div>
          </div>
        ) : (
          <div className="gri-boutons">
            <button type="button" className="gri-btn gri-btn-principal" onClick={onModifier}>
              <Icone>
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
              </Icone>
              Modifier
            </button>
            {modele.est_actif ? (
              <button
                type="button"
                className="gri-btn gri-btn-secondaire"
                onClick={() => setConfirmation("desactiver")}
              >
                <Icone>
                  <path d="M12 3v9" />
                  <path d="M18.4 6.6a9 9 0 1 1-12.8 0" />
                </Icone>
                Désactiver
              </button>
            ) : (
              <button
                type="button"
                className="gri-btn gri-btn-secondaire"
                disabled={enCours}
                aria-busy={enCours}
                onClick={() => executer(() => onChangerStatut(true), "Le changement de statut a échoué.")}
              >
                <Icone>
                  <path d="M12 3v9" />
                  <path d="M18.4 6.6a9 9 0 1 1-12.8 0" />
                </Icone>
                {enCours ? "Réactivation…" : "Réactiver"}
              </button>
            )}
            {nombreMissions === 0 && (
              <button
                type="button"
                className="gri-btn gri-btn-danger gri-btn-supprimer"
                onClick={() => setConfirmation("supprimer")}
              >
                <Icone>
                  <path d="M4 7h16" />
                  <path d="M10 11v6M14 11v6" />
                  <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
                  <path d="M9 7V4h6v3" />
                </Icone>
                Supprimer
              </button>
            )}
          </div>
        )}
      </div>

      <div className="ctl-detail-carte">
        <Maki humeur={fete ? "content" : humeur} message={message} />
        <div className={`ctl-pivot${retournee ? " retournee" : ""}`}>
          <div className="ctl-face ctl-face-avant">
            <div className="ctl-dos">
              <h2>Critères ({criteres.length})</h2>
              {incomplet ? (
                <p className="gri-vide">Aucun critère pour l'instant. Ajoutez le premier.</p>
              ) : (
                <>
                  <ol className="gri-liste">
                    {criteres.map((c, i) => (
                      <li key={c.id} className="gri-critere">
                        <span className="gri-rang" aria-hidden="true">
                          {i + 1}
                        </span>
                        <div className="gri-texte">
                          <strong>{c.libelle}</strong>
                          <span className="gri-meta">
                            <span className="gri-badge">{LIBELLES_REPONSE[c.type_reponse]}</span>
                            <span>Pondération {Number(c.ponderation)}</span>
                            <span className={`gri-badge${c.est_obligatoire ? " vert" : ""}`}>
                              {c.est_obligatoire ? "Obligatoire" : "Facultatif"}
                            </span>
                          </span>
                        </div>
                        <div className="gri-actions">
                          <button
                            type="button"
                            className="gri-icone"
                            onClick={() => deplacer(i, -1)}
                            disabled={i === 0 || enCours}
                            aria-label={`Monter le critère ${i + 1}`}
                          >
                            <Icone>
                              <path d="M12 19V5M5 12l7-7 7 7" />
                            </Icone>
                          </button>
                          <button
                            type="button"
                            className="gri-icone"
                            onClick={() => deplacer(i, 1)}
                            disabled={i === criteres.length - 1 || enCours}
                            aria-label={`Descendre le critère ${i + 1}`}
                          >
                            <Icone>
                              <path d="M12 5v14M19 12l-7 7-7-7" />
                            </Icone>
                          </button>
                          <button
                            type="button"
                            className="gri-icone"
                            onClick={() => onModifierCritere(c)}
                            aria-label={`Modifier le critère ${i + 1}`}
                          >
                            <Icone>
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                            </Icone>
                          </button>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <p className="gri-total">Total des pondérations : {totalPonderation}</p>
                </>
              )}
            </div>
            <button type="button" className="gri-btn gri-btn-principal gri-btn-large" onClick={onAjouterCritere}>
              <Icone>
                <path d="M12 5v14M5 12h14" />
              </Icone>
              Ajouter un critère
            </button>
          </div>
          <div className="ctl-face ctl-face-arriere">{dos}</div>
        </div>
      </div>
    </Scene>
  );
}