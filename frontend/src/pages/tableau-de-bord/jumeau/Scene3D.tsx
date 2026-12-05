import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Edges,
  Environment,
  Html,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";
import * as THREE from "three";
import { EQUIPEMENTS, type EtatEquipement, type IdEquipement } from "./donnees";
import { calculerChaine, type StatutCable } from "./chaineSignal";

const VERT = "#007A3D";
const ROUGE = "#ED1C24";
const ACIER_FONCE = "#343434";
const ACIER_CLAIR = "#6B7280";
const BLANC = "#FFFFFF";
const GRIS_CLAIR = "#E5E7EB";
const GRIS_COUPE = "#9CA3AF";
const CABLE_ACTIF = "#1E8A57";

// Balise d'obstacle au sommet du pylône (pour passer au blanc : "#FFFFFF")
const BALISE = "#FF2A2A";
const PERIODE_BALISE = 1.4; // secondes entre deux éclats

// Ciel en dégradé : le bas du ciel et la brume ont la même couleur
const CIEL_HAUT = "#BBD8EE";
const CIEL_HORIZON = "#F1F6F9";
const RAYON_CIEL = 250;

const HAUTEUR_PYLONE = 24;
const NIVEAUX = 6;
const RAYON_BASE = 1.7;
const RAYON_SOMMET = 0.55;
const SOCLE = 0.3;

const ANGLES_ANTENNE = [0, 120, 240].map((deg) => THREE.MathUtils.degToRad(deg));

type Point3 = [number, number, number];

/** Quelles étiquettes afficher : seulement les alertes, tous les équipements, ou aucune */
export type ModeEtiquettes = "alertes" | "toutes" | "aucune";

const NOMS = Object.fromEntries(
  EQUIPEMENTS.map((e) => [e.id, e.nom])
) as Record<IdEquipement, string>;

function couleurEtat(etat: EtatEquipement) {
  return etat === "conforme" ? VERT : ROUGE;
}

/* ───────── Pylône en treillis, calculé une seule fois ───────── */

interface BarreProps {
  a: THREE.Vector3;
  b: THREE.Vector3;
  rayon: number;
  couleur: string;
}

interface DefBarre extends BarreProps {
  cle: string;
}

function construireTreillis(): DefBarre[] {
  const angles = [90, 210, 330].map((deg) => THREE.MathUtils.degToRad(deg));
  const niveaux: THREE.Vector3[][] = [];

  for (let i = 0; i <= NIVEAUX; i++) {
    const t = i / NIVEAUX;
    const y = t * HAUTEUR_PYLONE;
    const r = RAYON_BASE + (RAYON_SOMMET - RAYON_BASE) * t;
    niveaux.push(
      angles.map((a) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r))
    );
  }

  const barres: DefBarre[] = [];

  // Trois montants, du pied au sommet
  for (let k = 0; k < 3; k++) {
    barres.push({
      cle: `montant-${k}`,
      a: niveaux[0][k],
      b: niveaux[NIVEAUX][k],
      rayon: 0.11,
      couleur: ACIER_FONCE,
    });
  }

  // Cadres horizontaux à chaque niveau
  niveaux.forEach((niveau, i) => {
    for (let k = 0; k < 3; k++) {
      barres.push({
        cle: `cadre-${i}-${k}`,
        a: niveau[k],
        b: niveau[(k + 1) % 3],
        rayon: 0.06,
        couleur: ACIER_CLAIR,
      });
    }
  });

  // Diagonales, en alternant le sens à chaque étage
  for (let i = 0; i < NIVEAUX; i++) {
    for (let k = 0; k < 3; k++) {
      const k2 = (k + 1) % 3;
      const montante = i % 2 === 0;
      barres.push({
        cle: `diagonale-${i}-${k}`,
        a: montante ? niveaux[i][k] : niveaux[i][k2],
        b: montante ? niveaux[i + 1][k2] : niveaux[i + 1][k],
        rayon: 0.05,
        couleur: ACIER_CLAIR,
      });
    }
  }

  return barres;
}

const TREILLIS = construireTreillis();

/* ───────── Chaîne du signal : câbles et points lumineux ───────── */

interface Chemin {
  points: THREE.Vector3[];
  longueurs: number[];
  total: number;
}

function creerChemin(pts: Point3[]): Chemin {
  const points = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const longueurs = points.slice(1).map((p, i) => p.distanceTo(points[i]));
  return { points, longueurs, total: longueurs.reduce((s, l) => s + l, 0) };
}

// Point situé à une certaine distance du départ, en suivant le chemin
function pointSur(chemin: Chemin, distance: number, cible: THREE.Vector3) {
  let reste = distance;
  const dernier = chemin.longueurs.length - 1;
  for (let i = 0; i <= dernier; i++) {
    const longueur = chemin.longueurs[i];
    if (reste <= longueur || i === dernier) {
      const t = longueur === 0 ? 0 : Math.min(reste / longueur, 1);
      return cible.lerpVectors(chemin.points[i], chemin.points[i + 1], t);
    }
    reste -= longueur;
  }
  return cible;
}

const BAS = 0.22; // câble posé sur la plateforme
const INT = 0.45; // câble à l'intérieur du bâtiment
const VITESSE_SIGNAL = 7; // unités par seconde
const ESPACEMENT_POINTS = 5; // un point tous les 5 unités

