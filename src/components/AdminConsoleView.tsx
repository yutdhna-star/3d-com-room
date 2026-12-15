import { User } from 'firebase/auth';
import {
  CheckSquare,
  Database,
  LogOut,
  Presentation,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import React, { useState } from 'react';
import {
  adminForceReleaseStation,
  adminReleaseAllStations,
  adminStartFullClassSession,
  adminToggleMaintenance,
  initializeAllStationsInDb,
} from '../services/labService';
import {
  ComputerStation,
  INSTRUCTOR_STATION_ID,
  StudentProfile,
  TOTAL_ALL_STATIONS,
} from '../types/lab';

interface AdminConsoleViewProps {
  user: User | null;
  profile: StudentProfile | null;
  purpose: string;
  stations: ComputerStation[];
  isAdmin: boolean;
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  user,
  profile,
  purpose,
  stations,
  isAdmin,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState<
    'init' | 'full_class' | 'release_all' | null
  >(null);
  const [feedback, setFeedback] = useState('');

  if (!isAdmin) {
    return (
      <div className="flex-1 bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-md text-center">
          <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            เฉพาะผู้ดูแลห้องปฏิบัติการเท่านั้น
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            บัญชีปัจจุบันไม่มีสิทธิ์จัดการสถานะเครื่องคอมพิวเตอร์ทั้ง {TOTAL_ALL_STATIONS} เครื่อง
          </p>
        </div>
      </div>
    );
  }

  const dbBackedCount = stations.filter((s) => s.existsInDb).length;
  const occupiedCount = stations.filter((s) => s.status === 'occupied').length;
  const availableCount = stations.filter((s) => s.status === 'available').length;
  const instructorStation = stations.find(
    (s) => s.stationId === INSTRUCTOR_STATION_ID,
  );

  const handleInitAll = async () => {
    setBatchBusy('init');
    setFeedback('');
    try {
      await initializeAllStationsInDb();
      setFeedback(
        `ติดตั้งและรีเซ็ตข้อมูลเครื่องคอมพิวเตอร์ทั้ง ${TOTAL_ALL_STATIONS} เครื่อง (56 นศ. + 1 อาจารย์) ลง Firestore เรียบร้อยแล้ว`,
      );
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : 'เกิดข้อผิดพลาดในการตั้งค่า',
      );
    } finally {
      setBatchBusy(null);
    }
  };

  const handleFullClassSession = async () => {
    if (!user) return;
    setBatchBusy('full_class');
    setFeedback('');
    try {
      const count = await adminStartFullClassSession({
        user,
        stations,
        instructorName:
          profile?.fullName || user.displayName || 'อาจารย์ผู้สอน',
        instructorCode:
          profile?.role === 'instructor' && profile.studentCode
            ? profile.studentCode
            : 'INST-01',
        purpose: purpose || 'สอนปฏิบัติการสารสนเทศทางการพยาบาลเต็มชั้นเรียน',
      });
      setFeedback(
        count > 0
          ? `เปิดใช้งานเต็มความจุ ${count} เครื่อง (นักศึกษา + แท่นอาจารย์ผู้สอน) และบันทึกประวัติการใช้งานเรียบร้อยแล้ว`
          : 'ไม่มีเครื่องว่างสำหรับเปิดคลาสเรียนเพิ่มเติม',
      );
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : 'ไม่สามารถเปิดคลาสเรียนเต็มความจุได้',
      );
    } finally {
      setBatchBusy(null);
    }
  };

  const handleReleaseAll = async () => {
    setBatchBusy('release_all');
    setFeedback('');
    try {
      const count = await adminReleaseAllStations(stations);
      setFeedback(
        count > 0
          ? `เช็คเอาท์คืนสถานะเครื่องทั้งหมด ${count} เครื่องเป็นว่างเรียบร้อยแล้ว`
          : 'ไม่มีเครื่องที่กำลังใช้งานอยู่ในขณะนี้',
      );
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : 'ไม่สามารถคืนเครื่องทั้งห้องได้',
      );
    } finally {
      setBatchBusy(null);
    }
  };

  const handleStationAction = async (st: ComputerStation) => {
    setBusyId(st.stationId);
    setFeedback('');
    const title =
      st.stationNumber === 0
        ? 'แท่นอาจารย์ผู้สอน (Podium)'
        : `เครื่องที่ ${st.stationNumber}`;
    try {
      if (st.status === 'occupied') {
        await adminForceReleaseStation(st);
        setFeedback(
          `คืนสถานะ${title}เป็นว่างและปิดประวัติการใช้งานเรียบร้อย`,
        );
      } else {
        await adminToggleMaintenance(st, st.status !== 'maintenance');
        setFeedback(
          st.status === 'maintenance'
            ? `เปิดใช้งาน${title}แล้ว`
            : `ตั้งค่า${title}เป็นปิดซ่อมบำรุงแล้ว`,
        );
      }
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'ดำเนินการไม่สำเร็จ');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 bg-slate-50 overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              จัดการห้องปฏิบัติการคอมพิวเตอร์เต็มความจุ ({TOTAL_ALL_STATIONS} เครื่อง)
            </h1>
            <p className="text-xs text-slate-500 mt-1 font-mono-tabular">
              เชื่อมต่อฐานข้อมูล {dbBackedCount} / {TOTAL_ALL_STATIONS} เครื่อง · กำลังใช้งาน {occupiedCount} · ว่าง {availableCount}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleFullClassSession}
              disabled={batchBusy !== null || availableCount === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              {batchBusy === 'full_class' ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <CheckSquare className="w-4 h-4" />
              )}
              <span>เปิดคลาสเต็มความจุ (56 นศ. + 1 อาจารย์)</span>
            </button>

            <button
              type="button"
              onClick={handleReleaseAll}
              disabled={batchBusy !== null || occupiedCount === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {batchBusy === 'release_all' ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <LogOut className="w-4 h-4" />
              )}
              <span>เช็คเอาท์คืนเครื่องทั้งห้อง</span>
            </button>

            <button
              type="button"
              onClick={handleInitAll}
              disabled={batchBusy !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
            >
              {batchBusy === 'init' ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Database className="w-4 h-4" />
              )}
              <span>ตั้งค่า / รีเซ็ต 57 เครื่อง</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div className="bg-white border border-teal-200 rounded-lg px-4 py-2.5 text-xs text-teal-900">
            {feedback}
          </div>
        )}

        {/* Instructor Podium Station Card */}
        {instructorStation && (
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 mb-3">
              <Presentation className="w-4 h-4 text-amber-600" />
              <span>โซนหน้าชั้นเรียน · แท่นอาจารย์ผู้สอน (Instructor Podium)</span>
            </div>
            <button
              type="button"
              disabled={busyId === instructorStation.stationId}
              onClick={() => handleStationAction(instructorStation)}
              className={`w-full sm:w-80 text-left border rounded-lg p-3 transition-colors cursor-pointer ${
                instructorStation.status === 'occupied'
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : instructorStation.status === 'maintenance'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-teal-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold font-mono-tabular">
                <span>PODIUM · เครื่องอาจารย์ผู้สอน</span>
                {instructorStation.status === 'maintenance' && (
                  <Wrench className="w-3.5 h-3.5 text-amber-700" />
                )}
              </div>
              <div className="mt-1 text-xs truncate">
                {instructorStation.status === 'available' && 'ว่างพร้อมสอน'}
                {instructorStation.status === 'occupied' &&
                  (instructorStation.occupiedByLabel || 'อาจารย์ผู้สอนกำลังบรรยาย')}
                {instructorStation.status === 'maintenance' && 'ซ่อมบำรุง'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {instructorStation.status === 'occupied'
                  ? 'คลิกเพื่อคืนเครื่องอาจารย์'
                  : instructorStation.status === 'maintenance'
                    ? 'คลิกเพื่อเปิดใช้แท่นอาจารย์'
                    : 'คลิกเพื่อปิดซ่อมบำรุง'}
              </div>
            </button>
          </div>
        )}

        {/* 7 Rows × 8 Student Stations Grid */}
        <div className="space-y-3">
          {[1, 2, 3, 4, 5, 6, 7].map((rowNum) => {
            const rowStations = stations.filter((s) => s.row === rowNum);
            return (
              <div
                key={rowNum}
                className="bg-white border border-slate-200 rounded-xl p-3"
              >
                <div className="text-xs font-semibold text-slate-500 mb-2 font-mono-tabular">
                  แถวที่ {rowNum} (Row {rowNum})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {rowStations.map((st) => {
                    const isBusy = busyId === st.stationId;
                    const cardStyle =
                      st.status === 'occupied'
                        ? 'bg-sky-50 border-sky-200 text-sky-900'
                        : st.status === 'maintenance'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-teal-300';
                    return (
                      <button
                        key={st.stationId}
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStationAction(st)}
                        className={`text-left border rounded-lg p-2.5 transition-colors cursor-pointer ${cardStyle}`}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold font-mono-tabular">
                          <span>#{String(st.stationNumber).padStart(2, '0')}</span>
                          {st.status === 'maintenance' && (
                            <Wrench className="w-3.5 h-3.5 text-amber-700" />
                          )}
                        </div>
                        <div className="mt-1 text-[11px] truncate">
                          {st.status === 'available' && 'ว่าง'}
                          {st.status === 'occupied' &&
                            (st.occupiedByCode || 'กำลังใช้งาน')}
                          {st.status === 'maintenance' && 'ซ่อมบำรุง'}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {st.status === 'occupied'
                            ? 'คลิกเพื่อคืนเครื่อง'
                            : st.status === 'maintenance'
                              ? 'คลิกเพื่อเปิดใช้'
                              : 'คลิกเพื่อปิดซ่อม'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
