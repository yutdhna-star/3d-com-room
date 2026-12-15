import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildWalkInPath,
  buildWalkOutPath,
  ROOM_CONFIG,
  Waypoint,
} from '../data/labLayout';
import {
  CameraViewMode,
  ComputerStation,
  FlowStep,
  INSTRUCTOR_STATION_ID,
  UserRole,
} from '../types/lab';
import {
  createProceduralTextures,
  ProceduralTextureSet,
} from './proceduralTextures';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3Proj = new THREE.Vector3();

export interface ScreenProjection {
  x: number;
  y: number;
  visible: boolean;
}

export interface SceneCallbacks {
  onStationClick: (stationId: string) => void;
  onStationHover: (stationId: string | null, screenPos: ScreenProjection | null) => void;
  onScannerClick: () => void;
  onWalkArrived: (stationId: string) => void;
  onWalkOutArrived: () => void;
  onStudentProjection: (proj: ScreenProjection) => void;
}

interface StationRig {
  group: THREE.Group;
  screenMesh: THREE.Mesh;
  screenMat: THREE.MeshStandardMaterial;
  deskMat: THREE.MeshStandardMaterial;
  ledMat: THREE.MeshStandardMaterial;
  hitBox: THREE.Mesh;
  occupantAvatar: THREE.Group;
}

interface StudentAvatarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  tunicMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
}

function createStudentAvatarRig(
  uniformColor = 0xf8fafc,
  skirtColor = 0x1e293b,
  accentColor = 0x0d9488,
): StudentAvatarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c7a6, roughness: 0.65 });
  const tunicMat = new THREE.MeshStandardMaterial({ color: uniformColor, roughness: 0.55 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: skirtColor, roughness: 0.7 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.4 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.8 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.1 });

  // Left & Right Legs (pivoted at hip y = 0.72)
  const makeLeg = (xOffset: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOffset, 0.72, 0);
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.66, 10), skinMat);
    calf.position.y = -0.35;
    calf.castShadow = true;
    legGroup.add(calf);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.17), shoeMat);
    shoe.position.set(0, -0.69, -0.025);
    shoe.castShadow = true;
    legGroup.add(shoe);
    bodyGroup.add(legGroup);
    return legGroup;
  };

  const leftLeg = makeLeg(-0.085);
  const rightLeg = makeLeg(0.085);

  // Skirt / lower uniform
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.175, 0.36, 14), skirtMat);
  skirt.position.y = 0.74;
  skirt.castShadow = true;
  bodyGroup.add(skirt);

  // Torso (nursing student tunic)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.13, 0.42, 14), tunicMat);
  torso.position.y = 1.11;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Teal collar + student ID badge lanyard
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 8, 16), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.32;
  bodyGroup.add(collar);

  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.015), accentMat);
  badge.position.set(0.06, 1.14, -0.138);
  bodyGroup.add(badge);

  // Left & Right Arms (pivoted at shoulder y = 1.26)
  const makeArm = (xOffset: number) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(xOffset, 1.26, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.18, 10), tunicMat);
    sleeve.position.y = -0.08;
    sleeve.castShadow = true;
    armGroup.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.28, 10), skinMat);
    forearm.position.y = -0.3;
    forearm.castShadow = true;
    armGroup.add(forearm);
    bodyGroup.add(armGroup);
    return armGroup;
  };

  const leftArm = makeArm(-0.18);
  const rightArm = makeArm(0.18);

  // Head & Hair bun
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 14), skinMat);
  head.position.y = 1.46;
  head.castShadow = true;
  bodyGroup.add(head);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.122, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  hairCap.position.y = 1.475;
  hairCap.rotation.x = 0.2;
  bodyGroup.add(hairCap);

  const hairBun = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), hairMat);
  hairBun.position.set(0, 1.47, 0.125);
  bodyGroup.add(hairBun);

  return {
    root,
    bodyGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    tunicMat,
    accentMat,
  };
}

function poseAvatarSeated(rig: StudentAvatarRig): void {
  rig.bodyGroup.position.y = -0.26;
  rig.leftLeg.rotation.x = 1.32;
  rig.rightLeg.rotation.x = 1.32;
  rig.leftArm.rotation.x = 0.85;
  rig.rightArm.rotation.x = 0.85;
  rig.leftArm.rotation.z = 0.08;
  rig.rightArm.rotation.z = -0.08;
}

function poseAvatarStanding(rig: StudentAvatarRig): void {
  rig.bodyGroup.position.y = 0;
  rig.leftLeg.rotation.x = 0;
  rig.rightLeg.rotation.x = 0;
  rig.leftArm.rotation.x = 0;
  rig.rightArm.rotation.x = 0;
  rig.leftArm.rotation.z = 0.06;
  rig.rightArm.rotation.z = -0.06;
}

export class LabSceneManager {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private textures: ProceduralTextureSet;
  private envRT: THREE.WebGLRenderTarget;

