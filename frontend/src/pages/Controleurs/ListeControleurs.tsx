import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import api from "../../api/client";
import type { Utilisateur } from "../../types";
import { extraireListe, formaterDate } from "../outilsListe";
import { nomAffiche } from "../tableau-de-bord/outils";
import "../Liste.css";
import "./ListeControleurs.css";

interface Carte {
  numero: string;
  date_delivrance: string;
  date_expiration: string;
}

type Controleur = Utilisateur & {
  date_joined?: string;
  nombre_missions?: number;
  carte_professionnelle?: Carte | null;
};

type EtatCarte = "valide" | "bientot" | "expiree" | "aucune";
type Filtre = "tous" | "valides" | "surveiller" | "sans";

const JOURS_ALERTE = 30;

const indice = (i: number) => ({ "--i": i }) as CSSProperties;

function etatDeLaCarte(carte?: Carte | null): { etat: EtatCarte; jours: number | null } {
  if (!carte) return { etat: "aucune", jours: null };
  const aujourdhui = new Date(new Date().toLocaleDateString("sv-SE"));
  const expiration = new Date(carte.date_expiration);
  const jours = Math.round((expiration.getTime() - aujourdhui.getTime()) / 86400000);
  if (jours < 0) return { etat: "expiree", jours };
  if (jours <= JOURS_ALERTE) return { etat: "bientot", jours };
  return { etat: "valide", jours };
}

function dansLeFiltre(etat: EtatCarte, filtre: Filtre): boolean {
  switch (filtre) {
    case "valides":
      return etat === "valide";
    case "surveiller":
      return etat === "bientot" || etat === "expiree";
    case "sans":
      return etat === "aucune";
    default:
      return true;
  }
}

const LIBELLES: Record<EtatCarte, string> = {
  valide: "Valide",
  bientot: "Expire bientôt",
  expiree: "Expirée",
  aucune: "Aucune carte",
};

const FILTRES: { id: Filtre; libelle: string }[] = [
  { id: "tous", libelle: "Tous" },
  { id: "valides", libelle: "Valides" },
  { id: "surveiller", libelle: "À surveiller" },
  { id: "sans", libelle: "Sans carte" },
];

// ---------- Icônes ----------

function IconeFermer() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function IconeRecherche() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </svg>
  );
}

function IconeAlerte() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17.2v.1" />
    </svg>
  );
}

function IconeUtilisateur() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
    </svg>
  );
}

function initialesDe(u: Utilisateur): string {
  const prenom = (u.first_name || u.username || "?").charAt(0);
  const nom = (u.last_name || "").charAt(0);
  return `${prenom}${nom}`.toUpperCase();
}

// ---------- Formulaire d'ajout / de renouvellement ----------

interface FormulaireProps {
  controleur: Controleur;
  onFermer: () => void;
  onEnregistre: () => void;
}

