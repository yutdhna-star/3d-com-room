import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { LogIn, LogOut } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminConsoleView } from './components/AdminConsoleView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LabViewport3D } from './components/LabViewport3D';
import { UsageHistoryView } from './components/UsageHistoryView';
import {
  BatchCheckInSubmitPayload,
  StudentDraftInput,
  WorkflowSidebar,
} from './components/WorkflowSidebar';
import { createDefaultStations, formatStationTitle } from './data/labLayout';
import { auth, googleProvider } from './firebase';
import {
  checkInBatchStations,
  checkInStation,
  checkIsAdminUser,
  checkOutStation,
  loadStudentProfile,
  releaseBatchStations,
  saveStudentProfile,
  subscribeStations,
  subscribeUsageLogs,
} from './services/labService';
import {
  ActivityEvent,
  CameraViewMode,
  ComputerStation,
  FlowStep,
  INSTRUCTOR_PURPOSES,
  INSTRUCTOR_STATION_ID,
  StudentProfile,
  TOTAL_ALL_STATIONS,
  USAGE_PURPOSES,
  UsageLog,
} from './types/lab';

type AppTab = 'lab3d' | 'history' | 'admin';

function nowTimeStr(): string {
  return new Date().toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function LabPlatform() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [studentDraft, setStudentDraft] = useState<StudentDraftInput>({
    role: 'student',
    studentCode: '6710104',
    fullName: 'นักศึกษาพยาบาล',
    yearLevel: 2,
    academicGroup: 'กลุ่ม A',
  });

  const [stations, setStations] = useState<ComputerStation[]>(() =>
    createDefaultStations(),
  );
  const [logs, setLogs] = useState<UsageLog[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>('lab3d');

  const [flowStep, setFlowStep] = useState<FlowStep>('idle');
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [purpose, setPurpose] = useState<string>(USAGE_PURPOSES[0]);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('isometric');

  const [busyAction, setBusyAction] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [latestEvent, setLatestEvent] = useState<ActivityEvent>({
    id: 'init',
    timestamp: nowTimeStr(),
    message:
      'ระบบพร้อมให้บริการ · รองรับเข้าใช้งานรายบุคคลและแบบกลุ่มเต็มห้อง 56 นศ. + 1 อาจารย์',
  });

  const checkInInFlightRef = useRef(false);

  const pushEvent = useCallback((message: string) => {
    setLatestEvent({
      id: `${Date.now()}`,
      timestamp: nowTimeStr(),
      message,
    });
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? null : cur));
    }, 4500);
  }, []);

  // Auth lifecycle
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        try {
          const [adminFlag, loadedProfile] = await Promise.all([
            checkIsAdminUser(u),
            loadStudentProfile(u.uid),
          ]);
          setIsAdmin(adminFlag);
          setProfile(loadedProfile);
          if (loadedProfile) {
            setStudentDraft({
              role: loadedProfile.role,
              studentCode: loadedProfile.studentCode,
              fullName: loadedProfile.fullName,
              yearLevel: loadedProfile.yearLevel,
              academicGroup: loadedProfile.academicGroup,
            });
            if (loadedProfile.role === 'instructor') {
              setPurpose(INSTRUCTOR_PURPOSES[0]);
            }
          } else if (adminFlag) {
            setStudentDraft({
              role: 'instructor',
              studentCode: 'INST-01',
              fullName: u.displayName || 'อาจารย์ผู้สอน',
              yearLevel: 0,
              academicGroup: 'คณาจารย์พยาบาล',
            });
            setPurpose(INSTRUCTOR_PURPOSES[0]);
          } else {
            setStudentDraft({
              role: 'student',
              studentCode: '6710104',
              fullName: u.displayName || 'นักศึกษาพยาบาล',
              yearLevel: 2,
              academicGroup: 'กลุ่ม A',
            });
            setPurpose(USAGE_PURPOSES[0]);
          }
          setFlowStep((prev) => (prev === 'idle' ? 'gate_open' : prev));
        } catch {
          setIsAdmin(false);
          setProfile(null);
          setFlowStep('gate_open');
        }
      } else {
        setIsAdmin(false);
        setProfile(null);
        setStations(createDefaultStations());
        setLogs([]);
        setFlowStep('idle');
        setSelectedStationId(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Live Firestore subscriptions (strictly gated on authReady & user)
  useEffect(() => {
    if (!authReady || !user) return;

    const unsubStations = subscribeStations(
      (data) => setStations(data),
      (err) => showNotice(`ไม่สามารถโหลดสถานะเครื่องได้: ${err.message}`),
    );
    const unsubLogs = subscribeUsageLogs(
      user.uid,
      isAdmin,
      (data) => setLogs(data),
      (err) => showNotice(`ไม่สามารถโหลดประวัติการใช้งานได้: ${err.message}`),
    );

    return () => {
      unsubStations();
      unsubLogs();
    };
  }, [authReady, user, isAdmin, showNotice]);

  // Only personal single-seat sessions lock the user's personal avatar to seated_active
  const myActiveLog = useMemo(() => {
    if (!user) return null;
    return (
      logs.find(
        (l) =>
          l.userId === user.uid &&
          l.status === 'active' &&
          l.checkInMethod !== 'class_batch',
      ) || null
    );
  }, [logs, user]);

  // Restore seated state if user already has an active personal session in Firestore
  useEffect(() => {
    if (myActiveLog && (flowStep === 'idle' || flowStep === 'gate_open')) {
      setSelectedStationId(myActiveLog.stationId);
      setFlowStep('seated_active');
      pushEvent(`คืนค่าสถานะการใช้งานที่ ${formatStationTitle(myActiveLog)}`);
    }
  }, [myActiveLog, flowStep, pushEvent]);

  const selectedStation = useMemo(
    () => stations.find((s) => s.stationId === selectedStationId) || null,
    [stations, selectedStationId],
  );

  const effectiveProfile: StudentProfile | null = useMemo(() => {
    if (!user) return null;
    const isInst = studentDraft.role === 'instructor';
    return {
      uid: user.uid,
      role: studentDraft.role,
      studentCode:
        studentDraft.studentCode.trim() || (isInst ? 'INST-01' : '6710104'),
      fullName:
        studentDraft.fullName.trim() ||
        user.displayName ||
        (isInst ? 'อาจารย์ผู้สอน' : 'นักศึกษาพยาบาล'),
      yearLevel: isInst ? 0 : studentDraft.yearLevel || 2,
      academicGroup:
        studentDraft.academicGroup.trim() ||
        (isInst ? 'คณาจารย์พยาบาล' : 'กลุ่ม A'),
      email: user.email || '',
    };
  }, [user, studentDraft]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'การเข้าสู่ระบบถูกยกเลิก',
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveTab('lab3d');
  };

  const startWalkToStation = (station: ComputerStation) => {
    if (!user) {
      void handleSignIn();
      return;
    }
    if (
      myActiveLog ||
      flowStep === 'seated_active' ||
      flowStep === 'walking_to_seat'
    ) {
      showNotice('คุณเลือกเครื่องหรือกำลังใช้งานอยู่แล้ว');
      return;
    }
    if (studentDraft.studentCode.trim().length < 2) {
      showNotice(
        studentDraft.role === 'instructor'
          ? 'กรุณากรอกรหัสอาจารย์อย่างน้อย 2 ตัวอักษรที่แถบด้านซ้าย'
          : 'กรุณากรอกรหัสนักศึกษาอย่างน้อย 2 ตัวอักษรที่แถบด้านซ้าย',
      );
      return;
    }
    if (studentDraft.fullName.trim().length < 2) {
      showNotice('กรุณากรอกชื่อ-นามสกุลที่แถบด้านซ้าย');
      return;
    }
    if (
      station.stationId === INSTRUCTOR_STATION_ID &&
      studentDraft.role !== 'instructor'
    ) {
      showNotice(
        'แท่นคอมพิวเตอร์หน้าห้องสงวนไว้สำหรับอาจารย์ผู้สอน กรุณาสลับบทบาทเป็น "อาจารย์ผู้สอน" ที่แถบด้านซ้าย',
      );
      return;
    }
    if (station.status !== 'available') {
      showNotice(
        station.status === 'occupied'
          ? `${formatStationTitle(station)} มีผู้ใช้งานอยู่แล้ว กรุณาเลือกเครื่องที่ว่าง`
          : `${formatStationTitle(station)} ปิดซ่อมบำรุงชั่วคราว`,
      );
      return;
    }

    setSelectedStationId(station.stationId);
    setFlowStep('walking_to_seat');
    pushEvent(
      `เลือก ${formatStationTitle(station)} · กำลังเดินเข้าห้องไปยังเครื่องคอมพิวเตอร์`,
    );
  };

  const handleAutoAssignSeat = () => {
    if (!user) {
      void handleSignIn();
      return;
    }
    if (studentDraft.role === 'instructor') {
      const podium = stations.find(
        (s) => s.stationId === INSTRUCTOR_STATION_ID && s.status === 'available',
      );
      if (!podium) {
        showNotice('แท่นอาจารย์ผู้สอนไม่ว่างในขณะนี้ สามารถคลิกเลือกเครื่องอื่นในห้องได้');
        return;
      }
      startWalkToStation(podium);
      return;
    }

    const firstStudentAvailable = stations.find(
      (s) => s.stationNumber > 0 && s.status === 'available',
    );
    if (!firstStudentAvailable) {
      showNotice('ขออภัย ขณะนี้เครื่องคอมพิวเตอร์นักศึกษาเต็มทั้ง 56 เครื่องแล้ว');
      return;
    }
    startWalkToStation(firstStudentAvailable);
  };

  const executeCheckIn = useCallback(
    async (stationId: string) => {
      if (!user || !effectiveProfile || checkInInFlightRef.current) return;
      const targetStation = stations.find((s) => s.stationId === stationId);
      if (!targetStation) return;

      if (targetStation.status !== 'available') {
        showNotice('เครื่องที่เลือกถูกใช้งานไปแล้ว กรุณาเลือกเครื่องใหม่');
        setFlowStep('gate_open');
        setSelectedStationId(null);
        return;
      }

      checkInInFlightRef.current = true;
      setBusyAction(true);
      try {
        const savedProfile = await saveStudentProfile(user, {
          role: effectiveProfile.role,
          studentCode: effectiveProfile.studentCode,
          fullName: effectiveProfile.fullName,
          yearLevel: effectiveProfile.yearLevel,
          academicGroup: effectiveProfile.academicGroup,
        });
        setProfile(savedProfile);

        await checkInStation({
          user,
          profile: savedProfile,
          station: targetStation,
          purpose,
          checkInMethod: 'kiosk_manual',
        });
        setSelectedStationId(targetStation.stationId);
        setFlowStep('seated_active');
        pushEvent(
          `${savedProfile.role === 'instructor' ? 'อ.' : 'Student ID'} ${savedProfile.studentCode} เข้าใช้งาน ${formatStationTitle(targetStation)}`,
        );
      } catch (err) {
        showNotice(
          err instanceof Error
            ? `บันทึกการเข้าใช้งานไม่สำเร็จ: ${err.message}`
            : 'บันทึกการเข้าใช้งานไม่สำเร็จ',
        );
        setFlowStep('gate_open');
      } finally {
        checkInInFlightRef.current = false;
        setBusyAction(false);
      }
    },
    [user, effectiveProfile, stations, purpose, pushEvent, showNotice],
  );

  const handleCheckOut = async () => {
    if (!user || !selectedStation || !myActiveLog) return;
    setBusyAction(true);
    try {
      await checkOutStation({
        station: selectedStation,
        logId: myActiveLog.logId,
        checkInAt: myActiveLog.checkInAt,
      });
      setFlowStep('walking_out');
      pushEvent(
        `${myActiveLog.role === 'instructor' ? 'อ.' : 'Student ID'} ${myActiveLog.studentCode} เช็คเอาท์ออกจาก ${formatStationTitle(selectedStation)}`,
      );
    } catch (err) {
      showNotice(
        err instanceof Error
          ? `ไม่สามารถเช็คเอาท์ได้: ${err.message}`
          : 'ไม่สามารถเช็คเอาท์ได้',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleBatchCheckIn = useCallback(
    async (payload: BatchCheckInSubmitPayload) => {
      if (!user) {
        void handleSignIn();
        return;
      }
      setBusyAction(true);
      try {
        const res = await checkInBatchStations({
          user,
          stations,
          studentCount: payload.studentCount,
          includeInstructor: payload.includeInstructor,
          startingStudentCode: payload.startingStudentCode,
          yearLevel: payload.yearLevel,
          academicGroup: payload.academicGroup,
          customRoster: payload.customRoster,
          instructorCode: payload.instructorCode,
          instructorName: payload.instructorName,
          purpose: payload.purpose,
        });
        if (res.totalCheckedIn === 0) {
          showNotice('ไม่มีเครื่องคอมพิวเตอร์ว่างให้เช็คอินเพิ่มเติม');
          return;
        }
        const summary = res.instructorCheckedIn
          ? `นักศึกษา ${res.studentCount} คน + อาจารย์ผู้สอน 1 ท่าน`
          : `นักศึกษา ${res.studentCount} คน`;
        pushEvent(`เช็คอินเข้าใช้งานพร้อมกัน ${res.totalCheckedIn} เครื่อง (${summary})`);
        showNotice(`เช็คอินเข้าใช้งานพร้อมกัน ${res.totalCheckedIn} เครื่อง (${summary}) เรียบร้อย`);
      } catch (err) {
        showNotice(
          err instanceof Error
            ? `เช็คอินแบบกลุ่มไม่สำเร็จ: ${err.message}`
            : 'เช็คอินแบบกลุ่มไม่สำเร็จ',
        );
      } finally {
        setBusyAction(false);
      }
    },
    [user, stations, pushEvent, showNotice],
  );

  const handleBatchRelease = useCallback(async () => {
    if (!user) return;
    setBusyAction(true);
    try {
      const released = await releaseBatchStations({
        user,
        isAdmin,
        stations,
      });
      if (released === 0) {
        showNotice('ไม่มีเครื่องที่เปิดใช้งานอยู่');
        return;
      }
      setFlowStep('gate_open');
      setSelectedStationId(null);
      pushEvent(`เช็คเอาท์คืนสถานะเครื่องพร้อมกัน ${released} เครื่องเรียบร้อย`);
      showNotice(`เช็คเอาท์คืนเครื่อง ${released} เครื่องเรียบร้อยแล้ว`);
    } catch (err) {
      showNotice(
        err instanceof Error
          ? `ไม่สามารถเช็คเอาท์คืนเครื่องได้: ${err.message}`
          : 'ไม่สามารถเช็คเอาท์คืนเครื่องได้',
      );
    } finally {
      setBusyAction(false);
    }
  }, [user, isAdmin, stations, pushEvent, showNotice]);

  const handleWalkOutArrived = useCallback(() => {
    setFlowStep('gate_open');
    setSelectedStationId(null);
    pushEvent('เดินออกจากห้องปฏิบัติการคอมพิวเตอร์เรียบร้อย');
  }, [pushEvent]);

  return (
    <div className="h-screen flex flex-col bg-slate-100 text-slate-900 overflow-hidden">
      {/* Top Bar Contract: Brand Zone — Nav Links — 1 Primary Action */}
      <header className="no-print h-14 shrink-0 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <svg
            viewBox="0 0 32 32"
            className="w-7 h-7 shrink-0"
            aria-hidden="true"
          >
            <circle cx="16" cy="16" r="15" fill="#0f766e" />
            <path
              d="M16 7c3.5 4 3.5 8.5 0 12.5C12.5 15.5 12.5 11 16 7z"
              fill="#f59e0b"
            />
            <path d="M11 21h10l-1.5 4h-7L11 21z" fill="#ffffff" />
          </svg>
          <span className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            BCN Chainat 3D Computer Lab
          </span>
        </div>

        <nav className="flex items-center gap-6 text-xs sm:text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => setActiveTab('lab3d')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'lab3d'
                ? 'text-teal-800 border-teal-700 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            ห้องจำลอง 3 มิติ
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
              activeTab === 'history'
                ? 'text-teal-800 border-teal-700 font-semibold'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            ประวัติการใช้งาน
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                activeTab === 'admin'
                  ? 'text-teal-800 border-teal-700 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              จัดการ {TOTAL_ALL_STATIONS} เครื่อง
            </button>
          )}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <div className="flex items-center gap-3">
              <span className="hidden md:inline text-xs text-slate-600 truncate max-w-[180px]">
                {profile?.fullName || studentDraft.fullName || user.email}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>เข้าสู่ระบบ Google</span>
            </button>
          )}
        </div>
      </header>

      {notice && (
        <div className="no-print fixed top-16 right-4 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg shadow-lg border border-slate-700 max-w-sm">
          {notice}
        </div>
      )}

      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {activeTab === 'lab3d' && (
          <>
            <WorkflowSidebar
              isAuthenticated={Boolean(user)}
              isAdmin={isAdmin}
              currentUserId={user?.uid ?? null}
              onSignInClick={handleSignIn}
              studentDraft={studentDraft}
              onStudentDraftChange={setStudentDraft}
              stations={stations}
              flowStep={flowStep}
              selectedStation={selectedStation}
              activeLog={myActiveLog}
              purpose={purpose}
              onPurposeChange={setPurpose}
              onAutoAssignSeat={handleAutoAssignSeat}
              onConfirmSeatCheckIn={() => {
                if (selectedStationId) void executeCheckIn(selectedStationId);
              }}
              onCheckOut={handleCheckOut}
              onBatchCheckIn={handleBatchCheckIn}
              onBatchRelease={handleBatchRelease}
              busyAction={busyAction}
            />
            <LabViewport3D
              stations={stations}
              flowStep={flowStep}
              selectedStation={selectedStation}
              profile={effectiveProfile}
              userRole={studentDraft.role}
              latestEvent={latestEvent}
              cameraMode={cameraMode}
              onCameraModeChange={setCameraMode}
              onStationClick={startWalkToStation}
              onScannerClick={handleAutoAssignSeat}
              onWalkArrived={(stnId) => void executeCheckIn(stnId)}
              onWalkOutArrived={handleWalkOutArrived}
            />
          </>
        )}

        {activeTab === 'history' && (
          <UsageHistoryView
            logs={logs}
            isAdmin={isAdmin}
            isAuthenticated={Boolean(user)}
            onSignInClick={handleSignIn}
          />
        )}

        {activeTab === 'admin' && (
          <AdminConsoleView
            user={user}
            profile={effectiveProfile}
            purpose={purpose}
            stations={stations}
            isAdmin={isAdmin}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LabPlatform />
    </ErrorBoundary>
  );
}