const CHEMIN_GROUPE = creerChemin([
  [6, BAS, 10.15],
  [6, BAS, 5.7],
  [6, INT, 5.0],
  [6.2, INT, 2.3],
]);

const CHEMIN_BATTERIES = creerChemin([
  [12.6, BAS, 2.1],
  [10.2, BAS, 2.1],
  [9.8, INT, 2.1],
  [6.75, INT, 2.1],
]);

const CHEMIN_ONDULEUR = creerChemin([
  [5.65, INT, 1.9],
  [4.45, INT, 1.9],
]);

// De l'émetteur, par la paroi, jusqu'au pied du pylône, puis le long d'un montant
const CHEMIN_ANTENNE = creerChemin([
  [3.15, INT, 1.9],
  [2.0, INT, 1.9],
  [1.6, BAS, 1.9],
  [-9, BAS, 1.9],
  [-9, BAS, -4.6],
  [-9, 0.55, -5.05],
  [-9, 24.3, -6.2],
  [-9, 24.7, -6.85],
]);

const COULEUR_CABLE: Record<StatutCable, string> = {
  circule: CABLE_ACTIF,
  alerte: ROUGE,
  coupe: GRIS_COUPE,
};

const TEXTE_MARQUEUR: Record<Exclude<StatutCable, "circule">, string> = {
  alerte: "Défaut",
  coupe: "Pas de signal",
};

/** Un tronçon de câble : il ne bloque pas les clics */
function Fil({
  a,
  b,
  materiel,
}: {
  a: THREE.Vector3;
  b: THREE.Vector3;
  materiel: THREE.Material;
}) {
  const direction = new THREE.Vector3().subVectors(b, a);
  const longueur = direction.length();
  if (longueur === 0) return null;
  const milieu = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const orientation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );

  return (
    <mesh
      position={milieu}
      quaternion={orientation}
      raycast={() => null}
      material={materiel}
    >
      <cylinderGeometry args={[0.08, 0.08, longueur, 8]} />
    </mesh>
  );
}

interface CableProps {
  chemin: Chemin;
  statut: StatutCable;
  anime: boolean;
  marqueur: boolean;
}

/**
 * Un câble et ses points verts.
 * - circule : câble vert, points qui avancent
 * - alerte  : câble rouge qui clignote, avec une pastille « Défaut »
 * - coupe   : câble gris, pastille « Pas de signal »
 */
function Cable({ chemin, statut, anime, marqueur }: CableProps) {
  const groupePoints = useRef<THREE.Group>(null);
  const cible = useMemo(() => new THREE.Vector3(), []);
  const nombre = Math.max(2, Math.round(chemin.total / ESPACEMENT_POINTS));
  const milieu = useMemo(
    () => pointSur(chemin, chemin.total / 2, new THREE.Vector3()),
    [chemin]
  );
  const materiel = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2 }),
    []
  );

  useEffect(() => () => materiel.dispose(), [materiel]);

  useFrame(({ clock }) => {
    materiel.color.set(COULEUR_CABLE[statut]);
    if (statut === "alerte") {
      const pulsation = anime ? (Math.sin(clock.elapsedTime * 6) + 1) / 2 : 1;
      materiel.emissive.set(ROUGE);
      materiel.emissiveIntensity = 0.15 + 0.85 * pulsation;
    } else if (statut === "circule") {
      materiel.emissive.set(VERT);
      materiel.emissiveIntensity = 0.35;
    } else {
      materiel.emissive.set("#000000");
      materiel.emissiveIntensity = 0;
    }

    const groupe = groupePoints.current;
    if (!groupe || statut !== "circule") return;
    // Sans animation (mouvement réduit), les points restent fixes
    const decalage = anime ? clock.elapsedTime * VITESSE_SIGNAL : 0;
    groupe.children.forEach((point, i) => {
      const distance = (decalage + (i / nombre) * chemin.total) % chemin.total;
      pointSur(chemin, distance, cible);
      point.position.copy(cible);
    });
  });

  return (
    <>
      {chemin.longueurs.map((_, i) => (
        <Fil
          key={i}
          a={chemin.points[i]}
          b={chemin.points[i + 1]}
          materiel={materiel}
        />
      ))}
      <group ref={groupePoints} visible={statut === "circule"}>
        {Array.from({ length: nombre }, (_, i) => (
          <mesh key={i} raycast={() => null}>
            <sphereGeometry args={[0.2, 12, 12]} />
            <meshStandardMaterial
              color={VERT}
              emissive={VERT}
              emissiveIntensity={1.2}
            />
          </mesh>
        ))}
      </group>
      {marqueur && statut !== "circule" && (
        <Html
          position={milieu}
          center
          zIndexRange={[10, 0]}
          style={{ pointerEvents: "none" }}
        >
          <span className={`jum-marqueur jum-marqueur--${statut}`}>
            {TEXTE_MARQUEUR[statut]}
          </span>
        </Html>
      )}
    </>
  );
}

interface ChaineSignalProps {
  etats: Record<IdEquipement, EtatEquipement>;
  anime: boolean;
  marqueurs: boolean;
}

