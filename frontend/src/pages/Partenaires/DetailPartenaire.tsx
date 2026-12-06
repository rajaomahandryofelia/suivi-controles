import { Fragment, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../../api/client";
import MakiMascotte from "../../maki/MakiMascotte";
import { messagesErreur } from "../Missions/outils";
import { extraireListe, formaterDate } from "../outilsListe";
import ConventionsDuSite from "./ConventionsDuSite";
import { URL_CONVENTIONS, URL_SITES } from "./types";
import type { ConventionDuSite, Partenaire, SitePartenaire } from "./types";

interface Props {
  partenaire: Partenaire;
  onModifier: () => void;
  onSupprimer: () => Promise<void>;
  onFermer: () => void;
}

type FiltreSites = "tous" | "nc" | "suivis";

const FILTRES: { id: FiltreSites; libelle: string }[] = [
  { id: "tous", libelle: "Tous" },
  { id: "nc", libelle: "Avec NC" },
  { id: "suivis", libelle: "Suivis" },
];

const correspond = (s: SitePartenaire, f: FiltreSites) =>
  f === "nc" ? (s.non_conformites_ouvertes ?? 0) > 0 : f === "suivis" ? Boolean(s.est_actif) : true;

const reduit = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

function MakiPartenaire({ nombreSites, fete }: { nombreSites: number; fete: boolean }) {
  const [parle, setParle] = useState(true);
  const [replique, setReplique] = useState(0);

  const etat = nombreSites > 0 ? "valide" : "bientot";
  const humeur = nombreSites > 0 ? ("content" as const) : ("attentif" as const);
  const message =
    nombreSites > 0
      ? `${nombreSites} site${nombreSites > 1 ? "s" : ""} rattaché${nombreSites > 1 ? "s" : ""} !`
      : "Aucun site rattaché pour l'instant.";
  const texte = fete ? "Youpi, c'est enregistré !" : message;

  useEffect(() => {
    setParle(true);
    const minuteur = window.setTimeout(() => setParle(false), 2200);
    return () => window.clearTimeout(minuteur);
  }, [texte, replique]);

  return (
    <button
      type="button"
      className={`ctl-maki ctl-maki-${etat}`}
      onClick={() => setReplique((r) => r + 1)}
    >
      <span key={replique} className="ctl-maki-corps">
        <MakiMascotte etat={fete ? "content" : humeur} parle={parle} />
      </span>
      <span key={`${texte}-${replique}`} className="ctl-maki-bulle" role="status">
        {texte}
      </span>
    </button>
  );
}

export default function DetailPartenaire({ partenaire, onModifier, onSupprimer, onFermer }: Props) {
  const [sites, setSites] = useState<SitePartenaire[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreurSites, setErreurSites] = useState("");
  const [conventions, setConventions] = useState<ConventionDuSite[]>([]);
  const [chargementConventions, setChargementConventions] = useState(true);
  const [erreurConventions, setErreurConventions] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [erreur, setErreur] = useState("");
  const [tampon, setTampon] = useState(false);
  const sceneRef = useRef<HTMLElement>(null);
  const [filtre, setFiltre] = useState<FiltreSites>("tous");
  const [recherche, setRecherche] = useState("");
  const [siteOuvert, setSiteOuvert] = useState<SitePartenaire["id"] | null>(null);

  // Venu de la carte « Sites à contrôler » : ?id=12&site=34 déplie directement ce site
  const [parametres] = useSearchParams();
  const siteParam = parametres.get("site");
  const siteVoulu = siteParam && Number.isFinite(Number(siteParam)) ? Number(siteParam) : null;

  useEffect(() => {
    let actif = true;
    async function charger() {
      try {
        const reponse = await api.get(URL_SITES, { params: { partenaire: partenaire.id } });
        if (!actif) return;
        const liste = extraireListe<SitePartenaire>(reponse.data).filter(
          (s) => s.partenaire === partenaire.id
        );
        setSites(liste);
        if (siteVoulu !== null && liste.some((s) => s.id === siteVoulu)) {
          setSiteOuvert(siteVoulu);
        }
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
  }, [partenaire.id, siteVoulu]);

  // Les conventions du partenaire : rangées ensuite par site
  useEffect(() => {
    let actif = true;
    async function charger() {
      try {
        const reponse = await api.get(URL_CONVENTIONS, { params: { partenaire: partenaire.id } });
        if (!actif) return;
        setConventions(
          extraireListe<ConventionDuSite>(reponse.data)
            .filter((c) => c.partenaire === partenaire.id)
            .sort((a, b) => b.date_debut.localeCompare(a.date_debut))
        );
      } catch {
        if (actif) setErreurConventions("Impossible de charger les conventions de ce partenaire.");
      } finally {
        if (actif) setChargementConventions(false);
      }
    }
    charger();
    return () => {
      actif = false;
    };
  }, [partenaire.id]);

  // Le site venu de la carte est amené dans la zone visible
  useEffect(() => {
    if (chargement || siteVoulu === null) return;
    document
      .getElementById(`pat-site-${siteVoulu}`)
      ?.scrollIntoView({ block: "center", behavior: reduit() ? "auto" : "smooth" });
  }, [chargement, siteVoulu]);

  useEffect(() => {
    if (!tampon) return;
    const minuteur = window.setTimeout(() => setTampon(false), 2600);
    return () => window.clearTimeout(minuteur);
  }, [tampon]);

  async function supprimer() {
    setErreur("");
    setSuppression(true);
    try {
      await onSupprimer();
      setTampon(true);
    } catch (e) {
      setErreur(messagesErreur(e, "Le partenaire n'a pas pu être supprimé."));
      setSuppression(false);
      setConfirmation(false);
    }
  }

  function suivre(e: ReactPointerEvent<HTMLElement>) {
    if (reduit()) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--px", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    e.currentTarget.style.setProperty("--py", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }

  const nombreSites = partenaire.nombre_sites ?? sites.length;
  const totalNonConformites = sites.reduce((somme, s) => somme + (s.non_conformites_ouvertes ?? 0), 0);
  const etatScene = nombreSites > 0 ? "valide" : "bientot";

  const terme = recherche.trim().toLowerCase();
  const sitesVisibles = sites.filter(
    (s) => correspond(s, filtre) && `${s.nom} ${s.localisation}`.toLowerCase().includes(terme)
  );

  return (
    <article
      ref={sceneRef}
      className={`ctl-detail ctl-detail-${etatScene} pat-detail${tampon ? " ctl-tamponne" : ""}`}
      onPointerMove={suivre}
    >
      {tampon && (
        <span className="ctl-tampon" aria-hidden="true">
          Supprimé
        </span>
      )}

      <div className="ctl-liquide" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`ctl-goutte ctl-goutte-${n}`} />
        ))}
      </div>

      {/* Colonne gauche : identité, indicateurs et coordonnées */}
      <div className="ctl-detail-infos">
        <div className="ctl-profil">
          <span className="ctl-photo" aria-hidden="true">
            {partenaire.nom.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <h1>{partenaire.nom}</h1>
            <p>{partenaire.contact || "Personne à contacter non renseignée"}</p>
          </div>
        </div>

        <dl className="ctl-stats">
          <div className="ctl-stat">
            <dt>Sites rattachés</dt>
            <dd>{nombreSites}</dd>
          </div>
          <div className="ctl-stat">
            <dt>NC ouvertes</dt>
            <dd>{totalNonConformites}</dd>
          </div>
        </dl>

        <div className="ctl-contacts">
          {partenaire.telephone ? (
            <a className="ctl-contact" href={`tel:${partenaire.telephone}`}>
              <span className="ctl-contact-icone">
                <Icone taille={20}>
                  <path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />
                </Icone>
              </span>
              <span>{partenaire.telephone}</span>
            </a>
          ) : (
            <div className="ctl-contact absent">
              <span className="ctl-contact-icone">
                <Icone taille={20}>
                  <path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />
                </Icone>
              </span>
              <span>Téléphone non renseigné</span>
            </div>
          )}

          {partenaire.email ? (
            <a className="ctl-contact" href={`mailto:${partenaire.email}`}>
              <span className="ctl-contact-icone">
                <Icone taille={20}>
                  <rect x="3" y="5" width="18" height="14" rx="3" />
                  <path d="M4 7.5l8 6 8-6" />
                </Icone>
              </span>
              <span>{partenaire.email}</span>
            </a>
          ) : (
            <div className="ctl-contact absent">
              <span className="ctl-contact-icone">
                <Icone taille={20}>
                  <rect x="3" y="5" width="18" height="14" rx="3" />
                  <path d="M4 7.5l8 6 8-6" />
                </Icone>
              </span>
              <span>E-mail non renseigné</span>
            </div>
          )}
        </div>

        {erreur && (
          <div className="ctl-erreur" role="alert">
            {erreur}
          </div>
        )}

        {nombreSites > 0 && (
          <p className="gri-aide">
            Ce partenaire a {nombreSites} site{nombreSites > 1 ? "s" : ""} : il ne peut pas être
            supprimé tant qu'il en a. Modifiez d'abord le partenaire de ses sites.
          </p>
        )}

        {confirmation ? (
          <div className="pat-confirmation" role="alertdialog" aria-live="polite">
            <p>Supprimer définitivement ce partenaire ?</p>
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
          <div className="ctl-actions">
            <button type="button" className="ctl-btn-annuler" onClick={onFermer}>
              Fermer
            </button>
            {nombreSites === 0 && (
              <button
                type="button"
                className="ctl-btn-danger"
                onClick={() => setConfirmation(true)}
              >
                Supprimer
              </button>
            )}
            <button type="button" className="ctl-btn-enregistrer" onClick={onModifier}>
              Modifier
            </button>
          </div>
        )}
      </div>

      {/* Colonne droite : Maki + carte de synthèse & sites rattachés */}
      <div className="ctl-detail-carte">
        <MakiPartenaire nombreSites={nombreSites} fete={tampon} />

        <div className="pat-carte-detail">
          <div className="pat-carte-detail-tete">
            <h2>Sites rattachés</h2>
            <span className="pat-section-badge">{nombreSites}</span>
          </div>

          {erreurSites ? (
            <div className="ctl-erreur" role="alert">
              {erreurSites}
            </div>
          ) : chargement ? (
            <p className="gri-aide">Chargement des sites…</p>
          ) : sites.length === 0 ? (
            <p className="gri-aide">Aucun site n'est rattaché à ce partenaire.</p>
          ) : (
            <>
              <div className="pat-outils">
                <div className="pat-filtres" role="group" aria-label="Filtrer les sites">
                  {FILTRES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`pat-filtre pat-filtre-${f.id}`}
                      aria-pressed={filtre === f.id}
                      onClick={() => setFiltre(f.id)}
                    >
                      {f.libelle}
                      <span>{sites.filter((s) => correspond(s, f.id)).length}</span>
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  className="pat-chercher"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Chercher un site…"
                  aria-label="Chercher un site"
                />
              </div>

            <div className="pat-tableau-cadre">
              <table className="pat-tableau">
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
                  {sitesVisibles.map((s) => {
                    const ouvertes = s.non_conformites_ouvertes ?? 0;
                    const deplie = siteOuvert === s.id;
                    const controle = s.dernier_controle ? formaterDate(s.dernier_controle) : null;
                    return (
                      <Fragment key={s.id}>
                        <tr
                          id={`pat-site-${s.id}`}
                          className={`pat-ligne${ouvertes > 0 ? " alerte" : ""}${deplie ? " ouverte" : ""}${
                            s.id === siteVoulu ? " pcs-cible" : ""
                          }`}
                          onClick={() => setSiteOuvert(deplie ? null : s.id)}
                        >
                          <td className="pat-site-nom">
                            <button type="button" className="pat-deplier" aria-expanded={deplie}>
                              <i aria-hidden="true">›</i>
                              <span>
                                <strong>{s.nom}</strong>
                                <span>{s.localisation}</span>
                              </span>
                            </button>
                          </td>
                          <td>{s.type_site_libelle}</td>
                          <td>{controle ?? <span className="pat-absent">Jamais contrôlé</span>}</td>
                          <td className="centre">
                            <span className={`pat-badge ${ouvertes > 0 ? "rouge" : "vert"}`}>{ouvertes}</span>
                          </td>
                          <td>
                            <span className={`pat-badge ${s.est_actif ? "vert" : "neutre"}`}>
                              {s.est_actif ? "Suivi" : "Non suivi"}
                            </span>
                          </td>
                        </tr>
                        {deplie && (
                          <tr className="pat-fiche">
                            <td colSpan={5}>
                              <p>
                                {ouvertes > 0
                                  ? `${ouvertes} non-conformité${ouvertes > 1 ? "s" : ""} à traiter sur ce site.`
                                  : "Aucune non-conformité ouverte sur ce site."}{" "}
                                {controle ? `Dernier contrôle : ${controle}.` : "Ce site n'a jamais été contrôlé."}
                              </p>
                              <ConventionsDuSite
                                partenaireId={partenaire.id}
                                siteId={s.id}
                                conventions={conventions.filter((c) => c.site === s.id)}
                                chargement={chargementConventions}
                                erreur={erreurConventions}
                              />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              {sitesVisibles.length === 0 && <p className="gri-aide pat-rien">Aucun site ne correspond.</p>}
            </div>
            </>
          )}
        </div>
      </div>
    </article>
  );
}