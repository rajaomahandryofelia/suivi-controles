import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import api from "../../api/client";
import Modale from "../Sites/Modale";
import { AttenteCentre } from "../../components/joge/Progression";
import Notification from "../../components/layout/Notification";
import { extraireListe } from "../outilsListe";
import DetailModele from "./DetailModele";
import FormulaireCritere from "./FormulaireCritere";
import FormulaireModele from "./FormulaireModele";
import FormulaireTypeSite from "./FormulaireTypeSite";
import { URL_CRITERES, URL_MODELES, URL_TYPES } from "./types";
import type {
  Critere,
  DonneesCritere,
  DonneesModele,
  DonneesTypeSite,
  Modele,
  ModePanneau,
  TypeSite,
} from "./types";
import "../Sites/Sites.css";
import "./Grilles.css";

type Segment = "modeles" | "types";

const SEGMENTS: { valeur: Segment; libelle: string }[] = [
  { valeur: "modeles", libelle: "Modèles de grille" },
  { valeur: "types", libelle: "Types de site" },
];

interface EtatPanneau {
  mode: ModePanneau;
  modele?: Modele;
  critere?: Critere;
  typeSite?: TypeSite;
}

interface EtatNotification {
  cle: number;
  type: "succes" | "erreur";
  texte: string;
}

const indice = (i: number) => ({ "--i": i }) as CSSProperties;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DUREE_MINI_ATTENTE = 1300;

