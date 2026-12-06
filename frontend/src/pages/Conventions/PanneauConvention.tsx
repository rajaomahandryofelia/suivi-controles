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
  // Création lancée depuis la fiche d'un partenaire : partenaire et site déjà choisis
  prefill?: { partenaire: string; site: string };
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

type Erreurs = Partial<Record<keyof Formulaire, string>>;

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

// ---------- Étapes du formulaire ----------

const ETAPES = [
  {
    court: "Parties",
    titre: "Partenaire et site",
    aide: "Avec quel partenaire et pour quel site la convention est-elle conclue ?",
  },
  {
    court: "Montant",
    titre: "Montant et périodicité",
    aide: "Définissez la somme que le partenaire doit payer et à quelle fréquence.",
  },
  {
    court: "Dates",
    titre: "Période et signature",
    aide: "Seule la date de début est obligatoire. Les deux autres peuvent être ajoutées plus tard.",
  },
  {
    court: "Vérification",
    titre: "Vérification",
    aide: "Relisez les informations avant d'enregistrer. Vous pouvez corriger chaque bloc.",
  },
];

function verifierEtape(etape: number, f: Formulaire): Erreurs {
  const e: Erreurs = {};
  if (etape === 0) {
    if (!f.partenaire) e.partenaire = "Choisissez un partenaire.";
    if (!f.site) e.site = "Choisissez un site.";
  }
  if (etape === 1) {
    if (!(Number(f.montant_periodique) > 0)) {
      e.montant_periodique = "Indiquez un montant supérieur à 0.";
    }
  }
  if (etape === 2) {
    if (!f.date_debut) e.date_debut = "Indiquez la date de début.";
    if (f.date_debut && f.date_fin && f.date_fin < f.date_debut) {
      e.date_fin = "La date de fin doit être après la date de début.";
    }
  }
  return e;
}

