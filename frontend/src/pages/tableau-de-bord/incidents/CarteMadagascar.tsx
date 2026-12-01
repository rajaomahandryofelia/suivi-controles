import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { EtatSite, SiteCarte } from "./typesSupervision";

interface Props {
  sites: SiteCarte[];
}

// Vert = normal, rouge = critique ; entre les deux, un gris
const COULEURS: Record<EtatSite, string> = {
  NORMAL: "#007A3D",
  A_SURVEILLER: "#6B7280",
  CRITIQUE: "#ED1C24",
};

const LIBELLES: Record<EtatSite, string> = {
  NORMAL: "Normal",
  A_SURVEILLER: "À surveiller",
  CRITIQUE: "Critique",
};

// L'ordre de dessin : les sites critiques par-dessus les autres
const ORDRE: EtatSite[] = ["NORMAL", "A_SURVEILLER", "CRITIQUE"];

// Madagascar : sud-ouest et nord-est de l'île. La carte ne sort pas de cette zone.
const MADAGASCAR = L.latLngBounds([-25.8, 42.9], [-11.8, 50.7]);
const ZONE = L.latLngBounds([-36, 28], [-2, 64]);

export default function CarteMadagascar({ sites }: Props) {
  const conteneur = useRef<HTMLDivElement | null>(null);
  const carte = useRef<L.Map | null>(null);
  const couche = useRef<L.LayerGroup | null>(null);

  // ---- La carte (créée une seule fois) ----
  useEffect(() => {
    const element = conteneur.current;
    if (!element || carte.current) return;

    const c = L.map(element, {
      zoomControl: false,
      zoomSnap: 0.25,
      maxBounds: ZONE,
      maxBoundsViscosity: 1,
    });
    L.control.zoom({ position: "topright" }).addTo(c);

    // Fond gris clair d'Esri : sans clé, et les points colorés ressortent bien
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      {
        minZoom: 5,
        maxZoom: 16,
        maxNativeZoom: 16,
        attribution: "Tuiles &copy; Esri, HERE, Garmin",
      }
    ).addTo(c);

    // Toute l'île, centrée, quelle que soit la taille de la carte
    const cadrer = () => {
      c.invalidateSize();
      c.fitBounds(MADAGASCAR, { padding: [6, 6], animate: false });
      c.setMinZoom(c.getZoom() - 0.5);
    };
    cadrer();

    // Tant que l'utilisateur n'a pas touché la carte, on la recentre si sa taille change
    let touche = false;
    const marquer = () => {
      touche = true;
    };
    element.addEventListener("pointerdown", marquer);
    element.addEventListener("wheel", marquer, { passive: true });
    const observateur = new ResizeObserver(() => {
      if (touche) c.invalidateSize();
      else cadrer();
    });
    observateur.observe(element);

    couche.current = L.layerGroup().addTo(c);
    carte.current = c;

    return () => {
      observateur.disconnect();
      element.removeEventListener("pointerdown", marquer);
      element.removeEventListener("wheel", marquer);
      c.remove();
      carte.current = null;
      couche.current = null;
    };
  }, []);

  // ---- Les sites : un point coloré à leur vraie position ----
  useEffect(() => {
    const g = couche.current;
    if (!g) return;
    g.clearLayers();

    const tries = [...sites].sort((a, b) => ORDRE.indexOf(a.etat) - ORDRE.indexOf(b.etat));
    for (const site of tries) {
      const latitude = Number(site.latitude);
      const longitude = Number(site.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;

      // Le texte est posé comme du texte (pas du HTML) : un nom de site ne peut rien casser
      const info = document.createElement("span");
      info.textContent = `${site.nom} : ${LIBELLES[site.etat]}`;

      L.circleMarker([latitude, longitude], {
        radius: 8,
        color: "#ffffff",
        weight: 2,
        fillColor: COULEURS[site.etat],
        fillOpacity: 1,
      })
        .bindTooltip(info, { direction: "top" })
        .addTo(g);
    }
  }, [sites]);

  const parEtat = (etat: EtatSite) => sites.filter((s) => s.etat === etat).length;

  return (
    <div className="sup-zone">
      <div
        ref={conteneur}
        className="sup-carte-reelle"
        role="region"
        aria-label="Carte de Madagascar : état des sites"
      />
      <ul className="sup-carte-legende" aria-label="Légende">
        {ORDRE.map((etat) => (
          <li key={etat}>
            <span className="sup-pastille" style={{ background: COULEURS[etat] }} aria-hidden="true" />
            <strong>{parEtat(etat)}</strong> {LIBELLES[etat]}
          </li>
        ))}
      </ul>
    </div>
  );
}