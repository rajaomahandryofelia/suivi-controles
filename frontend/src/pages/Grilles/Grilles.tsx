import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import api from "../../api/client";
import BoutonRetour from "../../components/BoutonRetour";
import ConfirmationEnregistrement from "../../components/ConfirmationEnregistrement";
import Notification from "../../components/layout/Notification";
import { extraireListe } from "../outilsListe";
import DetailModele from "./DetailModele";
import FormulaireCritere from "./FormulaireCritere";
import FormulaireModele from "./FormulaireModele";
import FormulaireTypeSite from "./FormulaireTypeSite";
import { Maki, Scene } from "./Scene";
import { URL_CRITERES, URL_MODELES, URL_TYPES } from "./types";
import type { Critere, DonneesCritere, DonneesModele, DonneesTypeSite, Modele, TypeSite } from "./types";
import "./Grilles.css";

type Filtre = "modeles" | "completer" | "prets" | "types";

const FILTRES: { id: Filtre; libelle: string }[] = [
  { id: "modeles", libelle: "Modèles" },
  { id: "completer", libelle: "À compléter" },
  { id: "prets", libelle: "Prêts" },
  { id: "types", libelle: "Types de site" },
];

type EtatModele = "valide" | "bientot" | "aucune";

const GROUPES: { id: string; filtre: Filtre; titre: string; etat: EtatModele }[] = [
  { id: "surveiller", filtre: "completer", titre: "À compléter", etat: "bientot" },
  { id: "valides", filtre: "prets", titre: "Prêts", etat: "valide" },
  { id: "sans", filtre: "modeles", titre: "Désactivés", etat: "aucune" },
];

const etatDuModele = (m: Modele): EtatModele => (!m.est_actif ? "aucune" : m.criteres.length === 0 ? "bientot" : "valide");

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

// ---------- Badge cliquable ----------

function Rond({ vers, etat, nom, detail, rang }: { vers: string; etat: EtatModele; nom: string; detail: string; rang: number }) {
  return (
    <li style={{ "--i": Math.min(rang, 14) } as CSSProperties}>
      <Link to={vers} className={`ctl-rond ctl-rond-${etat}`} title={`${nom} · ${detail}`}>
        <span className="ctl-rond-bande" aria-hidden="true" />
        <span className="ctl-rond-cercle">
          <span className="ctl-photo" aria-hidden="true">
            {nom.slice(0, 2).toUpperCase()}
          </span>
          <span className={`ctl-etat ctl-etat-${etat}`} aria-hidden="true">
            {etat === "valide" ? "✓" : etat === "bientot" ? "!" : "–"}
          </span>
        </span>
        <span className="ctl-rond-nom">{nom}</span>
        <span className="ctl-rond-delai">{detail}</span>
      </Link>
    </li>
  );
}

// ---------- Dynamic Island ----------

