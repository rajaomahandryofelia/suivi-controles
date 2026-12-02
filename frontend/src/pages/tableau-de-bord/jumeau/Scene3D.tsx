import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Edges, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { EtatEquipement, IdEquipement } from "./donnees";

const VERT = "#007A3D";
const ROUGE = "#ED1C24";
const ACIER_FONCE = "#343434";
const ACIER_CLAIR = "#6B7280";
const BLANC = "#FFFFFF";
const GRIS_CLAIR = "#E5E7EB";
const GRIS_COUPE = "#9CA3AF";

const HAUTEUR_PYLONE = 24;
const NIVEAUX = 6;
const RAYON_BASE = 1.7;
const RAYON_SOMMET = 0.55;
const SOCLE = 0.3;

const ANGLES_ANTENNE = [0, 120, 240].map((deg) => THREE.MathUtils.degToRad(deg));

type Point3 = [number, number, number];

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

type StatutCable = "circule" | "alerte" | "coupe";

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
  circule: ACIER_FONCE,
  alerte: ROUGE,
  coupe: GRIS_COUPE,
};

/** Un tronçon de câble : il ne bloque pas les clics */
function Fil({
  a,
  b,
  couleur,
}: {
  a: THREE.Vector3;
  b: THREE.Vector3;
  couleur: string;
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
    <mesh position={milieu} quaternion={orientation} raycast={() => null}>
      <cylinderGeometry args={[0.07, 0.07, longueur, 6]} />
      <meshStandardMaterial color={couleur} roughness={0.6} metalness={0.2} />
    </mesh>
  );
}

interface CableProps {
  chemin: Chemin;
  statut: StatutCable;
  anime: boolean;
}

/** Un câble et ses points verts, qui circulent seulement si le courant passe */
function Cable({ chemin, statut, anime }: CableProps) {
  const groupePoints = useRef<THREE.Group>(null);
  const cible = useMemo(() => new THREE.Vector3(), []);
  const nombre = Math.max(2, Math.round(chemin.total / ESPACEMENT_POINTS));

  useFrame(({ clock }) => {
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
          couleur={COULEUR_CABLE[statut]}
        />
      ))}
      <group ref={groupePoints} visible={statut === "circule"}>
        {Array.from({ length: nombre }, (_, i) => (
          <mesh key={i} raycast={() => null}>
            <sphereGeometry args={[0.17, 12, 12]} />
            <meshStandardMaterial
              color={VERT}
              emissive={VERT}
              emissiveIntensity={1}
            />
          </mesh>
        ))}
      </group>
    </>
  );
}

interface ChaineSignalProps {
  etats: Record<IdEquipement, EtatEquipement>;
  anime: boolean;
}

/**
 * Groupe et batteries alimentent chacun leur câble tant qu'ils sont conformes.
 * L'onduleur est alimenté si le groupe OU les batteries sont conformes.
 * Le signal continue jusqu'à l'antenne tant que rien ne l'interrompt.
 */
function ChaineSignal({ etats, anime }: ChaineSignalProps) {
  const alimentation =
    etats.groupe === "conforme" || etats.batteries === "conforme";

  const groupe: StatutCable = etats.groupe === "conforme" ? "circule" : "alerte";
  const batteries: StatutCable =
    etats.batteries === "conforme" ? "circule" : "alerte";

  let onduleur: StatutCable = "circule";
  if (etats.onduleur === "alerte") onduleur = "alerte";
  else if (!alimentation) onduleur = "coupe";

  let antenne: StatutCable = "circule";
  if (etats.emetteur === "alerte") antenne = "alerte";
  else if (onduleur !== "circule") antenne = "coupe";

  return (
    <>
      <Cable chemin={CHEMIN_GROUPE} statut={groupe} anime={anime} />
      <Cable chemin={CHEMIN_BATTERIES} statut={batteries} anime={anime} />
      <Cable chemin={CHEMIN_ONDULEUR} statut={onduleur} anime={anime} />
      <Cable chemin={CHEMIN_ANTENNE} statut={antenne} anime={anime} />
    </>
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
    <mesh position={milieu} quaternion={orientation}>
      <cylinderGeometry args={[rayon, rayon, longueur, 6]} />
      <meshStandardMaterial color={couleur} roughness={0.6} metalness={0.2} />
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
    <mesh position={position}>
      <boxGeometry args={taille} />
      <meshStandardMaterial color={couleur} roughness={0.7} />
      {aretes && <Edges color={ACIER_FONCE} />}
    </mesh>
  );
}

/** Mur en verre dépoli : on voit l'intérieur, et il ne bloque pas les clics */
function Mur({ taille, position }: { taille: Point3; position: Point3 }) {
  return (
    <mesh position={position} raycast={() => null}>
      <boxGeometry args={taille} />
      <meshStandardMaterial
        color={BLANC}
        transparent
        opacity={0.3}
        depthWrite={false}
        roughness={0.2}
      />
      <Edges color={ACIER_FONCE} />
    </mesh>
  );
}

interface TemoinProps {
  etat: EtatEquipement;
  selectionne: boolean;
  hauteur: number;
  rayon: number;
}