function ChaineSignal({ etats, anime, marqueurs }: ChaineSignalProps) {
  const statuts = calculerChaine(etats);

  return (
    <>
      <Cable
        chemin={CHEMIN_GROUPE}
        statut={statuts.groupe}
        anime={anime}
        marqueur={marqueurs}
      />
      <Cable
        chemin={CHEMIN_BATTERIES}
        statut={statuts.batteries}
        anime={anime}
        marqueur={marqueurs}
      />
      <Cable
        chemin={CHEMIN_ONDULEUR}
        statut={statuts.onduleur}
        anime={anime}
        marqueur={marqueurs}
      />
      <Cable
        chemin={CHEMIN_ANTENNE}
        statut={statuts.antenne}
        anime={anime}
        marqueur={marqueurs}
      />
    </>
  );
}

/* ───────── Ondes de diffusion : visibles seulement si le signal est rayonné ───────── */

const NB_ONDES = 3;
const DUREE_ONDE = 3.2; // secondes pour une onde complète
const PORTEE_ONDE = 11;

function OndesDiffusion({ anime }: { anime: boolean }) {
  const ondes = useRef<(THREE.Mesh | null)[]>([]);

  useFrame(({ clock }) => {
    ondes.current.forEach((onde, i) => {
      if (!onde) return;
      const phase = (clock.elapsedTime / DUREE_ONDE + i / NB_ONDES) % 1;
      const echelle = 1 + phase * PORTEE_ONDE;
      onde.scale.setScalar(echelle);
      const matiere = onde.material as THREE.MeshBasicMaterial;
      matiere.opacity = 0.16 * Math.pow(1 - phase, 1.6);
    });
  });

  // Sans animation, aucune onde : le signal est indiqué par les câbles
  if (!anime) return null;

  return (
    <group>
      {Array.from({ length: NB_ONDES }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            ondes.current[i] = m;
          }}
          raycast={() => null}
        >
          <sphereGeometry args={[1, 32, 16]} />
          <meshBasicMaterial
            color={VERT}
            transparent
            opacity={0}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      ))}
    </group>
  );
}

/* ───────── Petites briques de la scène ───────── */

function Barre({ a, b, rayon, couleur }: BarreProps) {
  const direction = new THREE.Vector3().subVectors(b, a);
  const longueur = direction.length();
  const milieu = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const orientation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );

  return (
    <mesh position={milieu} quaternion={orientation} castShadow>
      <cylinderGeometry args={[rayon, rayon, longueur, 6]} />
      <meshStandardMaterial color={couleur} roughness={0.5} metalness={0.4} />
    </mesh>
  );
}

interface BoiteProps {
  taille: Point3;
  position: Point3;
  couleur: string;
  aretes?: boolean;
}

function Boite({ taille, position, couleur, aretes = true }: BoiteProps) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={taille} />
      <meshStandardMaterial color={couleur} roughness={0.6} metalness={0.05} />
      {aretes && <Edges color={ACIER_FONCE} />}
    </mesh>
  );
}

/** Paroi en verre dépoli : on voit l'intérieur, elle ne bloque pas les clics et ne fait pas d'ombre */
function Mur({
  taille,
  position,
  opacite = 0.3,
}: {
  taille: Point3;
  position: Point3;
  opacite?: number;
}) {
  return (
    <mesh position={position} raycast={() => null}>
      <boxGeometry args={taille} />
      <meshStandardMaterial
        color={BLANC}
        transparent
        opacity={opacite}
        depthWrite={false}
        roughness={0.15}
        metalness={0.1}
      />
      <Edges color={ACIER_FONCE} />
    </mesh>
  );
}

/** Toit plein : il s'efface en douceur quand on demande à voir l'intérieur */
function Toit({ visible }: { visible: boolean }) {
  const maillage = useRef<THREE.Mesh>(null);
  const matiere = useRef<THREE.MeshStandardMaterial>(null);
  const niveau = useRef(visible ? 1 : 0);

  useFrame((_, delta) => {
    niveau.current = THREE.MathUtils.damp(niveau.current, visible ? 1 : 0, 8, delta);
    if (matiere.current) matiere.current.opacity = 0.95 * niveau.current;
    if (maillage.current) maillage.current.visible = niveau.current > 0.02;
  });

  return (
    <mesh ref={maillage} position={[0, 3.325, 0]} castShadow>
      <boxGeometry args={[8.6, 0.25, 5.6]} />
      <meshStandardMaterial
        ref={matiere}
        color="#F3F4F6"
        transparent
        opacity={0.95}
        roughness={0.6}
      />
      <Edges color={ACIER_FONCE} />
    </mesh>
  );
}

/**
 * Balise d'obstacle : un éclat doux, puis une pause, comme une vraie lampe de pylône.
 * Avec « mouvement réduit », elle reste allumée à intensité fixe.
 */