function Ile({ alertes, chargement }: { alertes: Modele[]; chargement: boolean }) {
  const [ouverte, setOuverte] = useState(false);
  const deploye = ouverte && alertes.length > 0;
  const n = alertes.length;
  const texte = chargement ? "Chargement…" : n > 0 ? `${pluriel(n, "modèle")} à compléter` : "Aucun modèle à compléter";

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
          {alertes.map((m) => (
            <li key={m.id}>
              <Link to={`?id=${m.id}`} onClick={() => setOuverte(false)}>
                <span className="ctl-photo" aria-hidden="true">
                  {m.nom.slice(0, 2).toUpperCase()}
                </span>
                <strong>{m.nom}</strong>
                <span>Sans critère</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------- La page ----------

export default function Grilles() {
  const [modeles, setModeles] = useState<Modele[]>([]);
  const [types, setTypes] = useState<TypeSite[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("modeles");
  const [notification, setNotification] = useState<EtatNotification | null>(null);
  const [confirmation, setConfirmation] = useState<{ titre: string; texte: string } | null>(null);
  const [tampon, setTampon] = useState(false);

  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const vue = params.get("vue") ?? "";
  const idOuvert = params.get("id");
  const idType = params.get("type");
  const idCritere = params.get("critere");
  const ouvert = Boolean(vue || idOuvert || idType);

  const aller = useCallback((p: Record<string, string>) => setParams(p), [setParams]);
  const retourListe = useCallback(() => setParams({}), [setParams]);

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);
  const confirmer = useCallback((titre: string, texte: string) => setConfirmation({ titre, texte }), []);
  const fermerConfirmation = useCallback(() => {
    setConfirmation(null);
    setTampon(true);
  }, []);

  useEffect(() => {
    if (!tampon) return;
    const minuteur = window.setTimeout(() => setTampon(false), 2600);
    return () => window.clearTimeout(minuteur);
  }, [tampon]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [idOuvert, idType]);

  // ---- Chargement des données ----

  const charger = useCallback(async (silencieux = false) => {
    try {
      const [m, t] = await Promise.all([api.get(URL_MODELES), api.get(URL_TYPES)]);
      setModeles(extraireListe<Modele>(m.data));
      setTypes(extraireListe<TypeSite>(t.data));
      setErreur("");
    } catch {
      if (!silencieux) setErreur("Impossible de charger les grilles et les types de site.");
    } finally {
      if (!silencieux) setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  async function executer(action: () => Promise<void>) {
    await action();
  }

  // ---- Opérations : modèles ----

  async function creerModele(donnees: DonneesModele, criteres: DonneesCritere[]) {
    let modeleCree: Modele | null = null;
    let ajoutes = 0;
    let partiel = false;

    await executer(async () => {
      const reponse = await api.post(URL_MODELES, donnees);
      const cree = reponse.data as Modele;
      modeleCree = cree;

      try {
        for (let i = 0; i < criteres.length; i += 1) {
          await api.post(URL_CRITERES, { ...criteres[i], modele: cree.id, ordre: i + 1 });
          ajoutes += 1;
        }
      } catch {
        partiel = true;
      }

      await charger(true);
    });

    const cree = modeleCree as Modele | null;
    if (!cree) return;
    aller({ id: String(cree.id) });
    if (partiel) {
      notifier(
        "erreur",
        `Le modèle « ${donnees.nom} » a été créé, mais seuls ${ajoutes} critère${ajoutes > 1 ? "s" : ""} sur ${criteres.length} ont été ajoutés. Complétez-les ci-dessous.`
      );
    } else {
      confirmer(
        "Modèle enregistré",
        `Le modèle « ${donnees.nom} » a été créé avec ${criteres.length} critère${criteres.length > 1 ? "s" : ""}.`
      );
    }
  }

  async function modifierModele(id: number, donnees: DonneesModele) {
    await executer(async () => {
      await api.patch(`${URL_MODELES}${id}/`, donnees);
      await charger(true);
    });
    aller({ id: String(id) });
    confirmer("Modèle enregistré", "Le modèle a été modifié.");
  }

  async function changerStatutModele(modele: Modele, actif: boolean) {
    await executer(async () => {
      await api.patch(`${URL_MODELES}${modele.id}/`, { est_actif: actif });
      await charger(true);
    });
    confirmer(
      actif ? "Modèle réactivé" : "Modèle désactivé",
      actif ? `Le modèle « ${modele.nom} » est de nouveau actif.` : `Le modèle « ${modele.nom} » est désactivé.`
    );
  }

  async function supprimerModele(modele: Modele) {
    await executer(async () => {
      await api.delete(`${URL_MODELES}${modele.id}/`);
      await charger(true);
    });
    notifier("succes", `Le modèle « ${modele.nom} » a été supprimé.`);
  }

  // ---- Opérations : critères ----

  async function creerCritere(modele: Modele, donnees: DonneesCritere) {
    await executer(async () => {
      const dernierOrdre = modele.criteres.reduce((max, c) => Math.max(max, c.ordre), 0);
      await api.post(URL_CRITERES, { ...donnees, modele: modele.id, ordre: dernierOrdre + 1 });
      await charger(true);
    });
    aller({ id: idOuvert ?? "" });
    confirmer("Critère enregistré", "Le critère a été ajouté.");
  }

  async function modifierCritere(critere: Critere, donnees: DonneesCritere) {
    await executer(async () => {
      await api.patch(`${URL_CRITERES}${critere.id}/`, donnees);
      await charger(true);
    });
    aller({ id: idOuvert ?? "" });
    confirmer("Critère enregistré", "Le critère a été modifié.");
  }

  async function supprimerCritere(critere: Critere) {
    await executer(async () => {
      await api.delete(`${URL_CRITERES}${critere.id}/`);
      await charger(true);
    });
    aller({ id: idOuvert ?? "" });
    notifier("succes", "Le critère a été supprimé.");
  }

  async function reordonner(modele: Modele, ids: number[]) {
    await executer(async () => {
      await api.post(`${URL_MODELES}${modele.id}/reordonner/`, { ordre: ids });
      await charger(true);
    });
  }

  // ---- Opérations : types de site ----

  async function creerType(donnees: DonneesTypeSite) {
    await executer(async () => {
      await api.post(URL_TYPES, donnees);
      await charger(true);
    });
    confirmer("Type de site enregistré", `Le type « ${donnees.libelle} » a été créé.`);
  }

  async function creerTypeRapide(donnees: DonneesTypeSite): Promise<TypeSite> {
    let cree: TypeSite | null = null;
    await executer(async () => {
      const reponse = await api.post(URL_TYPES, donnees);
      cree = reponse.data as TypeSite;
      await charger(true);
    });
    if (!cree) throw new Error("Le type de site n'a pas pu être créé.");
    notifier("succes", `Le type « ${donnees.libelle} » a été créé.`);
    return cree;
  }

  async function modifierType(id: number, donnees: DonneesTypeSite) {
    await executer(async () => {
      await api.patch(`${URL_TYPES}${id}/`, donnees);
      await charger(true);
    });
    confirmer("Type de site enregistré", "Le type de site a été modifié.");
  }

  async function supprimerType(type: TypeSite) {
    await executer(async () => {
      await api.delete(`${URL_TYPES}${type.id}/`);
      await charger(true);
    });
    notifier("succes", `Le type « ${type.libelle} » a été supprimé.`);
  }

  // ---- Éléments affichés ----

  const modele = modeles.find((m) => String(m.id) === idOuvert);
  const typeOuvert = types.find((t) => String(t.id) === idType);
  const critere: Critere | undefined = modele?.criteres.find((c) => String(c.id) === idCritere);
  const retournee = vue === "critere" && Boolean(modele);

  const [dos, setDos] = useState<{ cle: number; id: string | null } | null>(null);
  useEffect(() => {
    if (retournee) setDos((d) => ({ cle: (d?.cle ?? 0) + 1, id: idCritere }));
  }, [retournee, idCritere]);
  const critereDuDos = modele?.criteres.find((c) => String(c.id) === dos?.id);

  const terme = recherche.trim().toLowerCase();
  const modelesVisibles = modeles.filter(
    (m) => !terme || [m.nom, m.description, m.type_site_libelle].join(" ").toLowerCase().includes(terme)
  );
  const typesVisibles = types.filter((t) => !terme || [t.libelle, t.description].join(" ").toLowerCase().includes(terme));
  const alertes = modeles.filter((m) => etatDuModele(m) === "bientot");

  const compter = (f: Filtre) => {
    if (f === "types") return typesVisibles.length;
    if (f === "modeles") return modelesVisibles.length;
    const groupe = GROUPES.find((g) => g.filtre === f);
    return modelesVisibles.filter((m) => etatDuModele(m) === groupe?.etat).length;
  };
  const rang = FILTRES.findIndex((f) => f.id === filtre);

  const groupes = GROUPES.map((g) => ({ ...g, membres: modelesVisibles.filter((m) => etatDuModele(m) === g.etat) })).filter(
    (g) => g.membres.length > 0 && (filtre === "modeles" || g.filtre === filtre)
  );
  const rienAAfficher = filtre === "types" ? typesVisibles.length === 0 : groupes.length === 0;

  const cadre = (message: string, formulaire: ReactNode) => (
    <Scene etat="valide" large>
      <div className="ctl-detail-carte">
        <Maki humeur="content" message={tampon ? "Youpi, c'est enregistré !" : message} />
        {formulaire}
      </div>
    </Scene>
  );

  const introuvable = !erreur && <p className="ctl-vide">Élément introuvable.</p>;

  function contenuOuvert() {
    if (vue === "nouveau-modele")
      return cadre(
        "Composons une nouvelle grille !",
        <FormulaireModele types={types} onEnvoyer={creerModele} onCreerType={creerTypeRapide} onAnnuler={retourListe} />
      );
    if (vue === "nouveau-type")
      return cadre(
        "Un nouveau type de site ?",
        <FormulaireTypeSite
          onEnvoyer={async (donnees) => {
            await creerType(donnees);
            retourListe();
          }}
          onAnnuler={retourListe}
        />
      );
    if (idType)
      return typeOuvert
        ? cadre(
            `${pluriel(typeOuvert.nombre_sites ?? 0, "site")} de ce type.`,
            <FormulaireTypeSite
              key={typeOuvert.id}
              typeSite={typeOuvert}
              onEnvoyer={async (donnees) => {
                await modifierType(typeOuvert.id, donnees);
                retourListe();
              }}
              onSupprimer={async () => {
                await supprimerType(typeOuvert);
                retourListe();
              }}
              onAnnuler={retourListe}
            />
          )
        : introuvable;
    if (!modele) return introuvable;
    if (vue === "modifier")
      return cadre(
        "Que voulez-vous changer ?",
        <FormulaireModele
          modele={modele}
          types={types}
          onEnvoyer={(donnees) => modifierModele(modele.id, donnees)}
          onAnnuler={() => aller({ id: String(modele.id) })}
        />
      );
    return (
      <DetailModele
        key={modele.id}
        modele={modele}
        fete={tampon}
        retournee={retournee}
        onModifier={() => aller({ id: String(modele.id), vue: "modifier" })}
        onChangerStatut={(actif) => changerStatutModele(modele, actif)}
        onSupprimer={async () => {
          await supprimerModele(modele);
          retourListe();
        }}
        onAjouterCritere={() => aller({ id: String(modele.id), vue: "critere" })}
        onModifierCritere={(c) => aller({ id: String(modele.id), vue: "critere", critere: String(c.id) })}
        onReordonner={(ids) => reordonner(modele, ids)}
        dos={
          dos && (
            <FormulaireCritere
              key={dos.cle}
              critere={critereDuDos}
              onEnvoyer={(donnees) => (critere ? modifierCritere(critere, donnees) : creerCritere(modele, donnees))}
              onSupprimer={critereDuDos ? () => supprimerCritere(critereDuDos) : undefined}
              onAnnuler={() => aller({ id: String(modele.id) })}
            />
          )
        }
      />
    );
  }

  return (
    <div className="ctl-page gri-page">
      {ouvert ? (
        <>
          <div className="ctl-ile-zone">
            <Ile alertes={alertes} chargement={chargement} />
          </div>
          <div className="ctl-retour">
            <BoutonRetour vers={pathname} texte="Retour aux grilles" />
          </div>
        </>
      ) : (
        <header className="ctl-entete">
          <span className="ctl-bulle ctl-bulle-1" aria-hidden="true" />
          <span className="ctl-bulle ctl-bulle-2" aria-hidden="true" />

          <div className="ctl-entete-haut">
            <div>
              <h1>Grilles de contrôle</h1>
              {!chargement && !erreur && (
                <p>
                  {pluriel(modeles.length, "modèle")} · {pluriel(types.length, "type")} de site
                </p>
              )}
            </div>
          </div>

          <div className="ctl-ile-zone">
            <Ile alertes={alertes} chargement={chargement} />
          </div>

          <div className="ctl-filtres-zone">
            <div
              className="ctl-filtres"
              style={{ "--n": rang } as CSSProperties}
              role="group"
              aria-label="Filtrer les grilles"
            >
              <span className="ctl-filtres-indic" aria-hidden="true" />
              {FILTRES.map((f) => (
                <button key={f.id} type="button" onClick={() => setFiltre(f.id)} aria-pressed={filtre === f.id}>
                  {f.libelle}
                  <span>{compter(f.id)}</span>
                </button>
              ))}
            </div>

            <div className="gri-barre">
              <label className="ctl-recherche">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </svg>
                <input
                  type="search"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder={filtre === "types" ? "Rechercher un type…" : "Rechercher un modèle…"}
                  aria-label="Rechercher"
                />
              </label>
              <button
                type="button"
                className="gri-ajouter"
                onClick={() => aller({ vue: filtre === "types" ? "nouveau-type" : "nouveau-modele" })}
                aria-label={filtre === "types" ? "Nouveau type" : "Nouveau modèle"}
                title={filtre === "types" ? "Nouveau type" : "Nouveau modèle"}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
          </div>
        </header>
      )}

      {erreur && (
        <div className="ctl-erreur" role="alert">
          {erreur}{" "}
          <button type="button" className="ctl-btn-annuler" onClick={() => charger()}>
            Réessayer
          </button>
        </div>
      )}

      {chargement ? (
        <div className="ctl-squelettes" aria-busy="true" aria-label="Chargement">
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="ctl-sq" />
          ))}
        </div>
      ) : ouvert ? (
        contenuOuvert()
      ) : rienAAfficher ? (
        !erreur && (
          <p className="ctl-vide">{terme ? `Aucun résultat pour « ${recherche} ».` : "Rien dans cette catégorie pour l'instant."}</p>
        )
      ) : filtre === "types" ? (
        <section className="ctl-groupe">
          <h2>
            Types de site <span>{typesVisibles.length}</span>
          </h2>
          <ul>
            {typesVisibles.map((t, i) => (
              <Rond
                key={t.id}
                rang={i}
                vers={`?type=${t.id}`}
                etat={t.est_actif ? "valide" : "aucune"}
                nom={t.libelle}
                detail={pluriel(t.nombre_sites ?? 0, "site")}
              />
            ))}
          </ul>
        </section>
      ) : (
        groupes.map((g) => (
          <section key={g.id} className={`ctl-groupe ctl-groupe-${g.id}`}>
            <h2>
              {g.titre} <span>{g.membres.length}</span>
            </h2>
            <ul>
              {g.membres.map((m, i) => (
                <Rond
                  key={m.id}
                  rang={i}
                  vers={`?id=${m.id}`}
                  etat={g.etat}
                  nom={m.nom}
                  detail={pluriel(m.criteres.length, "critère")}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      {confirmation && (
        <ConfirmationEnregistrement titre={confirmation.titre} texte={confirmation.texte} onFermer={fermerConfirmation} />
      )}
      {tampon && (
        <span className="ctl-tampon" aria-hidden="true">
          Enregistré
        </span>
      )}
      {notification && (
        <Notification
          key={notification.cle}
          type={notification.type}
          texte={notification.texte}
          onFermer={fermerNotification}
        />
      )}
    </div>
  );
}