/** Témoin lumineux au-dessus de l'équipement + anneau au sol, vert ou rouge */
function Temoin({ etat, selectionne, hauteur, rayon }: TemoinProps) {
  const couleur = couleurEtat(etat);

  return (
    <>
      {hauteur > 0 && (
        <mesh position={[0, hauteur, 0]} scale={selectionne ? 1.6 : 1}>
          <sphereGeometry args={[0.3, 20, 20]} />
          <meshStandardMaterial
            color={couleur}
            emissive={couleur}
            emissiveIntensity={0.8}
          />
        </mesh>
      )}
      {rayon > 0 && (
        <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[rayon, rayon + (selectionne ? 0.5 : 0.25), 64]} />
          <meshBasicMaterial
            color={couleur}
            transparent
            opacity={selectionne ? 0.95 : 0.55}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}
    </>
  );
}

interface ZoneProps {
  id: IdEquipement;
  etat: EtatEquipement;
  position: Point3;
  selectionne: boolean;
  hauteurTemoin: number;
  rayonAnneau: number;
  onSelection: (id: IdEquipement) => void;
  onSurvol: (id: IdEquipement | null) => void;
  children: ReactNode;
}

/** Un équipement cliquable : son groupe 3D, son témoin et son anneau */
function Zone({
  id,
  etat,
  position,
  selectionne,
  hauteurTemoin,
  rayonAnneau,
  onSelection,
  onSurvol,
  children,
}: ZoneProps) {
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
      />
    </group>
  );
}

/* ───────── Contenu de la scène ───────── */

export interface Scene3DProps {
  etats: Record<IdEquipement, EtatEquipement>;
  selection: IdEquipement | null;
  onSelection: (id: IdEquipement | null) => void;
  toitVisible: boolean;
  rotationAuto: boolean;
  signalAnime: boolean;
}

function Contenu({
  etats,
  selection,
  onSelection,
  toitVisible,
  rotationAuto,
  signalAnime,
}: Scene3DProps) {
  const { gl } = useThree();
  const [survol, setSurvol] = useState<IdEquipement | null>(null);

  useEffect(() => {
    gl.domElement.style.cursor = survol ? "pointer" : "grab";
  }, [gl, survol]);

  const zone = (id: IdEquipement) => ({
    id,
    etat: etats[id],
    selectionne: selection === id,
    onSelection,
    onSurvol: setSurvol,
  });

  const deselectionner = () => onSelection(null);

  return (
    <>
      <ambientLight intensity={0.9} />
      <directionalLight position={[18, 28, 12]} intensity={1.6} />
      <hemisphereLight args={["#FFFFFF", "#E6F2EA", 0.5]} />

      {/* Terrain et plateforme */}
      <mesh position={[0, -0.3, 0]} onClick={deselectionner}>
        <boxGeometry args={[40, 0.6, 40]} />
        <meshStandardMaterial color="#E6F2EA" roughness={1} />
      </mesh>
      <mesh position={[2, 0.06, 2]} onClick={deselectionner}>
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
        hauteurTemoin={5.4}
        rayonAnneau={0}
      >
        <mesh position={[0, 2, 0]}>
          <cylinderGeometry args={[0.12, 0.12, 4, 12]} />
          <meshStandardMaterial color={ACIER_CLAIR} roughness={0.5} metalness={0.3} />
        </mesh>
        <mesh position={[0, 4.15, 0]}>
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
      </Zone>

      {/* Bâtiment technique */}
      <Zone
        {...zone("batiment")}
        position={[6, 0.12, 3]}
        hauteurTemoin={5.2}
        rayonAnneau={5.3}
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
        {toitVisible && (
          <Boite taille={[8.6, 0.25, 5.6]} position={[0, 3.325, 0]} couleur="#F3F4F6" />
        )}
      </Zone>

      {/* Émetteur (dans le bâtiment) */}
      <Zone
        {...zone("emetteur")}
        position={[3.8, 0.32, 1.9]}
        hauteurTemoin={2.5}
        rayonAnneau={0.9}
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
      >
        <Boite
          taille={[3.6, 0.15, 1.7]}
          position={[0, 0.075, 0]}
          couleur={ACIER_FONCE}
          aretes={false}
        />
        <Boite taille={[2, 1.4, 1.4]} position={[-0.7, 0.85, 0]} couleur={BLANC} />
        <Boite taille={[1.2, 1.2, 1.3]} position={[1, 0.75, 0]} couleur={GRIS_CLAIR} />
        <mesh position={[-1.2, 2, 0]}>
          <cylinderGeometry args={[0.1, 0.1, 0.9, 12]} />
          <meshStandardMaterial color={ACIER_CLAIR} roughness={0.5} metalness={0.3} />
        </mesh>
      </Zone>

      {/* Chaîne du signal : énergie → onduleur → émetteur → antenne */}
      <ChaineSignal etats={etats} anime={signalAnime} />

      <ContactShadows
        position={[0, 0.125, 0]}
        scale={50}
        blur={2.4}
        far={32}
        opacity={0.4}
        frames={1}
        resolution={1024}
      />

      <OrbitControls
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        minDistance={18}
        maxDistance={85}
        maxPolarAngle={Math.PI / 2.08}
        target={[0, 7, 0]}
        autoRotate={rotationAuto && selection === null}
        autoRotateSpeed={0.5}
      />
    </>
  );
}

export default function Scene3D(props: Scene3DProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [34, 22, 40], fov: 38, near: 0.5, far: 300 }}
      onPointerMissed={() => props.onSelection(null)}
    >
      <Contenu {...props} />
    </Canvas>
  );
}