function Balise({ anime }: { anime: boolean }) {
  const lampe = useRef<THREE.MeshStandardMaterial>(null);
  const halo = useRef<THREE.MeshBasicMaterial>(null);
  const lumiere = useRef<THREE.PointLight>(null);

  useFrame(({ clock }) => {
    let niveau = 0.6;
    if (anime) {
      const phase = (clock.elapsedTime % PERIODE_BALISE) / PERIODE_BALISE;
      // Allumée pendant 35 % du cycle, avec montée et descente progressives
      niveau = phase < 0.35 ? Math.sin((Math.PI * phase) / 0.35) : 0;
    }
    if (lampe.current) lampe.current.emissiveIntensity = 0.12 + 2.4 * niveau;
    if (halo.current) halo.current.opacity = 0.5 * niveau;
    if (lumiere.current) lumiere.current.intensity = 4 * niveau;
  });

  return (
    <group position={[0, 4.42, 0]}>
      {/* Embase de la lampe */}
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[0.16, 0.22, 0.16, 16]} />
        <meshStandardMaterial color={ACIER_FONCE} roughness={0.5} metalness={0.3} />
      </mesh>
      {/* Dôme lumineux */}
      <mesh position={[0, 0.16, 0]}>
        <sphereGeometry args={[0.2, 20, 20]} />
        <meshStandardMaterial
          ref={lampe}
          color={BALISE}
          emissive={BALISE}
          emissiveIntensity={0.12}
          roughness={0.3}
        />
      </mesh>
      {/* Halo autour de la lampe : il ne bloque pas les clics */}
      <mesh position={[0, 0.16, 0]} raycast={() => null}>
        <sphereGeometry args={[0.6, 20, 20]} />
        <meshBasicMaterial
          ref={halo}
          color={BALISE}
          transparent
          opacity={0}
          depthWrite={false}
          fog={false}
        />
      </mesh>
      <pointLight
        ref={lumiere}
        position={[0, 0.16, 0]}
        color={BALISE}
        distance={9}
        decay={2}
        intensity={0}
      />
    </group>
  );
}

/* ───────── Témoins d'état : épingle, ondes au sol, étiquette ───────── */

interface TemoinProps {
  etat: EtatEquipement;
  selectionne: boolean;
  hauteur: number;
  rayon: number;
  anime: boolean;
}

const NB_ONDES_SOL = 2;
const DUREE_ONDE_SOL = 2.2;

/**
 * Conforme : petite sphère verte, discrète.
 * Alerte : épingle rouge qui flotte, ondes rouges qui partent du sol (ou bulle autour de l'antenne).
 */
function Temoin({ etat, selectionne, hauteur, rayon, anime }: TemoinProps) {
  const alerte = etat === "alerte";
  const couleur = couleurEtat(etat);
  const epingle = useRef<THREE.Group>(null);
  const ondes = useRef<(THREE.Mesh | null)[]>([]);
  const bulle = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;

    if (epingle.current) {
      const flottement = alerte && anime ? Math.sin(t * 3) * 0.25 : 0;
      epingle.current.position.y = hauteur + flottement;
    }

    if (!alerte) return;

    ondes.current.forEach((onde, i) => {
      if (!onde) return;
      const phase = anime
        ? (t / DUREE_ONDE_SOL + i / NB_ONDES_SOL) % 1
        : 0.3 + i * 0.4;
      const echelle = 1 + phase * 0.9;
      onde.scale.set(echelle, echelle, 1);
      (onde.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - phase);
    });

    if (bulle.current) {
      const souffle = anime ? 1 + Math.sin(t * 3) * 0.06 : 1;
      bulle.current.scale.setScalar(souffle);
      (bulle.current.material as THREE.MeshBasicMaterial).opacity = anime
        ? 0.1 + 0.06 * Math.sin(t * 3)
        : 0.14;
    }
  });

  return (
    <>
      {hauteur > 0 && (
        <group ref={epingle} position={[0, hauteur, 0]} scale={selectionne ? 1.4 : 1}>
          {alerte ? (
            <>
              <mesh position={[0, 0.78, 0]}>
                <sphereGeometry args={[0.38, 20, 20]} />
                <meshStandardMaterial
                  color={ROUGE}
                  emissive={ROUGE}
                  emissiveIntensity={1.3}
                />
              </mesh>
              <mesh position={[0, 0.28, 0]} rotation={[Math.PI, 0, 0]}>
                <coneGeometry args={[0.32, 0.8, 16]} />
                <meshStandardMaterial
                  color={ROUGE}
                  emissive={ROUGE}
                  emissiveIntensity={1.1}
                />
              </mesh>
            </>
          ) : (
            <mesh scale={0.75}>
              <sphereGeometry args={[0.3, 20, 20]} />
              <meshStandardMaterial
                color={couleur}
                emissive={couleur}
                emissiveIntensity={0.7}
              />
            </mesh>
          )}
        </group>
      )}

      {rayon > 0 && (
        <>
          <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[rayon, rayon + (selectionne ? 0.5 : 0.25), 64]} />
            <meshBasicMaterial
              color={couleur}
              transparent
              opacity={selectionne ? 0.95 : alerte ? 0.9 : 0.55}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          {alerte &&
            Array.from({ length: NB_ONDES_SOL }, (_, i) => (
              <mesh
                key={i}
                ref={(m) => {
                  ondes.current[i] = m;
                }}
                position={[0, 0.05, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                raycast={() => null}
              >
                <ringGeometry args={[rayon, rayon + 0.2, 64]} />
                <meshBasicMaterial
                  color={ROUGE}
                  transparent
                  opacity={0}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
            ))}
        </>
      )}

      {/* Antenne : pas d'anneau au sol, on enveloppe la tête d'une bulle rouge */}
      {rayon === 0 && alerte && (
        <mesh ref={bulle} position={[0, 2.8, 0]} raycast={() => null}>
          <sphereGeometry args={[2.6, 24, 16]} />
          <meshBasicMaterial
            color={ROUGE}
            transparent
            opacity={0.12}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      )}
    </>
  );
}

