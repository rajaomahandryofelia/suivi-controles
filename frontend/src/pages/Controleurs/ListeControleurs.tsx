import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, CSSProperties, FormEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import api from "../../api/client";
import BoutonRetour from "../../components/BoutonRetour";
import MakiMascotte from "../../maki/MakiMascotte";
import ConfirmationEnregistrement from "../../components/ConfirmationEnregistrement";
import { BarreProgression } from "../../components/joge/Progression";
import type { Utilisateur } from "../../types";
import { extraireListe, formaterDate } from "../outilsListe";
import { nomAffiche } from "../tableau-de-bord/outils";
import "../Liste.css";
import "./ListeControleurs.css";
import "./ListeControleursAjouts.css";
import "./ListeControleursDetail.css";
import "./ListeControleursFond.css";

interface Carte {
  numero: string;
  date_delivrance: string;
  date_expiration: string;
}

type Controleur = Utilisateur & {
  photo?: string | null;
  date_joined?: string;
  nombre_missions?: number;
  carte_professionnelle?: Carte | null;
};

type EtatCarte = "valide" | "bientot" | "expiree" | "aucune";
type Filtre = "tous" | "surveiller" | "valides" | "sans";

const FILTRES: { id: Filtre; libelle: string }[] = [
  { id: "tous", libelle: "Tous" },
  { id: "surveiller", libelle: "À surveiller" },
  { id: "valides", libelle: "Valides" },
  { id: "sans", libelle: "Sans carte" },
];

const JOURS_ALERTE = 30;

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function etatDeLaCarte(carte?: Carte | null): { etat: EtatCarte; jours: number | null } {
  if (!carte) return { etat: "aucune", jours: null };
  const aujourdhui = new Date(new Date().toLocaleDateString("sv-SE"));
  const expiration = new Date(carte.date_expiration);
  const jours = Math.round((expiration.getTime() - aujourdhui.getTime()) / 86400000);
  if (jours < 0) return { etat: "expiree", jours };
  if (jours <= JOURS_ALERTE) return { etat: "bientot", jours };
  return { etat: "valide", jours };
}

/** Jours restants et part de validité restante (pour l'anneau de la carte). */
function infosCarte(carte?: Carte | null) {
  const { etat, jours } = etatDeLaCarte(carte);
  let ratio = 0;
  if (carte && jours !== null) {
    const total = Math.max(
      1,
      Math.round((new Date(carte.date_expiration).getTime() - new Date(carte.date_delivrance).getTime()) / 86400000)
    );
    ratio = Math.min(1, Math.max(0, jours / total));
  }
  return { etat, jours, ratio };
}

const LIBELLES: Record<EtatCarte, string> = {
  valide: "Valide",
  bientot: "Expire bientôt",
  expiree: "Expirée",
  aucune: "Aucune carte",
};

const GROUPES: { id: string; titre: string; etats: EtatCarte[] }[] = [
  { id: "surveiller", titre: "À surveiller", etats: ["expiree", "bientot"] },
  { id: "valides", titre: "Valides", etats: ["valide"] },
  { id: "sans", titre: "Sans carte", etats: ["aucune"] },
];

function libelleCourt(etat: EtatCarte, jours: number | null): string {
  if (etat === "valide") return "Valide";
  if (etat === "expiree") return "Expirée";
  if (etat === "bientot") return jours === 0 ? "Aujourd'hui" : `J-${jours}`;
  return "Sans carte";
}

function initialesDe(u: Utilisateur): string {
  const prenom = (u.first_name || u.username || "?").charAt(0);
  const nom = (u.last_name || "").charAt(0);
  return `${prenom}${nom}`.toUpperCase();
}

// ---------- Icônes ----------

