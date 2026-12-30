import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {PITCH} from './constants';
import {
  createFacadeTexture,
  createNetTexture,
  createPerimeterBoardTexture,
} from './pitchTextures';
import type {Position3D, TeamProfile} from './types';

export interface ArticulatedPlayerRefs {
  leftLeg: THREE.Group | null;
  rightLeg: THREE.Group | null;
  leftKnee: THREE.Group | null;
  rightKnee: THREE.Group | null;
  leftFoot: THREE.Group | null;
  rightFoot: THREE.Group | null;
  leftArm: THREE.Group | null;
  rightArm: THREE.Group | null;
  leftElbow: THREE.Group | null;
  rightElbow: THREE.Group | null;
  leftWrist: THREE.Group | null;
  rightWrist: THREE.Group | null;
  torso: THREE.Group | null;
  upperTorso: THREE.Group | null;
  head: THREE.Group | null;
}

/**
 * High-detail articulated 3D footballer authored facing -Z with cleats resting at Y = 0.
 * All limbs expose refs so Game.tsx drives smooth sprint/dribble/kick kinematics imperatively.
 */
export const FootballerModel = forwardRef<
  THREE.Group,
  {
    profile: TeamProfile;
    animRefs?: React.MutableRefObject<ArticulatedPlayerRefs>;
    jerseyNumber?: string;
    skinTone?: string;
    hairColor?: string;
    isKeeper?: boolean;
    scale?: number;
  }
>(function FootballerModel(
  {profile, animRefs, jerseyNumber = '10', skinTone, hairColor = '#181414', isKeeper = false, scale = 1},
  ref,
) {
  const effectiveSkin = skinTone ?? profile.skinTone;
  const effectiveHair = hairColor || '#181414';
  const jerseyColor = isKeeper
    ? profile.id === 'nigeria'
      ? '#fde047'
      : '#16a34a'
    : profile.kitPrimary;
  const gloveColor = isKeeper ? '#f8fafc' : effectiveSkin;
  const numTextColor = isKeeper
    ? '#1b202b'
    : profile.id === 'nigeria'
      ? '#ffffff'
      : '#172e63';

  const numTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = jerseyColor;
    ctx.fillRect(0, 0, 128, 128);
    // Subtle athletic shoulder/chest band
    ctx.fillStyle = profile.kitSecondary;
    ctx.fillRect(0, 0, 128, 18);
    if (profile.id === 'nigeria') {
      ctx.fillStyle = isKeeper ? '#0b7a4b' : '#22c55e';
      ctx.fillRect(0, 18, 128, 10);
      // Chevron motif
      ctx.strokeStyle = isKeeper ? 'rgba(11,122,75,0.28)' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(16, 40);
      ctx.lineTo(64, 68);
      ctx.lineTo(112, 40);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#c81e2b';
      ctx.fillRect(0, 18, 128, 10);
      ctx.fillStyle = '#172e63';
      ctx.fillRect(0, 28, 128, 6);
    }
    ctx.font = 'bold 58px "Rajdhani", "Barlow Condensed", sans-serif';
    ctx.fillStyle = numTextColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(jerseyNumber, 64, 86);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [profile, jerseyNumber, jerseyColor, isKeeper, numTextColor]);

  const setRef =
    <K extends keyof ArticulatedPlayerRefs>(key: K) =>
    (node: THREE.Group | null) => {
      if (animRefs) animRefs.current[key] = node;
    };

  return (
    <group ref={ref} scale={scale}>
      {/* Torso root / Pelvis (hip height y = 0.90) */}
      <group ref={setRef('torso')} position={[0, 0.9, 0]}>
        {/* Athletic pelvis / shorts top */}
        <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.36, 0.22, 0.22]} />
          <meshStandardMaterial color={isKeeper ? '#1b202b' : profile.shortsColor} roughness={0.82} />
        </mesh>

        {/* Upper Torso (counter-rotates against pelvis during shots/passes) */}
        <group ref={setRef('upperTorso')} position={[0, 0.1, 0]}>
        {/* Jersey upper torso */}
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.42, 0.44, 0.24]} />
          <meshStandardMaterial color={jerseyColor} roughness={0.78} />
        </mesh>

        {/* Back number badge (faces +Z behind player for third-person cam!) */}
        <mesh position={[0, 0.23, 0.123]} castShadow={false}>
          <planeGeometry args={[0.34, 0.34]} />
          <meshStandardMaterial map={numTex} roughness={0.75} />
        </mesh>

        {/* Front chest band (faces -Z forward!) */}
        <mesh position={[0, 0.28, -0.122]}>
          <boxGeometry args={[0.38, 0.1, 0.01]} />
          <meshStandardMaterial color={profile.kitSecondary} roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.21, -0.123]}>
          <boxGeometry args={[0.38, 0.035, 0.01]} />
          <meshStandardMaterial color={profile.kitAccent} roughness={0.65} />
        </mesh>

        {/* Collar ring */}
        <mesh position={[0, 0.445, 0]} castShadow>
          <cylinderGeometry args={[0.095, 0.11, 0.045, 12]} />
          <meshStandardMaterial color={profile.kitSecondary} roughness={0.72} />
        </mesh>

        {/* Neck & Head */}
        <group ref={setRef('head')} position={[0, 0.46, 0]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[0.065, 0.075, 0.12, 10]} />
            <meshStandardMaterial color={effectiveSkin} roughness={0.65} />
          </mesh>
          <mesh position={[0, 0.21, 0]} castShadow>
            <sphereGeometry args={[0.145, 16, 14]} />
            <meshStandardMaterial color={effectiveSkin} roughness={0.62} />
          </mesh>
          {/* Sculpted hair crop + crown/back hair for third-person readability */}
          <mesh position={[0, 0.255, 0.018]} castShadow>
            <sphereGeometry args={[0.144, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
            <meshStandardMaterial color={effectiveHair} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.22, 0.075]} castShadow>
            <sphereGeometry args={[0.105, 10, 8]} />
            <meshStandardMaterial color={effectiveHair} roughness={0.84} />
          </mesh>
          {/* Minimal realistic eyes facing -Z */}
          <mesh position={[-0.048, 0.21, -0.128]}>
            <sphereGeometry args={[0.015, 6, 6]} />
            <meshStandardMaterial color="#111111" roughness={0.3} />
          </mesh>
          <mesh position={[0.048, 0.21, -0.128]}>
            <sphereGeometry args={[0.015, 6, 6]} />
            <meshStandardMaterial color="#111111" roughness={0.3} />
          </mesh>
        </group>

        {/* Left Arm (shoulder -> elbow -> wrist for natural bend, inward angle & lag) */}
        <group ref={setRef('leftArm')} position={[-0.27, 0.37, 0]}>
          {/* Upper arm & jersey sleeve */}
          <mesh position={[0, -0.085, 0]} castShadow>
            <capsuleGeometry args={[0.064, 0.12, 4, 8]} />
            <meshStandardMaterial color={jerseyColor} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.18, 0]} castShadow>
            <capsuleGeometry args={[0.054, 0.08, 4, 8]} />
            <meshStandardMaterial color={effectiveSkin} roughness={0.65} />
          </mesh>
          {/* Elbow Pivot */}
          <group ref={setRef('leftElbow')} position={[0, -0.24, 0]}>
            <mesh position={[0, -0.115, 0]} castShadow>
              <capsuleGeometry args={[0.048, 0.17, 4, 8]} />
              <meshStandardMaterial color={effectiveSkin} roughness={0.65} />
            </mesh>
            {/* Wrist Pivot */}
            <group ref={setRef('leftWrist')} position={[0, -0.23, 0]}>
              <mesh position={[0, -0.04, -0.005]} castShadow>
                <sphereGeometry args={[isKeeper ? 0.062 : 0.048, 8, 8]} />
                <meshStandardMaterial color={gloveColor} roughness={isKeeper ? 0.5 : 0.65} />
              </mesh>
            </group>
          </group>
        </group>

        {/* Right Arm (shoulder -> elbow -> wrist for natural bend, inward angle & lag) */}
        <group ref={setRef('rightArm')} position={[0.27, 0.37, 0]}>
          {/* Upper arm & jersey sleeve */}
          <mesh position={[0, -0.085, 0]} castShadow>
            <capsuleGeometry args={[0.064, 0.12, 4, 8]} />
            <meshStandardMaterial color={jerseyColor} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.18, 0]} castShadow>
            <capsuleGeometry args={[0.054, 0.08, 4, 8]} />
            <meshStandardMaterial color={effectiveSkin} roughness={0.65} />
          </mesh>
          {/* Elbow Pivot */}
          <group ref={setRef('rightElbow')} position={[0, -0.24, 0]}>
            <mesh position={[0, -0.115, 0]} castShadow>
              <capsuleGeometry args={[0.048, 0.17, 4, 8]} />
              <meshStandardMaterial color={effectiveSkin} roughness={0.65} />
            </mesh>
            {/* Wrist Pivot */}
            <group ref={setRef('rightWrist')} position={[0, -0.23, 0]}>
              <mesh position={[0, -0.04, -0.005]} castShadow>
                <sphereGeometry args={[isKeeper ? 0.062 : 0.048, 8, 8]} />
                <meshStandardMaterial color={gloveColor} roughness={isKeeper ? 0.5 : 0.65} />
              </mesh>
            </group>
          </group>
        </group>
        </group>
      </group>

      {/* Left Leg (hip pivot at y = 0.88, bottom cleat rests at y = 0.0) */}
      <group ref={setRef('leftLeg')} position={[-0.115, 0.88, 0]}>
        <mesh position={[0, -0.11, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.082, 0.24, 10]} />
          <meshStandardMaterial color={isKeeper ? '#1b202b' : profile.shortsColor} roughness={0.82} />
        </mesh>
        <mesh position={[0, -0.29, 0]} castShadow>
          <cylinderGeometry args={[0.074, 0.064, 0.18, 10]} />
          <meshStandardMaterial color={effectiveSkin} roughness={0.65} />
        </mesh>
        <group ref={setRef('leftKnee')} position={[0, -0.4, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <cylinderGeometry args={[0.064, 0.052, 0.36, 10]} />
            <meshStandardMaterial color={profile.socksColor} roughness={0.82} />
          </mesh>
          {/* Sock trim band */}
          <mesh position={[0, -0.03, 0]}>
            <cylinderGeometry args={[0.067, 0.066, 0.045, 10]} />
            <meshStandardMaterial color={profile.kitAccent} roughness={0.7} />
          </mesh>
          {/* Ankle / Cleat (y: -0.48 to -0.38 -> world y: 0.0 to 0.10) */}
          <group ref={setRef('leftFoot')} position={[0, -0.39, 0]}>
            <mesh position={[0, -0.04, -0.065]} castShadow>
              <boxGeometry args={[0.115, 0.1, 0.25]} />
              <meshStandardMaterial
                color={profile.bootsColor}
                roughness={0.4}
                metalness={0.15}
              />
            </mesh>
            <mesh position={[0, -0.08, -0.065]}>
              <boxGeometry args={[0.118, 0.02, 0.24]} />
              <meshStandardMaterial color="#18181b" roughness={0.7} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Right Leg (hip pivot at y = 0.88, bottom cleat rests at y = 0.0) */}
      <group ref={setRef('rightLeg')} position={[0.115, 0.88, 0]}>
        <mesh position={[0, -0.11, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.082, 0.24, 10]} />
          <meshStandardMaterial color={isKeeper ? '#1b202b' : profile.shortsColor} roughness={0.82} />
        </mesh>
        <mesh position={[0, -0.29, 0]} castShadow>
          <cylinderGeometry args={[0.074, 0.064, 0.18, 10]} />
          <meshStandardMaterial color={effectiveSkin} roughness={0.65} />
        </mesh>
        <group ref={setRef('rightKnee')} position={[0, -0.4, 0]}>
          <mesh position={[0, -0.18, 0]} castShadow>
            <cylinderGeometry args={[0.064, 0.052, 0.36, 10]} />
            <meshStandardMaterial color={profile.socksColor} roughness={0.82} />
          </mesh>
          <mesh position={[0, -0.03, 0]}>
            <cylinderGeometry args={[0.067, 0.066, 0.045, 10]} />
            <meshStandardMaterial color={profile.kitAccent} roughness={0.7} />
          </mesh>
          <group ref={setRef('rightFoot')} position={[0, -0.39, 0]}>
            <mesh position={[0, -0.04, -0.065]} castShadow>
              <boxGeometry args={[0.115, 0.1, 0.25]} />
              <meshStandardMaterial
                color={profile.bootsColor}
                roughness={0.4}
                metalness={0.15}
              />
            </mesh>
            <mesh position={[0, -0.08, -0.065]}>
              <boxGeometry args={[0.118, 0.02, 0.24]} />
              <meshStandardMaterial color="#18181b" roughness={0.7} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
});