interface EtiquetteProps {
  hauteur: number;
  nom: string;
  etat: EtatEquipement;
  message?: string;
  selectionne: boolean;
  onClic: () => void;
}

/** Bulle flottante : les alertes disent tout de suite ce qui se passe */
function Etiquette({
  hauteur,
  nom,
  etat,
  message,
  selectionne,
  onClic,
}: EtiquetteProps) {
  const alerte = etat === "alerte";

  return (
    <Html
      position={[0, hauteur, 0]}
      center
      zIndexRange={[30, 0]}
      style={{ pointerEvents: "none" }}
    >
      <button
        type="button"
        className={`jum-etiquette jum-etiquette--${etat}${
          selectionne ? " actif" : ""
        }`}
        onClick={(e) => {
          e.stopPropagation();
          onClic();
        }}
      >
        {alerte ? (
          <span className="jum-etiquette-icone" aria-hidden="true">
            !
          </span>
        ) : (
          <i className="jum-point jum-point--conforme" aria-hidden="true" />
        )}
        <span className="jum-etiquette-texte">
          <strong>{nom}</strong>
          {alerte && message && <small>{message}</small>}
        </span>
      </button>
    </Html>
  );
}

interface ZoneProps {
  id: IdEquipement;
  nom: string;
  etat: EtatEquipement;
  position: Point3;
  selectionne: boolean;
  survole: boolean;
  hauteurTemoin: number;
  rayonAnneau: number;
  hauteurEtiquette: number;
  message?: string;
  modeEtiquettes: ModeEtiquettes;
  anime: boolean;
  onSelection: (id: IdEquipement) => void;
  onSurvol: (id: IdEquipement | null) => void;
  children: ReactNode;
}