export default function Grilles() {
  const [modeles, setModeles] = useState<Modele[]>([]);
  const [types, setTypes] = useState<TypeSite[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [segment, setSegment] = useState<Segment>("modeles");
  const [recherche, setRecherche] = useState("");
  const [panneau, setPanneau] = useState<EtatPanneau | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const [notification, setNotification] = useState<EtatNotification | null>(null);

  // Écran d'attente central
  const [occupe, setOccupe] = useState(false);
  const [issue, setIssue] = useState<"ok" | "echec">("ok");
  const [libelleTache, setLibelleTache] = useState("");

  const notifier = useCallback((type: "succes" | "erreur", texte: string) => {
    setNotification({ cle: Date.now(), type, texte });
  }, []);
  const fermerNotification = useCallback(() => setNotification(null), []);
  const retourListe = useCallback(() => setOuvert(false), []);
  const apresSortie = useCallback(() => setPanneau(null), []);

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

  // ---- Exécuteur d'action avec écran d'attente ----

  async function executer(libelle: string, action: () => Promise<void>) {
    const debut = Date.now();
    setLibelleTache(libelle);
    setIssue("ok");
    setOccupe(true);
    try {
      await action();
      const reste = DUREE_MINI_ATTENTE - (Date.now() - debut);
      if (reste > 0) await pause(reste);
    } catch (e) {
      setIssue("echec");
      throw e;
    } finally {
      setOccupe(false);
    }
  }

  // ---- Panneau ----

  function ouvrir(mode: ModePanneau, elements: Partial<EtatPanneau> = {}) {
    setPanneau({ mode, ...elements });
    setOuvert(true);
  }

  function changerMode(mode: ModePanneau, elements: Partial<EtatPanneau> = {}) {
    setPanneau((p) => (p ? { ...p, mode, ...elements } : p));
  }

  // ---- Opérations : modèles ----

  async function creerModele(donnees: DonneesModele, criteres: DonneesCritere[]) {
    let modeleCree: Modele | null = null;
    let ajoutes = 0;
    let partiel = false;

    await executer("Création du modèle en cours…", async () => {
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
      changerMode("modele-voir", { modele: cree });
    });

    if (modeleCree) {
      notifier(
        partiel ? "erreur" : "succes",
        partiel
          ? `Le modèle « ${donnees.nom} » a été créé, mais seuls ${ajoutes} critère${ajoutes > 1 ? "s" : ""} sur ${criteres.length} ont été ajoutés. Complétez-les ci-dessous.`
          : `Le modèle « ${donnees.nom} » a été créé avec ${criteres.length} critère${criteres.length > 1 ? "s" : ""}.`
      );
    }
  }

  async function modifierModele(id: number, donnees: DonneesModele) {
    await executer("Enregistrement des modifications…", async () => {
      await api.patch(`${URL_MODELES}${id}/`, donnees);
      await charger(true);
    });
    changerMode("modele-voir");
    notifier("succes", "Le modèle a été modifié.");
  }

  async function changerStatutModele(modele: Modele, actif: boolean) {
    await executer(
      actif ? "Réactivation du modèle…" : "Désactivation du modèle…",
      async () => {
        await api.patch(`${URL_MODELES}${modele.id}/`, { est_actif: actif });
        await charger(true);
      }
    );
    notifier(
      "succes",
      actif
        ? `Le modèle « ${modele.nom} » est de nouveau actif.`
        : `Le modèle « ${modele.nom} » est désactivé.`
    );
  }

  async function supprimerModele(modele: Modele) {
    await executer("Suppression du modèle…", async () => {
      await api.delete(`${URL_MODELES}${modele.id}/`);
      await charger(true);
    });
    notifier("succes", `Le modèle « ${modele.nom} » a été supprimé.`);
  }

  // ---- Opérations : critères ----

  async function creerCritere(modele: Modele, donnees: DonneesCritere) {
    await executer("Ajout du critère…", async () => {
      const dernierOrdre = modele.criteres.reduce((max, c) => Math.max(max, c.ordre), 0);
      await api.post(URL_CRITERES, { ...donnees, modele: modele.id, ordre: dernierOrdre + 1 });
      await charger(true);
    });
    changerMode("modele-voir", { critere: undefined });
    notifier("succes", "Le critère a été ajouté.");
  }

  async function modifierCritere(critere: Critere, donnees: DonneesCritere) {
    await executer("Enregistrement du critère…", async () => {
      await api.patch(`${URL_CRITERES}${critere.id}/`, donnees);
      await charger(true);
    });
    changerMode("modele-voir", { critere: undefined });
    notifier("succes", "Le critère a été modifié.");
  }

  async function supprimerCritere(critere: Critere) {
    await executer("Suppression du critère…", async () => {
      await api.delete(`${URL_CRITERES}${critere.id}/`);
      await charger(true);
    });
    changerMode("modele-voir", { critere: undefined });
    notifier("succes", "Le critère a été supprimé.");
  }

  async function reordonner(modele: Modele, ids: number[]) {
    await executer("Mise à jour de l'ordre…", async () => {
      await api.post(`${URL_MODELES}${modele.id}/reordonner/`, { ordre: ids });
      await charger(true);
    });
  }

  // ---- Opérations : types de site ----

  async function creerType(donnees: DonneesTypeSite) {
    await executer("Création du type de site…", async () => {
      await api.post(URL_TYPES, donnees);
      await charger(true);
    });
    notifier("succes", `Le type « ${donnees.libelle} » a été créé.`);
  }

  async function creerTypeRapide(donnees: DonneesTypeSite): Promise<TypeSite> {
    let cree: TypeSite | null = null;
    await executer("Création du type de site…", async () => {
      const reponse = await api.post(URL_TYPES, donnees);
      cree = reponse.data as TypeSite;
      await charger(true);
    });
    if (!cree) throw new Error("Le type de site n'a pas pu être créé.");
    notifier("succes", `Le type « ${donnees.libelle} » a été créé.`);
    return cree;
  }

  async function modifierType(id: number, donnees: DonneesTypeSite) {
    await executer("Enregistrement du type de site…", async () => {
      await api.patch(`${URL_TYPES}${id}/`, donnees);
      await charger(true);
    });
    notifier("succes", "Le type de site a été modifié.");
  }

  async function supprimerType(type: TypeSite) {
    await executer("Suppression du type de site…", async () => {
      await api.delete(`${URL_TYPES}${type.id}/`);
      await charger(true);
    });
    notifier("succes", `Le type « ${type.libelle} » a été supprimé.`);
  }

  // ---- Éléments affichés ----

  const modeleOuvert = panneau?.modele
    ? modeles.find((m) => m.id === panneau.modele?.id) ?? panneau.modele
    : undefined;
  const typeOuvert = panneau?.typeSite
    ? types.find((t) => t.id === panneau.typeSite?.id) ?? panneau.typeSite
    : undefined;
  const critereOuvert = panneau?.critere
    ? modeleOuvert?.criteres.find((c) => c.id === panneau.critere?.id) ?? panneau.critere
    : undefined;

  let titreModale = "";
  let sousTitreModale: string | undefined;
  switch (panneau?.mode) {
    case "modele-creer":
      titreModale = "Nouveau modèle de grille";
      sousTitreModale = "Partez d'un modèle type ou composez vos critères";
      break;
    case "modele-modifier":
      titreModale = "Modifier le modèle";
      sousTitreModale = modeleOuvert?.nom;
      break;
    case "modele-voir":
      titreModale = modeleOuvert?.nom ?? "";
      sousTitreModale = modeleOuvert
        ? `${modeleOuvert.type_site_libelle} · ${modeleOuvert.criteres.length} critère${modeleOuvert.criteres.length > 1 ? "s" : ""}`
        : undefined;
      break;
    case "critere-creer":
      titreModale = "Nouveau critère";
      sousTitreModale = modeleOuvert?.nom;
      break;
    case "critere-modifier":
      titreModale = "Modifier le critère";
      sousTitreModale = modeleOuvert?.nom;
      break;
    case "type-creer":
      titreModale = "Nouveau type de site";
      sousTitreModale = "Un type regroupe des sites de même nature";
      break;
    case "type-modifier":
      titreModale = "Modifier le type de site";
      sousTitreModale = typeOuvert?.libelle;
      break;
  }

  // ---- Filtrage ----

  const terme = recherche.trim().toLowerCase();
  const modelesVisibles = modeles.filter((m) =>
    !terme ? true : [m.nom, m.description, m.type_site_libelle].join(" ").toLowerCase().includes(terme)
  );
  const typesVisibles = types.filter((t) =>
    !terme ? true : [t.libelle, t.description].join(" ").toLowerCase().includes(terme)
  );
  const visibles = segment === "modeles" ? modelesVisibles.length : typesVisibles.length;

  function surTouche(
    e: KeyboardEvent<HTMLDivElement>,
    mode: ModePanneau,
    elements: Partial<EtatPanneau> = {}
  ) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ouvrir(mode, elements);
    }
  }

  function reinitialiser() {
    setRecherche("");
  }

  const indexSegment = SEGMENTS.findIndex((s) => s.valeur === segment);

  return (
    <div className="spg-page gri-page">
      <header className="spg-topbar">
        <div>
          <div className="spg-pastille">
            <span className="spg-dot" />
            Grilles de contrôle · {modeles.length} modèle{modeles.length > 1 ? "s" : ""} · {types.length} type{types.length > 1 ? "s" : ""}
          </div>
          <h1 className="spg-titre">Grilles de contrôle</h1>
          <p className="spg-sous-titre">
            Composez vos modèles de contrôle et gérez les types de site.
          </p>
        </div>
        <div className="spg-topbar-right">
          {recherche && (
            <button type="button" className="spg-btn-verre" onClick={reinitialiser}>
              Réinitialiser
            </button>
          )}
          <button
            type="button"
            className="spg-btn-primaire"
            onClick={() => ouvrir(segment === "modeles" ? "modele-creer" : "type-creer")}
          >
            {segment === "modeles" ? "Nouveau modèle" : "Nouveau type"}
            <span className="spg-btn-icone">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
          </button>
        </div>
      </header>

      {erreur && (
        <div className="spg-erreur" role="alert">
          {erreur}
          <button type="button" onClick={() => charger()}>Réessayer</button>
        </div>
      )}

      <div className="spg-toolbar" style={indice(1)}>
        <label className="spg-recherche">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder={segment === "modeles" ? "Rechercher un modèle…" : "Rechercher un type de site…"}
          />
          <span className="spg-compte">{visibles} résultat{visibles > 1 ? "s" : ""}</span>
        </label>
        <div className="spg-pills" style={{ "--n": indexSegment } as CSSProperties}>
          <span className="spg-pills-indic" />
          {SEGMENTS.map((s) => (
            <button
              type="button"
              key={s.valeur}
              className={`spg-pill${segment === s.valeur ? " active" : ""}`}
              onClick={() => setSegment(s.valeur)}
            >
              {s.libelle}
              <small>{s.valeur === "modeles" ? modeles.length : types.length}</small>
            </button>
          ))}
        </div>
      </div>

      <section className="spg-main">
        {chargement ? (
          <div className="spg-grille" aria-busy="true" aria-label="Chargement des grilles">
            {Array.from({ length: 6 }, (_, i) => (
              <div className="spg-squelette" key={i} style={indice(i)}>
                <span className="l1" />
                <span className="l2" />
                <span className="l3" />
              </div>
            ))}
          </div>
        ) : segment === "modeles" && modelesVisibles.length === 0 ? (
          <div className="spg-vide">
            <strong>
              {modeles.length === 0 ? "Aucun modèle pour l'instant" : "Aucun modèle ne correspond"}
            </strong>
            <p>
              {modeles.length === 0
                ? "Cliquez sur « Nouveau modèle » pour en créer un."
                : "Essayez un autre mot-clé ou réinitialisez la recherche."}
            </p>
          </div>
        ) : segment === "types" && typesVisibles.length === 0 ? (
          <div className="spg-vide">
            <strong>
              {types.length === 0 ? "Aucun type de site pour l'instant" : "Aucun type ne correspond"}
            </strong>
            <p>
              {types.length === 0
                ? "Cliquez sur « Nouveau type » pour en créer un."
                : "Essayez un autre mot-clé ou réinitialisez la recherche."}
            </p>
          </div>
        ) : segment === "modeles" ? (
          <div className="spg-grille">
            {modelesVisibles.map((m, i) => {
              const sansCritere = m.criteres.length === 0;
              return (
                <div
                  key={m.id}
                  className="spg-site"
                  style={indice(Math.min(i, 12))}
                  onClick={() => ouvrir("modele-voir", { modele: m })}
                  onKeyDown={(e) => surTouche(e, "modele-voir", { modele: m })}
                  role="button"
                  tabIndex={0}
                >
                  <div className="spg-site-haut">
                    <span className="spg-site-type">{m.type_site_libelle}</span>
                    <span className={`spg-site-statut ${m.est_actif ? "actif" : "inactif"}`}>
                      {m.est_actif ? "Actif" : "Inactif"}
                    </span>
                  </div>
                  <div className="spg-site-corps">
                    <h3>{m.nom}</h3>
                    {m.description ? (
                      <p style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {m.description}
                      </p>
                    ) : (
                      <p style={{ color: "var(--spg-txt3)" }}>Aucune description</p>
                    )}
                  </div>
                  <div className="spg-site-pied">
                    <div>
                      <span>Critères</span>
                      <strong>{m.criteres.length}</strong>
                    </div>
                    <span className={`spg-site-nc ${sansCritere ? "alerte" : "ok"}`}>
                      {m.nombre_missions ?? 0} mission{(m.nombre_missions ?? 0) > 1 ? "s" : ""}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="spg-grille">
            {typesVisibles.map((t, i) => (
              <div
                key={t.id}
                className="spg-site"
                style={indice(Math.min(i, 12))}
                onClick={() => ouvrir("type-modifier", { typeSite: t })}
                onKeyDown={(e) => surTouche(e, "type-modifier", { typeSite: t })}
                role="button"
                tabIndex={0}
              >
                <div className="spg-site-haut">
                  <span className="spg-site-type">Type de site</span>
                  <span className={`spg-site-statut ${t.est_actif ? "actif" : "inactif"}`}>
                    {t.est_actif ? "Actif" : "Inactif"}
                  </span>
                </div>
                <div className="spg-site-corps">
                  <h3>{t.libelle}</h3>
                  {t.description ? (
                    <p style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {t.description}
                    </p>
                  ) : (
                    <p style={{ color: "var(--spg-txt3)" }}>Aucune description</p>
                  )}
                </div>
                <div className="spg-site-pied">
                  <div>
                    <span>Sites</span>
                    <strong>{t.nombre_sites ?? 0}</strong>
                  </div>
                  <span className="spg-site-nc ok">
                    {t.nombre_modeles ?? 0} modèle{(t.nombre_modeles ?? 0) > 1 ? "s" : ""}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {panneau && (
        <Modale
          ouvert={ouvert}
          titre={titreModale}
          sousTitre={sousTitreModale}
          largeur={panneau.mode === "modele-voir" ? 900 : 800}
          bloque={occupe}
          onDemandeFermer={retourListe}
          onSortie={apresSortie}
        >
          <div className="modale-anim" key={panneau.mode}>
            {panneau.mode === "modele-creer" && (
              <FormulaireModele
                types={types}
                onEnvoyer={creerModele}
                onCreerType={creerTypeRapide}
                onAnnuler={retourListe}
              />
            )}

            {panneau.mode === "modele-modifier" && modeleOuvert && (
              <FormulaireModele
                modele={modeleOuvert}
                types={types}
                onEnvoyer={(donnees) => modifierModele(modeleOuvert.id, donnees)}
                onAnnuler={() => changerMode("modele-voir")}
              />
            )}

            {panneau.mode === "modele-voir" && modeleOuvert && (
              <DetailModele
                modele={modeleOuvert}
                onModifier={() => changerMode("modele-modifier")}
                onChangerStatut={(actif) => changerStatutModele(modeleOuvert, actif)}
                onSupprimer={async () => {
                  await supprimerModele(modeleOuvert);
                  retourListe();
                }}
                onAjouterCritere={() => changerMode("critere-creer", { critere: undefined })}
                onModifierCritere={(critere) => changerMode("critere-modifier", { critere })}
                onReordonner={(ids) => reordonner(modeleOuvert, ids)}
                onFermer={retourListe}
              />
            )}

            {panneau.mode === "critere-creer" && modeleOuvert && (
              <FormulaireCritere
                onEnvoyer={(donnees) => creerCritere(modeleOuvert, donnees)}
                onAnnuler={() => changerMode("modele-voir")}
              />
            )}

            {panneau.mode === "critere-modifier" && critereOuvert && (
              <FormulaireCritere
                critere={critereOuvert}
                onEnvoyer={(donnees) => modifierCritere(critereOuvert, donnees)}
                onSupprimer={() => supprimerCritere(critereOuvert)}
                onAnnuler={() => changerMode("modele-voir")}
              />
            )}

            {panneau.mode === "type-creer" && (
              <FormulaireTypeSite
                onEnvoyer={async (donnees) => {
                  await creerType(donnees);
                  retourListe();
                }}
                onAnnuler={retourListe}
              />
            )}

            {panneau.mode === "type-modifier" && typeOuvert && (
              <FormulaireTypeSite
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
            )}
          </div>
        </Modale>
      )}

      {notification && (
        <Notification
          key={notification.cle}
          type={notification.type}
          texte={notification.texte}
          onFermer={fermerNotification}
        />
      )}

      {/* Attente au centre de l'écran */}
      <AttenteCentre actif={occupe} libelle={libelleTache} succes={issue === "ok"} />
    </div>
  );
}