function FormulaireCarte({ controleur, onFermer, onEnregistre }: FormulaireProps) {
  const existante = controleur.carte_professionnelle;
  const [numero, setNumero] = useState(existante?.numero ?? "");
  const [delivrance, setDelivrance] = useState(existante?.date_delivrance ?? "");
  const [expiration, setExpiration] = useState(existante?.date_expiration ?? "");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  const valide = numero.trim() !== "" && delivrance !== "" && expiration !== "" && expiration > delivrance;

  async function enregistrer() {
    setEnCours(true);
    setErreur("");
    try {
      await api.post(`/auth/controleurs/${controleur.id}/carte/`, {
        numero: numero.trim(),
        date_delivrance: delivrance,
        date_expiration: expiration,
      });
      onEnregistre();
    } catch (e) {
      const donnees = (e as { response?: { data?: Record<string, unknown> } }).response?.data;
      const premier = donnees ? Object.values(donnees)[0] : null;
      setErreur(
        Array.isArray(premier) ? String(premier[0]) : typeof premier === "string" ? premier : "L'enregistrement a échoué."
      );
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="ctl-fond" onMouseDown={(e) => e.target === e.currentTarget && onFermer()}>
      <div className="ctl-fenetre" role="dialog" aria-modal="true" aria-labelledby="ctl-titre">
        
        <div className="ctl-modal-tete">
          <div className="ctl-modal-titres">
            <h2 id="ctl-titre">Carte professionnelle</h2>
            <p>{nomAffiche(controleur)}</p>
          </div>
          <button type="button" className="ctl-modal-x" onClick={onFermer} aria-label="Fermer">
            <IconeFermer />
          </button>
        </div>

        <div className="ctl-modal-corps">
          <label className="ctl-champ">
            <span>Numéro de la carte</span>
            <input value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ex. CP-2026-001" />
          </label>
          
          <div className="ctl-champs-2">
            <label className="ctl-champ">
              <span>Date de délivrance</span>
              <input type="date" value={delivrance} onChange={(e) => setDelivrance(e.target.value)} />
            </label>
            <label className="ctl-champ">
              <span>Date d'expiration</span>
              <input type="date" value={expiration} onChange={(e) => setExpiration(e.target.value)} />
            </label>
          </div>

          {delivrance && expiration && expiration <= delivrance && (
            <p className="ctl-erreur-texte">L'expiration doit être après la délivrance.</p>
          )}
          {erreur && <p className="ctl-erreur-texte" role="alert">{erreur}</p>}

          <div className="ctl-actions">
            <button type="button" className="ctl-btn-annuler" onClick={onFermer} disabled={enCours}>
              Annuler
            </button>
            <button type="button" className="ctl-btn-enregistrer" onClick={enregistrer} disabled={!valide || enCours}>
              {enCours ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

// ---------- Détails (Panneau) ----------

interface DetailProps {
  controleur: Controleur;
  onFermer: () => void;
  onCarte: () => void;
}

function Absent() {
  return <span style={{ color: "var(--spg-txt3)", fontWeight: 600 }}>—</span>;
}

function DetailControleur({ controleur: c, onFermer, onCarte }: DetailProps) {
  const carte = c.carte_professionnelle;
  const { etat, jours } = etatDeLaCarte(carte);

  useEffect(() => {
    const touche = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);

  return (
    <div className="ctl-fond" onMouseDown={(e) => e.target === e.currentTarget && onFermer()}>
      <div className="ctl-detail" role="dialog" aria-modal="true" aria-labelledby="ctl-detail-titre">
        
        <div className="ctl-modal-tete">
          <div className="ctl-modal-titres">
            <h2 id="ctl-detail-titre">Détails du contrôleur</h2>
            <p>Consultez les informations et la carte professionnelle.</p>
          </div>
          <button type="button" className="ctl-modal-x" onClick={onFermer} aria-label="Fermer">
            <IconeFermer />
          </button>
        </div>

        <div className="ctl-modal-corps">
          <div className="ctl-detail-tete">
            <span className="ctl-avatar" aria-hidden="true">
              {initialesDe(c)}
            </span>
            <div>
              <h2>{nomAffiche(c)}</h2>
              <p>@{c.username}</p>
            </div>
          </div>

          <dl className="ctl-infos">
            <div>
              <dt>E-mail</dt>
              <dd>
                {c.email ? (
                  <a className="ctl-lien" href={`mailto:${c.email}`}>
                    {c.email}
                  </a>
                ) : (
                  <Absent />
                )}
              </dd>
            </div>
            <div>
              <dt>Téléphone</dt>
              <dd>
                {c.telephone ? (
                  <a className="ctl-lien" href={`tel:${c.telephone}`}>
                    {c.telephone}
                  </a>
                ) : (
                  <Absent />
                )}
              </dd>
            </div>
            <div>
              <dt>Date d'entrée</dt>
              <dd>
                {c.date_joined ? <time dateTime={c.date_joined}>{formaterDate(c.date_joined)}</time> : <Absent />}
              </dd>
            </div>
            <div>
              <dt>Missions effectuées</dt>
              <dd>{c.nombre_missions ?? 0}</dd>
            </div>
          </dl>

          <section className="ctl-detail-carte">
            <div className="ctl-detail-carte-tete">
              <h3>Carte professionnelle</h3>
              <span className={`ctl-badge ctl-badge-${etat}`}>{LIBELLES[etat]}</span>
            </div>
            {carte ? (
              <dl className="ctl-infos" style={{ padding: 0, background: "transparent" }}>
                <div style={{ padding: 0, background: "transparent", border: 0 }}>
                  <dt>Numéro</dt>
                  <dd>{carte.numero}</dd>
                </div>
                <div style={{ padding: 0, background: "transparent", border: 0 }}>
                  <dt>Délivrée le</dt>
                  <dd>{formaterDate(carte.date_delivrance)}</dd>
                </div>
                <div style={{ padding: 0, background: "transparent", border: 0 }}>
                  <dt>Expire le</dt>
                  <dd>
                    {formaterDate(carte.date_expiration)}
                    {jours !== null && etat !== "valide" && (
                      <small>{jours < 0 ? ` (depuis ${Math.abs(jours)} j)` : ` (dans ${jours} j)`}</small>
                    )}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="ctl-detail-vide">Aucune carte enregistrée pour ce contrôleur.</p>
            )}
            
            <button type="button" className="ctl-btn-enregistrer" onClick={onCarte} style={{ justifySelf: "start", marginTop: "10px" }}>
              {carte ? "Renouveler la carte" : "Ajouter la carte"}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------- La page ----------

export default function ListeControleurs() {
  const [controleurs, setControleurs] = useState<Controleur[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("tous");
  const [detailId, setDetailId] = useState<Controleur["id"] | null>(null);
  const [edition, setEdition] = useState<Controleur | null>(null);
  const [message, setMessage] = useState("");

  const charger = useCallback(async () => {
    try {
      const reponse = await api.get("/auth/controleurs/");
      setControleurs(extraireListe<Controleur>(reponse.data));
      setErreur("");
    } catch {
      setErreur("Impossible de charger la liste des contrôleurs.");
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const fermerDetail = useCallback(() => setDetailId(null), []);
  const detail = useMemo(() => controleurs.find((c) => c.id === detailId) ?? null, [controleurs, detailId]);

  const compteurs = useMemo(() => {
    const total: Record<Filtre, number> = { tous: 0, valides: 0, surveiller: 0, sans: 0 };
    controleurs.forEach((c) => {
      const { etat } = etatDeLaCarte(c.carte_professionnelle);
      total.tous += 1;
      (Object.keys(total) as Filtre[]).forEach((f) => {
        if (f !== "tous" && dansLeFiltre(etat, f)) total[f] += 1;
      });
    });
    return total;
  }, [controleurs]);

  const aSurveiller = compteurs.surveiller;

  const affiches = useMemo(() => {
    const terme = recherche.trim().toLowerCase();
    return controleurs.filter((c) => {
      if (!dansLeFiltre(etatDeLaCarte(c.carte_professionnelle).etat, filtre)) return false;
      if (!terme) return true;
      return [
        nomAffiche(c),
        c.username,
        c.email,
        c.telephone,
        c.matricule ?? "",
        c.carte_professionnelle?.numero ?? "",
        formaterDate(c.date_joined),
      ]
        .join(" ")
        .toLowerCase()
        .includes(terme);
    });
  }, [controleurs, recherche, filtre]);

  async function apresEnregistrement() {
    const nom = edition ? nomAffiche(edition) : "";
    setEdition(null);
    await charger();
    setMessage(`La carte professionnelle de ${nom} a été enregistrée.`);
    window.setTimeout(() => setMessage(""), 5000);
  }

  const nbControleurs = controleurs.length;
  const indexFiltre = FILTRES.findIndex((f) => f.id === filtre);

  return (
    <div className="ctl-page">

      {/* Carte d'en-tête */}
      <header className="ctl-entete">
        <div>
          {!chargement && (
            <span className="ctl-puce">
              <span className="ctl-puce-point" aria-hidden="true" />
              Suivi en direct · {nbControleurs} contrôleur{nbControleurs > 1 ? "s" : ""}
            </span>
          )}
          <h1>Contrôleurs</h1>
          <p>Consultez et gérez vos contrôleurs et leurs cartes professionnelles.</p>
        </div>

        <button
          type="button"
          className={`ctl-bouton-alerte${filtre === "surveiller" ? " actif" : ""}`}
          onClick={() => setFiltre(filtre === "surveiller" ? "tous" : "surveiller")}
          aria-pressed={filtre === "surveiller"}
        >
          <IconeAlerte />
          <span>À surveiller</span>
          <span className={`ctl-bouton-compte${aSurveiller === 0 ? " zero" : ""}`}>{aSurveiller}</span>
        </button>
      </header>

      {erreur && <div className="ctl-erreur" role="alert">{erreur}</div>}
      {message && <div className="ctl-message-succes" role="status">{message}</div>}

      {!chargement && aSurveiller > 0 && (
        <div className="ctl-ile-zone">
          <div className="ctl-ile" role="status">
            <span className="ctl-ile-point" aria-hidden="true" />
            <span className="ctl-ile-texte">
              <b>{aSurveiller}</b> carte{aSurveiller > 1 ? "s" : ""} professionnelle{aSurveiller > 1 ? "s" : ""} expirée
              {aSurveiller > 1 ? "s" : ""} ou proche de l'expiration (moins de {JOURS_ALERTE} jours)
            </span>
          </div>
        </div>
      )}

      {/* Barre d'outils unifiée */}
      <div className="ctl-barre">
        <label className="ctl-recherche">
          <IconeRecherche />
          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher par nom, matricule, carte, e-mail…"
            aria-label="Rechercher un contrôleur"
          />
          {!chargement && (
            <span className="ctl-recherche-compte">
              {affiches.length} résultat{affiches.length > 1 ? "s" : ""}
            </span>
          )}
        </label>

        <div
          className="ctl-filtres"
          style={{ "--n": indexFiltre } as CSSProperties}
          role="group"
          aria-label="Filtrer les contrôleurs"
        >
          <span className="ctl-filtres-indic" aria-hidden="true" />
          {FILTRES.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`ctl-filtre${filtre === f.id ? " actif" : ""}`}
              onClick={() => setFiltre(f.id)}
              aria-pressed={filtre === f.id}
            >
              {f.libelle}
              <span className="ctl-filtre-compte">{compteurs[f.id]}</span>
            </button>
          ))}
        </div>
      </div>

      {chargement ? (
        <div className="ctl-grille" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="ctl-squelette" style={indice(i)}>
              <span className="l1" />
              <span className="l2" />
              <span className="l3" />
            </div>
          ))}
        </div>
      ) : affiches.length === 0 ? (
        <div className="ctl-vide">
          <strong>Aucun contrôleur trouvé</strong>
          <p>
            {nbControleurs === 0
              ? "Aucun contrôleur pour l'instant. Les comptes apparaissent ici après l'acceptation d'une demande d'inscription."
              : recherche.trim() !== ""
                ? `Aucun contrôleur ne correspond à « ${recherche} ».`
                : "Aucun contrôleur dans cette catégorie."}
          </p>
        </div>
      ) : (
        <div className="ctl-grille">
          {affiches.map((c, i) => {
            const carte = c.carte_professionnelle;
            const { etat } = etatDeLaCarte(carte);
            const missions = c.nombre_missions ?? 0;
            return (
              <article
                key={c.id}
                className={`ctl-carte ctl-carte-${etat}`}
                style={indice(Math.min(i, 12))}
                role="button"
                tabIndex={0}
                onClick={() => setDetailId(c.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setDetailId(c.id);
                  }
                }}
                aria-label={`Voir les détails de ${nomAffiche(c)}`}
              >
                <div className="ctl-carte-haut">
                  <span className="ctl-tag">{c.matricule ? `Matricule ${c.matricule}` : "Sans matricule"}</span>
                  <span className={`ctl-statut ctl-statut-${etat}`}>{LIBELLES[etat]}</span>
                </div>

                <div className="ctl-carte-corps">
                  <h3 className="ctl-carte-nom">{nomAffiche(c)}</h3>
                  <p className="ctl-carte-sous">
                    <IconeUtilisateur />
                    <span>@{c.username}</span>
                  </p>
                </div>

                <div className="ctl-carte-pied">
                  <div className="ctl-carte-pied-info">
                    <span>{carte ? "Carte expire le" : "Carte professionnelle"}</span>
                    <strong>{carte ? formaterDate(carte.date_expiration) : "Aucune"}</strong>
                  </div>
                  <span className={`ctl-pastille ${missions ? "ok" : "zero"}`}>
                    {missions} mission{missions > 1 ? "s" : ""}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {detail && <DetailControleur controleur={detail} onFermer={fermerDetail} onCarte={() => setEdition(detail)} />}

      {edition && (
        <FormulaireCarte
          key={edition.id}
          controleur={edition}
          onFermer={() => setEdition(null)}
          onEnregistre={apresEnregistrement}
        />
      )}
    </div>
  );
}