/** Un équipement cliquable : son groupe 3D, son témoin, son anneau et son étiquette */
function Zone({
  id,
  nom,
  etat,
  position,
  selectionne,
  survole,
  hauteurTemoin,
  rayonAnneau,
  hauteurEtiquette,
  message,
  modeEtiquettes,
  anime,
  onSelection,
  onSurvol,
  children,
}: ZoneProps) {
  // « alertes » : les alertes, plus l'équipement survolé ou choisi · « toutes » · « aucune »
  const etiquetteVisible =
    modeEtiquettes === "toutes" ||
    (modeEtiquettes === "alertes" &&
      (etat === "alerte" || survole || selectionne));

  return (
    <group
      position={position}
      onClick={(e) => {
        e.stopPropagation();
        onSelection(id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onSurvol(id);
      }}
      onPointerOut={() => onSurvol(null)}
    >
      {children}
      <Temoin
        etat={etat}
        selectionne={selectionne}
        hauteur={hauteurTemoin}
        rayon={rayonAnneau}
        anime={anime}
      />
      {etiquetteVisible && (
        <Etiquette
          hauteur={hauteurEtiquette}
          nom={nom}
          etat={etat}
          message={message}
          selectionne={selectionne}
          onClic={() => onSelection(id)}
        />
      )}
    </group>
  );
}

/* ───────── Ciel et décor lointain ───────── */

/** Dôme de ciel : bleu clair en haut, couleur de brume à l'horizon */
function Ciel() {
  const geometrie = useMemo(() => {
    const g = new THREE.SphereGeometry(RAYON_CIEL, 32, 24);
    const positions = g.attributes.position;
    const couleurs = new Float32Array(positions.count * 3);
    const haut = new THREE.Color(CIEL_HAUT);
    const horizon = new THREE.Color(CIEL_HORIZON);
    const c = new THREE.Color();

    for (let i = 0; i < positions.count; i++) {
      const t = THREE.MathUtils.clamp(positions.getY(i) / RAYON_CIEL, 0, 1);
      c.copy(horizon).lerp(haut, Math.pow(t, 0.55));
      couleurs[i * 3] = c.r;
      couleurs[i * 3 + 1] = c.g;
      couleurs[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(couleurs, 3));
    return g;
  }, []);

  useEffect(() => () => geometrie.dispose(), [geometrie]);

  return (
    <mesh geometry={geometrie} raycast={() => null}>
      <meshBasicMaterial
        vertexColors
        side={THREE.BackSide}
        fog={false}
        depthWrite={false}
      />
    </mesh>
  );
}

/* ───────── Maquette : le site est posé sur un vrai bloc de terrain ───────── */

const TAILLE_BLOC = 40;
// Couches visibles sur les flancs du bloc, de la surface vers le bas
const COUCHES_SOL = [
  { hauteur: 0.4, couleur: "#D4E6D9" }, // herbe
  { hauteur: 1.2, couleur: "#B8A184" }, // terre
  { hauteur: 1.8, couleur: "#9B8770" }, // argile
  { hauteur: 2.2, couleur: "#6F6B67" }, // roche
];
const PROFONDEUR_BLOC = COUCHES_SOL.reduce((somme, c) => somme + c.hauteur, 0);

/** Un cube de terrain en coupe : on voit son épaisseur et ses couches sur les quatre côtés */
function BlocTerrain({ onClic }: { onClic: () => void }) {
  let sommet = 0;
  return (
    <group>
      {COUCHES_SOL.map((couche, i) => {
        const y = sommet - couche.hauteur / 2;
        sommet -= couche.hauteur;
        return (
          <mesh
            key={i}
            position={[0, y, 0]}
            onClick={i === 0 ? onClic : undefined}
            receiveShadow={i === 0}
          >
            <boxGeometry args={[TAILLE_BLOC, couche.hauteur, TAILLE_BLOC]} />
            <meshStandardMaterial color={couche.couleur} roughness={1} />
            <Edges color="#4B4540" />
          </mesh>
        );
      })}
    </group>
  );
}

/* ───────── Caméra guidée : elle vole vers l'équipement choisi ───────── */

interface ControlesOrbite {
  target: THREE.Vector3;
  update: () => void;
  addEventListener: (type: string, ecouteur: () => void) => void;
  removeEventListener: (type: string, ecouteur: () => void) => void;
}

const VUE_GLOBALE: Point3 = [0, 5, 0];

const FOCUS: Record<IdEquipement, { cible: Point3; distance: number }> = {
  antenne: { cible: [-9, 26, -7], distance: 30 },
  pylone: { cible: [-9, 12, -7], distance: 56 },
  batiment: { cible: [6, 1.6, 3], distance: 40 },
  emetteur: { cible: [3.8, 1.4, 1.9], distance: 20 },
  onduleur: { cible: [6.2, 1.2, 1.9], distance: 20 },
  batteries: { cible: [14, 1, 2.4], distance: 30 },
  groupe: { cible: [6, 1, 11], distance: 26 },
};

function GuideCamera({
  selection,
  anime,
}: {
  selection: IdEquipement | null;
  anime: boolean;
}) {
  const controles = useThree(
    (s) => s.controls
  ) as unknown as ControlesOrbite | null;
  const camera = useThree((s) => s.camera);
  const cible = useRef(new THREE.Vector3(...VUE_GLOBALE));
  const distance = useRef<number | null>(null);
  const enCours = useRef(false);
  const direction = useRef(new THREE.Vector3());

  // Nouvelle sélection : on prépare le trajet
  useEffect(() => {
    const foyer = selection ? FOCUS[selection] : null;
    cible.current.set(...(foyer ? foyer.cible : VUE_GLOBALE));
    distance.current = foyer ? foyer.distance : null;
    enCours.current = true;
  }, [selection]);

  // Si la personne reprend la main (glisser, molette), on arrête le trajet
  useEffect(() => {
    if (!controles) return;
    const arreter = () => {
      enCours.current = false;
    };
    controles.addEventListener("start", arreter);
    return () => controles.removeEventListener("start", arreter);
  }, [controles]);

  useFrame((_, delta) => {
    if (!controles || !enCours.current) return;
    // Sans animation (mouvement réduit), la caméra saute directement à la bonne vue
    const k = anime ? 1 - Math.exp(-delta * 4) : 1;

    controles.target.lerp(cible.current, k);
    let termine = controles.target.distanceTo(cible.current) < 0.05;

    if (distance.current !== null) {
      direction.current.subVectors(camera.position, controles.target);
      const actuelle = direction.current.length();
      const suivante = actuelle + (distance.current - actuelle) * k;
      camera.position
        .copy(controles.target)
        .add(direction.current.setLength(suivante));
      termine = termine && Math.abs(distance.current - suivante) < 0.05;
    }

    controles.update();
    if (termine) enCours.current = false;
  });

  return null;
}

/* ───────── Contenu de la scène ───────── */

export interface Scene3DProps {
  etats: Record<IdEquipement, EtatEquipement>;
  selection: IdEquipement | null;
  onSelection: (id: IdEquipement | null) => void;
  toitVisible: boolean;
  rotationAuto: boolean;
  signalAnime: boolean;
  /** Phrase courte affichée dans la bulle d'une alerte (ex. « Panne émetteur ») */
  messages?: Partial<Record<IdEquipement, string>>;
  /** Étiquettes affichées dans la scène (par défaut : seulement les alertes) */
  etiquettes?: ModeEtiquettes;
}

function Contenu({
  etats,
  selection,
  onSelection,
  toitVisible,
  rotationAuto,
  signalAnime,
  messages,
  etiquettes = "alertes",
}: Scene3DProps) {
  const { gl } = useThree();
  const [survol, setSurvol] = useState<IdEquipement | null>(null);

  useEffect(() => {
    gl.domElement.style.cursor = survol ? "pointer" : "grab";
  }, [gl, survol]);

  const statuts = calculerChaine(etats);
  const signalRayonne = statuts.antenne === "circule" && etats.antenne === "conforme";

  const zone = (id: IdEquipement) => ({
    id,
    nom: NOMS[id],
    etat: etats[id],
    selectionne: selection === id,
    survole: survol === id,
    message: messages?.[id],
    modeEtiquettes: etiquettes,
    anime: signalAnime,
    onSelection,
    onSurvol: setSurvol,
  });

  const deselectionner = () => onSelection(null);

  return (
    <>
      {/* Ciel et brume lointaine */}
      <Ciel />
      <fog attach="fog" args={[CIEL_HORIZON, 110, 200]} />

      {/* Reflets doux sur les métaux, sans aucun fichier externe */}
      <Environment resolution={256}>
        <Lightformer
          form="rect"
          intensity={1}
          color="#FFFFFF"
          position={[0, 12, 14]}
          scale={[40, 14, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.6}
          color="#DDEBFF"
          position={[-16, 6, -8]}
          rotation-y={Math.PI / 2}
          scale={[30, 10, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.4}
          color="#FFF4E0"
          position={[16, 4, -10]}
          rotation-y={-Math.PI / 2}
          scale={[30, 8, 1]}
        />
        <Lightformer
          form="ring"
          intensity={0.7}
          color="#FFFFFF"
          position={[0, 22, 0]}
          rotation-x={Math.PI / 2}
          scale={20}
        />
      </Environment>

      {/* Lumière : ambiance douce + soleil qui projette les ombres */}
      <ambientLight intensity={0.12} />
      <hemisphereLight args={["#FFFFFF", "#E6F2EA", 0.22]} />
      <directionalLight
        position={[26, 30, 14]}
        intensity={2.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-35}
        shadow-camera-right={35}
        shadow-camera-top={35}
        shadow-camera-bottom={-35}
        shadow-camera-near={1}
        shadow-camera-far={110}
        shadow-bias={-0.0005}
        shadow-normalBias={0.04}
      />
      {/* Lumière de remplissage froide, sans ombre : les faces à l'ombre restent lisibles */}
      <directionalLight position={[-20, 12, -16]} intensity={0.45} color="#CFE0FF" />

      {/* Terrain : un bloc épais, vu en coupe */}
      <BlocTerrain onClic={deselectionner} />
      {/* Quadrillage de plan technique, visible autour de la plateforme */}
      <gridHelper
        args={[40, 40, "#BFD3C7", "#D3E3DA"]}
        position={[0, 0.01, 0]}
        raycast={() => null}
      />
      <mesh position={[2, 0.06, 2]} onClick={deselectionner} receiveShadow>
        <boxGeometry args={[31, 0.12, 25]} />
        <meshStandardMaterial color="#F8F8F6" roughness={0.9} />
        <Edges color={GRIS_CLAIR} />
      </mesh>


      {/* Pylône métallique */}
      <Zone
        {...zone("pylone")}
        position={[-9, 0.12, -7]}
        hauteurTemoin={0}
        rayonAnneau={3.2}
        hauteurEtiquette={13}
      >
        <Boite
          taille={[4.4, SOCLE, 4.4]}
          position={[0, SOCLE / 2, 0]}
          couleur={GRIS_CLAIR}
        />
        <group position={[0, SOCLE, 0]}>
          {TREILLIS.map(({ cle, a, b, rayon, couleur }) => (
            <Barre key={cle} a={a} b={b} rayon={rayon} couleur={couleur} />
          ))}
        </group>
      </Zone>

      {/* Antenne de diffusion, au sommet du pylône */}
      <Zone
        {...zone("antenne")}
        position={[-9, 0.12 + SOCLE + HAUTEUR_PYLONE, -7]}
        hauteurTemoin={5.9}
        rayonAnneau={0}
        hauteurEtiquette={8.6}
      >
        <mesh position={[0, 2, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.12, 4, 12]} />
          <meshStandardMaterial color={ACIER_CLAIR} roughness={0.4} metalness={0.5} />
        </mesh>
        <mesh position={[0, 4.15, 0]} castShadow>
          <sphereGeometry args={[0.2, 12, 12]} />
          <meshStandardMaterial color={BLANC} />
        </mesh>
        {ANGLES_ANTENNE.map((angle) => (
          <group key={angle} rotation={[0, angle, 0]}>
            <Boite taille={[0.12, 2.2, 0.7]} position={[0.8, 2.6, 0]} couleur={BLANC} />
            <Boite
              taille={[0.8, 0.08, 0.08]}
              position={[0.4, 1.9, 0]}
              couleur={ACIER_CLAIR}
              aretes={false}
            />
            <Boite
              taille={[0.8, 0.08, 0.08]}
              position={[0.4, 3.3, 0]}
              couleur={ACIER_CLAIR}
              aretes={false}
            />
          </group>
        ))}
        <Balise anime={signalAnime} />
      </Zone>

      {/* Ondes vertes autour de l'antenne : le signal est bien diffusé */}
      {signalRayonne && (
        <group position={[-9, 0.12 + SOCLE + HAUTEUR_PYLONE + 2.7, -7]}>
          <OndesDiffusion anime={signalAnime} />
        </group>
      )}

      {/* Bâtiment technique */}
      <Zone
        {...zone("batiment")}
        position={[6, 0.12, 3]}
        hauteurTemoin={5.2}
        rayonAnneau={5.3}
        hauteurEtiquette={7}
      >
        <Boite taille={[8, 0.2, 5]} position={[0, 0.1, 0]} couleur={GRIS_CLAIR} />
        <Mur taille={[8, 3, 0.2]} position={[0, 1.7, -2.4]} />
        <Mur taille={[8, 3, 0.2]} position={[0, 1.7, 2.4]} />
        <Mur taille={[0.2, 3, 4.6]} position={[-3.9, 1.7, 0]} />
        <Mur taille={[0.2, 3, 4.6]} position={[3.9, 1.7, 0]} />
        <Boite
          taille={[1.1, 2.1, 0.1]}
          position={[0, 1.25, 2.55]}
          couleur={ACIER_FONCE}
          aretes={false}
        />
        {/* Toit plein, qui s'efface pour montrer l'intérieur */}
        <Toit visible={toitVisible} />
      </Zone>

      {/* Émetteur (dans le bâtiment) */}
      <Zone
        {...zone("emetteur")}
        position={[3.8, 0.32, 1.9]}
        hauteurTemoin={2.5}
        rayonAnneau={0.9}
        hauteurEtiquette={4.6}
      >
        <Boite taille={[1.3, 2.1, 0.9]} position={[0, 1.05, 0]} couleur="#F9FAFB" />
        <Boite
          taille={[1.1, 1.7, 0.04]}
          position={[0, 1.05, 0.47]}
          couleur={ACIER_FONCE}
          aretes={false}
        />
        {[0.55, 1.05, 1.55].map((y) => (
          <Boite
            key={y}
            taille={[0.9, 0.05, 0.03]}
            position={[0, y, 0.5]}
            couleur={ACIER_CLAIR}
            aretes={false}
          />
        ))}
      </Zone>

      {/* Onduleur (dans le bâtiment) */}
      <Zone
        {...zone("onduleur")}
        position={[6.2, 0.32, 1.9]}
        hauteurTemoin={2.2}
        rayonAnneau={0.85}
        hauteurEtiquette={4.2}
      >
        <Boite taille={[1.1, 1.7, 0.8]} position={[0, 0.85, 0]} couleur="#F9FAFB" />
        <Boite
          taille={[0.8, 0.45, 0.03]}
          position={[0, 1.2, 0.415]}
          couleur={ACIER_FONCE}
          aretes={false}
        />
        <Boite
          taille={[0.8, 0.05, 0.03]}
          position={[0, 0.6, 0.415]}
          couleur={ACIER_CLAIR}
          aretes={false}
        />
        <Boite
          taille={[0.8, 0.05, 0.03]}
          position={[0, 0.4, 0.415]}
          couleur={ACIER_CLAIR}
          aretes={false}
        />
      </Zone>

      {/* Parc de batteries */}
      <Zone
        {...zone("batteries")}
        position={[14, 0.12, 2.4]}
        hauteurTemoin={2.8}
        rayonAnneau={3.1}
        hauteurEtiquette={4.8}
      >
        {[-0.8, 0.8].flatMap((x) =>
          [-1.7, 0, 1.7].map((z) => (
            <group key={`${x}-${z}`} position={[x, 0, z]}>
              <Boite taille={[1.2, 1.4, 1.4]} position={[0, 0.7, 0]} couleur={BLANC} />
              <Boite
                taille={[1.26, 0.1, 1.46]}
                position={[0, 1.45, 0]}
                couleur={ACIER_FONCE}
                aretes={false}
              />
            </group>
          ))
        )}
      </Zone>

      {/* Groupe électrogène */}
      <Zone
        {...zone("groupe")}
        position={[6, 0.12, 11]}
        hauteurTemoin={3.4}
        rayonAnneau={2.4}
        hauteurEtiquette={5.4}
      >
        <Boite
          taille={[3.6, 0.15, 1.7]}
          position={[0, 0.075, 0]}
          couleur={ACIER_FONCE}
          aretes={false}
        />
        <Boite taille={[2, 1.4, 1.4]} position={[-0.7, 0.85, 0]} couleur={BLANC} />
        <Boite taille={[1.2, 1.2, 1.3]} position={[1, 0.75, 0]} couleur={GRIS_CLAIR} />
        <mesh position={[-1.2, 2, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.1, 0.9, 12]} />
          <meshStandardMaterial color={ACIER_CLAIR} roughness={0.4} metalness={0.5} />
        </mesh>
      </Zone>

      {/* Chaîne du signal : énergie → onduleur → émetteur → antenne */}
      <ChaineSignal
        etats={etats}
        anime={signalAnime}
        marqueurs={etiquettes !== "aucune"}
      />

      <ContactShadows
        position={[0, 0.125, 0]}
        scale={50}
        blur={2.4}
        far={32}
        opacity={0.3}
        frames={1}
        resolution={1024}
      />
      {/* Ombre douce sous le bloc : il flotte comme une maquette */}
      <ContactShadows
        position={[0, -PROFONDEUR_BLOC - 0.05, 0]}
        scale={80}
        blur={3.5}
        far={14}
        opacity={0.4}
        frames={1}
        resolution={512}
      />

      <GuideCamera selection={selection} anime={signalAnime} />

      <OrbitControls
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minDistance={8}
        maxDistance={130}
        maxPolarAngle={Math.PI / 2.08}
        target={VUE_GLOBALE}
        autoRotate={rotationAuto && selection === null}
        autoRotateSpeed={0.5}
      />
    </>
  );
}

export default function Scene3D(props: Scene3DProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 0.95,
      }}
      camera={{ position: [50, 38, 50], fov: 32, near: 0.5, far: 400 }}
      onPointerMissed={() => props.onSelection(null)}
    >
      <Contenu {...props} />
    </Canvas>
  );
}