import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import client from "../../api/client";
import { messageErreur } from "./apiOutils";
import EcheancesConvention from "./EcheancesConvention";
import { PERIODICITES, formaterAr, formaterDate } from "./typesConventions";
import type {
  Convention,
  OptionPartenaire,
  OptionSite,
  StatutConvention,
} from "./typesConventions";

interface Props {
  // null = création d'une nouvelle convention (dans Modale)
  convention: Convention | null;
  partenaires: OptionPartenaire[];
  sites: OptionSite[];
  optionsIndisponibles: boolean;
  ongletInitial?: "details" | "echeances";
  onFermer: () => void;
  onActualiser: () => Promise<void>;
  onCree: (id: number) => void;
}

interface Formulaire {
  partenaire: string;
  site: string;
  montant_periodique: string;
  periodicite: string;
  date_debut: string;
  date_fin: string;
  date_signature: string;
}

const VIDE: Formulaire = {
  partenaire: "",
  site: "",
  montant_periodique: "",
  periodicite: "MENSUELLE",
  date_debut: "",
  date_fin: "",
  date_signature: "",
};

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function initiales(nom: string): string {
  const mots = nom.trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return `${mots[0].charAt(0)}${mots[1].charAt(0)}`.toUpperCase();
}

function depuis(c: Convention): Formulaire {
  return {
    partenaire: String(c.partenaire),
    site: String(c.site),
    montant_periodique: String(Math.round(Number(c.montant_periodique))),
    periodicite: c.periodicite,
    date_debut: c.date_debut,
    date_fin: c.date_fin ?? "",
    date_signature: c.date_signature ?? "",
  };
}

const ACTIONS_STATUT: Record<
  StatutConvention,
  { statut: StatutConvention; texte: string; danger?: boolean }[]
> = {
  BROUILLON: [{ statut: "ENVOYEE", texte: "Marquer comme envoyée" }],
  ENVOYEE: [{ statut: "ACTIVE", texte: "Activer la convention" }],
  ACTIVE: [
    { statut: "SUSPENDUE", texte: "Suspendre" },
    { statut: "EXPIREE", texte: "Marquer comme expirée", danger: true },
  ],
  SUSPENDUE: [
    { statut: "ACTIVE", texte: "Réactiver" },
    { statut: "EXPIREE", texte: "Marquer comme expirée", danger: true },
  ],
  EXPIREE: [],
};

function verifier(f: Formulaire): string {
  if (!f.partenaire) return "Choisissez un partenaire.";
  if (!f.site) return "Choisissez un site.";
  if (!(Number(f.montant_periodique) > 0)) return "Indiquez un montant supérieur à 0.";
  if (!f.date_debut) return "Indiquez la date de début.";
  if (f.date_fin && f.date_fin < f.date_debut) {
    return "La date de fin doit être après la date de début.";
  }
  return "";
}