/** Athletic Coach Character in tracksuit with tactical clipboard & cap, articulated to match player biomechanics, authored facing -Z. */
export const CoachModel = forwardRef<
  THREE.Group,
  {
    profile: TeamProfile;
    animRefs?: React.MutableRefObject<ArticulatedPlayerRefs>;
  }
>(function CoachModel({profile, animRefs}, ref) {
  const setRef =
    <K extends keyof ArticulatedPlayerRefs>(k: K) =>
    (n: THREE.Group | null) => {
      if (animRefs) animRefs.current[k] = n;
    };

  return (
    <group ref={ref}>
      {/* Torso root / Pelvis (hip height y = 0.90) */}
      <group ref={setRef('torso')} position={[0, 0.9, 0]}>
        <mesh position={[0, 0.02, 0]} castShadow>
          <boxGeometry args={[0.38, 0.2, 0.24]} />
          <meshStandardMaterial color="#18202b" roughness={0.8} />
        </mesh>

        {/* Upper Torso (counter-rotates against hips during jog/shuffle) */}
        <group ref={setRef('upperTorso')} position={[0, 0.1, 0]}>
          <mesh position={[0, 0.24, 0]} castShadow>
            <boxGeometry args={[0.45, 0.48, 0.27]} />
            <meshStandardMaterial color={profile.coachJacket} roughness={0.75} />
          </mesh>
          {/* Zipper & team trim stripe */}
          <mesh position={[0, 0.24, -0.138]}>
            <boxGeometry args={[0.03, 0.46, 0.01]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.34, -0.137]}>
            <boxGeometry args={[0.42, 0.05, 0.01]} />
            <meshStandardMaterial color={profile.coachTrim} roughness={0.65} />
          </mesh>
          {/* Whistle lanyard */}
          <mesh position={[0, 0.28, -0.145]}>
            <cylinderGeometry args={[0.018, 0.018, 0.04, 8]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
          </mesh>

          {/* Head & Baseball Cap */}
          <group ref={setRef('head')} position={[0, 0.49, 0]}>
            <mesh position={[0, 0.05, 0]} castShadow>
              <cylinderGeometry args={[0.068, 0.078, 0.12, 10]} />
              <meshStandardMaterial color={profile.coachSkinTone} roughness={0.68} />
            </mesh>
            <mesh position={[0, 0.2, 0]} castShadow>
              <sphereGeometry args={[0.148, 16, 14]} />
              <meshStandardMaterial color={profile.coachSkinTone} roughness={0.68} />
            </mesh>
            {/* Cap dome */}
            <mesh position={[0, 0.245, 0.005]} castShadow>
              <sphereGeometry args={[0.152, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54]} />
              <meshStandardMaterial color={profile.coachJacket} roughness={0.75} />
            </mesh>
            {/* Cap brim pointing forward (-Z) */}
            <mesh position={[0, 0.225, -0.15]} rotation={[0.14, 0, 0]} castShadow>
              <boxGeometry args={[0.2, 0.02, 0.16]} />
              <meshStandardMaterial color={profile.coachTrim} roughness={0.72} />
            </mesh>
          </group>

          {/* Left Arm (shoulder -> elbow -> wrist holding Tactical Clipboard) */}
          <group ref={setRef('leftArm')} position={[-0.29, 0.39, 0]}>
            <mesh position={[0, -0.11, 0]} castShadow>
              <capsuleGeometry args={[0.062, 0.16, 4, 8]} />
              <meshStandardMaterial color={profile.coachJacket} roughness={0.78} />
            </mesh>
            <group ref={setRef('leftElbow')} position={[0, -0.24, 0]}>
              <mesh position={[0, -0.115, 0]} castShadow>
                <capsuleGeometry args={[0.052, 0.17, 4, 8]} />
                <meshStandardMaterial color={profile.coachJacket} roughness={0.78} />
              </mesh>
              <group ref={setRef('leftWrist')} position={[0, -0.23, 0]}>
                <mesh position={[0, -0.025, 0]}>
                  <sphereGeometry args={[0.048, 8, 8]} />
                  <meshStandardMaterial color={profile.coachSkinTone} roughness={0.65} />
                </mesh>
                {/* Tactical clipboard */}
                <group position={[0.04, -0.03, -0.12]} rotation={[0.55, 0.2, 0]}>
                  <mesh castShadow>
                    <boxGeometry args={[0.22, 0.02, 0.3]} />
                    <meshStandardMaterial color="#1f2937" roughness={0.6} />
                  </mesh>
                  <mesh position={[0, 0.012, 0]}>
                    <boxGeometry args={[0.18, 0.006, 0.24]} />
                    <meshStandardMaterial color="#16a34a" roughness={0.8} />
                  </mesh>
                </group>
              </group>
            </group>
          </group>

          {/* Right Arm (shoulder -> elbow -> wrist gesture arm) */}
          <group ref={setRef('rightArm')} position={[0.29, 0.39, 0]}>
            <mesh position={[0, -0.11, 0]} castShadow>
              <capsuleGeometry args={[0.062, 0.16, 4, 8]} />
              <meshStandardMaterial color={profile.coachJacket} roughness={0.78} />
            </mesh>
            <group ref={setRef('rightElbow')} position={[0, -0.24, 0]}>
              <mesh position={[0, -0.115, 0]} castShadow>
                <capsuleGeometry args={[0.052, 0.17, 4, 8]} />
                <meshStandardMaterial color={profile.coachJacket} roughness={0.78} />
              </mesh>
              <group ref={setRef('rightWrist')} position={[0, -0.23, 0]}>
                <mesh position={[0, -0.03, -0.005]}>
                  <sphereGeometry args={[0.048, 8, 8]} />
                  <meshStandardMaterial color={profile.coachSkinTone} roughness={0.65} />
                </mesh>
              </group>
            </group>
          </group>
        </group>
      </group>

      {/* Left Track Pant Leg (2-segment hip -> knee -> ankle/shoe resting at y = 0.0) */}
      <group ref={setRef('leftLeg')} position={[-0.12, 0.88, 0]}>
        <mesh position={[0, -0.2, 0]} castShadow>
          <cylinderGeometry args={[0.088, 0.072, 0.4, 10]} />
          <meshStandardMaterial color="#18202b" roughness={0.8} />
        </mesh>
        <group ref={setRef('leftKnee')} position={[0, -0.4, 0]}>
          <mesh position={[0, -0.185, 0]} castShadow>
            <cylinderGeometry args={[0.072, 0.056, 0.37, 10]} />
            <meshStandardMaterial color="#18202b" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.35, 0]}>
            <cylinderGeometry args={[0.058, 0.058, 0.04, 10]} />
            <meshStandardMaterial color={profile.coachTrim} roughness={0.72} />
          </mesh>
          <group ref={setRef('leftFoot')} position={[0, -0.39, 0]}>
            <mesh position={[0, -0.04, -0.055]} castShadow>
              <boxGeometry args={[0.12, 0.1, 0.24]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.55} />
            </mesh>
            <mesh position={[0, -0.08, -0.055]}>
              <boxGeometry args={[0.124, 0.02, 0.23]} />
              <meshStandardMaterial color="#18181b" roughness={0.7} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Right Track Pant Leg (2-segment hip -> knee -> ankle/shoe resting at y = 0.0) */}
      <group ref={setRef('rightLeg')} position={[0.12, 0.88, 0]}>
        <mesh position={[0, -0.2, 0]} castShadow>
          <cylinderGeometry args={[0.088, 0.072, 0.4, 10]} />
          <meshStandardMaterial color="#18202b" roughness={0.8} />
        </mesh>
        <group ref={setRef('rightKnee')} position={[0, -0.4, 0]}>
          <mesh position={[0, -0.185, 0]} castShadow>
            <cylinderGeometry args={[0.072, 0.056, 0.37, 10]} />
            <meshStandardMaterial color="#18202b" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.35, 0]}>
            <cylinderGeometry args={[0.058, 0.058, 0.04, 10]} />
            <meshStandardMaterial color={profile.coachTrim} roughness={0.72} />
          </mesh>
          <group ref={setRef('rightFoot')} position={[0, -0.39, 0]}>
            <mesh position={[0, -0.04, -0.055]} castShadow>
              <boxGeometry args={[0.12, 0.1, 0.24]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.55} />
            </mesh>
            <mesh position={[0, -0.08, -0.055]}>
              <boxGeometry args={[0.124, 0.02, 0.23]} />
              <meshStandardMaterial color="#18181b" roughness={0.7} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
});