  private stationRigs = new Map<string, StationRig>();
  private clickableMeshes: THREE.Object3D[] = [];
  private scannerHitBox!: THREE.Mesh;
  private scannerBeamMat!: THREE.MeshStandardMaterial;
  private doorPivot!: THREE.Group;
  private hologramMesh!: THREE.Mesh;
  private hologramMat!: THREE.MeshBasicMaterial;
  private pathGroup = new THREE.Group();
  private pathMeshes: THREE.Mesh[] = [];

  private heroRig: StudentAvatarRig;
  private heroShadow!: THREE.Mesh;
  private walkWaypoints: Waypoint[] = [];
  private walkSegmentIdx = 0;
  private walkProgress = 0;
  private isWalking = false;
  private walkingMode: 'in' | 'out' = 'in';
  private targetWalkStationId: string | null = null;
  private walkClockPhase = 0;

  private isPlaying = true;
  private playbackSpeed = 1.5;
  private cameraMode: CameraViewMode = 'isometric';
  private cameraTransitionActive = false;
  private camGoalPos = new THREE.Vector3(10.5, 9.2, 10.8);
  private camGoalTarget = new THREE.Vector3(0, 0.7, 0.6);

  private doorOpenTarget = 0;
  private doorOpenCurrent = 0;
  private selectedStationId: string | null = null;
  private hoveredStationId: string | null = null;
  private stationsCache: ComputerStation[] = [];

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private lastHoverRaycast = 0;
  private pointerDownPos = { x: 0, y: 0 };

