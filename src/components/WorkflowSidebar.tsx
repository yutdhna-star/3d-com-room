import {
  CheckCircle2,
  Compass,
  GraduationCap,
  Layers,
  LogIn,
  LogOut,
  Monitor,
  Presentation,
  RefreshCw,
  Sparkles,
  ThermometerSnowflake,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { formatStationTitle } from '../data/labLayout';
import { BatchRosterEntry } from '../services/labService';
import {
  ComputerStation,
  FlowStep,
  INSTRUCTOR_PURPOSES,
  INSTRUCTOR_STATION_ID,
  TOTAL_ALL_STATIONS,
  TOTAL_STATIONS,
  USAGE_PURPOSES,
  UsageLog,
  UserRole,
} from '../types/lab';

export interface StudentDraftInput {
  role: UserRole;
  studentCode: string;
  fullName: string;
  yearLevel: number;
  academicGroup: string;
}

export interface BatchCheckInSubmitPayload {
  studentCount: number;
  includeInstructor: boolean;
  startingStudentCode: string;
  yearLevel: number;
  academicGroup: string;
  customRoster: BatchRosterEntry[];
  instructorCode: string;
  instructorName: string;
  purpose: string;
}

interface WorkflowSidebarProps {
  isAuthenticated: boolean;
  isAdmin: boolean;
  currentUserId: string | null;
  onSignInClick: () => void;
  studentDraft: StudentDraftInput;
  onStudentDraftChange: (next: StudentDraftInput) => void;
  stations: ComputerStation[];
  flowStep: FlowStep;
  selectedStation: ComputerStation | null;
  activeLog: UsageLog | null;
  purpose: string;
  onPurposeChange: (val: string) => void;
  onAutoAssignSeat: () => void;
  onConfirmSeatCheckIn: () => void;
  onCheckOut: () => void;
  onBatchCheckIn: (payload: BatchCheckInSubmitPayload) => Promise<void>;
  onBatchRelease: () => Promise<void>;
  busyAction: boolean;
}

function parseRosterLines(raw: string): BatchRosterEntry[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, idx) => {
      const parts = line.split(/[\t,]+|\s{1,}/).filter(Boolean);
      const code = parts[0] || `6710${String(idx + 101).padStart(3, '0')}`;
      const name = parts.slice(1).join(' ').trim();
      return {
        studentCode: code,
        studentName: name || `นศ.พยาบาล (${code})`,
      };
    });
}