/** Regulation-style training goal with aluminum frame, stanchions, and rippling woven net. */
export function TrainingGoal({
  position,
  width = PITCH.GOAL_WIDTH,
  height = PITCH.GOAL_HEIGHT,
  depth = PITCH.GOAL_DEPTH,
  netRippleRef,
  rotationY = 0,
  showCornerTargets = false,
  hitCorners,
}: {
  position: Position3D;
  width?: number;
  height?: number;
  depth?: number;
  netRippleRef?: React.MutableRefObject<number>;
  rotationY?: number;
  showCornerTargets?: boolean;
  hitCorners?: boolean[];
}) {
  const netTex = useMemo(() => createNetTexture(), []);
  const backNetRef = useRef<THREE.Mesh>(null);
  const hw = width / 2;
  const r = 0.065;

  useFrame(({clock}) => {
    const mesh = backNetRef.current;
    if (!mesh || !netRippleRef) return;
    const ripple = netRippleRef.current;
    if (ripple > 0.01) {
      mesh.position.z = -depth - Math.sin(clock.elapsedTime * 28) * 0.18 * ripple;
      netRippleRef.current = Math.max(0, ripple - 0.028);
    } else {
      mesh.position.z = -depth;
    }
  });

  // 4 destructible blue target panels mounted cleanly inside the top & bottom corners
  const cornerPositions: Position3D[] = [
    [-hw + 0.56, height - 0.54, -0.04],
    [hw - 0.56, height - 0.54, -0.04],
    [-hw + 0.56, 0.54, -0.04],
    [hw - 0.56, 0.54, -0.04],
  ];

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Left post */}
      <mesh position={[-hw, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, height, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.28} metalness={0.35} />
      </mesh>
      {/* Right post */}
      <mesh position={[hw, height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, height, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.28} metalness={0.35} />
      </mesh>
      {/* Crossbar */}
      <mesh position={[0, height, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[r, r, width + r * 2, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.28} metalness={0.35} />
      </mesh>

      {/* Rear ground frame */}
      <mesh position={[0, 0.04, -depth]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.04, 0.04, width, 10]} />
        <meshStandardMaterial color="#d4d8de" metalness={0.5} roughness={0.35} />
      </mesh>
      <mesh position={[-hw, 0.04, -depth / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.04, 0.04, depth, 10]} />
        <meshStandardMaterial color="#d4d8de" metalness={0.5} roughness={0.35} />
      </mesh>
      <mesh position={[hw, 0.04, -depth / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.04, 0.04, depth, 10]} />
        <meshStandardMaterial color="#d4d8de" metalness={0.5} roughness={0.35} />
      </mesh>

      {/* Back upper support bars */}
      <mesh position={[-hw, height * 0.5, -depth]} castShadow>
        <cylinderGeometry args={[0.032, 0.032, height, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[hw, height * 0.5, -depth]} castShadow>
        <cylinderGeometry args={[0.032, 0.032, height, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0, height, -depth]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.032, 0.032, width, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[-hw, height, -depth / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.032, 0.032, depth, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[hw, height, -depth / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.032, 0.032, depth, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.6} roughness={0.35} />
      </mesh>

      {/* Perforated diamond net panels */}
      <mesh ref={backNetRef} position={[0, height / 2, -depth]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial
          map={netTex}
          transparent
          alphaTest={0.05}
          side={THREE.DoubleSide}
          roughness={0.85}
        />
      </mesh>
      <mesh position={[0, height, -depth / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial
          map={netTex}
          transparent
          alphaTest={0.05}
          side={THREE.DoubleSide}
          roughness={0.85}
        />
      </mesh>
      <mesh position={[-hw, height / 2, -depth / 2]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[depth, height]} />
        <meshStandardMaterial
          map={netTex}
          transparent
          alphaTest={0.05}
          side={THREE.DoubleSide}
          roughness={0.85}
        />
      </mesh>
      <mesh position={[hw, height / 2, -depth / 2]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[depth, height]} />
        <meshStandardMaterial
          map={netTex}
          transparent
          alphaTest={0.05}
          side={THREE.DoubleSide}
          roughness={0.85}
        />
      </mesh>

      {/* 4 destructible blue square target panels mounted in top & bottom corners */}
      {showCornerTargets &&
        cornerPositions.map((cp, idx) => {
          const destroyed = hitCorners?.[idx] ?? false;
          if (destroyed) return null;
          return (
            <group key={idx} position={cp}>
              {/* Royal blue backing board */}
              <mesh castShadow>
                <boxGeometry args={[0.88, 0.88, 0.05]} />
                <meshStandardMaterial
                  color="#25489c"
                  emissive="#1e3a8a"
                  emissiveIntensity={0.28}
                  roughness={0.42}
                  metalness={0.12}
                />
              </mesh>
              {/* Crisp white inner border corners */}
              {[-0.36, 0.36].map((cx) =>
                [-0.36, 0.36].map((cy) => (
                  <React.Fragment key={`${cx}-${cy}`}>
                    <mesh position={[cx - Math.sign(cx) * 0.06, cy, 0.029]}>
                      <planeGeometry args={[0.16, 0.036]} />
                      <meshBasicMaterial color="#f8fafc" />
                    </mesh>
                    <mesh position={[cx, cy - Math.sign(cy) * 0.06, 0.029]}>
                      <planeGeometry args={[0.036, 0.16]} />
                      <meshBasicMaterial color="#f8fafc" />
                    </mesh>
                  </React.Fragment>
                )),
              )}
              {/* Center white crosshair (+) */}
              <mesh position={[0, 0, 0.03]}>
                <planeGeometry args={[0.28, 0.045]} />
                <meshBasicMaterial color="#f8fafc" />
              </mesh>
              <mesh position={[0, 0, 0.03]}>
                <planeGeometry args={[0.045, 0.28]} />
                <meshBasicMaterial color="#f8fafc" />
              </mesh>
            </group>
          );
        })}
    </group>
  );
}

/** Miniature pop-up target goal for Passing drill. */
export function MiniTargetGoal({
  position,
  rotationY = 0,
  isActive = false,
  isHit = false,
}: {
  position: Position3D;
  rotationY?: number;
  isActive?: boolean;
  isHit?: boolean;
}) {
  const color = isActive ? '#38bdf8' : isHit ? '#22c55e' : '#e2e8f0';
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Ground target glow ring */}
      {isActive && (
        <mesh position={[0, 0.03, 0.45]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.05, 1.45, 28]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.82} />
        </mesh>
      )}
      <mesh position={[-1.05, 0.6, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 1.2, 8]} />
        <meshStandardMaterial
          color={color}
          emissive={isActive ? '#0ea5e9' : '#000000'}
          emissiveIntensity={isActive ? 1.1 : 0}
          roughness={0.35}
        />
      </mesh>
      <mesh position={[1.05, 0.6, 0]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 1.2, 8]} />
        <meshStandardMaterial
          color={color}
          emissive={isActive ? '#0ea5e9' : '#000000'}
          emissiveIntensity={isActive ? 1.1 : 0}
          roughness={0.35}
        />
      </mesh>
      <mesh position={[0, 1.2, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.04, 0.04, 2.15, 8]} />
        <meshStandardMaterial
          color={color}
          emissive={isActive ? '#0ea5e9' : '#000000'}
          emissiveIntensity={isActive ? 1.1 : 0}
          roughness={0.35}
        />
      </mesh>
      {/* Back net wedge */}
      <mesh position={[0, 0.6, -0.55]} rotation={[0.42, 0, 0]}>
        <planeGeometry args={[2.1, 1.3]} />
        <meshStandardMaterial
          color={isActive ? '#bae6fd' : '#f8fafc'}
          transparent
          opacity={0.42}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

/** Plastic football training cone. */
export function TrainingCone({
  position,
  color = '#f97316',
  highlighted = false,
}: {
  position: Position3D;
  color?: string;
  highlighted?: boolean;
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.32, 0.04, 0.32]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.21, 0]} castShadow>
        <coneGeometry args={[0.135, 0.38, 12]} />
        <meshStandardMaterial
          color={highlighted ? '#fde047' : color}
          emissive={highlighted ? '#f59e0b' : '#000000'}
          emissiveIntensity={highlighted ? 1.2 : 0}
          roughness={0.45}
        />
      </mesh>
      {/* Reflective white collar band */}
      <mesh position={[0, 0.22, 0]}>
        <cylinderGeometry args={[0.068, 0.088, 0.065, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>
    </group>
  );
}

/** Agility hurdle bar. */
export function AgilityHurdle({position, color = '#eab308'}: {position: Position3D; color?: string}) {
  return (
    <group position={position}>
      <mesh position={[-0.45, 0.02, 0]} castShadow>
        <boxGeometry args={[0.06, 0.04, 0.38]} />
        <meshStandardMaterial color="#1f2937" roughness={0.6} />
      </mesh>
      <mesh position={[0.45, 0.02, 0]} castShadow>
        <boxGeometry args={[0.06, 0.04, 0.38]} />
        <meshStandardMaterial color="#1f2937" roughness={0.6} />
      </mesh>
      <mesh position={[-0.45, 0.22, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 0.4, 8]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      <mesh position={[0.45, 0.22, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 0.4, 8]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.4, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.94, 8]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
    </group>
  );
}

/** Flat agility speed ladder resting on turf. */
export function SpeedLadder({position, rungs = 8}: {position: Position3D; rungs?: number}) {
  const len = rungs * 0.58;
  return (
    <group position={position}>
      <mesh position={[-0.3, 0.015, 0]}>
        <boxGeometry args={[0.04, 0.02, len]} />
        <meshStandardMaterial color="#0f172a" roughness={0.7} />
      </mesh>
      <mesh position={[0.3, 0.015, 0]}>
        <boxGeometry args={[0.04, 0.02, len]} />
        <meshStandardMaterial color="#0f172a" roughness={0.7} />
      </mesh>
      {Array.from({length: rungs + 1}).map((_, i) => {
        const z = -len / 2 + i * 0.58;
        return (
          <mesh key={i} position={[0, 0.018, z]}>
            <boxGeometry args={[0.64, 0.022, 0.045]} />
            <meshStandardMaterial color="#facc15" roughness={0.45} />
          </mesh>
        );
      })}
    </group>
  );
}

/** Free-kick defender mannequin used in Goal Shooting drill. */
export const FreeKickMannequin = forwardRef<
  THREE.Group,
  {position: Position3D; color?: string}
>(function FreeKickMannequin({position, color = '#d9c441'}, ref) {
  return (
    <group ref={ref} position={position}>
      {/* Steel base plate */}
      <mesh position={[0, 0.025, 0]} receiveShadow>
        <cylinderGeometry args={[0.28, 0.3, 0.05, 12]} />
        <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Twin spikes */}
      <mesh position={[-0.14, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.028, 0.022, 0.85, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0.14, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.028, 0.022, 0.85, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.35} />
      </mesh>
      {/* Molded silhouette torso */}
      <mesh position={[0, 1.18, 0]} castShadow>
        <boxGeometry args={[0.52, 0.72, 0.14]} />
        <meshStandardMaterial color={color} roughness={0.48} />
      </mesh>
      <mesh position={[0, 1.66, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.14, 0.14, 12]} />
        <meshStandardMaterial color={color} roughness={0.48} />
      </mesh>
      {/* Chest cross accent */}
      <mesh position={[0, 1.24, 0.075]}>
        <boxGeometry args={[0.42, 0.09, 0.01]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} />
      </mesh>
    </group>
  );
});

/**
 * 5-man wheeled yellow free-kick training mannequin wall matching pro skill-game setups.
 * Total width ~2.9m across (5 figures at 0.56m spacing), height 1.74m, resting cleanly at Y = 0.
 */
export const FiveManWall = forwardRef<
  THREE.Group,
  {position: Position3D; color?: string}
>(function FiveManWall({position, color = '#d6c446'}, ref) {
  const offsets = [-1.12, -0.56, 0, 0.56, 1.12];
  return (
    <group ref={ref} position={position}>
      {/* Horizontal wheeled steel base crossbar */}
      <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.18, 0.065, 0.1]} />
        <meshStandardMaterial color="#c9b63c" roughness={0.48} metalness={0.32} />
      </mesh>
      {/* Side outrigger legs */}
      <mesh position={[-1.56, 0.1, 0]} castShadow>
        <boxGeometry args={[0.07, 0.065, 0.56]} />
        <meshStandardMaterial color="#c9b63c" roughness={0.48} metalness={0.32} />
      </mesh>
      <mesh position={[1.56, 0.1, 0]} castShadow>
        <boxGeometry args={[0.07, 0.065, 0.56]} />
        <meshStandardMaterial color="#c9b63c" roughness={0.48} metalness={0.32} />
      </mesh>
      {/* Dark transport wheels at both ends (resting at Y = 0) */}
      <mesh position={[1.64, 0.14, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.14, 0.14, 0.09, 14]} />
        <meshStandardMaterial color="#18181b" roughness={0.85} />
      </mesh>
      <mesh position={[-1.64, 0.14, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.14, 0.14, 0.09, 14]} />
        <meshStandardMaterial color="#18181b" roughness={0.85} />
      </mesh>
      {/* Side tow handle */}
      <mesh position={[-1.68, 0.34, 0]} rotation={[0, 0, -0.35]} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.44, 8]} />
        <meshStandardMaterial color="#b5a333" metalness={0.4} roughness={0.45} />
      </mesh>

      {/* 5 tightly grouped molded player silhouettes */}
      {offsets.map((ox, i) => (
        <group key={i} position={[ox, 0, 0]}>
          {/* Twin leg struts */}
          <mesh position={[-0.12, 0.48, 0]} castShadow>
            <boxGeometry args={[0.055, 0.78, 0.065]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
          <mesh position={[0.12, 0.48, 0]} castShadow>
            <boxGeometry args={[0.055, 0.78, 0.065]} />
            <meshStandardMaterial color={color} roughness={0.5} />
          </mesh>
          {/* Knee brace bars */}
          <mesh position={[0, 0.45, 0]}>
            <boxGeometry args={[0.28, 0.045, 0.05]} />
            <meshStandardMaterial color={color} roughness={0.52} />
          </mesh>
          <mesh position={[0, 0.72, 0]}>
            <boxGeometry args={[0.32, 0.045, 0.05]} />
            <meshStandardMaterial color={color} roughness={0.52} />
          </mesh>
          {/* Molded torso & shoulders */}
          <mesh position={[0, 1.18, 0]} castShadow>
            <boxGeometry args={[0.46, 0.66, 0.12]} />
            <meshStandardMaterial color={color} roughness={0.48} />
          </mesh>
          <mesh position={[0, 1.48, 0]} castShadow>
            <boxGeometry args={[0.5, 0.12, 0.12]} />
            <meshStandardMaterial color={color} roughness={0.48} />
          </mesh>
          {/* Head */}
          <mesh position={[0, 1.65, 0]} castShadow>
            <cylinderGeometry args={[0.115, 0.125, 0.18, 12]} />
            <meshStandardMaterial color={color} roughness={0.48} />
          </mesh>
          {/* Subtle front rib lines */}
          <mesh position={[0, 1.16, 0.064]}>
            <boxGeometry args={[0.32, 0.05, 0.008]} />
            <meshStandardMaterial color="#8a7c22" roughness={0.65} />
          </mesh>
        </group>
      ))}
    </group>
  );
});

/** Modern covered technical dugout bench along the touchline. */
export function DugoutShelter({
  position,
  rotationY = 0,
  seatColor,
}: {
  position: Position3D;
  rotationY?: number;
  seatColor: string;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Base curb */}
      <mesh position={[0, 0.1, 0]} receiveShadow castShadow>
        <boxGeometry args={[7.4, 0.2, 2.2]} />
        <meshStandardMaterial color="#475569" roughness={0.85} />
      </mesh>
      {/* Steel frame pillars */}
      {[-3.4, 0, 3.4].map((x, idx) => (
        <mesh key={idx} position={[x, 1.2, -0.95]} castShadow>
          <boxGeometry args={[0.12, 2.2, 0.12]} />
          <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
      {/* Tinted acrylic canopy */}
      <mesh position={[0, 2.25, -0.1]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[7.4, 0.08, 2.1]} />
        <meshStandardMaterial color="#cbd5e1" transparent opacity={0.55} roughness={0.2} metalness={0.4} />
      </mesh>
      {/* Back glass wall */}
      <mesh position={[0, 1.2, -0.98]}>
        <boxGeometry args={[7.2, 1.9, 0.06]} />
        <meshStandardMaterial color="#64748b" transparent opacity={0.38} roughness={0.18} />
      </mesh>
      {/* Team seats */}
      {Array.from({length: 8}).map((_, i) => (
        <group key={i} position={[-2.9 + i * 0.82, 0.55, -0.35]}>
          <mesh castShadow>
            <boxGeometry args={[0.55, 0.12, 0.48]} />
            <meshStandardMaterial color={seatColor} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.34, -0.2]} castShadow>
            <boxGeometry args={[0.55, 0.58, 0.1]} />
            <meshStandardMaterial color={seatColor} roughness={0.45} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** High-mast stadium floodlight tower with multi-lamp LED head array. */
export function FloodlightTower({
  position,
  lookAtCenter = true,
}: {
  position: Position3D;
  lookAtCenter?: boolean;
}) {
  const rotY = lookAtCenter ? Math.atan2(-position[0], -position[2]) : 0;
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {/* Concrete plinth */}
      <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.75, 0.95, 1.2, 8]} />
        <meshStandardMaterial color="#64748b" roughness={0.88} />
      </mesh>
      {/* Steel mast */}
      <mesh position={[0, 11.5, 0]} castShadow>
        <cylinderGeometry args={[0.26, 0.52, 22, 10]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.65} roughness={0.35} />
      </mesh>
      {/* LED array mounting frame */}
      <group position={[0, 22.8, 0.3]} rotation={[0.45, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[5.4, 2.2, 0.35]} />
          <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.4} />
        </mesh>
        {/* Two rows of bright daylight LED banks */}
        {[-1.8, -0.6, 0.6, 1.8].map((lx, idx) => (
          <React.Fragment key={idx}>
            <mesh position={[lx, 0.48, 0.22]}>
              <boxGeometry args={[0.92, 0.66, 0.1]} />
              <meshStandardMaterial
                color="#ffffff"
                emissive="#fff8df"
                emissiveIntensity={1.65}
                roughness={0.15}
              />
            </mesh>
            <mesh position={[lx, -0.48, 0.22]}>
              <boxGeometry args={[0.92, 0.66, 0.1]} />
              <meshStandardMaterial
                color="#ffffff"
                emissive="#fff8df"
                emissiveIntensity={1.65}
                roughness={0.15}
              />
            </mesh>
          </React.Fragment>
        ))}
      </group>
    </group>
  );
}

/** Multi-story modern team performance center & covered seating stand backdrop. */
export function TrainingFacilityComplex({profile}: {profile: TeamProfile}) {
  const facadeTex = useMemo(() => createFacadeTexture(profile), [profile]);
  const boardTex = useMemo(() => createPerimeterBoardTexture(profile), [profile]);

  return (
    <group>
      {/* Main North Performance Center Building behind the Shooting Goal */}
      <group position={[0, 0, -56]}>
        <mesh position={[0, 6.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[52, 12.4, 12]} />
          <meshStandardMaterial map={facadeTex} roughness={0.48} metalness={0.22} />
        </mesh>
        {/* Cantilevered architectural roof canopy */}
        <mesh position={[0, 12.8, 3.0]} castShadow>
          <boxGeometry args={[56, 0.85, 16]} />
          <meshStandardMaterial color={profile.buildingAccent} roughness={0.4} metalness={0.35} />
        </mesh>
        {/* Vertical entrance fins */}
        {[-18, -9, 0, 9, 18].map((x, idx) => (
          <mesh key={idx} position={[x, 6.2, 6.3]} castShadow>
            <boxGeometry args={[0.7, 12.4, 0.9]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.5} metalness={0.2} />
          </mesh>
        ))}
      </group>

      {/* East Covered Spectator / Press Bleacher Stand */}
      <group position={[41.5, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
        {[0, 1, 2, 3, 4].map((tier) => (
          <mesh
            key={tier}
            position={[0, 0.65 + tier * 0.9, -tier * 1.4]}
            castShadow
            receiveShadow>
            <boxGeometry args={[48, 0.9, 1.5]} />
            <meshStandardMaterial
              color={tier % 2 === 0 ? '#64748b' : profile.seatColor}
              roughness={0.62}
            />
          </mesh>
        ))}
        {/* Roof overhang */}
        <mesh position={[0, 7.6, -2.5]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[50, 0.55, 10.5]} />
          <meshStandardMaterial color="#1e293b" metalness={0.45} roughness={0.4} />
        </mesh>
        {[-22, -7.5, 7.5, 22].map((x, i) => (
          <mesh key={i} position={[x, 3.8, -6.8]} castShadow>
            <boxGeometry args={[0.45, 7.6, 0.45]} />
            <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.35} />
          </mesh>
        ))}
      </group>

      {/* West Media & Academy Pavilion */}
      <group position={[-42, 0, -4]} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, 4.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[38, 8.2, 8.5]} />
          <meshStandardMaterial map={facadeTex} roughness={0.5} metalness={0.2} />
        </mesh>
        <mesh position={[0, 8.5, 1.5]} castShadow>
          <boxGeometry args={[40, 0.65, 10.5]} />
          <meshStandardMaterial color={profile.buildingAccent} roughness={0.42} metalness={0.35} />
        </mesh>
      </group>

      {/* South Low Boundary Wall / Entrance Arch */}
      <group position={[0, 0, 52]}>
        <mesh position={[0, 1.0, 0]} receiveShadow>
          <boxGeometry args={[72, 2.0, 0.9]} />
          <meshStandardMaterial color="#475569" roughness={0.85} />
        </mesh>
        <mesh position={[0, 2.08, 0]}>
          <boxGeometry args={[72.4, 0.22, 1.1]} />
          <meshStandardMaterial color={profile.buildingAccent} roughness={0.55} />
        </mesh>
      </group>

      {/* Pitchside perimeter boards enclosing the training field */}
      <mesh position={[0, 0.52, -46.8]} castShadow receiveShadow>
        <boxGeometry args={[62, 1.04, 0.28]} />
        <meshStandardMaterial map={boardTex} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.52, 46.8]} rotation={[0, Math.PI, 0]} castShadow receiveShadow>
        <boxGeometry args={[62, 1.04, 0.28]} />
        <meshStandardMaterial map={boardTex} roughness={0.45} />
      </mesh>
      <mesh position={[-33.2, 0.52, 0]} rotation={[0, Math.PI / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[92, 1.04, 0.28]} />
        <meshStandardMaterial map={boardTex} roughness={0.45} />
      </mesh>
      <mesh position={[33.2, 0.52, 0]} rotation={[0, -Math.PI / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[92, 1.04, 0.28]} />
        <meshStandardMaterial map={boardTex} roughness={0.45} />
      </mesh>

      {/* Dugout shelters on west touchline */}
      <DugoutShelter position={[-31.2, 0, -10]} rotationY={Math.PI / 2} seatColor={profile.seatColor} />
      <DugoutShelter position={[-31.2, 0, 10]} rotationY={Math.PI / 2} seatColor={profile.seatColor} />

      {/* Four Towering Floodlights at pitch corners */}
      <FloodlightTower position={[-34, 0, -45]} />
      <FloodlightTower position={[34, 0, -45]} />
      <FloodlightTower position={[-34, 0, 45]} />
      <FloodlightTower position={[34, 0, 45]} />
    </group>
  );
}

/** Regional perimeter tree (tropical broadleaf/palm silhouette for Nigeria, lush oak/pine for USA). */
export function CampTree({
  position,
  scale = 1,
  style,
}: {
  position: Position3D;
  scale?: number;
  style: 'tropical' | 'temperate';
}) {
  if (style === 'tropical') {
    return (
      <group position={position} scale={scale}>
        <mesh position={[0, 3.2, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.34, 6.4, 8]} />
          <meshStandardMaterial color="#6e5038" roughness={0.92} />
        </mesh>
        <group position={[0, 6.4, 0]}>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i * Math.PI * 2) / 6;
            return (
              <mesh
                key={i}
                position={[Math.sin(a) * 1.4, 0.15, Math.cos(a) * 1.4]}
                rotation={[0.45 * Math.cos(a), a, -0.45 * Math.sin(a)]}
                castShadow>
                <boxGeometry args={[0.55, 0.08, 3.2]} />
                <meshStandardMaterial color={i % 2 === 0 ? '#2e6f2c' : '#3a8231'} roughness={0.78} />
              </mesh>
            );
          })}
        </group>
      </group>
    );
  }
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.36, 4.4, 8]} />
        <meshStandardMaterial color="#584333" roughness={0.9} />
      </mesh>
      <mesh position={[0, 4.8, 0]} castShadow>
        <dodecahedronGeometry args={[1.95, 1]} />
        <meshStandardMaterial color="#2f6328" roughness={0.85} />
      </mesh>
      <mesh position={[1.1, 4.2, 0.5]} scale={0.78} castShadow>
        <dodecahedronGeometry args={[1.6, 1]} />
        <meshStandardMaterial color="#3c7730" roughness={0.85} />
      </mesh>
      <mesh position={[-1.0, 4.3, -0.6]} scale={0.74} castShadow>
        <dodecahedronGeometry args={[1.55, 1]} />
        <meshStandardMaterial color="#254f21" roughness={0.85} />
      </mesh>
    </group>
  );
}