  private frameId = 0;
  private disposed = false;
  private lastFrameTime = performance.now();
  private soundEnabled = true;
  private audioCtx: AudioContext | null = null;

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || 1200,
      container.clientHeight || 720,
    );
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xeef3f7);
    this.scene.fog = new THREE.Fog(0xeef3f7, 22, 46);

    const aspect =
      (container.clientWidth || 1200) / (container.clientHeight || 720);
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 80);
    this.camera.position.copy(this.camGoalPos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.camGoalTarget);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 26;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.06;
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmremGenerator.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    this.raycaster.layers.set(1);

    this.setupLighting();
    this.buildArchitecture();
    this.scene.add(this.pathGroup);

    // Hero active student avatar starting outside entrance
    this.heroRig = createStudentAvatarRig(0xffffff, 0x0f172a, 0x0d9488);
    this.heroRig.root.position.set(
      ROOM_CONFIG.entranceApproach.x,
      0,
      ROOM_CONFIG.entranceApproach.z,
    );
    this.heroRig.root.rotation.y = Math.PI;
    this.scene.add(this.heroRig.root);

    this.heroShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.62),
      new THREE.MeshBasicMaterial({
        map: this.textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    );
    this.heroShadow.rotation.x = -Math.PI / 2;
    this.heroShadow.position.set(
      ROOM_CONFIG.entranceApproach.x,
      0.015,
      ROOM_CONFIG.entranceApproach.z,
    );
    this.scene.add(this.heroShadow);

    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.startLoop();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 0.85);
    hemi.position.set(0, 10, 0);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(8.5, 13.5, 9.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;
    const d = 10;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.55);
    rimLight.position.set(-9, 7, -8);
    this.scene.add(rimLight);
  }

  private buildArchitecture(): void {
    const { width, length, height, wallThickness, cutawayHeight } = ROOM_CONFIG;
    const halfW = width / 2;
    const halfL = length / 2;

    const architecturalBaseMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3ec,
      roughness: 0.85,
    });
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.72,
    });
    const wallTrimMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.5,
      metalness: 0.25,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.floorTiles,
      roughness: 0.35,
      metalness: 0.05,
    });

    // Concrete foundation slab outside + room floor
    const exteriorApron = new THREE.Mesh(
      new THREE.BoxGeometry(width + 3.4, 0.16, length + 4.0),
      architecturalBaseMat,
    );
    exteriorApron.position.set(0.4, -0.09, 0.8);
    exteriorApron.receiveShadow = true;
    this.scene.add(exteriorApron);

    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      floorMat,
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0.002;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    // Subtle aisle guide rug
    const aisleRug = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 9.2),
      new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        roughness: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    aisleRug.rotation.x = -Math.PI / 2;
    aisleRug.position.set(0, 0.01, 0.8);
    aisleRug.receiveShadow = true;
    this.scene.add(aisleRug);

    // Front wall (full height at z = -halfL)
    const frontWall = new THREE.Mesh(
      new THREE.BoxGeometry(width + wallThickness * 2, height, wallThickness),
      wallMat,
    );
    frontWall.position.set(0, height / 2, -halfL - wallThickness / 2);
    frontWall.receiveShadow = true;
    frontWall.castShadow = true;
    this.scene.add(frontWall);

    // Back wall (full height at x = +halfW with 3 windows & AC units)
    const rightWall = new THREE.Mesh(
      new THREE.BoxGeometry(wallThickness, height, length),
      wallMat,
    );
    rightWall.position.set(halfW + wallThickness / 2, height / 2, 0);
    rightWall.receiveShadow = true;
    rightWall.castShadow = true;
    this.scene.add(rightWall);

    // Left cutaway wall (low height so isometric view stays unobstructed)
    const leftCutWall = new THREE.Mesh(
      new THREE.BoxGeometry(wallThickness, cutawayHeight, length),
      wallMat,
    );
    leftCutWall.position.set(-halfW - wallThickness / 2, cutawayHeight / 2, 0);
    leftCutWall.castShadow = true;
    leftCutWall.receiveShadow = true;
    this.scene.add(leftCutWall);

    const leftWallCap = new THREE.Mesh(
      new THREE.BoxGeometry(wallThickness + 0.02, 0.04, length),
      wallTrimMat,
    );
    leftWallCap.position.set(-halfW - wallThickness / 2, cutawayHeight + 0.02, 0);
    this.scene.add(leftWallCap);

    // Rear wall with glass doorway opening at x = +2.35 (door width 1.3m: from +1.70 to +3.00)
    const doorCenterX = ROOM_CONFIG.doorPosition.x;
    const doorWidth = 1.3;
    const leftRearLen = doorCenterX - doorWidth / 2 - -halfW;
    const leftRearWall = new THREE.Mesh(
      new THREE.BoxGeometry(leftRearLen, cutawayHeight, wallThickness),
      wallMat,
    );
    leftRearWall.position.set(
      -halfW + leftRearLen / 2,
      cutawayHeight / 2,
      halfL + wallThickness / 2,
    );
    leftRearWall.castShadow = true;
    leftRearWall.receiveShadow = true;
    this.scene.add(leftRearWall);

    const rightRearLen = halfW - (doorCenterX + doorWidth / 2);
    const rightRearWall = new THREE.Mesh(
      new THREE.BoxGeometry(rightRearLen + wallThickness, height, wallThickness),
      wallMat,
    );
    rightRearWall.position.set(
      doorCenterX + doorWidth / 2 + (rightRearLen + wallThickness) / 2,
      height / 2,
      halfL + wallThickness / 2,
    );
    rightRearWall.castShadow = true;
    this.scene.add(rightRearWall);

    // Door frame + header
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.3,
      metalness: 0.7,
    });
    const doorHeader = new THREE.Mesh(
      new THREE.BoxGeometry(doorWidth + 0.16, 0.72, wallThickness + 0.04),
      wallMat,
    );
    doorHeader.position.set(doorCenterX, 2.64, halfL + wallThickness / 2);
    this.scene.add(doorHeader);

    const doorPostLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 2.28, wallThickness + 0.04),
      frameMat,
    );
    doorPostLeft.position.set(
      doorCenterX - doorWidth / 2 - 0.02,
      1.14,
      halfL + wallThickness / 2,
    );
    this.scene.add(doorPostLeft);

    const doorPostRight = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 2.28, wallThickness + 0.04),
      frameMat,
    );
    doorPostRight.position.set(
      doorCenterX + doorWidth / 2 + 0.02,
      1.14,
      halfL + wallThickness / 2,
    );
    this.scene.add(doorPostRight);

    // Swinging glass door
    this.doorPivot = new THREE.Group();
    this.doorPivot.position.set(
      doorCenterX + doorWidth / 2 - 0.04,
      0,
      halfL + wallThickness / 2,
    );
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.1,
      metalness: 0.05,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const doorGlass = new THREE.Mesh(
      new THREE.BoxGeometry(doorWidth - 0.08, 2.22, 0.03),
      glassMat,
    );
    doorGlass.position.set(-(doorWidth - 0.08) / 2, 1.11, 0);
    this.doorPivot.add(doorGlass);

    const doorHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.45, 10),
      frameMat,
    );
    doorHandle.position.set(-doorWidth + 0.2, 1.05, 0.04);
    this.doorPivot.add(doorHandle);
    this.scene.add(this.doorPivot);

    // Holographic scan curtain at entrance
    this.hologramMat = new THREE.MeshBasicMaterial({
      map: this.textures.hologramGate,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.hologramMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(doorWidth - 0.1, 2.15),
      this.hologramMat,
    );
    this.hologramMesh.position.set(doorCenterX, 1.08, halfL + 0.12);
    this.scene.add(this.hologramMesh);

    // QR/RFID Access Scanner Pedestal outside door
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(
      ROOM_CONFIG.scannerPosition.x,
      0,
      ROOM_CONFIG.scannerPosition.z,
    );
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.75,
      roughness: 0.25,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
    });

    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.06, 20),
      darkTrimMat,
    );
    pedBase.position.y = 0.03;
    pedestalGroup.add(pedBase);

    const pedPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 1.05, 16),
      metalMat,
    );
    pedPole.position.y = 0.56;
    pedPole.castShadow = true;
    pedestalGroup.add(pedPole);

    const pedHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.36, 0.12),
      darkTrimMat,
    );
    pedHead.position.set(0, 1.15, 0);
    pedHead.rotation.x = -0.38;
    pedHead.castShadow = true;
    pedestalGroup.add(pedHead);

    const pedScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.26, 0.28),
      new THREE.MeshStandardMaterial({
        map: this.textures.qrPedestal,
        emissive: 0x14b8a6,
        emissiveMap: this.textures.qrPedestal,
        emissiveIntensity: 0.55,
        roughness: 0.2,
      }),
    );
    pedScreen.position.set(0, 1.15, 0.062);
    pedScreen.rotation.x = -0.38;
    pedestalGroup.add(pedScreen);

    this.scannerBeamMat = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      emissive: 0x14b8a6,
      emissiveIntensity: 0.9,
    });
    const scannerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.19, 0.015, 8, 24),
      this.scannerBeamMat,
    );
    scannerRing.rotation.x = Math.PI / 2;
    scannerRing.position.y = 0.07;
    pedestalGroup.add(scannerRing);

    this.scannerHitBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 1.5, 0.65),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.scannerHitBox.position.y = 0.75;
    this.scannerHitBox.layers.set(1);
    this.scannerHitBox.userData = { type: 'scanner' };
    pedestalGroup.add(this.scannerHitBox);
    this.clickableMeshes.push(this.scannerHitBox);

    this.scene.add(pedestalGroup);

    // Windows, Curtains, and Wall AC Units on right wall
    const windowZPositions = [-2.6, 0.6, 3.6];
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      roughness: 0.85,
    });
    const windowGlassMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.35,
      roughness: 0.15,
    });
    const acMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.35,
    });

    windowZPositions.forEach((wz) => {
      const winFrame = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 1.65, 2.0),
        frameMat,
      );
      winFrame.position.set(halfW - 0.01, 1.65, wz);
      this.scene.add(winFrame);

      const winPane = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 1.52, 1.88),
        windowGlassMat,
      );
      winPane.position.set(halfW - 0.015, 1.65, wz);
      this.scene.add(winPane);

      // Left & right curtain panels
      [-0.86, 0.86].forEach((offset) => {
        const curtain = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 2.25, 0.28),
          curtainMat,
        );
        curtain.position.set(halfW - 0.06, 1.4, wz + offset);
        this.scene.add(curtain);
      });

      // Split AC unit mounted above window
      const acBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.28, 1.15),
        acMat,
      );
      acBody.position.set(halfW - 0.12, 2.68, wz);
      acBody.castShadow = true;
      this.scene.add(acBody);
    });

    // Front Raised Podium + Center Steps, Ceiling Projector & Projection Screen
    const podium = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.6, 0.16, 1.85),
      new THREE.MeshStandardMaterial({ color: 0xe2d5c3, roughness: 0.65 }),
    );
    podium.position.set(0, 0.08, -halfL + 1.05);
    podium.receiveShadow = true;
    this.scene.add(podium);

    const podiumStep = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.08, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xd6c7b2, roughness: 0.65 }),
    );
    podiumStep.position.set(0, 0.04, -halfL + 2.12);
    podiumStep.receiveShadow = true;
    this.scene.add(podiumStep);

    const screenFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.85, 0.08),
      darkTrimMat,
    );
    screenFrame.position.set(-0.4, 1.88, -halfL + 0.08);
    this.scene.add(screenFrame);

    const screenCanvasMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.68),
      new THREE.MeshStandardMaterial({
        map: this.textures.projectorScreen,
        emissive: 0xffffff,
        emissiveMap: this.textures.projectorScreen,
        emissiveIntensity: 0.22,
        roughness: 0.4,
      }),
    );
    screenCanvasMesh.position.set(-0.4, 1.88, -halfL + 0.125);
    this.scene.add(screenCanvasMesh);

    // Ceiling projector mount
    const projRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.35, 8),
      frameMat,
    );
    projRod.position.set(-0.4, 2.82, -3.45);
    this.scene.add(projRod);
    const projBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.12, 0.34),
      acMat,
    );
    projBox.position.set(-0.4, 2.62, -3.45);
    this.scene.add(projBox);

    // Potted corner plant on front-left podium
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.14, 0.32, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
    );
    pot.position.set(-3.15, 0.32, -halfL + 0.75);
    this.scene.add(pot);
    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      roughness: 0.75,
    });
    for (let i = 0; i < 4; i++) {
      const leaf = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.42, 6),
        foliageMat,
      );
      leaf.position.set(
        -3.15 + Math.cos(i * 1.5) * 0.08,
        0.58 + (i % 2) * 0.08,
        -halfL + 0.75 + Math.sin(i * 1.5) * 0.08,
      );
      leaf.rotation.z = (i - 1.5) * 0.22;
      this.scene.add(leaf);
    }
  }

  public syncStations(stations: ComputerStation[]): void {
    this.stationsCache = stations;
    for (const st of stations) {
      let rig = this.stationRigs.get(st.stationId);
      if (!rig) {
        rig = this.createStationRig(st);
        this.stationRigs.set(st.stationId, rig);
        this.scene.add(rig.group);
        this.clickableMeshes.push(rig.hitBox);
      }

      const isSelected = st.stationId === this.selectedStationId;
      const isHovered = st.stationId === this.hoveredStationId;

      if (isSelected) {
        rig.screenMat.map = this.textures.screenSelected;
        rig.screenMat.emissiveMap = this.textures.screenSelected;
        rig.screenMat.emissive.setHex(0x10b981);
        rig.screenMat.emissiveIntensity = 0.5;
        rig.ledMat.color.setHex(0x10b981);
        rig.ledMat.emissive.setHex(0x10b981);
        rig.deskMat.color.setHex(0xd1fae5);
      } else if (st.status === 'occupied') {
        rig.screenMat.map = this.textures.screenOccupied;
        rig.screenMat.emissiveMap = this.textures.screenOccupied;
        rig.screenMat.emissive.setHex(0x38bdf8);
        rig.screenMat.emissiveIntensity = 0.35;
        rig.ledMat.color.setHex(0x0284c7);
        rig.ledMat.emissive.setHex(0x0284c7);
        rig.deskMat.color.setHex(isHovered ? 0xe0f2fe : 0xe5d3b8);
      } else if (st.status === 'maintenance') {
        rig.screenMat.map = this.textures.screenMaintenance;
        rig.screenMat.emissiveMap = this.textures.screenMaintenance;
        rig.screenMat.emissive.setHex(0xf59e0b);
        rig.screenMat.emissiveIntensity = 0.3;
        rig.ledMat.color.setHex(0xf59e0b);
        rig.ledMat.emissive.setHex(0xf59e0b);
        rig.deskMat.color.setHex(0xfef3c7);
      } else {
        rig.screenMat.map = this.textures.screenAvailable;
        rig.screenMat.emissiveMap = this.textures.screenAvailable;
        rig.screenMat.emissive.setHex(0x14b8a6);
        rig.screenMat.emissiveIntensity = isHovered ? 0.55 : 0.25;
        rig.ledMat.color.setHex(0x14b8a6);
        rig.ledMat.emissive.setHex(0x14b8a6);
        rig.deskMat.color.setHex(isHovered ? 0xccfbf1 : 0xe5d3b8);
      }
      rig.screenMat.needsUpdate = true;

      // Show seated occupant avatar for stations occupied by other users (hide if hero is walking/seated here)
      const hideOccupantBecauseHeroHere =
        this.selectedStationId === st.stationId ||
        (this.isWalking && this.targetWalkStationId === st.stationId);
      rig.occupantAvatar.visible =
        st.status === 'occupied' && !hideOccupantBecauseHeroHere;
    }
  }

  private createStationRig(st: ComputerStation): StationRig {
    const isInstructor = st.stationId === INSTRUCTOR_STATION_ID;
    const group = new THREE.Group();
    group.position.set(st.x, st.y, st.z);
    group.rotation.y = st.yaw;

    const deskMat = new THREE.MeshStandardMaterial({
      color: isInstructor ? 0xdcc5a7 : 0xe5d3b8,
      roughness: 0.58,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.65,
      roughness: 0.32,
    });
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.2,
    });
    const chairFabricMat = new THREE.MeshStandardMaterial({
      color: isInstructor ? 0x0f172a : 0x334155,
      roughness: 0.8,
    });

    const deskW = isInstructor ? 1.32 : 0.68;
    const deskD = isInstructor ? 0.64 : 0.5;
    const legOffset = isInstructor ? 0.61 : 0.31;

    // Desk top & legs
    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(deskW, 0.04, deskD),
      deskMat,
    );
    deskTop.position.set(0, 0.72, 0);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    group.add(deskTop);

    [-legOffset, legOffset].forEach((lx) => {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.7, deskD - 0.08),
        steelMat,
      );
      leg.position.set(lx, 0.35, 0);
      leg.castShadow = true;
      group.add(leg);
    });

    if (isInstructor) {
      const modesty = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.62, 0.04),
        steelMat,
      );
      modesty.position.set(0, 0.38, -0.24);
      modesty.castShadow = true;
      group.add(modesty);
    }

    // All-in-One Monitor (stand + bezel + glowing screen)
    const monStandBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.015, 0.14),
      steelMat,
    );
    monStandBase.position.set(0, 0.745, -0.14);
    group.add(monStandBase);

    const monArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.18, 0.03),
      steelMat,
    );
    monArm.position.set(0, 0.83, -0.16);
    group.add(monArm);

    const monBezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.31, 0.028),
      bezelMat,
    );
    monBezel.position.set(0, 0.96, -0.14);
    monBezel.castShadow = true;
    group.add(monBezel);

    const screenMat = new THREE.MeshStandardMaterial({
      map: this.textures.screenAvailable,
      emissive: 0x14b8a6,
      emissiveMap: this.textures.screenAvailable,
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.27),
      screenMat,
    );
    screenMesh.position.set(0, 0.96, -0.124);
    group.add(screenMesh);

    // Status LED bar on top of monitor bezel
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x14b8a6,
      emissive: 0x14b8a6,
      emissiveIntensity: 0.9,
    });
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.02), ledMat);
    ledBar.position.set(0, 1.125, -0.14);
    group.add(ledBar);

    // Keyboard & Mouse
    const keyboard = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.014, 0.1),
      bezelMat,
    );
    keyboard.position.set(-0.04, 0.745, 0.06);
    group.add(keyboard);

    const mouse = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.018, 0.075),
      bezelMat,
    );
    mouse.position.set(0.18, 0.747, 0.06);
    group.add(mouse);

    // Swivel chair positioned at z = +0.34
    const chairGroup = new THREE.Group();
    chairGroup.position.set(0, 0, 0.34);
    const chairBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.21, 0.04, 10),
      steelMat,
    );
    chairBase.position.y = 0.02;
    chairGroup.add(chairBase);

    const chairStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.38, 10),
      steelMat,
    );
    chairStem.position.y = 0.22;
    chairGroup.add(chairStem);

    const chairSeat = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.055, 0.34),
      chairFabricMat,
    );
    chairSeat.position.y = 0.43;
    chairSeat.castShadow = true;
    chairGroup.add(chairSeat);

    const chairBack = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.36, 0.05),
      chairFabricMat,
    );
    chairBack.position.set(0, 0.64, 0.15);
    chairBack.castShadow = true;
    chairGroup.add(chairBack);
    group.add(chairGroup);

    // Seated Occupant Avatar (Instructor wears teal blazer + amber badge)
    const occupant = isInstructor
      ? createStudentAvatarRig(0x0f766e, 0x0f172a, 0xf59e0b)
      : createStudentAvatarRig(0xf8fafc, 0x1e293b, 0x0284c7);
    occupant.root.position.set(0, 0, 0.33);
    poseAvatarSeated(occupant);
    occupant.root.visible = false;
    group.add(occupant.root);

    // Fast raycast proxy hitbox on Layer 1
    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(isInstructor ? 1.35 : 0.68, 1.2, isInstructor ? 0.92 : 0.78),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hitBox.position.set(0, 0.58, 0.06);
    hitBox.layers.set(1);
    hitBox.userData = { type: 'station', stationId: st.stationId };
    group.add(hitBox);

    return {
      group,
      screenMesh,
      screenMat,
      deskMat,
      ledMat,
      hitBox,
      occupantAvatar: occupant.root,
    };
  }

  public setGuidedPath(station: ComputerStation | null): void {
    // Clear previous path meshes
    while (this.pathGroup.children.length > 0) {
      const child = this.pathGroup.children[0] as THREE.Mesh;
      this.pathGroup.remove(child);
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
    this.pathMeshes = [];

    if (!station) return;
    const pts = buildWalkInPath(station);
    const curvePts = pts.map((p) => new THREE.Vector3(p.x, p.y + 0.032, p.z));
    const curve = new THREE.CatmullRomCurve3(curvePts, false, 'catmullrom', 0.12);

    const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.045, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: 0x0d9488,
      transparent: true,
      opacity: 0.75,
    });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    this.pathGroup.add(tubeMesh);
    this.pathMeshes.push(tubeMesh);

    // Illuminated chevron markers along the curve
    const count = 16;
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const pos = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.085, 0.18, 4),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.9,
        }),
      );
      cone.position.copy(pos);
      cone.position.y = pos.y + 0.025;
      cone.rotation.x = Math.PI / 2;
      const angle = Math.atan2(tangent.x, tangent.z);
      cone.rotation.z = -angle;
      this.pathGroup.add(cone);
      this.pathMeshes.push(cone);
    }
  }

  public setHeroRole(role: UserRole): void {
    if (role === 'instructor') {
      this.heroRig.tunicMat.color.setHex(0x0f766e);
      this.heroRig.accentMat.color.setHex(0xf59e0b);
    } else {
      this.heroRig.tunicMat.color.setHex(0xffffff);
      this.heroRig.accentMat.color.setHex(0x0d9488);
    }
  }

  public triggerFlowState(step: FlowStep, station: ComputerStation | null): void {
    this.selectedStationId = station?.stationId ?? null;
    this.syncStations(this.stationsCache);

    if (step === 'idle') {
      this.doorOpenTarget = 0;
      this.isWalking = false;
      this.setGuidedPath(null);
      poseAvatarStanding(this.heroRig);
      this.heroRig.root.position.set(
        ROOM_CONFIG.entranceApproach.x,
        0,
        ROOM_CONFIG.entranceApproach.z,
      );
      this.heroRig.root.rotation.y = Math.PI;
      this.heroRig.root.visible = true;
      this.heroShadow.visible = true;
      this.scannerBeamMat.emissive.setHex(0x14b8a6);
      this.hologramMat.opacity = 0.72;
      return;
    }

    if (step === 'scanning_qr' || step === 'gate_open') {
      this.doorOpenTarget = 1;
      this.isWalking = false;
      poseAvatarStanding(this.heroRig);
      this.heroRig.root.position.set(
        ROOM_CONFIG.entranceApproach.x,
        0,
        ROOM_CONFIG.entranceApproach.z - 0.5,
      );
      this.heroRig.root.rotation.y = 0;
      this.heroRig.root.visible = true;
      this.heroShadow.visible = true;
      this.scannerBeamMat.emissive.setHex(0x10b981);
      this.hologramMat.opacity = 0.12;
      return;
    }

    if (step === 'walking_to_seat' && station) {
      this.doorOpenTarget = 1;
      this.hologramMat.opacity = 0.15;
      this.setGuidedPath(station);
      this.walkWaypoints = buildWalkInPath(station);
      this.walkSegmentIdx = 0;
      this.walkProgress = 0;
      this.walkingMode = 'in';
      this.targetWalkStationId = station.stationId;
      this.isWalking = true;
      poseAvatarStanding(this.heroRig);
      this.heroRig.root.position.set(
        this.walkWaypoints[0].x,
        this.walkWaypoints[0].y,
        this.walkWaypoints[0].z,
      );
      this.heroRig.root.visible = true;
      this.heroShadow.visible = true;
      return;
    }

    if (step === 'seated_active' && station) {
      this.doorOpenTarget = 0;
      this.hologramMat.opacity = 0.65;
      this.isWalking = false;
      this.setGuidedPath(null);
      const seatZ =
        station.stationId === INSTRUCTOR_STATION_ID
          ? station.z - 0.33
          : station.z + 0.33;
      this.heroRig.root.position.set(station.x, station.y, seatZ);
      this.heroRig.root.rotation.y = station.yaw;
      poseAvatarSeated(this.heroRig);
      this.heroRig.root.visible = true;
      this.heroShadow.visible = false;
      this.playChime('checkin');
      return;
    }

    if (step === 'walking_out' && station) {
      this.doorOpenTarget = 1;
      this.hologramMat.opacity = 0.15;
      this.walkWaypoints = buildWalkOutPath(station);
      this.walkSegmentIdx = 0;
      this.walkProgress = 0;
      this.walkingMode = 'out';
      this.targetWalkStationId = station.stationId;
      this.isWalking = true;
      poseAvatarStanding(this.heroRig);
      this.heroRig.root.position.set(
        this.walkWaypoints[0].x,
        this.walkWaypoints[0].y,
        this.walkWaypoints[0].z,
      );
      this.heroRig.root.visible = true;
      this.heroShadow.visible = true;
      this.playChime('checkout');
    }
  }

  public setCameraMode(mode: CameraViewMode): void {
    this.cameraMode = mode;
    this.cameraTransitionActive = true;
    if (mode === 'isometric') {
      this.camGoalPos.set(10.5, 9.2, 10.8);
      this.camGoalTarget.set(0, 0.7, 0.6);
    } else if (mode === 'floor_plan') {
      this.camGoalPos.set(0.01, 15.8, 0.4);
      this.camGoalTarget.set(0, 0, 0.4);
    } else if (mode === 'section_aa') {
      this.camGoalPos.set(-12.5, 3.6, 0.5);
      this.camGoalTarget.set(0, 1.1, 0.5);
    } else if (mode === 'follow_student') {
      this.camGoalTarget.copy(this.heroRig.root.position).add(_vec3A.set(0, 1.1, 0));
      this.camGoalPos.copy(this.heroRig.root.position).add(_vec3B.set(2.4, 2.8, 3.4));
    }
  }

  public setPlayback(playing: boolean, speed: number): void {
    this.isPlaying = playing;
    this.playbackSpeed = speed;
  }

  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
  }

  private playChime(kind: 'scan' | 'checkin' | 'checkout'): void {
    if (!this.soundEnabled) return;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) return;
      if (!this.audioCtx) this.audioCtx = new AudioCtor();
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      const now = this.audioCtx.currentTime;
      const freqs =
        kind === 'scan'
          ? [587.33, 880]
          : kind === 'checkin'
            ? [523.25, 659.25, 783.99]
            : [659.25, 523.25];
      freqs.forEach((f, idx) => {
        if (!this.audioCtx) return;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.08);
        gain.gain.setValueAtTime(0.001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.07, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.22);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.24);
      });
    } catch {
      // Ignore Web Audio autoplay blocks cleanly
    }
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y,
      );
      if (dist > 6) return; // Was dragging OrbitControls
      updateNdc(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.clickableMeshes, false);
      if (hits.length > 0) {
        const meta = hits[0].object.userData;
        if (meta?.type === 'station' && meta.stationId) {
          this.callbacks.onStationClick(meta.stationId);
        } else if (meta?.type === 'scanner') {
          this.callbacks.onScannerClick();
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - this.lastHoverRaycast < 45) return;
      this.lastHoverRaycast = now;

      updateNdc(e.clientX, e.clientY);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.clickableMeshes, false);

      let nextHover: string | null = null;
      if (hits.length > 0 && hits[0].object.userData?.type === 'station') {
        nextHover = hits[0].object.userData.stationId as string;
        dom.style.cursor = 'pointer';
        const rect = dom.getBoundingClientRect();
        this.callbacks.onStationHover(nextHover, {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          visible: true,
        });
      } else if (hits.length > 0 && hits[0].object.userData?.type === 'scanner') {
        dom.style.cursor = 'pointer';
        this.callbacks.onStationHover(null, null);
      } else {
        dom.style.cursor = 'grab';
        if (this.hoveredStationId !== null) {
          this.callbacks.onStationHover(null, null);
        }
      }

      if (nextHover !== this.hoveredStationId) {
        this.hoveredStationId = nextHover;
        this.syncStations(this.stationsCache);
      }
    };

    const onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || 1200;
      const h = this.container.clientHeight || 720;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointermove', onPointerMove);
    window.addEventListener('resize', onResize);

    // Save cleanup reference
    this.cleanupListeners = () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
    };
  }

  private cleanupListeners: () => void = () => {};

  private updateSimulation(dt: number): void {
    // Animate glass door swing smoothly
    this.doorOpenCurrent = THREE.MathUtils.damp(
      this.doorOpenCurrent,
      this.doorOpenTarget,
      6,
      dt,
    );
    this.doorPivot.rotation.y = -this.doorOpenCurrent * (Math.PI * 0.48);

    // Animate walking student along waypoints
    if (this.isWalking && this.isPlaying && this.walkWaypoints.length > 1) {
      const from = this.walkWaypoints[this.walkSegmentIdx];
      const to = this.walkWaypoints[this.walkSegmentIdx + 1];
      if (from && to) {
        const dx = to.x - from.x;
        const dz = to.z - from.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const speedMetersPerSec = 1.85 * this.playbackSpeed;
        this.walkProgress += (speedMetersPerSec * dt) / dist;

        const targetYaw = Math.atan2(-dx, -dz);
        const curYaw = this.heroRig.root.rotation.y;
        const yawDiff =
          ((targetYaw - curYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        this.heroRig.root.rotation.y = curYaw + yawDiff * Math.min(1, dt * 10);

        if (this.walkProgress >= 1) {
          this.heroRig.root.position.set(to.x, to.y, to.z);
          this.walkSegmentIdx++;
          this.walkProgress = 0;

          if (this.walkSegmentIdx >= this.walkWaypoints.length - 1) {
            this.isWalking = false;
            const targetId = this.targetWalkStationId;
            if (this.walkingMode === 'in' && targetId) {
              const targetStation = this.stationsCache.find(
                (s) => s.stationId === targetId,
              );
              poseAvatarSeated(this.heroRig);
              this.heroRig.root.rotation.y = targetStation?.yaw ?? 0;
              this.heroShadow.visible = false;
              this.doorOpenTarget = 0;
              this.setGuidedPath(null);
              this.callbacks.onWalkArrived(targetId);
            } else if (this.walkingMode === 'out') {
              poseAvatarStanding(this.heroRig);
              this.doorOpenTarget = 0;
              this.callbacks.onWalkOutArrived();
            }
          }
        } else {
          const px = THREE.MathUtils.lerp(from.x, to.x, this.walkProgress);
          const py = THREE.MathUtils.lerp(from.y, to.y, this.walkProgress);
          const pz = THREE.MathUtils.lerp(from.z, to.z, this.walkProgress);
          this.heroRig.root.position.set(px, py, pz);

          // Walking limb kinematics
          this.walkClockPhase += dt * 7.5 * this.playbackSpeed;
          const swing = Math.sin(this.walkClockPhase) * 0.55;
          this.heroRig.leftLeg.rotation.x = swing;
          this.heroRig.rightLeg.rotation.x = -swing;
          this.heroRig.leftArm.rotation.x = -swing * 0.7;
          this.heroRig.rightArm.rotation.x = swing * 0.7;
          this.heroRig.bodyGroup.position.y = Math.abs(Math.cos(this.walkClockPhase)) * 0.035;
        }
      }
    }

    this.heroShadow.position.set(
      this.heroRig.root.position.x,
      this.heroRig.root.position.y + 0.015,
      this.heroRig.root.position.z,
    );

    // Follow camera or smooth preset damping
    if (this.cameraMode === 'follow_student') {
      _vec3A.copy(this.heroRig.root.position).add(_vec3B.set(0, 1.15, 0));
      this.controls.target.lerp(_vec3A, 1 - Math.exp(-5 * dt));
      if (this.cameraTransitionActive) {
        _vec3B.copy(this.heroRig.root.position).add(_vec3A.set(2.4, 2.7, 3.2));
        this.camera.position.lerp(_vec3B, 1 - Math.exp(-4 * dt));
        if (this.camera.position.distanceTo(_vec3B) < 0.06) {
          this.cameraTransitionActive = false;
        }
      }
    } else if (this.cameraTransitionActive) {
      const k = 1 - Math.exp(-6 * dt);
      this.camera.position.lerp(this.camGoalPos, k);
      this.controls.target.lerp(this.camGoalTarget, k);
      if (
        this.camera.position.distanceTo(this.camGoalPos) < 0.04 &&
        this.controls.target.distanceTo(this.camGoalTarget) < 0.04
      ) {
        this.camera.position.copy(this.camGoalPos);
        this.controls.target.copy(this.camGoalTarget);
        this.cameraTransitionActive = false;
      }
    }

    this.controls.update();

    // Project hero student tag to 2D screen coordinates
    if (this.heroRig.root.visible) {
      _vec3Proj.copy(this.heroRig.root.position);
      _vec3Proj.y += 1.78;
      _vec3Proj.project(this.camera);
      const w = this.container.clientWidth || 1200;
      const h = this.container.clientHeight || 720;
      const visible = _vec3Proj.z >= -1 && _vec3Proj.z <= 1;
      this.callbacks.onStudentProjection({
        x: ((_vec3Proj.x + 1) / 2) * w,
        y: (-(_vec3Proj.y - 1) / 2) * h,
        visible,
      });
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;

      this.updateSimulation(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    this.controls.dispose();
    this.textures.dispose();
    this.envRT.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