export const WorkflowSidebar: React.FC<WorkflowSidebarProps> = ({
  isAuthenticated,
  isAdmin,
  currentUserId,
  onSignInClick,
  studentDraft,
  onStudentDraftChange,
  stations,
  flowStep,
  selectedStation,
  activeLog,
  purpose,
  onPurposeChange,
  onAutoAssignSeat,
  onConfirmSeatCheckIn,
  onCheckOut,
  onBatchCheckIn,
  onBatchRelease,
  busyAction,
}) => {
  const studentStations = stations.filter((s) => s.stationNumber > 0);
  const instructorStation = stations.find(
    (s) => s.stationId === INSTRUCTOR_STATION_ID,
  );

  const studentOccupied = studentStations.filter(
    (s) => s.status === 'occupied',
  ).length;
  const studentMaint = studentStations.filter(
    (s) => s.status === 'maintenance',
  ).length;
  const studentAvailable = TOTAL_STATIONS - studentOccupied - studentMaint;
  const studentPct = Math.round((studentOccupied / TOTAL_STATIONS) * 100);
  const totalMaint = stations.filter((s) => s.status === 'maintenance').length;
  const instructorAvailable = instructorStation?.status === 'available';

  const releasableCount = stations.filter(
    (s) =>
      s.status === 'occupied' &&
      (isAdmin || (currentUserId !== null && s.occupiedByUid === currentUserId)),
  ).length;

  const [entryMode, setEntryMode] = useState<'single' | 'batch'>('single');
  const [batchStudentCount, setBatchStudentCount] = useState<number>(56);
  const [includeInstructor, setIncludeInstructor] = useState<boolean>(true);
  const [startingCode, setStartingCode] = useState<string>('6710101');
  const [instructorCode, setInstructorCode] = useState<string>('INST-01');
  const [instructorName, setInstructorName] = useState<string>('อาจารย์ผู้สอน');
  const [rosterText, setRosterText] = useState<string>('');
  const [showRosterBox, setShowRosterBox] = useState<boolean>(false);

  const [elapsedSec, setElapsedSec] = useState(0);

  // Keep batch count clamped to currently available student seats
  useEffect(() => {
    setBatchStudentCount((prev) => {
      if (studentAvailable === 0) return 0;
      if (prev === 0) return Math.min(28, studentAvailable);
      return Math.min(prev, studentAvailable);
    });
  }, [studentAvailable]);

  // Sync instructor default name from user profile when available
  useEffect(() => {
    if (studentDraft.role === 'instructor') {
      if (studentDraft.studentCode.trim()) setInstructorCode(studentDraft.studentCode);
      if (studentDraft.fullName.trim()) setInstructorName(studentDraft.fullName);
    }
  }, [studentDraft.role, studentDraft.studentCode, studentDraft.fullName]);

  useEffect(() => {
    if (!activeLog?.checkInAt) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((Date.now() - activeLog.checkInAt!.getTime()) / 1000),
      );
      setElapsedSec(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [activeLog]);

  const formatTimer = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  const parsedRoster = useMemo(() => parseRosterLines(rosterText), [rosterText]);

  const effectiveStudentCount =
    parsedRoster.length > 0
      ? Math.min(parsedRoster.length, studentAvailable)
      : Math.min(batchStudentCount, studentAvailable);
  const effectiveInstructorIncluded = includeInstructor && instructorAvailable;
  const totalBatchTargets =
    effectiveStudentCount + (effectiveInstructorIncluded ? 1 : 0);

  const handleRoleSwitch = (nextRole: UserRole) => {
    if (nextRole === studentDraft.role) return;
    if (nextRole === 'instructor') {
      const nextCode =
        !studentDraft.studentCode || studentDraft.studentCode === '6710104'
          ? 'INST-01'
          : studentDraft.studentCode;
      const nextGroup =
        !studentDraft.academicGroup || studentDraft.academicGroup === 'กลุ่ม A'
          ? 'คณาจารย์พยาบาล'
          : studentDraft.academicGroup;
      onStudentDraftChange({
        ...studentDraft,
        role: 'instructor',
        studentCode: nextCode,
        yearLevel: 0,
        academicGroup: nextGroup,
      });
      if (!(INSTRUCTOR_PURPOSES as readonly string[]).includes(purpose)) {
        onPurposeChange(INSTRUCTOR_PURPOSES[0]);
      }
    } else {
      const nextCode =
        !studentDraft.studentCode || studentDraft.studentCode === 'INST-01'
          ? '6710104'
          : studentDraft.studentCode;
      const nextGroup =
        !studentDraft.academicGroup ||
        studentDraft.academicGroup === 'คณาจารย์พยาบาล'
          ? 'กลุ่ม A'
          : studentDraft.academicGroup;
      onStudentDraftChange({
        ...studentDraft,
        role: 'student',
        studentCode: nextCode,
        yearLevel: studentDraft.yearLevel || 2,
        academicGroup: nextGroup,
      });
      if (!(USAGE_PURPOSES as readonly string[]).includes(purpose)) {
        onPurposeChange(USAGE_PURPOSES[0]);
      }
    }
  };

  const isInstructorRole = studentDraft.role === 'instructor';
  const purposeOptions = isInstructorRole
    ? INSTRUCTOR_PURPOSES
    : USAGE_PURPOSES;
  const allPurposes = useMemo(
    () => [...INSTRUCTOR_PURPOSES, ...USAGE_PURPOSES],
    [],
  );

  const step1Done =
    isAuthenticated && studentDraft.studentCode.trim().length >= 2;
  const step2Done = flowStep === 'seated_active';
  const step2Active =
    isAuthenticated &&
    (flowStep === 'gate_open' ||
      flowStep === 'idle' ||
      flowStep === 'walking_to_seat');

  const canAutoAssign = isInstructorRole
    ? instructorAvailable
    : studentAvailable > 0;

  return (
    <aside className="no-print w-full lg:w-[356px] shrink-0 bg-white border-r border-slate-200 flex flex-col h-full overflow-y-auto">
      <div className="p-4 space-y-4">
        {/* Section 1: Lab Flow Process */}
        <div>
          <h2 className="text-xs font-semibold tracking-wide text-slate-500">
            Lab Flow Process · ขั้นตอนเข้าใช้งาน
          </h2>

          <div className="mt-2 space-y-1.5">
            <div
              className={`rounded-lg border px-3 py-2 transition-colors ${
                step1Done
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-sky-50/80 border-sky-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <UserCheck
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    step1Done ? 'text-emerald-700' : 'text-sky-700'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900">
                    01. บทบาท ข้อมูลผู้ใช้งาน และวัตถุประสงค์
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Single User or Batch Class Check-In
                  </div>
                </div>
                {step1Done && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
              </div>
            </div>

            <div
              className={`rounded-lg border px-3 py-2 transition-colors ${
                step2Done
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : step2Active
                    ? 'bg-sky-50/80 border-sky-200'
                    : 'bg-slate-50/60 border-slate-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <Compass
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    step2Done
                      ? 'text-emerald-700'
                      : step2Active
                        ? 'text-sky-700'
                        : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900">
                    02. เข้าใช้งาน 1–56 นศ. + 1 แท่นอาจารย์
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Up to Full Capacity (57 Stations)
                  </div>
                </div>
                {step2Done && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
              </div>
            </div>

            <div
              className={`rounded-lg border px-3 py-2 transition-colors ${
                flowStep === 'seated_active'
                  ? 'bg-teal-50/80 border-teal-300'
                  : 'bg-slate-50/60 border-slate-200'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <Monitor
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    flowStep === 'seated_active'
                      ? 'text-teal-700'
                      : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900">
                    03. แสดงผลบนฉาก 3 มิติและบันทึกประวัติ
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Real-Time Occupancy &amp; History Log
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Interactive Action Panel */}
        <div className="border-t border-slate-200 pt-3.5">
          {!isAuthenticated ? (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <p className="text-xs font-semibold text-slate-900">
                เข้าสู่ระบบเพื่อเข้าห้องคอมพิวเตอร์
              </p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                รองรับทั้งการเข้าใช้รายบุคคลและเข้าใช้งานพร้อมกันทีละมากๆ จนเต็มความจุ 57 เครื่อง (นักศึกษา 56 + อาจารย์ผู้สอน 1)
              </p>
              <button
                type="button"
                onClick={onSignInClick}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>เข้าสู่ระบบด้วย Google</span>
              </button>
            </div>
          ) : flowStep === 'gate_open' || flowStep === 'idle' ? (
            <div className="space-y-3">
              {/* Entry Mode Toggle: Single vs Batch */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setEntryMode('single')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    entryMode === 'single'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>รายบุคคล</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('batch')}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    entryMode === 'batch'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>เข้าใช้เป็นกลุ่ม/เต็มห้อง</span>
                </button>
              </div>

              {entryMode === 'single' ? (
                <>
                  {/* Role Segmented Switch */}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      ประเภทผู้ใช้งาน
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => handleRoleSwitch('student')}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          !isInstructorRole
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>นักศึกษาพยาบาล</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRoleSwitch('instructor')}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          isInstructorRole
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Presentation className="w-3.5 h-3.5" />
                        <span>อาจารย์ผู้สอน</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {isInstructorRole ? 'รหัสอาจารย์' : 'รหัสนักศึกษา'}
                      </label>
                      <input
                        type="text"
                        value={studentDraft.studentCode}
                        onChange={(e) =>
                          onStudentDraftChange({
                            ...studentDraft,
                            studentCode: e.target.value,
                          })
                        }
                        placeholder={
                          isInstructorRole ? 'เช่น INST-01' : 'เช่น 6710104'
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                      />
                    </div>

                    {isInstructorRole ? (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          กลุ่มวิชา / หน่วยงาน
                        </label>
                        <input
                          type="text"
                          value={studentDraft.academicGroup}
                          onChange={(e) =>
                            onStudentDraftChange({
                              ...studentDraft,
                              academicGroup: e.target.value,
                            })
                          }
                          placeholder="เช่น คณาจารย์พยาบาล"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          ชั้นปี
                        </label>
                        <select
                          value={studentDraft.yearLevel || 2}
                          onChange={(e) =>
                            onStudentDraftChange({
                              ...studentDraft,
                              yearLevel: Number(e.target.value),
                            })
                          }
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                        >
                          <option value={1}>ปีที่ 1</option>
                          <option value={2}>ปีที่ 2</option>
                          <option value={3}>ปีที่ 3</option>
                          <option value={4}>ปีที่ 4</option>
                        </select>
                      </div>
                    )}
                  </div>

                  <div className={isInstructorRole ? '' : 'grid grid-cols-2 gap-2'}>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        ชื่อ - นามสกุล
                      </label>
                      <input
                        type="text"
                        value={studentDraft.fullName}
                        onChange={(e) =>
                          onStudentDraftChange({
                            ...studentDraft,
                            fullName: e.target.value,
                          })
                        }
                        placeholder="ชื่อ นามสกุล"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                      />
                    </div>
                    {!isInstructorRole && (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          กลุ่มเรียน
                        </label>
                        <input
                          type="text"
                          value={studentDraft.academicGroup}
                          onChange={(e) =>
                            onStudentDraftChange({
                              ...studentDraft,
                              academicGroup: e.target.value,
                            })
                          }
                          placeholder="เช่น กลุ่ม A"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {isInstructorRole
                        ? 'กิจกรรมการสอน / วัตถุประสงค์'
                        : 'วัตถุประสงค์การใช้งาน'}
                    </label>
                    <select
                      value={purpose}
                      onChange={(e) => onPurposeChange(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                    >
                      {purposeOptions.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={onAutoAssignSeat}
                    disabled={!canAutoAssign}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {isInstructorRole
                        ? instructorAvailable
                          ? 'เดินขึ้นแท่นอาจารย์ผู้สอน (Podium)'
                          : 'แท่นอาจารย์ผู้สอนกำลังถูกใช้งาน'
                        : studentAvailable === 0
                          ? 'เครื่องนักศึกษาเต็มทั้ง 56 เครื่องแล้ว'
                          : 'เดินเข้าห้องและเลือกที่นั่งว่างอัตโนมัติ'}
                    </span>
                  </button>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {isInstructorRole
                      ? 'หรือคลิกเลือกแท่นอาจารย์ผู้สอนด้านหน้าห้อง (หรือเครื่องคอมพิวเตอร์ใดๆ) ในฉาก 3 มิติ'
                      : 'หรือคลิกเลือกโต๊ะคอมพิวเตอร์ที่ว่าง (สีเขียวอมฟ้า) ในฉาก 3 มิติเพื่อเดินเข้าห้องได้ทันที'}
                  </p>
                </>
              ) : (
                /* Batch / Full-Capacity Check-In Panel */
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1.5">
                      <span>จำนวนนักศึกษาที่จะเข้าใช้พร้อมกัน</span>
                      <span className="font-mono-tabular text-teal-700 font-semibold">
                        ว่าง {studentAvailable} / {TOTAL_STATIONS}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 mb-2">
                      {[10, 28, studentAvailable].map((preset, idx) => {
                        const label =
                          idx === 2
                            ? `เต็มห้อง (${studentAvailable})`
                            : `+${preset} คน`;
                        const val = Math.min(preset, studentAvailable);
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={studentAvailable === 0}
                            onClick={() => {
                              setRosterText('');
                              setBatchStudentCount(val);
                            }}
                            className={`px-2 py-1.5 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                              parsedRoster.length === 0 &&
                              batchStudentCount === val &&
                              studentAvailable > 0
                                ? 'bg-teal-50 border-teal-400 text-teal-900 font-semibold'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, studentAvailable)}
                        value={effectiveStudentCount}
                        disabled={studentAvailable === 0 || parsedRoster.length > 0}
                        onChange={(e) =>
                          setBatchStudentCount(Number(e.target.value))
                        }
                        className="flex-1 accent-teal-700 cursor-pointer"
                      />
                      <input
                        type="number"
                        min={0}
                        max={studentAvailable}
                        value={effectiveStudentCount}
                        disabled={studentAvailable === 0 || parsedRoster.length > 0}
                        onChange={(e) =>
                          setBatchStudentCount(
                            Math.max(
                              0,
                              Math.min(studentAvailable, Number(e.target.value) || 0),
                            ),
                          )
                        }
                        className="w-16 px-2 py-1 text-xs text-center font-mono-tabular bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Instructor Podium Toggle */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800">
                        <Presentation className="w-3.5 h-3.5 text-amber-600" />
                        <span>รวมอาจารย์ผู้สอนบนแท่นหน้าห้อง</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={effectiveInstructorIncluded}
                        disabled={!instructorAvailable}
                        onChange={(e) => setIncludeInstructor(e.target.checked)}
                        className="w-4 h-4 accent-teal-700 cursor-pointer"
                      />
                    </label>
                    {!instructorAvailable ? (
                      <div className="text-[11px] text-amber-700">
                        แท่นอาจารย์ผู้สอนมีผู้ใช้งานอยู่แล้ว
                      </div>
                    ) : (
                      effectiveInstructorIncluded && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={instructorCode}
                            onChange={(e) => setInstructorCode(e.target.value)}
                            placeholder="รหัสอาจารย์"
                            className="px-2 py-1 text-[11px] font-mono-tabular bg-white border border-slate-200 rounded-md"
                          />
                          <input
                            type="text"
                            value={instructorName}
                            onChange={(e) => setInstructorName(e.target.value)}
                            placeholder="ชื่ออาจารย์ผู้สอน"
                            className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md"
                          />
                        </div>
                      )
                    )}
                  </div>

                  {/* Batch Metadata */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                        รหัสเริ่มต้น
                      </label>
                      <input
                        type="text"
                        value={startingCode}
                        onChange={(e) => setStartingCode(e.target.value)}
                        placeholder="6710101"
                        className="w-full px-2 py-1 text-xs font-mono-tabular bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                        ชั้นปี
                      </label>
                      <select
                        value={studentDraft.yearLevel || 2}
                        onChange={(e) =>
                          onStudentDraftChange({
                            ...studentDraft,
                            yearLevel: Number(e.target.value),
                          })
                        }
                        className="w-full px-1.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
                      >
                        <option value={1}>ปี 1</option>
                        <option value={2}>ปี 2</option>
                        <option value={3}>ปี 3</option>
                        <option value={4}>ปี 4</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                        กลุ่มเรียน
                      </label>
                      <input
                        type="text"
                        value={studentDraft.academicGroup}
                        onChange={(e) =>
                          onStudentDraftChange({
                            ...studentDraft,
                            academicGroup: e.target.value,
                          })
                        }
                        placeholder="กลุ่ม A"
                        className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      รายวิชา / วัตถุประสงค์
                    </label>
                    <select
                      value={purpose}
                      onChange={(e) => onPurposeChange(e.target.value)}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800"
                    >
                      {allPurposes.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setShowRosterBox((v) => !v)}
                      className="text-[11px] font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
                    >
                      {showRosterBox
                        ? 'ซ่อนช่องวางรายชื่อนักศึกษา'
                        : '+ ระบุรหัส/รายชื่อนักศึกษาทีละหลายคน (ไม่บังคับ)'}
                    </button>
                    {showRosterBox && (
                      <div className="mt-1.5">
                        <textarea
                          rows={3}
                          value={rosterText}
                          onChange={(e) => setRosterText(e.target.value)}
                          placeholder={'วาง 1 คนต่อบรรทัด เช่น:\n6710101 นางสาวสมใจ ใจดี\n6710102 นายธนพล รักษ์ไทย'}
                          className="w-full p-2 text-[11px] font-mono-tabular bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                        />
                        {parsedRoster.length > 0 && (
                          <div className="mt-0.5 text-[10px] text-teal-700 font-mono-tabular">
                            อ่านรายชื่อได้ {parsedRoster.length} คน (เช็คอินได้ {effectiveStudentCount} เครื่อง)
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={busyAction || totalBatchTargets === 0}
                    onClick={() =>
                      void onBatchCheckIn({
                        studentCount: effectiveStudentCount,
                        includeInstructor: effectiveInstructorIncluded,
                        startingStudentCode: startingCode,
                        yearLevel: studentDraft.yearLevel || 2,
                        academicGroup: studentDraft.academicGroup || 'กลุ่ม A',
                        customRoster: parsedRoster,
                        instructorCode,
                        instructorName,
                        purpose,
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
                  >
                    {busyAction ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Users className="w-4 h-4" />
                    )}
                    <span>
                      {busyAction
                        ? 'กำลังเช็คอินทั้งกลุ่มลงฐานข้อมูล...'
                        : totalBatchTargets === 0
                          ? 'เครื่องในห้องเต็มทั้งหมดแล้ว'
                          : `เช็คอินเข้าใช้งานพร้อมกัน ${totalBatchTargets} เครื่อง`}
                    </span>
                  </button>
                </div>
              )}

              {releasableCount > 0 && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void onBatchRelease()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>
                    เช็คเอาท์คืนเครื่องที่เปิดไว้ ({releasableCount} เครื่อง)
                  </span>
                </button>
              )}
            </div>
          ) : flowStep === 'walking_to_seat' && selectedStation ? (
            <div className="space-y-2.5 bg-sky-50 border border-sky-200 rounded-xl p-3.5">
              <div className="text-xs font-semibold text-slate-900">
                กำลังเดินไปยัง {formatStationTitle(selectedStation)}
              </div>
              <p className="text-xs text-slate-600">
                ระบบนำทาง 3 มิติกำลังนำทางคุณไปยังโต๊ะคอมพิวเตอร์ที่เลือก...
              </p>
              <button
                type="button"
                onClick={onConfirmSeatCheckIn}
                disabled={busyAction}
                className="w-full px-3 py-2 text-xs font-medium text-sky-900 bg-white border border-sky-200 hover:bg-sky-100 rounded-lg transition-colors cursor-pointer"
              >
                {busyAction ? 'กำลังบันทึกข้อมูล...' : 'ข้ามแอนิเมชันและเช็คอินทันที'}
              </button>
            </div>
          ) : flowStep === 'seated_active' && selectedStation ? (
            <div className="space-y-3 bg-teal-50/70 border border-teal-200 rounded-xl p-3.5">
              <div>
                <div className="text-[11px] font-medium text-teal-800">
                  {selectedStation.stationNumber === 0
                    ? 'กำลังบรรยาย / ปฏิบัติการบนแท่นอาจารย์'
                    : 'กำลังใช้งานเครื่องคอมพิวเตอร์'}
                </div>
                <div className="mt-0.5 text-sm font-semibold text-slate-900 font-mono-tabular">
                  {formatStationTitle(selectedStation)}
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {activeLog?.purpose || purpose}
                </div>
              </div>

              <div className="flex items-baseline justify-between border-t border-teal-200/70 pt-2.5">
                <span className="text-xs text-slate-600">ระยะเวลาใช้งาน</span>
                <span className="text-lg font-semibold text-slate-900 font-mono-tabular">
                  {formatTimer(elapsedSec)}
                </span>
              </div>

              <button
                type="button"
                onClick={onCheckOut}
                disabled={busyAction}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>
                  {busyAction
                    ? 'กำลังบันทึกเวลาออก...'
                    : 'เช็คเอาท์ออกจากห้อง (Check-Out)'}
                </span>
              </button>
            </div>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700">
              กำลังเดินออกจากห้องปฏิบัติการคอมพิวเตอร์และบันทึกประวัติเรียบร้อย...
            </div>
          )}
        </div>

        {/* Section 3: Live Lab Telemetry */}
        <div className="border-t border-slate-200 pt-3.5 space-y-2.5">
          <h3 className="text-xs font-semibold tracking-wide text-slate-500">
            สถานะห้องปฏิบัติการแบบเรียลไทม์
          </h3>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/50">
            <div className="px-3.5 py-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs text-slate-600">
                <Monitor className="w-4 h-4 text-slate-500" />
                <span>ความจุรวมทั้งหมด</span>
              </span>
              <span className="text-sm font-semibold text-slate-900 font-mono-tabular">
                {TOTAL_ALL_STATIONS} เครื่อง
              </span>
            </div>

            <div className="px-3.5 py-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs text-slate-600">
                <Users className="w-4 h-4 text-teal-700" />
                <span>เครื่องนักศึกษา (ใช้/ว่าง)</span>
              </span>
              <span className="text-sm font-semibold text-slate-900 font-mono-tabular">
                {studentOccupied} / {studentAvailable} ({studentPct}%)
              </span>
            </div>

            <div className="px-3.5 py-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs text-slate-600">
                <Presentation className="w-4 h-4 text-amber-600" />
                <span>แท่นอาจารย์ผู้สอน</span>
              </span>
              <span className="text-xs font-semibold text-slate-900">
                {instructorStation?.status === 'occupied'
                  ? 'กำลังสอน'
                  : instructorStation?.status === 'maintenance'
                    ? 'ปิดปรับปรุง'
                    : 'ว่างพร้อมสอน'}
              </span>
            </div>

            <div className="px-3.5 py-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs text-slate-600">
                <ThermometerSnowflake className="w-4 h-4 text-sky-600" />
                <span>ระบบปรับอากาศห้องแล็บ</span>
              </span>
              <span className="text-sm font-semibold text-slate-900 font-mono-tabular">
                24°C · Normal
              </span>
            </div>
          </div>

          {totalMaint > 0 && (
            <div className="text-[11px] text-amber-700 font-mono-tabular">
              ปิดปรับปรุงชั่วคราว {totalMaint} เครื่อง
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