function Svg({ taille = 18, epaisseur = 2, children }: { taille?: number; epaisseur?: number; children: ReactNode }) {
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

const IconeRecherche = () => (
  <Svg>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </Svg>
);

const IconeMail = () => (
  <Svg taille={20}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M4 7.5l8 6 8-6" />
  </Svg>
);

const IconeTel = () => (
  <Svg taille={20}>
    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />
  </Svg>
);

const IconeCarteVide = () => (
  <Svg taille={34} epaisseur={1.8}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M3 10h18M7 15h4" />
  </Svg>
);

/** Une forme différente par état : le statut ne repose jamais sur la couleur seule. */
function IconeEtat({ etat, taille = 14 }: { etat: EtatCarte; taille?: number }) {
  return (
    <Svg taille={taille} epaisseur={2.6}>
      {etat === "valide" && <path d="M5 12.5l4.5 4.5L19 7.5" />}
      {etat === "bientot" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {etat === "expiree" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9 9l6 6M15 9l-6 6" />
        </>
      )}
      {etat === "aucune" && <path d="M6 12h12" />}
    </Svg>
  );
}

// ---------- Photo (ou initiales) ----------

/** Rend absolue une URL de photo renvoyée par l'API (ex. /media/...). */
function urlPhoto(p?: string | null): string {
  if (!p) return "";
  if (/^(https?:|blob:|data:)/.test(p)) return p;
  const base = String(api.defaults.baseURL ?? "");
  const origine = /^https?:/.test(base) ? new URL(base).origin : "";
  return origine + (p.startsWith("/") ? p : `/${p}`);
}

/** Recadre au centre en carré et réduit : photo légère, bien centrée dans le rond. */
async function versCarre(fichier: File, cote = 512): Promise<Blob> {
  const bmp = await createImageBitmap(fichier);
  const min = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = cote;
  canvas.getContext("2d")!.drawImage(bmp, (bmp.width - min) / 2, (bmp.height - min) / 2, min, min, 0, 0, cote, cote);
  bmp.close();
  return new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error("canvas"))), "image/jpeg", 0.88));
}

function Photo({ c }: { c: Controleur }) {
  // On retient l'adresse en échec : une nouvelle photo sera réessayée
  const [echec, setEchec] = useState("");
  const src = urlPhoto(c.photo);

  return (
    <span className="ctl-photo" aria-hidden="true">
      {src && src !== echec ? <img src={src} alt="" onError={() => setEchec(src)} /> : initialesDe(c)}
    </span>
  );
}

// ---------- Rond photo modifiable (page détail) ----------

const TAILLE_MAX_PHOTO = 10 * 1024 * 1024; // 10 Mo avant recadrage (l'envoi, lui, fait ~100 Ko)

function PhotoModifiable({ c, onEnregistre }: { c: Controleur; onEnregistre: () => Promise<void> }) {
  const [apercu, setApercu] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  // Libère l'aperçu quand il change ou quand on quitte la page
  useEffect(() => {
    if (!apercu) return;
    return () => URL.revokeObjectURL(apercu);
  }, [apercu]);

  async function choisir(e: ChangeEvent<HTMLInputElement>) {
    const fichier = e.target.files?.[0];
    e.target.value = ""; // permet de rechoisir le même fichier
    if (!fichier) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(fichier.type)) {
      setErreur("Choisissez une image JPG, PNG ou WebP.");
      return;
    }
    if (fichier.size > TAILLE_MAX_PHOTO) {
      setErreur("L'image dépasse 10 Mo.");
      return;
    }

    setErreur("");
    setEnCours(true);
    try {
      const image = await versCarre(fichier);
      setApercu(URL.createObjectURL(image));

      const donnees = new FormData();
      donnees.append("photo", image, "photo.jpg");
      // Pas de Content-Type écrit à la main : le navigateur ajoute le boundary tout seul
      await api.post(`/auth/controleurs/${c.id}/photo/`, donnees, {
        headers: { "Content-Type": undefined },
      });
      await onEnregistre();
      setApercu(""); // la vraie photo du serveur prend le relais
    } catch (err) {
      setApercu("");
      const donnees = (err as { response?: { data?: { photo?: unknown } } }).response?.data;
      const detail = Array.isArray(donnees?.photo) ? String(donnees?.photo[0]) : "";
      setErreur(detail || "La photo n'a pas pu être enregistrée.");
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="ctl-photo-bloc">
      <label className={`ctl-photo-choix${enCours ? " occupe" : ""}`} title="Changer la photo">
        <Photo c={apercu ? { ...c, photo: apercu } : c} />
        <span className="ctl-photo-icone" aria-hidden="true">
          <Svg taille={18}>
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </Svg>
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={choisir}
          disabled={enCours}
          aria-label={`Changer la photo de ${nomAffiche(c)}`}
        />
      </label>
      {!erreur && <BarreProgression actif={enCours} />}
      {erreur && (
        <p className="ctl-erreur-texte" role="alert">
          {erreur}
        </p>
      )}
    </div>
  );
}