function verifierTout(f: Formulaire): Erreurs {
  return ETAPES.reduce<Erreurs>((somme, _, i) => ({ ...somme, ...verifierEtape(i, f) }), {});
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

// ---------- Formulaire guidé : une étape à la fois, sans défilement de la page ----------

interface PropsAssistant {
  titre?: string;
  form: Formulaire;
  changer: (champ: keyof Formulaire, valeur: string) => void;
  partenaires: OptionPartenaire[];
  sitesProposes: OptionSite[];
  optionsIndisponibles: boolean;
  enCours: boolean;
  // Erreur renvoyée par le serveur au moment de l'enregistrement
  erreur: string;
  libelleFinal: string;
  libelleEnCours: string;
  // true = modification d'une convention existante (navigation libre entre les étapes)
  edition: boolean;
  // Étape où l'on démarre : 1 quand le partenaire et le site sont déjà choisis
  etapeDepart?: number;
  onEnregistrer: () => void;
  onAnnuler: () => void;
}

function MessageChamp({ champ, texte }: { champ: string; texte?: string }) {
  if (!texte) return null;
  return (
    <span className="conv-champ-erreur" id={`conv-err-${champ}`}>
      {texte}
    </span>
  );
}

function AssistantConvention({
  titre,
  form,
  changer,
  partenaires,
  sitesProposes,
  optionsIndisponibles,
  enCours,
  erreur,
  libelleFinal,
  libelleEnCours,
  edition,
  etapeDepart = 0,
  onEnregistrer,
  onAnnuler,
}: PropsAssistant) {
  const [etape, setEtape] = useState(etapeDepart);
  const [atteinte, setAtteinte] = useState(edition ? ETAPES.length - 1 : etapeDepart);
  const [erreurs, setErreurs] = useState<Erreurs>({});

  const racine = useRef<HTMLFormElement>(null);
  const corps = useRef<HTMLDivElement>(null);
  const titreEtape = useRef<HTMLHeadingElement>(null);
  const premierRendu = useRef(true);

  const derniere = etape === ETAPES.length - 1;

  // À chaque changement d'étape, le focus passe sur le titre de l'étape (lecteurs d'écran, clavier)
  useEffect(() => {
    if (premierRendu.current) {
      premierRendu.current = false;
      return;
    }
    titreEtape.current?.focus({ preventScroll: true });
  }, [etape]);

  // En modification, on amène le formulaire dans la zone visible, sans défiler plus que nécessaire
  useEffect(() => {
    if (!edition) return;
    racine.current?.scrollIntoView({ block: "nearest", behavior: reduit() ? "auto" : "smooth" });
  }, [edition]);

  function modifier(champ: keyof Formulaire, valeur: string) {
    changer(champ, valeur);
    setErreurs((precedent) => {
      const aEffacer: (keyof Formulaire)[] = [champ];
      if (champ === "partenaire") aEffacer.push("site");
      if (champ === "date_debut") aEffacer.push("date_fin");
      if (!aEffacer.some((c) => precedent[c])) return precedent;
      const suivant = { ...precedent };
      aEffacer.forEach((c) => delete suivant[c]);
      return suivant;
    });
  }

  function focaliserErreur() {
    window.requestAnimationFrame(() => {
      corps.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  }

  function allerA(index: number) {
    if (index > atteinte || enCours) return;
    setErreurs({});
    setEtape(index);
  }

  function precedent() {
    setErreurs({});
    setEtape((e) => Math.max(0, e - 1));
  }

  function avancer() {
    const fautes = verifierEtape(etape, form);
    setErreurs(fautes);
    if (Object.keys(fautes).length > 0) {
      focaliserErreur();
      return;
    }
    const suivante = etape + 1;
    setEtape(suivante);
    setAtteinte((m) => Math.max(m, suivante));
  }

  function soumettre(evenement: FormEvent) {
    evenement.preventDefault();
    if (enCours) return;
    if (!derniere) {
      avancer();
      return;
    }
    // Dernière étape : on revérifie tout, et on ramène sur la première étape fautive
    const premiere = ETAPES.findIndex((_, i) => Object.keys(verifierEtape(i, form)).length > 0);
    if (premiere !== -1) {
      setErreurs(verifierTout(form));
      setEtape(premiere);
      focaliserErreur();
      return;
    }
    onEnregistrer();
  }

  function liaison(champ: keyof Formulaire) {
    return {
      "aria-invalid": erreurs[champ] ? true : undefined,
      "aria-describedby": erreurs[champ] ? `conv-err-${champ}` : undefined,
    } as const;
  }

  const montant = Number(form.montant_periodique) || 0;
  const nomPartenaire = partenaires.find((p) => String(p.id) === form.partenaire)?.nom ?? "—";
  const nomSite = sitesProposes.find((s) => String(s.id) === form.site)?.nom ?? "—";
  const libellePeriodicite =
    PERIODICITES.find((p) => p.valeur === form.periodicite)?.texte ?? form.periodicite;

  return (
    <form
      ref={racine}
      className="conv-assistant"
      onSubmit={soumettre}
      onKeyDown={(e) => {
        if (edition && e.key === "Escape" && !enCours) onAnnuler();
      }}
      noValidate
    >
      {titre && <h2 className="conv-assistant-titre">{titre}</h2>}

      <ol className="conv-etapes" aria-label="Progression du formulaire">
        {ETAPES.map((et, i) => {
          const etat = i < etape ? "fait" : i === etape ? "courant" : "a-venir";
          return (
            <li
              key={et.court}
              className={`conv-etape ${etat}`}
              aria-current={i === etape ? "step" : undefined}
            >
              <button
                type="button"
                className="conv-etape-bouton"
                onClick={() => allerA(i)}
                disabled={i === etape || i > atteinte || enCours}
              >
                <span className="conv-etape-pastille" aria-hidden="true">
                  {i < etape ? (
                    <Svg taille={14} epaisseur={3}>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </Svg>
                  ) : (
                    i + 1
                  )}
                </span>
                <span className="conv-etape-libelle">{et.court}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="conv-assistant-corps" ref={corps}>
        {optionsIndisponibles && (
          <p className="conv-erreur" role="alert">
            Les partenaires et les sites n'ont pas pu être chargés. Rechargez la page.
          </p>
        )}

        <div className="conv-assistant-entete">
          <h3 ref={titreEtape} tabIndex={-1}>
            {ETAPES[etape].titre}
          </h3>
          <p>{ETAPES[etape].aide}</p>
        </div>

        {etape === 0 && (
          <div className="conv-assistant-champs" key="parties">
            <label className="conv-champ">
              <span>
                Partenaire <b className="conv-requis" aria-hidden="true">*</b>
              </span>
              <select
                value={form.partenaire}
                onChange={(e) => modifier("partenaire", e.target.value)}
                disabled={enCours}
                aria-required="true"
                {...liaison("partenaire")}
              >
                <option value="">Choisir…</option>
                {partenaires.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nom}
                  </option>
                ))}
              </select>
              <MessageChamp champ="partenaire" texte={erreurs.partenaire} />
            </label>

            <label className="conv-champ">
              <span>
                Site <b className="conv-requis" aria-hidden="true">*</b>
              </span>
              <select
                value={form.site}
                onChange={(e) => modifier("site", e.target.value)}
                disabled={!form.partenaire || enCours}
                aria-required="true"
                {...liaison("site")}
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
              <MessageChamp champ="site" texte={erreurs.site} />
            </label>

            <p className="conv-legende-requis">
              <span className="conv-requis" aria-hidden="true">*</span> Champ obligatoire
            </p>
          </div>
        )}

        {etape === 1 && (
          <div className="conv-assistant-champs" key="montant">
            <label className="conv-champ">
              <span>
                Montant à payer <b className="conv-requis" aria-hidden="true">*</b>
              </span>
              <div className={`conv-saisie-suffixe${erreurs.montant_periodique ? " invalide" : ""}`}>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1000"
                  value={form.montant_periodique}
                  onChange={(e) => modifier("montant_periodique", e.target.value)}
                  placeholder="1000000"
                  disabled={enCours}
                  aria-required="true"
                  {...liaison("montant_periodique")}
                />
                <span aria-hidden="true">Ar</span>
              </div>
              {montant > 0 ? (
                <small>{formaterAr(montant)} à chaque échéance</small>
              ) : (
                <small>Somme due à chaque échéance.</small>
              )}
              <MessageChamp champ="montant_periodique" texte={erreurs.montant_periodique} />
            </label>

            <fieldset className="conv-choix-groupe">
              <legend>Périodicité</legend>
              <div className="conv-choix-liste">
                {PERIODICITES.map((p) => (
                  <label key={p.valeur} className="conv-choix">
                    <input
                      type="radio"
                      name="conv-periodicite"
                      value={p.valeur}
                      checked={form.periodicite === p.valeur}
                      onChange={() => modifier("periodicite", p.valeur)}
                      disabled={enCours}
                    />
                    <span>{p.texte}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <p className="conv-legende-requis">
              <span className="conv-requis" aria-hidden="true">*</span> Champ obligatoire
            </p>
          </div>
        )}

        {etape === 2 && (
          <div className="conv-assistant-champs dates" key="dates">
            <label className="conv-champ">
              <span>
                Date de début <b className="conv-requis" aria-hidden="true">*</b>
              </span>
              <input
                type="date"
                value={form.date_debut}
                onChange={(e) => modifier("date_debut", e.target.value)}
                disabled={enCours}
                aria-required="true"
                {...liaison("date_debut")}
              />
              <MessageChamp champ="date_debut" texte={erreurs.date_debut} />
            </label>

            <label className="conv-champ">
              <span>Date de fin</span>
              <input
                type="date"
                value={form.date_fin}
                min={form.date_debut || undefined}
                onChange={(e) => modifier("date_fin", e.target.value)}
                disabled={enCours}
                {...liaison("date_fin")}
              />
              <small>Nécessaire pour générer les échéances.</small>
              <MessageChamp champ="date_fin" texte={erreurs.date_fin} />
            </label>

            <label className="conv-champ">
              <span>Date de signature</span>
              <input
                type="date"
                value={form.date_signature}
                onChange={(e) => modifier("date_signature", e.target.value)}
                disabled={enCours}
              />
              <small>Nécessaire pour activer la convention.</small>
            </label>

            <p className="conv-legende-requis">
              <span className="conv-requis" aria-hidden="true">*</span> Champ obligatoire
            </p>
          </div>
        )}

        {etape === 3 && (
          <div className="conv-recap" key="verification">
            <section className="conv-recap-bloc" aria-label="Partenaire et site">
              <header>
                <h4>Partenaire et site</h4>
                <button type="button" className="conv-lien" onClick={() => allerA(0)} disabled={enCours}>
                  Modifier
                </button>
              </header>
              <dl>
                <div>
                  <dt>Partenaire</dt>
                  <dd>{nomPartenaire}</dd>
                </div>
                <div>
                  <dt>Site</dt>
                  <dd>{nomSite}</dd>
                </div>
              </dl>
            </section>

            <section className="conv-recap-bloc" aria-label="Montant et périodicité">
              <header>
                <h4>Montant et périodicité</h4>
                <button type="button" className="conv-lien" onClick={() => allerA(1)} disabled={enCours}>
                  Modifier
                </button>
              </header>
              <dl>
                <div>
                  <dt>Montant</dt>
                  <dd>{formaterAr(montant)}</dd>
                </div>
                <div>
                  <dt>Périodicité</dt>
                  <dd>{libellePeriodicite}</dd>
                </div>
              </dl>
            </section>

            <section className="conv-recap-bloc" aria-label="Période et signature">
              <header>
                <h4>Période et signature</h4>
                <button type="button" className="conv-lien" onClick={() => allerA(2)} disabled={enCours}>
                  Modifier
                </button>
              </header>
              <dl>
                <div>
                  <dt>Début</dt>
                  <dd>{formaterDate(form.date_debut)}</dd>
                </div>
                <div>
                  <dt>Fin</dt>
                  <dd>{form.date_fin ? formaterDate(form.date_fin) : "Non renseignée"}</dd>
                </div>
                <div>
                  <dt>Signature</dt>
                  <dd>{form.date_signature ? formaterDate(form.date_signature) : "Non renseignée"}</dd>
                </div>
              </dl>
            </section>

            {!form.date_fin && (
              <p className="conv-recap-note">
                Sans date de fin, les échéances ne pourront pas être générées.
              </p>
            )}
            {!form.date_signature && (
              <p className="conv-recap-note">
                Sans date de signature, la convention ne pourra pas être activée.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="conv-assistant-pied">
        {erreur && (
          <p className="conv-erreur" role="alert">
            {erreur}
          </p>
        )}
        <div className="conv-assistant-actions">
          <button type="button" className="conv-bouton secondaire" onClick={onAnnuler} disabled={enCours}>
            Annuler
          </button>
          <span className="conv-assistant-espace" aria-hidden="true" />
          {etape > 0 && (
            <button type="button" className="conv-bouton secondaire" onClick={precedent} disabled={enCours}>
              Précédent
            </button>
          )}
          <button type="submit" className="conv-bouton" disabled={enCours}>
            {derniere ? (enCours ? libelleEnCours : libelleFinal) : "Suivant"}
          </button>
        </div>
      </div>
    </form>
  );
}

// ---------- Composant principal (Création en Modale / Détail sur page façon Contrôleurs) ----------

export default function PanneauConvention({
  convention,
  partenaires,
  sites,
  optionsIndisponibles,
  prefill,
  ongletInitial = "details",
  onFermer,
  onActualiser,
  onCree,
}: Props) {
  const [retournee, setRetournee] = useState(false);
  const [form, setForm] = useState<Formulaire>(convention ? depuis(convention) : { ...VIDE, ...prefill });
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [confirmerSuppression, setConfirmerSuppression] = useState(false);

  // Face visible : le détail (recto) ou les échéances (verso, derrière le détail)
  const [face, setFace] = useState<"details" | "echeances">(
    convention && ongletInitial === "echeances" ? "echeances" : "details"
  );
  const idConvention = convention?.id;

  // Si on arrive par « Paiements » (ou par l'île des arriérés), on retourne la carte
  useEffect(() => {
    if (idConvention !== undefined) {
      setFace(ongletInitial === "echeances" ? "echeances" : "details");
    }
  }, [idConvention, ongletInitial]);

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

  async function enregistrer() {
    setErreur("");
    setMessage("");

    // Filet de sécurité : le formulaire par étapes a déjà vérifié chaque champ
    const premiereFaute = Object.values(verifierTout(form))[0];
    if (premiereFaute) {
      setErreur(premiereFaute);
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
        setFace("echeances");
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

  // ---------- Mode création (dans Modale) ----------
  if (!convention) {
    return (
      <AssistantConvention
        form={form}
        changer={changer}
        partenaires={partenaires}
        sitesProposes={sitesProposes}
        optionsIndisponibles={optionsIndisponibles}
        enCours={enCours}
        erreur={erreur}
        libelleFinal="Créer la convention"
        libelleEnCours="Création…"
        edition={false}
        etapeDepart={prefill?.partenaire && prefill?.site ? 1 : 0}
        onEnregistrer={() => void enregistrer()}
        onAnnuler={onFermer}
      />
    );
  }

  // ---------- Mode détail sur la page (identique à Contrôleurs / Sites / Rapports / NC / Incidents) ----------
  const arrieres = Number(convention.arrieres) || 0;
  const alerte = arrieres > 0 || convention.statut === "EXPIREE";

  const rectoDetail = (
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

        {!retournee && erreur && (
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
                    <button
                      type="button"
                      className="sit-btn-annuler"
                      onClick={() => setFace("echeances")}
                      disabled={enCours}
                    >
                      Échéances et paiements
                    </button>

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
            <AssistantConvention
              titre={`Modifier ${convention.reference}`}
              form={form}
              changer={changer}
              partenaires={partenaires}
              sitesProposes={sitesProposes}
              optionsIndisponibles={optionsIndisponibles}
              enCours={enCours}
              erreur={erreur}
              libelleFinal="Enregistrer les modifications"
              libelleEnCours="Enregistrement…"
              edition
              onEnregistrer={() => void enregistrer()}
              onAnnuler={() => {
                setErreur("");
                setRetournee(false);
              }}
            />
          )}
        </div>
      </div>

    </article>
  );

  // Verso : les échéances et paiements, derrière le détail
  const versoEcheances = (
    <>
      <div className="conv-verso-barre">
        <button type="button" className="conv-bouton secondaire" onClick={() => setFace("details")}>
          <Svg taille={16} epaisseur={2.6}>
            <path d="M15 6l-6 6 6 6" />
          </Svg>
          Retour au détail
        </button>
        <div className="conv-verso-titre">
          <strong>{convention.partenaire_nom}</strong>
          <span>{convention.reference}</span>
        </div>
      </div>

      <div id="conv-echeances" className="sit-detail-onglets conv-verso-contenu">
        <EcheancesConvention convention={convention} onActualiser={onActualiser} />
      </div>
    </>
  );

  return (
    <div className={`conv-flip${face === "echeances" ? " retourne" : ""}`}>
      <div className="conv-flip-inner">
        <div className="conv-flip-face conv-flip-recto">{rectoDetail}</div>
        <div className="conv-flip-face conv-flip-verso">{versoEcheances}</div>
      </div>
    </div>
  );
}