/** Atmospheric sky-horizon cylinder dissolve matching scene fog color. */
export function HazeWall({radius = 128, height = 42, color}: {radius?: number; height?: number; color: string}) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const col = new THREE.Color(color);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);
    const gr = ctx.createLinearGradient(0, 256, 0, 0);
    gr.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
    gr.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.28)`);
    gr.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 16, 256);
    return new THREE.CanvasTexture(c);
  }, [color]);

  return (
    <mesh position={[0, height * 0.42, 0]}>
      <cylinderGeometry args={[radius, radius, height, 40, 1, true]} />
      <meshBasicMaterial
        map={texture}
        transparent
        side={THREE.DoubleSide}
        fog={false}
        depthWrite={false}
      />
    </mesh>
  );
}

/** Authentic pitch corner flag pole with waving pennant. */
export function CornerFlag({
  position,
  color = '#facc15',
  rotationY = 0,
}: {
  position: Position3D;
  color?: string;
  rotationY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.1, 0.12, 0.06, 8]} />
        <meshStandardMaterial color="#1f2937" roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.85, 0]} castShadow>
        <cylinderGeometry args={[0.024, 0.028, 1.7, 8]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>
      <mesh position={[0.24, 1.5, 0]} castShadow>
        <boxGeometry args={[0.48, 0.3, 0.025]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
    </group>
  );
}

/**
 * Authentic club-style dual-wheel football launching machine positioned outside the box
 * during the GK Shot Stopper drill. Authored facing -Z (discharge wheels front, chute rear).
 */
export const ShotCannon = forwardRef<
  THREE.Group,
  {
    position: Position3D;
    rotationY?: number;
    armed?: boolean;
    ballTexture?: THREE.Texture;
    muzzleFlashRef?: React.MutableRefObject<number>;
  }
>(function ShotCannon({position, rotationY = 0, armed = false, ballTexture, muzzleFlashRef}, ref) {
  const glowMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftWheelRef = useRef<THREE.Group>(null);
  const rightWheelRef = useRef<THREE.Group>(null);
  const wheelSpeedRef = useRef(1.5);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.08);
    const flash = muzzleFlashRef ? muzzleFlashRef.current : 0;
    const targetSpeed = flash > 0.05 ? 34 : armed ? 22 : 1.8;
    wheelSpeedRef.current += (targetSpeed - wheelSpeedRef.current) * Math.min(1, dt * 7);

    if (leftWheelRef.current && rightWheelRef.current) {
      leftWheelRef.current.rotation.x -= wheelSpeedRef.current * dt;
      rightWheelRef.current.rotation.x += wheelSpeedRef.current * dt;
    }

    if (glowMatRef.current) {
      if (flash > 0.05) {
        glowMatRef.current.color.set('#fff3b0');
        glowMatRef.current.emissive.set('#ef4444');
        glowMatRef.current.emissiveIntensity = 1.6 + flash * 2.4;
      } else if (armed) {
        glowMatRef.current.color.set('#fde047');
        glowMatRef.current.emissive.set('#f59e0b');
        glowMatRef.current.emissiveIntensity = 1.15;
      } else {
        glowMatRef.current.color.set('#22c55e');
        glowMatRef.current.emissive.set('#16a34a');
        glowMatRef.current.emissiveIntensity = 0.35;
      }
    }

    if (headRef.current) {
      // Subtle mechanical recoil kick backward along +Z when launching a ball
      headRef.current.position.z = flash * 0.14;
    }
  });

  return (
    <group ref={ref} position={position} rotation={[0, rotationY, 0]}>
      {/* 3-leg powder-coated steel tripod frame resting strictly at Y = 0 */}
      {[
        {x: 0, z: -0.62, rx: -0.46, rz: 0},
        {x: -0.56, z: 0.44, rx: 0.34, rz: 0.42},
        {x: 0.56, z: 0.44, rx: 0.34, rz: -0.42},
      ].map((leg, idx) => (
        <group key={idx}>
          <mesh position={[leg.x, 0.035, leg.z]} castShadow receiveShadow>
            <cylinderGeometry args={[0.075, 0.09, 0.07, 10]} />
            <meshStandardMaterial color="#111827" roughness={0.9} />
          </mesh>
          <mesh
            position={[leg.x * 0.5, 0.42, leg.z * 0.5]}
            rotation={[leg.rx, 0, leg.rz]}
            castShadow>
            <cylinderGeometry args={[0.038, 0.044, 0.92, 8]} />
            <meshStandardMaterial color="#27303f" roughness={0.45} metalness={0.68} />
          </mesh>
        </group>
      ))}

      {/* Small rear transport caster wheels */}
      <mesh position={[-0.28, 0.11, 0.48]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.11, 0.11, 0.06, 12]} />
        <meshStandardMaterial color="#0f172a" roughness={0.85} />
      </mesh>
      <mesh position={[0.28, 0.11, 0.48]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.11, 0.11, 0.06, 12]} />
        <meshStandardMaterial color="#0f172a" roughness={0.85} />
      </mesh>

      {/* Center vertical yoke & pivot collar */}
      <mesh position={[0, 0.66, 0]} castShadow>
        <cylinderGeometry args={[0.14, 0.18, 0.24, 12]} />
        <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.72} />
      </mesh>
      <mesh position={[0, 0.84, 0]} castShadow>
        <boxGeometry args={[0.88, 0.09, 0.24]} />
        <meshStandardMaterial color="#1f2937" roughness={0.45} metalness={0.68} />
      </mesh>
      <mesh position={[-0.4, 0.99, 0]} castShadow>
        <boxGeometry args={[0.07, 0.28, 0.16]} />
        <meshStandardMaterial color="#1f2937" roughness={0.45} metalness={0.68} />
      </mesh>
      <mesh position={[0.4, 0.99, 0]} castShadow>
        <boxGeometry args={[0.07, 0.28, 0.16]} />
        <meshStandardMaterial color="#1f2937" roughness={0.45} metalness={0.68} />
      </mesh>

      {/* Dual-Wheel Launching Head (facing -Z directly at the goal!) */}
      <group ref={headRef} position={[0, 1.04, 0]} rotation={[0.08, 0, 0]}>
        {/* Rear steel housing / motor deck */}
        <mesh position={[0, -0.02, 0.16]} castShadow>
          <boxGeometry args={[0.78, 0.24, 0.44]} />
          <meshStandardMaterial color="#1e293b" roughness={0.42} metalness={0.62} />
        </mesh>

        {/* Left & Right protective flywheel shrouds */}
        <mesh position={[-0.42, 0.06, -0.14]} castShadow>
          <boxGeometry args={[0.06, 0.42, 0.56]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.46} metalness={0.28} />
        </mesh>
        <mesh position={[0.42, 0.06, -0.14]} castShadow>
          <boxGeometry args={[0.06, 0.42, 0.56]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.46} metalness={0.28} />
        </mesh>

        {/* Left & Right spinning rubber compression flywheels */}
        <group ref={leftWheelRef} position={[-0.29, 0.04, -0.14]} rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.24, 0.24, 0.11, 20]} />
            <meshStandardMaterial color="#111827" roughness={0.86} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.14, 0.14, 0.12, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.78} roughness={0.3} />
          </mesh>
          <mesh position={[0.09, 0, 0]}>
            <boxGeometry args={[0.08, 0.13, 0.04]} />
            <meshStandardMaterial color="#facc15" roughness={0.5} />
          </mesh>
        </group>
        <group ref={rightWheelRef} position={[0.29, 0.04, -0.14]} rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.24, 0.24, 0.11, 20]} />
            <meshStandardMaterial color="#111827" roughness={0.86} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.14, 0.14, 0.12, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.78} roughness={0.3} />
          </mesh>
          <mesh position={[-0.09, 0, 0]}>
            <boxGeometry args={[0.08, 0.13, 0.04]} />
            <meshStandardMaterial color="#facc15" roughness={0.5} />
          </mesh>
        </group>

        {/* Short steel exit plate & front status LED bar */}
        <mesh position={[0, -0.15, -0.22]} castShadow>
          <boxGeometry args={[0.76, 0.05, 0.44]} />
          <meshStandardMaterial color="#334155" metalness={0.72} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.24, -0.34]}>
          <boxGeometry args={[0.64, 0.075, 0.07]} />
          <meshStandardMaterial
            ref={glowMatRef}
            color="#22c55e"
            emissive="#16a34a"
            emissiveIntensity={0.35}
            roughness={0.22}
          />
        </mesh>

        {/* Rear tubular ball-feed ramp chute with 3 queued match footballs */}
        <group position={[0, 0.06, 0.56]} rotation={[0.28, 0, 0]}>
          <mesh position={[-0.19, -0.06, 0.26]} castShadow>
            <boxGeometry args={[0.035, 0.035, 1.05]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.35} />
          </mesh>
          <mesh position={[0.19, -0.06, 0.26]} castShadow>
            <boxGeometry args={[0.035, 0.035, 1.05]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.35} />
          </mesh>
          <mesh position={[-0.25, 0.12, 0.26]} castShadow>
            <boxGeometry args={[0.025, 0.025, 1.02]} />
            <meshStandardMaterial color="#64748b" metalness={0.65} roughness={0.4} />
          </mesh>
          <mesh position={[0.25, 0.12, 0.26]} castShadow>
            <boxGeometry args={[0.025, 0.025, 1.02]} />
            <meshStandardMaterial color="#64748b" metalness={0.65} roughness={0.4} />
          </mesh>
          {[0.02, 0.44, 0.86].map((bz, idx) => (
            <mesh key={idx} position={[0, 0.16, bz]} castShadow>
              <sphereGeometry args={[0.2, 14, 12]} />
              <meshStandardMaterial
                map={ballTexture}
                color={ballTexture ? '#ffffff' : '#f8fafc'}
                roughness={0.36}
              />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
});

const BALL_PILE_OFFSETS: readonly Position3D[] = [
  // Ground ring (6 footballs resting cleanly at y = 0.22)
  [0, 0.22, 0],
  [0.45, 0.22, 0.04],
  [-0.45, 0.22, 0.05],
  [0.23, 0.22, 0.41],
  [-0.23, 0.22, 0.41],
  [0.22, 0.22, -0.4],
  [-0.22, 0.22, -0.4],
  // Upper pyramid tier (2 footballs nestled snugly on top)
  [0, 0.56, 0.16],
  [0.02, 0.56, -0.22],
];

/** Grounded pile of training footballs beside the coach during GK Shot Stopper drill. */
export function BallPile({
  position,
  ballTexture,
  count = 9,
}: {
  position: Position3D;
  ballTexture?: THREE.Texture;
  count?: number;
}) {
  const visibleCount = Math.max(0, Math.min(BALL_PILE_OFFSETS.length, count));
  return (
    <group position={position}>
      {/* Low circular rubber containment ring keeping balls from rolling away */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[0.68, 0.78, 28]} />
        <meshStandardMaterial color="#facc15" roughness={0.62} />
      </mesh>
      <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[0.68, 24]} />
        <meshStandardMaterial color="#1f2937" roughness={0.92} opacity={0.45} transparent />
      </mesh>
      {BALL_PILE_OFFSETS.slice(0, visibleCount).map((pos, idx) => (
        <mesh
          key={idx}
          position={pos}
          rotation={[idx * 0.7, idx * 1.3, idx * 0.4]}
          castShadow
          receiveShadow>
          <sphereGeometry args={[0.215, 16, 14]} />
          <meshStandardMaterial
            map={ballTexture}
            color={ballTexture ? '#ffffff' : '#f8fafc'}
            roughness={0.35}
            metalness={0.06}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Ball rack & water bench prop positioned near the coaching dugout area. */
export function SidelineEquipment({position, profile}: {position: Position3D; profile: TeamProfile}) {
  return (
    <group position={position}>
      {/* Ball rack stand */}
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[1.6, 0.9, 0.55]} />
        <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
      </mesh>
      {[-0.48, 0, 0.48].map((bx, i) => (
        <mesh key={i} position={[bx, 1.05, 0]} castShadow>
          <sphereGeometry args={[0.21, 12, 12]} />
          <meshStandardMaterial
            color={i % 2 === 0 ? '#f8fafc' : profile.kitAccent}
            roughness={0.42}
          />
        </mesh>
      ))}
      {/* Team cooler box */}
      <mesh position={[1.55, 0.34, 0]} castShadow>
        <boxGeometry args={[0.92, 0.68, 0.58]} />
        <meshStandardMaterial color={profile.buildingAccent} roughness={0.42} />
      </mesh>
      <mesh position={[1.55, 0.72, 0]} castShadow>
        <boxGeometry args={[0.96, 0.1, 0.62]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>
    </group>
  );
}