// ---------- Badge cliquable ----------

function Rond({ c, rang }: { c: Controleur; rang: number }) {
  const { etat, jours } = etatDeLaCarte(c.carte_professionnelle);

  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link
        to={`?id=${c.id}`}
        className={`ctl-rond ctl-rond-${etat}`}
        aria-label={`${nomAffiche(c)}, ${LIBELLES[etat]}`}
        title={`${nomAffiche(c)} · ${libelleCourt(etat, jours)}`}
      >
        <span className="ctl-rond-bande" aria-hidden="true" />
        <span className="ctl-rond-cercle">
          <Photo c={c} />
          <span className={`ctl-etat ctl-etat-${etat}`} aria-hidden="true">
            <IconeEtat etat={etat} />
          </span>
        </span>
        <span className="ctl-rond-nom">{nomAffiche(c)}</span>
        <span className="ctl-rond-delai">{etat === "bientot" ? libelleCourt(etat, jours) : LIBELLES[etat]}</span>
      </Link>
    </li>
  );
}

// ---------- Dos de la carte : ajout / renouvellement ----------

interface DosProps {
  c: Controleur;
  onFermer: () => void;
  onEnregistre: () => Promise<void>;
}

function DosCarte({ c, onFermer, onEnregistre }: DosProps) {
  const existante = c.carte_professionnelle;
  const [numero, setNumero] = useState(existante?.numero ?? "");
  const [delivrance, setDelivrance] = useState(existante?.date_delivrance ?? "");
  const [expiration, setExpiration] = useState(existante?.date_expiration ?? "");
  const [enCours, setEnCours] = useState(false);
  const [termine, setTermine] = useState(false);
  const [erreur, setErreur] = useState("");
  const champ = useRef<HTMLInputElement>(null);

  useEffect(() => {
    champ.current?.focus({ preventScroll: true });
  }, []);

  // La carte revient à l'endroit une fois la barre arrivée à 100 %
  useEffect(() => {
    if (!termine) return;
    const minuteur = window.setTimeout(onFermer, 750);
    return () => window.clearTimeout(minuteur);
  }, [termine, onFermer]);

  const occupe = enCours || termine;
  const ordreInvalide = delivrance !== "" && expiration !== "" && expiration <= delivrance;
  const valide = numero.trim() !== "" && delivrance !== "" && expiration !== "" && !ordreInvalide;

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    if (!valide || occupe) return;
    setEnCours(true);
    setErreur("");
    try {
      await api.post(`/auth/controleurs/${c.id}/carte/`, {
        numero: numero.trim(),
        date_delivrance: delivrance,
        date_expiration: expiration,
      });
      await onEnregistre();
      setTermine(true);
    } catch (err) {
      const donnees = (err as { response?: { data?: Record<string, unknown> } }).response?.data;
      const premier = donnees ? Object.values(donnees)[0] : null;
      setErreur(
        Array.isArray(premier) ? String(premier[0]) : typeof premier === "string" ? premier : "L'enregistrement a échoué."
      );
    } finally {
      setEnCours(false);
    }
  }

  return (
    <form className="ctl-dos" onSubmit={enregistrer} onKeyDown={(e) => e.key === "Escape" && !occupe && onFermer()}>
      <h2>{existante ? "Renouveler la carte" : "Ajouter la carte"}</h2>

      <label className="ctl-champ">
        <span>Numéro</span>
        <input
          ref={champ}
          value={numero}
          onChange={(e) => setNumero(e.target.value)}
          placeholder="Ex. CP-2026-001"
          autoComplete="off"
        />
      </label>

      <div className="ctl-champs-2">
        <label className="ctl-champ">
          <span>Délivrée le</span>
          <input type="date" value={delivrance} onChange={(e) => setDelivrance(e.target.value)} />
        </label>
        <label className="ctl-champ">
          <span>Expire le</span>
          <input type="date" value={expiration} onChange={(e) => setExpiration(e.target.value)} aria-invalid={ordreInvalide} />
        </label>
      </div>

      {ordreInvalide && <p className="ctl-erreur-texte">L'expiration doit être après la délivrance.</p>}
      {erreur && (
        <p className="ctl-erreur-texte" role="alert">
          {erreur}
        </p>
      )}
      {!erreur && <BarreProgression actif={enCours} libelle="Enregistrement" className="ctl-progression" />}

      <div className="ctl-actions">
        <button type="button" className="ctl-btn-annuler" onClick={onFermer} disabled={occupe}>
          Annuler
        </button>
        <button type="submit" className="ctl-btn-enregistrer" disabled={!valide || occupe}>
          {termine ? "Enregistrée ✓" : enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}

// ---------- Carte professionnelle en verre ----------

function Anneau({ etat, jours, ratio }: { etat: EtatCarte; jours: number; ratio: number }) {
  const R = 36;
  const C = 2 * Math.PI * R;
  const style = { "--c": C, "--off": C * (1 - ratio) } as CSSProperties;
  const n = Math.abs(jours);
  const lisible =
    jours >= 0 ? `${n} jour${n > 1 ? "s" : ""} restant${n > 1 ? "s" : ""}` : `${n} jour${n > 1 ? "s" : ""} de retard`;

  return (
    <div className={`ctl-anneau ctl-anneau-${etat}`} role="img" aria-label={lisible}>
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle className="ctl-anneau-piste" cx="44" cy="44" r={R} />
        <circle className="ctl-anneau-arc" cx="44" cy="44" r={R} style={style} />
      </svg>
      <div className="ctl-anneau-texte" aria-hidden="true">
        <b>{n}</b>
        <span>{jours >= 0 ? (n > 1 ? "jours" : "jour") : "retard"}</span>
      </div>
    </div>
  );
}

function CarteVerre({ c }: { c: Controleur }) {
  const cv = useRef<HTMLDivElement>(null);
  const carte = c.carte_professionnelle;
  const { etat, jours, ratio } = infosCarte(carte);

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

  if (!carte) {
    return (
      <div className="ctl-cv-scene">
        <div className="ctl-cv ctl-cv-vide">
          <IconeCarteVide />
          <p>Aucune carte enregistrée pour ce contrôleur.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="ctl-cv-scene" onPointerMove={bouger} onPointerLeave={quitter}>
      <div ref={cv} className={`ctl-cv ctl-cv-${etat}`}>
        <span className="ctl-cv-reflet" aria-hidden="true" />

        <div className="ctl-cv-haut">
          <span className="ctl-cv-titre">Carte professionnelle</span>
          <span className={`ctl-badge ctl-badge-${etat}`}>
            <IconeEtat etat={etat} />
            {LIBELLES[etat]}
          </span>
        </div>

        <div className="ctl-cv-milieu">
          <div className="ctl-cv-champs">
            <div>
              <small>Titulaire</small>
              <strong>{nomAffiche(c)}</strong>
            </div>
            <div>
              <small>Numéro</small>
              <strong className="ctl-cv-num">{carte.numero}</strong>
            </div>
          </div>
          <Anneau etat={etat} jours={jours ?? 0} ratio={ratio} />
        </div>

        <div className="ctl-cv-bas">
          <div>
            <small>Délivrée le</small>
            <strong>{formaterDate(carte.date_delivrance)}</strong>
          </div>
          <div>
            <small>Expire le</small>
            <strong>{formaterDate(carte.date_expiration)}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Maki, la mascotte du détail ----------

function humeurDeMaki(etat: EtatCarte, jours: number | null) {
  const n = Math.abs(jours ?? 0);
  const s = n > 1 ? "s" : "";
  if (etat === "valide") return { humeur: "content" as const, message: "Carte en règle !" };
  if (etat === "bientot")
    return { humeur: "attentif" as const, message: n === 0 ? "Elle expire aujourd'hui !" : `Plus que ${n} jour${s} !` };
  if (etat === "expiree") return { humeur: "attentif" as const, message: `Carte expirée depuis ${n} jour${s}.` };
  return { humeur: "neutre" as const, message: "Zzz… pas encore de carte." };
}

function MakiCarte({ carte, fete }: { carte?: Carte | null; fete: boolean }) {
  const { etat, jours } = etatDeLaCarte(carte);
  const { humeur, message } = humeurDeMaki(etat, jours);
  const texte = fete ? "Youpi, c'est enregistré !" : message;
  const [parle, setParle] = useState(true);
  const [replique, setReplique] = useState(0); // un clic fait répéter Maki

  useEffect(() => {
    setParle(true);
    const minuteur = window.setTimeout(() => setParle(false), 2200);
    return () => window.clearTimeout(minuteur);
  }, [texte, replique]);

  return (
    <button type="button" className={`ctl-maki ctl-maki-${etat}`} onClick={() => setReplique((r) => r + 1)}>
      <span key={replique} className="ctl-maki-corps">
        <MakiMascotte etat={fete ? "content" : humeur} parle={parle} />
      </span>
      <span key={`${texte}-${replique}`} className="ctl-maki-bulle" role="status">
        {texte}
      </span>
    </button>
  );
}

// ---------- Détail d'un contrôleur ----------

interface DetailProps {
  c: Controleur;
  onEnregistre: () => Promise<void>;
  onPhoto: () => Promise<void>;
  confirmationOuverte: boolean;
}

function Detail({ c, onEnregistre, onPhoto, confirmationOuverte }: DetailProps) {
  const missions = c.nombre_missions ?? 0;
  const [retournee, setRetournee] = useState(false);
  const [saisie, setSaisie] = useState(0); // un formulaire neuf à chaque ouverture
  const fermer = useCallback(() => setRetournee(false), []);

  // Le coup de tampon attend la fermeture de la confirmation pour être bien visible
  const aTamponner = useRef(false);
  const [tampon, setTampon] = useState(false);

  async function enregistrerCarte() {
    aTamponner.current = true;
    await onEnregistre();
  }

  useEffect(() => {
    if (confirmationOuverte || !aTamponner.current) return;
    aTamponner.current = false;
    setTampon(true);
  }, [confirmationOuverte]);

  useEffect(() => {
    if (!tampon) return;
    const minuteur = window.setTimeout(() => setTampon(false), 2600);
    return () => window.clearTimeout(minuteur);
  }, [tampon]);

  // Les formes sous le verre suivent légèrement le pointeur
  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  return (
    <article
      className={`ctl-detail ctl-detail-${etatDeLaCarte(c.carte_professionnelle).etat}${tampon ? " ctl-tamponne" : ""}`}
      onPointerMove={suivre}
    >
      {tampon && (
        <span className="ctl-tampon" aria-hidden="true">
          Enregistrée
        </span>
      )}
      <div className="ctl-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`ctl-goutte ctl-goutte-${n}`} />
        ))}
      </div>

      <div className="ctl-detail-infos">
        <div className="ctl-profil">
          <PhotoModifiable c={c} onEnregistre={onPhoto} />
          <div>
            <h1>{nomAffiche(c)}</h1>
            <p>@{c.username}</p>
          </div>
        </div>

        <dl className="ctl-stats">
          <div className="ctl-stat">
            <dt>Matricule</dt>
            <dd>{c.matricule || "Aucun"}</dd>
          </div>
          {c.date_joined && (
            <div className="ctl-stat">
              <dt>Depuis</dt>
              <dd>{formaterDate(c.date_joined)}</dd>
            </div>
          )}
          <div className="ctl-stat">
            <dt>Mission{missions > 1 ? "s" : ""} effectuée{missions > 1 ? "s" : ""}</dt>
            <dd>{missions}</dd>
          </div>
        </dl>

        <div className="ctl-contacts">
          {c.email ? (
            <a className="ctl-contact" href={`mailto:${c.email}`}>
              <span className="ctl-contact-icone">
                <IconeMail />
              </span>
              <span>{c.email}</span>
            </a>
          ) : (
            <div className="ctl-contact absent">
              <span className="ctl-contact-icone">
                <IconeMail />
              </span>
              <span>E-mail non renseigné</span>
            </div>
          )}
          {c.telephone ? (
            <a className="ctl-contact" href={`tel:${c.telephone}`}>
              <span className="ctl-contact-icone">
                <IconeTel />
              </span>
              <span>{c.telephone}</span>
            </a>
          ) : (
            <div className="ctl-contact absent">
              <span className="ctl-contact-icone">
                <IconeTel />
              </span>
              <span>Téléphone non renseigné</span>
            </div>
          )}
        </div>
      </div>

      <div className="ctl-detail-carte">
        <MakiCarte carte={c.carte_professionnelle} fete={tampon} />
        <div className={`ctl-pivot${retournee ? " retournee" : ""}`}>
          <div className="ctl-face ctl-face-avant">
            <CarteVerre c={c} />
            <button
              type="button"
              className="ctl-btn-enregistrer"
              onClick={() => {
                setSaisie((n) => n + 1);
                setRetournee(true);
              }}
            >
              {c.carte_professionnelle ? "Renouveler la carte" : "Ajouter la carte"}
            </button>
          </div>
          <div className="ctl-face ctl-face-arriere">
            {saisie > 0 && <DosCarte key={saisie} c={c} onFermer={fermer} onEnregistre={enregistrerCarte} />}
          </div>
        </div>
      </div>
    </article>
  );
}

// ---------- Dynamic Island ----------

function Ile({ alertes, chargement }: { alertes: Controleur[]; chargement: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && alertes.length > 0;
  const n = alertes.length;

  const texte = chargement
    ? "Chargement…"
    : n > 0
      ? `${n} carte${n > 1 ? "s" : ""} à surveiller`
      : "Aucune carte à surveiller";

  return (
    <div className={`ctl-ile${deploye ? " ouverte" : ""}`} onKeyDown={(e) => e.key === "Escape" && setOuverte(false)}>
      <button type="button" className="ctl-ile-tete" onClick={() => setOuverte((o) => !o)} aria-expanded={deploye}>
        <span className={`ctl-ile-point${n > 0 ? " alerte" : ""}`} aria-hidden="true" />
        <span key={texte} className="ctl-ile-texte" role="status">
          {texte}
        </span>
        {n > 0 && <span className="ctl-ile-chevron" aria-hidden="true" />}
      </button>

      <div className="ctl-ile-corps">
        <ul>
          {alertes.map((c) => {
            const { etat, jours } = etatDeLaCarte(c.carte_professionnelle);
            return (
              <li key={c.id}>
                <Link to={`?id=${c.id}`} onClick={() => setOuverte(false)}>
                  <Photo c={c} />
                  <strong>{nomAffiche(c)}</strong>
                  <span>{libelleCourt(etat, jours)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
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
  const [confirmation, setConfirmation] = useState<{ titre: string; texte: string } | null>(null);
  const [filtre, setFiltre] = useState<Filtre>("tous");

  // Le détail ouvert est lu dans l'adresse : ?id=12
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const idOuvert = params.get("id");
  const courant = controleurs.find((c) => String(c.id) === idOuvert) ?? null;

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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert]);

  const fermerConfirmation = useCallback(() => setConfirmation(null), []);

  async function apresEnregistrement() {
    const nom = courant ? nomAffiche(courant) : "";
    await charger();
    setConfirmation({
      titre: "Carte enregistrée",
      texte: `La carte professionnelle de ${nom} a bien été enregistrée.`,
    });
  }

  async function apresPhoto() {
    const nom = courant ? nomAffiche(courant) : "";
    await charger();
    setConfirmation({
      titre: "Photo enregistrée",
      texte: `La photo de ${nom} a bien été mise à jour.`,
    });
  }

  const affiches = useMemo(() => {
    const terme = recherche.trim().toLowerCase();
    if (!terme) return controleurs;
    return controleurs.filter((c) =>
      [nomAffiche(c), c.username, c.email, c.telephone, c.matricule ?? "", c.carte_professionnelle?.numero ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(terme)
    );
  }, [controleurs, recherche]);

  const groupes = GROUPES.map((g) => ({
    ...g,
    membres: affiches
      .map((c) => ({ c, ...etatDeLaCarte(c.carte_professionnelle) }))
      .filter((x) => g.etats.includes(x.etat))
      .sort((a, b) => (a.jours ?? 0) - (b.jours ?? 0)),
  })).filter((g) => g.membres.length > 0 && (filtre === "tous" || g.id === filtre));

  const alertes = controleurs
    .filter((c) => ["bientot", "expiree"].includes(etatDeLaCarte(c.carte_professionnelle).etat))
    .sort(
      (x, y) =>
        (etatDeLaCarte(x.carte_professionnelle).jours ?? 0) - (etatDeLaCarte(y.carte_professionnelle).jours ?? 0)
    );

  // Les compteurs des filtres tiennent compte de la recherche
  const compter = (f: Filtre) => {
    const groupe = GROUPES.find((g) => g.id === f);
    if (!groupe) return affiches.length;
    return affiches.filter((c) => groupe.etats.includes(etatDeLaCarte(c.carte_professionnelle).etat)).length;
  };
  const rang = FILTRES.findIndex((f) => f.id === filtre);

  return (
    <div className="ctl-page">
      {idOuvert ? (
        <>
          <div className="ctl-ile-zone">
            <Ile alertes={alertes} chargement={chargement} />
          </div>
          <div className="ctl-retour">
            <BoutonRetour vers={pathname} texte="Retour aux contrôleurs" />
          </div>
        </>
      ) : (
        <header className="ctl-entete">
          <span className="ctl-bulle ctl-bulle-1" aria-hidden="true" />
          <span className="ctl-bulle ctl-bulle-2" aria-hidden="true" />

          <div className="ctl-entete-haut">
            <div>
              <h1>Contrôleurs</h1>
              {!chargement && !erreur && (
                <p>
                  {controleurs.length} contrôleur{controleurs.length > 1 ? "s" : ""}
                </p>
              )}
            </div>
          </div>

          {/* Dynamic Island : centrée, juste au-dessus des filtres */}
          <div className="ctl-ile-zone">
            <Ile alertes={alertes} chargement={chargement} />
          </div>

          <div className="ctl-filtres-zone">
            <div
              className="ctl-filtres"
              style={{ "--n": rang } as CSSProperties}
              role="group"
              aria-label="Filtrer les contrôleurs"
            >
              <span className="ctl-filtres-indic" aria-hidden="true" />
              {FILTRES.map((f) => (
                <button key={f.id} type="button" onClick={() => setFiltre(f.id)} aria-pressed={filtre === f.id}>
                  {f.libelle}
                  <span>{compter(f.id)}</span>
                </button>
              ))}
            </div>

            <div className="ctl-barre">
              <label className="ctl-recherche">
                <IconeRecherche />
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Nom, matricule, carte…"
                  aria-label="Rechercher un contrôleur"
                />
              </label>
            </div>
          </div>
        </header>
      )}

      {erreur && (
        <div className="ctl-erreur" role="alert">
          {erreur}
        </div>
      )}

      {chargement ? (
        <div className="ctl-squelettes" aria-busy="true" aria-label="Chargement">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="ctl-sq" />
          ))}
        </div>
      ) : idOuvert ? (
        courant ? (
          <Detail
            key={courant.id}
            c={courant}
            onEnregistre={apresEnregistrement}
            onPhoto={apresPhoto}
            confirmationOuverte={confirmation !== null}
          />
        ) : (
          !erreur && <p className="ctl-vide">Contrôleur introuvable.</p>
        )
      ) : groupes.length === 0 ? (
        !erreur && (
          <p className="ctl-vide">
            {controleurs.length === 0
              ? "Aucun contrôleur pour l'instant. Les comptes apparaissent ici après l'acceptation d'une demande d'inscription."
              : recherche.trim()
                ? `Aucun contrôleur ne correspond à « ${recherche} » dans ce filtre.`
                : "Aucun contrôleur dans cette catégorie."}
          </p>
        )
      ) : (
        groupes.map((g) => (
          <section key={g.id} className={`ctl-groupe ctl-groupe-${g.id}`}>
            <h2>
              {g.titre} <span>{g.membres.length}</span>
            </h2>
            <ul>
              {g.membres.map(({ c }, i) => (
                <Rond key={c.id} c={c} rang={i} />
              ))}
            </ul>
          </section>
        ))
      )}

      {confirmation && (
        <ConfirmationEnregistrement titre={confirmation.titre} texte={confirmation.texte} onFermer={fermerConfirmation} />
      )}
    </div>
  );
}