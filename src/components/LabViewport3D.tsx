import {
  ChevronDown,
  ChevronUp,
  Eye,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatStationTitle } from '../data/labLayout';
import { LabSceneManager, ScreenProjection } from '../three/LabSceneManager';
import {
  ActivityEvent,
  CameraViewMode,
  ComputerStation,
  FlowStep,
  StudentProfile,
  UserRole,
} from '../types/lab';

interface LabViewport3DProps {
  stations: ComputerStation[];
  flowStep: FlowStep;
  selectedStation: ComputerStation | null;
  profile: StudentProfile | null;
  userRole: UserRole;
  latestEvent: ActivityEvent | null;
  cameraMode: CameraViewMode;
  onCameraModeChange: (mode: CameraViewMode) => void;
  onStationClick: (station: ComputerStation) => void;
  onScannerClick: () => void;
  onWalkArrived: (stationId: string) => void;
  onWalkOutArrived: () => void;
}

const CAMERA_PRESETS: { id: CameraViewMode; label: string }[] = [
  { id: 'isometric', label: '3D Isometric' },
  { id: 'floor_plan', label: 'Floor Plan' },
  { id: 'section_aa', label: 'Section A-A' },
  { id: 'follow_student', label: 'Follow Student' },
];

export const LabViewport3D: React.FC<LabViewport3DProps> = ({
  stations,
  flowStep,
  selectedStation,
  profile,
  userRole,
  latestEvent,
  cameraMode,
  onCameraModeChange,
  onStationClick,
  onScannerClick,
  onWalkArrived,
  onWalkOutArrived,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<LabSceneManager | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState(1.5);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const [hoveredInfo, setHoveredInfo] = useState<{
    station: ComputerStation;
    pos: ScreenProjection;
  } | null>(null);
  const [studentProj, setStudentProj] = useState<ScreenProjection>({
    x: 0,
    y: 0,
    visible: false,
  });

  // Refs for latest callbacks so WebGL canvas never remounts
  const stationsRef = useRef(stations);
  stationsRef.current = stations;

  const callbacksRef = useRef({
    onStationClick,
    onScannerClick,
    onWalkArrived,
    onWalkOutArrived,
  });
  callbacksRef.current = {
    onStationClick,
    onScannerClick,
    onWalkArrived,
    onWalkOutArrived,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const manager = new LabSceneManager(container, {
      onStationClick: (stationId) => {
        const found = stationsRef.current.find((s) => s.stationId === stationId);
        if (found) callbacksRef.current.onStationClick(found);
      },
      onStationHover: (stationId, pos) => {
        if (!stationId || !pos) {
          setHoveredInfo(null);
          return;
        }
        const found = stationsRef.current.find((s) => s.stationId === stationId);
        if (found) setHoveredInfo({ station: found, pos });
      },
      onScannerClick: () => callbacksRef.current.onScannerClick(),
      onWalkArrived: (stationId) => callbacksRef.current.onWalkArrived(stationId),
      onWalkOutArrived: () => callbacksRef.current.onWalkOutArrived(),
      onStudentProjection: (proj) => setStudentProj(proj),
    });

    sceneRef.current = manager;
    manager.syncStations(stationsRef.current);

    const canvas = container.querySelector('canvas');
    const handleLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => setContextLost(false);
    canvas?.addEventListener('webglcontextlost', handleLost);
    canvas?.addEventListener('webglcontextrestored', handleRestored);

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(
          (document.activeElement?.tagName || '').toUpperCase(),
        )
      ) {
        setHudCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      canvas?.removeEventListener('webglcontextlost', handleLost);
      canvas?.removeEventListener('webglcontextrestored', handleRestored);
      manager.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.syncStations(stations);
  }, [stations]);

  useEffect(() => {
    sceneRef.current?.setHeroRole(userRole);
  }, [userRole]);

  useEffect(() => {
    sceneRef.current?.triggerFlowState(flowStep, selectedStation);
  }, [flowStep, selectedStation]);

  useEffect(() => {
    sceneRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    sceneRef.current?.setPlayback(isPlaying, speed);
  }, [isPlaying, speed]);

  useEffect(() => {
    sceneRef.current?.setSoundEnabled(soundEnabled);
  }, [soundEnabled]);

  const studentLabel = profile
    ? `${profile.role === 'instructor' ? 'อ.' : ''}${profile.studentCode} · ${profile.fullName}`
    : userRole === 'instructor'
      ? 'อาจารย์ผู้สอน · ทางเข้าห้องแล็บ'
      : 'นักศึกษาพยาบาล · ทางเข้าห้องแล็บ';

  return (
    <div className="relative flex-1 h-full min-h-[520px] bg-[#eef3f7] overflow-hidden select-none">
      {/* Isolated WebGL Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-Left Minimal Spec & Legend Strip (No Pills, No Backdrop Blur) */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 flex flex-col gap-1.5">
        <div className="pointer-events-auto bg-white/95 border border-slate-200 rounded-lg px-3.5 py-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-900">
            <span>ห้องปฏิบัติการคอมพิวเตอร์ 1 (Computer Laboratory)</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono-tabular text-slate-600">
              6.00 m × 12.00 m × 3.00 m · 56 นักศึกษา + 1 อาจารย์ผู้สอน
            </span>
          </div>
          <div className="mt-1 flex items-center gap-4 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-teal-500 inline-block" />
              ว่างพร้อมใช้งาน
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-600 inline-block" />
              กำลังใช้งาน
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
              เครื่องที่เลือก
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
              ปิดปรับปรุง
            </span>
          </div>
        </div>
      </div>

      {/* Projected 2D Avatar Nameplate */}
      {studentProj.visible && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full"
          style={{
            left: `${Math.round(studentProj.x)}px`,
            top: `${Math.round(studentProj.y)}px`,
          }}
        >
          <div className="bg-slate-900/92 text-white text-[11px] font-medium px-2.5 py-1 rounded-md shadow-sm whitespace-nowrap border border-slate-700">
            {studentLabel}
          </div>
        </div>
      )}

      {/* Hovered 3D Computer Station Tooltip */}
      {hoveredInfo && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full pb-2"
          style={{
            left: `${Math.round(hoveredInfo.pos.x)}px`,
            top: `${Math.round(hoveredInfo.pos.y)}px`,
          }}
        >
          <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-md min-w-[200px]">
            <div className="text-xs font-semibold text-slate-900 font-mono-tabular">
              {formatStationTitle(hoveredInfo.station)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600">
              {hoveredInfo.station.status === 'available' &&
                (hoveredInfo.station.stationNumber === 0
                  ? 'สถานะ: ว่าง · คลิกเพื่อเข้าประจำแท่นอาจารย์'
                  : 'สถานะ: ว่าง · คลิกเพื่อเลือกที่นั่ง')}
              {hoveredInfo.station.status === 'occupied' &&
                `สถานะ: กำลังใช้งาน (${
                  hoveredInfo.station.occupiedByLabel ||
                  (hoveredInfo.station.stationNumber === 0 ? 'อาจารย์ผู้สอน' : 'นักศึกษา')
                })`}
              {hoveredInfo.station.status === 'maintenance' &&
                'สถานะ: ปิดซ่อมบำรุง'}
            </div>
          </div>
        </div>
      )}

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-100/95 p-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-md text-center shadow-sm">
            <p className="text-sm font-semibold text-slate-900">
              การแสดงผลกราฟิก 3 มิติถูกระงับชั่วคราว
            </p>
            <p className="mt-1 text-xs text-slate-600">
              กรุณารอสักครู่หรือรีเฟรชหน้าเว็บเพื่อคืนค่ามุมมอง 3 มิติ
            </p>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="no-print absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(940px,95vw)] w-full px-2">
        <button
          type="button"
          onClick={() => setHudCollapsed((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 bg-white/95 hover:bg-white border border-slate-200 rounded-md px-3 py-1 text-[11px] font-medium text-slate-700 shadow-sm transition-colors cursor-pointer"
          title="กด H เพื่อย่อหรือขยายแถบควบคุม"
        >
          {hudCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>แสดงแถบควบคุม (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>ซ่อนแถบควบคุม (H)</span>
            </>
          )}
        </button>

        {!hudCollapsed && (
          <div className="w-full bg-white/95 border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
            {/* Camera View Presets */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              <Eye className="w-3.5 h-3.5 text-slate-500 ml-1.5 mr-1 shrink-0" />
              {CAMERA_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onCameraModeChange(preset.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    cameraMode === preset.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Playback & Speed Controls */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>หยุดชั่วคราว</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>เล่นต่อ</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="whitespace-nowrap">ความเร็ว</span>
                <input
                  type="range"
                  min={0.5}
                  max={3}
                  step={0.5}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  aria-label="Simulation speed"
                  className="w-20 accent-teal-700 cursor-pointer"
                />
                <span className="font-mono-tabular w-7 text-slate-900 font-medium">
                  {speed}x
                </span>
              </div>

              <button
                type="button"
                onClick={() => onCameraModeChange('isometric')}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
                title="รีเซ็ตมุมกล้อง"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
                title={soundEnabled ? 'ปิดเสียงเอฟเฟกต์' : 'เปิดเสียงเอฟเฟกต์'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* 1-Line Live Event Feed */}
            {latestEvent && (
              <div className="w-full border-t border-slate-100 pt-1.5 flex items-center justify-between text-[11px] text-slate-600 font-mono-tabular">
                <span className="truncate">
                  {latestEvent.timestamp} — {latestEvent.message}
                </span>
                <span className="text-slate-400 whitespace-nowrap ml-3">
                  คลิกที่โต๊ะคอมพิวเตอร์ในฉาก 3 มิติเพื่อเลือกที่นั่ง
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
