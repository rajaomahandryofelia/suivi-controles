import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import api from "../../api/client";
import { messagesErreur } from "../Missions/outils";
import { extraireListe, formaterDate } from "../outilsListe";
import { URL_SITES } from "./types";
import type { Partenaire, SitePartenaire } from "./types";

interface Props {
  partenaire: Partenaire;
  onModifier: () => void;
  onSupprimer: () => Promise<void>;
  onFermer: () => void;
}

function Info({ label, large, children }: { label: string; large?: boolean; children: ReactNode }) {
  return (
    <div className={`sit-info${large ? " large" : ""}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function DetailPartenaire({ partenaire, onModifier, onSupprimer, onFermer }: Props) {
  const [sites, setSites] = useState<SitePartenaire[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreurSites, setErreurSites] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [erreur, setErreur] = useState("");

  // Charger les sites rattachés à ce partenaire
  useEffect(() => {
    let actif = true;
    async function charger() {
      try {
        const reponse = await api.get(URL_SITES, { params: { partenaire: partenaire.id } });
        if (!actif) return;
        setSites(
          extraireListe<SitePartenaire>(reponse.data).filter((s) => s.partenaire === partenaire.id)
        );
      } catch {
        if (actif) setErreurSites("Impossible de charger les sites de ce partenaire.");
      } finally {
        if (actif) setChargement(false);
      }
    }
    charger();
    return () => {
      actif = false;
    };
  }, [partenaire.id]);

  async function supprimer() {
    setErreur("");
    setSuppression(true);
    try {
      await onSupprimer();
    } catch (e) {
      setErreur(messagesErreur(e, "Le partenaire n'a pas pu être supprimé."));
      setSuppression(false);
      setConfirmation(false);
    }
  }

  const nombreSites = partenaire.nombre_sites ?? sites.length;

  return (
    <div className="sit-modale-in">
      <div className="sit-contenu">
        {erreur && (
          <div className="ile-erreur" role="alert">
            {erreur}
          </div>
        )}

        {/* Bloc d'informations générales */}
        <dl className="sit-infos">
          <Info label="Personne à contacter">
            {partenaire.contact || <span className="lst-absent">Non renseignée</span>}
          </Info>
          <Info label="Téléphone">
            {partenaire.telephone ? (
              <a className="sit-lien" href={`tel:${partenaire.telephone}`}>
                {partenaire.telephone}
              </a>
            ) : (
              <span className="lst-absent">Non renseigné</span>
            )}
          </Info>
          <Info label="E-mail" large>
            {partenaire.email ? (
              <a className="sit-lien" href={`mailto:${partenaire.email}`}>
                {partenaire.email}
              </a>
            ) : (
              <span className="lst-absent">Non renseigné</span>
            )}
          </Info>
        </dl>

        {/* Section Sites rattachés */}
        <section className="sit-section" style={{ marginTop: '20px' }}>
          <h3 className="sit-section-titre" style={{ fontSize: '0.9rem', fontWeight: 800, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            Sites rattachés
            <span style={{ background: 'var(--spg-vert-clair)', color: 'var(--spg-vert-fonce)', padding: '2px 8px', borderRadius: '999px', fontSize: '0.7rem' }}>
              {nombreSites}
            </span>
          </h3>

          {erreurSites ? (
            <div className="ile-erreur" role="alert">
              {erreurSites}
            </div>
          ) : chargement ? (
            <div className="lst-chargement">
              <span className="lst-spinner" aria-hidden="true" />
              Chargement des sites…
            </div>
          ) : sites.length === 0 ? (
            <p className="sit-vide">Aucun site n'est rattaché à ce partenaire.</p>
          ) : (
            <div className="sit-mini-cadre">
              <table className="sit-mini">
                <thead>
                  <tr>
                    <th>Site</th>
                    <th>Type</th>
                    <th>Dernier contrôle</th>
                    <th className="centre">NC</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {sites.map((s) => {
                    const ouvertes = s.non_conformites_ouvertes ?? 0;
                    return (
                      <tr key={s.id}>
                        <td className="lst-nom">
                          <strong>{s.nom}</strong>
                          <span>{s.localisation}</span>
                        </td>
                        <td>{s.type_site_libelle}</td>
                        <td>
                          {s.dernier_controle ? (
                            formaterDate(s.dernier_controle)
                          ) : (
                            <span className="lst-absent">Jamais contrôlé</span>
                          )}
                        </td>
                        <td className="centre">
                          <span className={`sit-badge ${ouvertes > 0 ? "rouge" : "vert"}`}>
                            {ouvertes}
                          </span>
                        </td>
                        <td>
                          <span className={`sit-badge ${s.est_actif ? "vert" : "neutre"}`}>
                            {s.est_actif ? "Suivi" : "Non suivi"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {nombreSites > 0 && (
          <p className="sit-aide" style={{ marginTop: '16px', fontSize: '0.74rem', color: 'var(--spg-txt2)' }}>
            Ce partenaire a {nombreSites} site{nombreSites > 1 ? "s" : ""} : il ne peut pas être
            supprimé tant qu'il en a. Modifiez d'abord le partenaire de ses sites.
          </p>
        )}
      </div>

      {/* Pied de la modale : confirmation ou actions */}
      {confirmation ? (
        <div className="sit-pied sit-confirmation">
          <p>Supprimer définitivement ce partenaire ?</p>
          <div className="sit-pied-boutons">
            <button
              type="button"
              className="bouton secondaire"
              onClick={() => setConfirmation(false)}
              disabled={suppression}
            >
              Annuler
            </button>
            <button type="button" className="bouton danger" onClick={supprimer} disabled={suppression}>
              {suppression ? "Suppression…" : "Oui, supprimer"}
            </button>
          </div>
        </div>
      ) : (
        <div className="sit-pied">
          <div className="sit-pied-boutons">
            <button type="button" className="bouton secondaire" onClick={onFermer}>
              Fermer
            </button>
            {nombreSites === 0 && (
              <button
                type="button"
                className="bouton secondaire sit-bouton-suppression"
                onClick={() => setConfirmation(true)}
              >
                Supprimer
              </button>
            )}
            <button type="button" className="bouton" onClick={onModifier}>
              Modifier
            </button>
          </div>
        </div>
      )}
    </div>
  );
}