function Svg({ taille = 20, epaisseur = 2, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
  return (
    <svg
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={epaisseur}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const IconeSite = () => (
  <Svg>
    <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </Svg>
);

const IconeCalendrier = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="16" rx="3" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </Svg>
);

const IconeSignature = () => (
  <Svg>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </Svg>
);

// ---------- Anneau SVG du taux de paiement (identique .ctl-anneau) ----------

function AnneauPaiement({ convention }: { convention: Convention }) {
  const R = 36;
  const C = 2 * Math.PI * R;
  const totalDu = Number(convention.total_du) || 0;
  const totalPaye = Number(convention.total_paye) || 0;
  const arrieres = Number(convention.arrieres) || 0;
  const ratio = totalDu > 0 ? Math.min(1, Math.max(0, totalPaye / totalDu)) : 0;
  const pourcent = Math.round(ratio * 100);
  const alerte = arrieres > 0 || convention.statut === "EXPIREE";
  const style = { "--c": C, "--off": C * (1 - ratio) } as CSSProperties;

  return (
    <div
      className={`sit-anneau${alerte ? " sit-anneau-alerte" : ""}`}
      role="img"
      aria-label={`${pourcent} % du total dû payé`}
    >
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle className="sit-anneau-piste" cx="44" cy="44" r={R} />
        <circle className="sit-anneau-arc" cx="44" cy="44" r={R} style={style} />
      </svg>
      <div className="sit-anneau-texte" aria-hidden="true">
        <b>{pourcent}%</b>
        <span>payé</span>
      </div>
    </div>
  );
}

// ---------- Carte 3D en verre (identique à CarteVerre dans ListeControleurs) ----------

function CarteVerreConvention({ convention }: { convention: Convention }) {
  const cv = useRef<HTMLDivElement>(null);
  const arrieres = Number(convention.arrieres) || 0;
  const alerte = arrieres > 0 || convention.statut === "EXPIREE";

  function bouger(e: ReactPointerEvent<HTMLDivElement>) {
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

  function quitter() {
    const el = cv.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--mx", "30%");
    el.style.setProperty("--my", "0%");
  }

  return (
    <div className="sit-cv-scene" onPointerMove={bouger} onPointerLeave={quitter}>
      <div ref={cv} className={`sit-cv${alerte ? " sit-cv-alerte" : ""}`}>
        <span className="sit-cv-reflet" aria-hidden="true" />

        <div className="sit-cv-haut">
          <span className="sit-cv-titre">Convention</span>
          <span className={`conv-badge ${convention.statut.toLowerCase()}`}>
            {convention.statut_libelle}
          </span>
        </div>

        <div className="sit-cv-milieu">
          <div className="sit-cv-champs">
            <div>
              <small>Référence</small>
              <strong>{convention.reference}</strong>
            </div>
            <div>
              <small>Arriérés</small>
              <strong style={arrieres > 0 ? { color: "var(--spg-rouge-texte)" } : undefined}>
                {arrieres > 0 ? formaterAr(convention.arrieres) : "Aucun"}
              </strong>
            </div>
          </div>
          <AnneauPaiement convention={convention} />
        </div>

        <div className="sit-cv-bas">
          <div>
            <small>Total dû</small>
            <strong>{formaterAr(convention.total_du)}</strong>
          </div>
          <div>
            <small>Total payé</small>
            <strong>{formaterAr(convention.total_paye)}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Composant principal (Création en Modale / Détail sur page façon Contrôleurs) ----------

export default function PanneauConvention({
  convention,
  partenaires,
  sites,
  optionsIndisponibles,
  ongletInitial = "details",
  onFermer,
  onActualiser,
  onCree,
}: Props) {
  const [retournee, setRetournee] = useState(false);
  const [form, setForm] = useState<Formulaire>(convention ? depuis(convention) : VIDE);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [confirmerSuppression, setConfirmerSuppression] = useState(false);

  // Si on vient du bouton « Paiements » d'une carte, on descend doucement sur les échéances
  useEffect(() => {
    if (convention && ongletInitial === "echeances") {
      const el = document.getElementById("conv-echeances");
      el?.scrollIntoView({ behavior: reduit() ? "auto" : "smooth", block: "start" });
    }
  }, [convention, ongletInitial]);

  const sitesProposes = useMemo(() => {
    if (!form.partenaire) return [];
    const sansLien = sites.every((s) => s.partenaire === undefined);
    return sansLien ? sites : sites.filter((s) => s.partenaire === Number(form.partenaire));
  }, [sites, form.partenaire]);

  function changer(champ: keyof Formulaire, valeur: string) {
    setForm((precedent) => {
      const suivant = { ...precedent, [champ]: valeur };
      if (champ === "partenaire") suivant.site = "";
      return suivant;
    });
  }

  async function enregistrer(evenement: FormEvent) {
    evenement.preventDefault();
    setErreur("");
    setMessage("");
    const faute = verifier(form);
    if (faute) {
      setErreur(faute);
      return;
    }

    const corps = {
      partenaire: Number(form.partenaire),
      site: Number(form.site),
      montant_periodique: form.montant_periodique,
      periodicite: form.periodicite,
      date_debut: form.date_debut,
      date_fin: form.date_fin || null,
      date_signature: form.date_signature || null,
    };

    setEnCours(true);
    try {
      if (convention) {
        await client.patch(`/conventions/conventions/${convention.id}/`, corps);
        await onActualiser();
        setRetournee(false);
        setMessage("Convention modifiée.");
      } else {
        const reponse = await client.post<Convention>("/conventions/conventions/", corps);
        await onActualiser();
        onCree(reponse.data.id);
      }
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnCours(false);
    }
  }

  async function changerStatut(statut: StatutConvention) {
    if (!convention) return;
    setErreur("");
    setMessage("");
    setEnCours(true);
    try {
      await client.post(`/conventions/conventions/${convention.id}/changer-statut/`, { statut });
      await onActualiser();
      setMessage("Statut mis à jour.");
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnCours(false);
    }
  }

  async function genererEcheances() {
    if (!convention) return;
    setErreur("");
    setMessage("");
    setEnCours(true);
    try {
      const reponse = await client.post<{ creees: number }>(
        `/conventions/conventions/${convention.id}/generer-echeances/`
      );
      await onActualiser();
      if (reponse.data.creees > 0) {
        setMessage(`${reponse.data.creees} échéance(s) créée(s).`);
        document
          .getElementById("conv-echeances")
          ?.scrollIntoView({ behavior: reduit() ? "auto" : "smooth", block: "start" });
      } else {
        setMessage("Toutes les échéances existent déjà.");
      }
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnCours(false);
    }
  }

  async function supprimer() {
    if (!convention) return;
    setErreur("");
    setEnCours(true);
    try {
      await client.delete(`/conventions/conventions/${convention.id}/`);
      await onActualiser();
      onFermer();
    } catch (e) {
      setErreur(messageErreur(e));
      setConfirmerSuppression(false);
    } finally {
      setEnCours(false);
    }
  }

  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  const formulaireChamps = (
    <>
      {optionsIndisponibles && (
        <p className="conv-erreur" style={{ gridColumn: "1 / -1" }}>
          Les partenaires et les sites n'ont pas pu être chargés. Rechargez la page.
        </p>
      )}

      <p className="conv-legende-requis">
        <span className="conv-requis" aria-hidden="true">*</span> Champs obligatoires
      </p>

      <fieldset className="conv-groupe">
        <legend>Partenaire et site</legend>

        <label>
          <span>
            Partenaire <b className="conv-requis" aria-hidden="true">*</b>
          </span>
          <select
            value={form.partenaire}
            onChange={(e) => changer("partenaire", e.target.value)}
            disabled={enCours}
            aria-required="true"
          >
            <option value="">Choisir…</option>
            {partenaires.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>
            Site <b className="conv-requis" aria-hidden="true">*</b>
          </span>
          <select
            value={form.site}
            onChange={(e) => changer("site", e.target.value)}
            disabled={!form.partenaire || enCours}
            aria-required="true"
          >
            <option value="">
              {form.partenaire ? "Choisir…" : "Choisissez d'abord un partenaire"}
            </option>
            {sitesProposes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nom}
              </option>
            ))}
          </select>
          {form.partenaire && sitesProposes.length === 0 && (
            <small>Ce partenaire n'a aucun site : rattachez-en un depuis la page Sites.</small>
          )}
        </label>
      </fieldset>

      <fieldset className="conv-groupe">
        <legend>Montant et périodicité</legend>

        <label>
          <span>
            Montant à payer (Ar) <b className="conv-requis" aria-hidden="true">*</b>
          </span>
          <input
            type="number"
            min="0"
            step="1000"
            value={form.montant_periodique}
            onChange={(e) => changer("montant_periodique", e.target.value)}
            placeholder="1000000"
            disabled={enCours}
            aria-required="true"
          />
        </label>

        <label>
          <span>Périodicité</span>
          <select value={form.periodicite} onChange={(e) => changer("periodicite", e.target.value)} disabled={enCours}>
            {PERIODICITES.map((p) => (
              <option key={p.valeur} value={p.valeur}>
                {p.texte}
              </option>
            ))}
          </select>
        </label>
      </fieldset>

      <fieldset className="conv-groupe conv-groupe-dates">
        <legend>Dates</legend>

        <label>
          <span>
            Date de début <b className="conv-requis" aria-hidden="true">*</b>
          </span>
          <input
            type="date"
            value={form.date_debut}
            onChange={(e) => changer("date_debut", e.target.value)}
            disabled={enCours}
            aria-required="true"
          />
        </label>

        <label>
          <span>Date de fin</span>
          <input type="date" value={form.date_fin} onChange={(e) => changer("date_fin", e.target.value)} disabled={enCours} />
          <small>Nécessaire pour générer les échéances.</small>
        </label>

        <label>
          <span>Date de signature</span>
          <input
            type="date"
            value={form.date_signature}
            onChange={(e) => changer("date_signature", e.target.value)}
            disabled={enCours}
          />
          <small>Nécessaire pour activer la convention.</small>
        </label>
      </fieldset>
    </>
  );

  // ---------- Mode création (dans Modale) ----------
  if (!convention) {
    return (
      <form className={`sit-modale-in${enCours ? " sit-occupe" : ""}`} onSubmit={enregistrer}>
        <div className="sit-contenu">
          {erreur && (
            <p className="conv-erreur" role="alert">
              {erreur}
            </p>
          )}
          <div className="conv-formulaire conv-dos">{formulaireChamps}</div>
        </div>
        <div className="sit-pied">
          <div className="sit-pied-boutons">
            <button type="button" className="bouton secondaire" onClick={onFermer} disabled={enCours}>
              Annuler
            </button>
            <button type="submit" className="bouton" disabled={enCours}>
              {enCours ? "Enregistrement…" : "Créer la convention"}
            </button>
          </div>
        </div>
      </form>
    );
  }

  // ---------- Mode détail sur la page (identique à Contrôleurs / Sites / Rapports / NC / Incidents) ----------
  const arrieres = Number(convention.arrieres) || 0;
  const alerte = arrieres > 0 || convention.statut === "EXPIREE";

  return (
    <article
      className={`sit-detail${alerte ? " sit-detail-alerte" : ""}${enCours ? " sit-occupe" : ""}`}
      onPointerMove={suivre}
    >
      <div className="sit-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`sit-goutte sit-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche : Identité, Stats, Infos (identique .ctl-detail-infos) */}
      <div className="sit-detail-infos">
        <div className="sit-profil">
          <span className="spg-photo" aria-hidden="true">
            {initiales(convention.partenaire_nom)}
          </span>
          <div>
            <h1>{convention.partenaire_nom}</h1>
            <p>{convention.reference}</p>
            <span className={`conv-badge ${convention.statut.toLowerCase()}`}>
              {convention.statut_libelle}
            </span>
          </div>
        </div>

        {erreur && (
          <p className="conv-erreur" role="alert">
            {erreur}
          </p>
        )}
        {message && <p className="conv-succes" role="status">{message}</p>}

        <dl className="sit-stats">
          <div className="sit-stat">
            <dt>Montant</dt>
            <dd>
              {formaterAr(convention.montant_periodique)}{" "}
              <small style={{ fontSize: "12px", fontWeight: 600, color: "var(--spg-txt2)" }}>
                {convention.periodicite_libelle.toLowerCase()}
              </small>
            </dd>
          </div>
          <div className="sit-stat">
            <dt>Total dû</dt>
            <dd>{formaterAr(convention.total_du)}</dd>
          </div>
          <div className="sit-stat">
            <dt>Total payé</dt>
            <dd>{formaterAr(convention.total_paye)}</dd>
          </div>
        </dl>

        <div className="sit-contacts">
          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconeSite />
            </span>
            <div className="sit-contact-corps">
              <small>Site concerné</small>
              <strong>{convention.site_nom}</strong>
            </div>
          </div>

          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconeCalendrier />
            </span>
            <div className="sit-contact-corps">
              <small>Période</small>
              <strong>
                {formaterDate(convention.date_debut)} → {formaterDate(convention.date_fin)}
              </strong>
            </div>
          </div>

          <div className="sit-contact">
            <span className="sit-contact-icone">
              <IconeSignature />
            </span>
            <div className="sit-contact-corps">
              <small>Signée le</small>
              <strong>{formaterDate(convention.date_signature)}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Colonne droite : Carte 3D qui pivote pour Modifier + Actions (identique .ctl-detail-carte) */}
      <div className="sit-detail-carte">
        <div className="conv-vue" key={retournee ? "edition" : "lecture"}>
          {!retournee && (
            <>
            <CarteVerreConvention convention={convention} />

            <div className="conv-actions-bloc">
              {ACTIONS_STATUT[convention.statut].length > 0 && (
                <section aria-label="Changer le statut">
                  <div className="sit-detail-actions">
                    {ACTIONS_STATUT[convention.statut].map((a) => (
                      <button
                        key={a.statut}
                        type="button"
                        className={a.danger ? "sit-btn-annuler sit-btn-danger" : "sit-btn-enregistrer"}
                        onClick={() => changerStatut(a.statut)}
                        disabled={enCours}
                      >
                        {a.texte}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section aria-label="Gestion de la convention">
                <div className="sit-detail-actions">
                  {convention.statut !== "EXPIREE" && (
                    <button
                      type="button"
                      className="sit-btn-annuler"
                      onClick={genererEcheances}
                      disabled={enCours}
                    >
                      Générer les échéances
                    </button>
                  )}

                  <button
                    type="button"
                    className="sit-btn-enregistrer"
                    onClick={() => {
                      setForm(depuis(convention));
                      setErreur("");
                      setMessage("");
                      setRetournee(true);
                    }}
                    disabled={enCours}
                  >
                    Modifier
                  </button>
                </div>
              </section>

              {convention.statut === "BROUILLON" && (
                <section className="conv-zone-danger" aria-label="Suppression de la convention">
                  {confirmerSuppression ? (
                    <div className="sit-confirmation-bloc">
                      <p>Supprimer définitivement {convention.reference} ?</p>
                      <div className="sit-detail-actions">
                        <button
                          type="button"
                          className="sit-btn-annuler"
                          onClick={() => setConfirmerSuppression(false)}
                          disabled={enCours}
                        >
                          Non
                        </button>
                        <button
                          type="button"
                          className="sit-btn-annuler sit-btn-danger"
                          onClick={supprimer}
                          disabled={enCours}
                        >
                          Oui, supprimer
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="sit-btn-annuler sit-btn-danger"
                      onClick={() => setConfirmerSuppression(true)}
                      disabled={enCours}
                    >
                      Supprimer
                    </button>
                  )}
                </section>
              )}
            </div>
            </>
          )}

          {retournee && (
            <form
              className="conv-formulaire conv-dos"
              onSubmit={enregistrer}
              onKeyDown={(e) => e.key === "Escape" && !enCours && setRetournee(false)}
            >
              <h2 style={{ gridColumn: "1 / -1", margin: 0, fontSize: "1.15rem", fontWeight: 800 }}>
                Modifier {convention.reference}
              </h2>
              {formulaireChamps}
              <div className="conv-boutons plein" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="sit-btn-annuler"
                  onClick={() => setRetournee(false)}
                  disabled={enCours}
                >
                  Annuler
                </button>
                <button type="submit" className="sit-btn-enregistrer" disabled={enCours}>
                  {enCours ? "Enregistrement…" : "Enregistrer"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Plaque basse pleine largeur : Échéances et paiements */}
      <div id="conv-echeances" className="sit-detail-onglets">
        <EcheancesConvention convention={convention} onActualiser={onActualiser} />
      </div>
    </article>
  );
}