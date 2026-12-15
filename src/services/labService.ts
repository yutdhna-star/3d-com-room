import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createDefaultStations, STATION_BLUEPRINTS } from '../data/labLayout';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ADMIN_EMAIL,
  ComputerStation,
  INSTRUCTOR_STATION_ID,
  LAB_ID,
  StudentProfile,
  UsageLog,
  UserRole,
} from '../types/lab';

function toDateOrNull(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  return null;
}

function sanitizeId(raw: string, maxLen = 128): string {
  return raw.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, maxLen);
}

function sanitizeStudentCode(raw: string, role: UserRole): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9\-]/g, '').slice(0, 20);
  if (cleaned.length >= 2) return cleaned;
  return role === 'instructor' ? 'INST-01' : '6710001';
}

function sanitizeText(raw: string, maxLen: number, fallback: string): string {
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed.length >= 2 ? trimmed : fallback;
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user) return false;
  if (user.email === ADMIN_EMAIL && user.emailVerified) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function loadStudentProfile(uid: string): Promise<StudentProfile | null> {
  const path = `students/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'students', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    const role: UserRole = d.role === 'instructor' ? 'instructor' : 'student';
    return {
      uid: String(d.uid || uid),
      role,
      studentCode: String(d.studentCode || ''),
      fullName: String(d.fullName || ''),
      yearLevel: Number(d.yearLevel ?? (role === 'instructor' ? 0 : 1)),
      academicGroup: String(d.academicGroup || (role === 'instructor' ? 'คณาจารย์' : 'กลุ่ม A')),
      email: String(d.email || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStudentProfile(
  user: User,
  input: {
    role: UserRole;
    studentCode: string;
    fullName: string;
    yearLevel: number;
    academicGroup: string;
  },
): Promise<StudentProfile> {
  const path = `students/${user.uid}`;
  const existing = await loadStudentProfile(user.uid);

  const role: UserRole = input.role === 'instructor' ? 'instructor' : 'student';
  const studentCode = sanitizeStudentCode(input.studentCode, role);
  const fullName = sanitizeText(
    input.fullName,
    100,
    user.displayName || (role === 'instructor' ? 'อาจารย์ผู้สอน' : 'นักศึกษาพยาบาล'),
  );
  const yearLevel =
    role === 'instructor' ? 0 : Math.min(4, Math.max(1, Math.round(input.yearLevel || 1)));
  const academicGroup =
    input.academicGroup.trim().slice(0, 40) ||
    (role === 'instructor' ? 'คณาจารย์' : 'กลุ่ม A');
  const email = (user.email || '').slice(0, 120);

  try {
    if (!existing) {
      await setDoc(doc(db, 'students', user.uid), {
        uid: user.uid,
        role,
        studentCode,
        fullName,
        yearLevel,
        academicGroup,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'students', user.uid), {
        role,
        studentCode,
        fullName,
        yearLevel,
        academicGroup,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      uid: user.uid,
      role,
      studentCode,
      fullName,
      yearLevel,
      academicGroup,
      email,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeStations(
  onData: (stations: ComputerStation[]) => void,
  onError: (err: Error) => void,
): () => void {
  const path = 'stations';
  const q = query(
    collection(db, path),
    where('labId', '==', LAB_ID),
    limit(60),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const defaults = createDefaultStations();
      const map = new Map<string, ComputerStation>(
        defaults.map((st) => [st.stationId, st]),
      );

      snapshot.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const base = map.get(docSnap.id);
        if (!base) return;
        map.set(docSnap.id, {
          ...base,
          status:
            d.status === 'occupied' || d.status === 'maintenance'
              ? d.status
              : 'available',
          occupiedByUid: String(d.occupiedByUid || ''),
          occupiedByCode: String(d.occupiedByCode || ''),
          occupiedByLabel: String(d.occupiedByLabel || ''),
          currentLogId: String(d.currentLogId || ''),
          checkedInAt: toDateOrNull(d.checkedInAt),
          updatedAt: toDateOrNull(d.updatedAt),
          existsInDb: true,
        });
      });

      const merged = Array.from(map.values()).sort(
        (a, b) => a.stationNumber - b.stationNumber,
      );
      onData(merged);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeUsageLogs(
  uid: string,
  isAdmin: boolean,
  onData: (logs: UsageLog[]) => void,
  onError: (err: Error) => void,
): () => void {
  const path = 'usage_logs';
  const q = isAdmin
    ? query(collection(db, path), orderBy('checkInAt', 'desc'), limit(120))
    : query(
        collection(db, path),
        where('userId', '==', uid),
        orderBy('checkInAt', 'desc'),
        limit(60),
      );

  return onSnapshot(
    q,
    (snapshot) => {
      const logs: UsageLog[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const role: UserRole = d.role === 'instructor' ? 'instructor' : 'student';
        return {
          logId: String(d.logId || docSnap.id),
          userId: String(d.userId || ''),
          role,
          studentCode: String(d.studentCode || ''),
          studentName: String(d.studentName || ''),
          yearLevel: Number(d.yearLevel ?? 1),
          stationId: String(d.stationId || ''),
          stationNumber: Number(d.stationNumber ?? 0),
          row: Number(d.row ?? 0),
          seatInRow: Number(d.seatInRow ?? 1),
          purpose: String(d.purpose || ''),
          checkInMethod:
            d.checkInMethod === 'class_batch'
              ? 'class_batch'
              : d.checkInMethod === 'qr_scan'
                ? 'qr_scan'
                : 'kiosk_manual',
          status: d.status === 'completed' ? 'completed' : 'active',
          checkInAt: toDateOrNull(d.checkInAt),
          checkOutAt: toDateOrNull(d.checkOutAt),
          durationMinutes: Number(d.durationMinutes || 0),
          createdAt: toDateOrNull(d.createdAt),
          updatedAt: toDateOrNull(d.updatedAt),
        };
      });
      onData(logs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function checkInStation(params: {
  user: User;
  profile: StudentProfile;
  station: ComputerStation;
  purpose: string;
  checkInMethod: 'qr_scan' | 'kiosk_manual';
}): Promise<string> {
  const { user, profile, station, purpose, checkInMethod } = params;
  const logId = sanitizeId(`log_${Date.now()}_${user.uid.slice(0, 8)}`);
  const stationRef = doc(db, 'stations', station.stationId);
  const logRef = doc(db, 'usage_logs', logId);

  const role: UserRole = profile.role === 'instructor' ? 'instructor' : 'student';
  const studentCode = sanitizeStudentCode(profile.studentCode, role);
  const studentName = sanitizeText(
    profile.fullName,
    100,
    user.displayName || (role === 'instructor' ? 'อาจารย์ผู้สอน' : 'นักศึกษาพยาบาล'),
  );
  const yearLevel =
    role === 'instructor' ? 0 : Math.min(4, Math.max(1, Math.round(profile.yearLevel || 1)));
  const cleanPurpose = sanitizeText(purpose, 120, 'สืบค้นฐานข้อมูลทางการพยาบาล');
  const prefix = role === 'instructor' ? 'อ.' : '';
  const label = `${prefix}${studentCode} ${studentName}`.slice(0, 80);

  const batch = writeBatch(db);

  if (station.existsInDb) {
    batch.update(stationRef, {
      status: 'occupied',
      occupiedByUid: user.uid,
      occupiedByCode: studentCode,
      occupiedByLabel: label,
      currentLogId: logId,
      checkedInAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(stationRef, {
      stationId: station.stationId,
      labId: LAB_ID,
      stationNumber: station.stationNumber,
      row: station.row,
      seatInRow: station.seatInRow,
      side: station.side,
      status: 'occupied',
      occupiedByUid: user.uid,
      occupiedByCode: studentCode,
      occupiedByLabel: label,
      currentLogId: logId,
      checkedInAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(logRef, {
    logId,
    userId: user.uid,
    role,
    studentCode,
    studentName,
    yearLevel,
    stationId: station.stationId,
    stationNumber: station.stationNumber,
    row: station.row,
    seatInRow: station.seatInRow,
    purpose: cleanPurpose,
    checkInMethod,
    status: 'active',
    checkInAt: serverTimestamp(),
    durationMinutes: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return logId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stations/${station.stationId}`);
  }
}

export async function checkOutStation(params: {
  station: ComputerStation;
  logId: string;
  checkInAt: Date | null;
}): Promise<void> {
  const { station, logId, checkInAt } = params;
  const stationRef = doc(db, 'stations', station.stationId);
  const logRef = doc(db, 'usage_logs', logId);

  const elapsedMs = checkInAt ? Math.max(0, Date.now() - checkInAt.getTime()) : 60000;
  const durationMinutes = Math.min(1440, Math.max(1, Math.round(elapsedMs / 60000)));

  const batch = writeBatch(db);
  batch.update(stationRef, {
    status: 'available',
    occupiedByUid: '',
    occupiedByCode: '',
    occupiedByLabel: '',
    currentLogId: '',
    updatedAt: serverTimestamp(),
  });
  batch.update(logRef, {
    status: 'completed',
    checkOutAt: serverTimestamp(),
    durationMinutes,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `usage_logs/${logId}`);
  }
}

export async function initializeAllStationsInDb(): Promise<void> {
  const batch = writeBatch(db);
  for (const bp of STATION_BLUEPRINTS) {
    const ref = doc(db, 'stations', bp.stationId);
    batch.set(ref, {
      stationId: bp.stationId,
      labId: LAB_ID,
      stationNumber: bp.stationNumber,
      row: bp.row,
      seatInRow: bp.seatInRow,
      side: bp.side,
      status: 'available',
      occupiedByUid: '',
      occupiedByCode: '',
      occupiedByLabel: '',
      currentLogId: '',
      checkedInAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'stations');
  }
}

export interface BatchRosterEntry {
  studentCode: string;
  studentName: string;
}

export interface BatchCheckInResult {
  totalCheckedIn: number;
  studentCount: number;
  instructorCheckedIn: boolean;
}

export async function checkInBatchStations(params: {
  user: User;
  stations: ComputerStation[];
  studentCount: number;
  includeInstructor: boolean;
  startingStudentCode?: string;
  yearLevel?: number;
  academicGroup?: string;
  customRoster?: BatchRosterEntry[];
  instructorName: string;
  instructorCode: string;
  purpose: string;
}): Promise<BatchCheckInResult> {
  const {
    user,
    stations,
    studentCount,
    includeInstructor,
    startingStudentCode = '6710101',
    yearLevel = 2,
    academicGroup = 'กลุ่ม A',
    customRoster = [],
    instructorName,
    instructorCode,
    purpose,
  } = params;

  const availableStudents = stations
    .filter((s) => s.stationNumber > 0 && s.status === 'available')
    .slice(0, Math.max(0, Math.min(56, Math.round(studentCount))));

  const instructorStation = includeInstructor
    ? stations.find(
        (s) => s.stationId === INSTRUCTOR_STATION_ID && s.status === 'available',
      )
    : undefined;

  const targets: ComputerStation[] = [
    ...(instructorStation ? [instructorStation] : []),
    ...availableStudents,
  ];

  if (targets.length === 0) {
    return {
      totalCheckedIn: 0,
      studentCount: 0,
      instructorCheckedIn: false,
    };
  }

  const baseNumMatch = startingStudentCode.trim().match(/(\d+)$/);
  const baseDigits = baseNumMatch ? baseNumMatch[1] : '6710101';
  const basePrefix = baseNumMatch
    ? startingStudentCode.trim().slice(0, -baseDigits.length)
    : '';
  const baseNum = Number.parseInt(baseDigits, 10) || 6710101;
  const cleanYear = Math.min(4, Math.max(1, Math.round(yearLevel || 2)));
  const cleanGroup = academicGroup.trim().slice(0, 30) || 'กลุ่ม A';
  const cleanPurpose = sanitizeText(
    purpose,
    120,
    'สอนปฏิบัติการสารสนเทศทางการพยาบาล',
  );

  const stamp = Date.now();
  const CHUNK_SIZE = 8; // <= 8 getAfter calls per batch (Firestore limit is 20 per batch)
  let studentCounter = 0;
  let totalCheckedIn = 0;
  let instructorCheckedIn = false;

  for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
    const chunk = targets.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const st of chunk) {
      const isInstructor = st.stationId === INSTRUCTOR_STATION_ID;
      const logId = sanitizeId(`log_cls_${stamp}_${st.stationId}`);
      const stationRef = doc(db, 'stations', st.stationId);
      const logRef = doc(db, 'usage_logs', logId);

      let code: string;
      let name: string;

      if (isInstructor) {
        code = sanitizeStudentCode(instructorCode, 'instructor');
        name = sanitizeText(instructorName, 100, 'อาจารย์ผู้สอน');
        instructorCheckedIn = true;
      } else {
        const rosterItem = customRoster[studentCounter];
        const generatedCode = `${basePrefix}${String(baseNum + studentCounter).padStart(
          baseDigits.length,
          '0',
        )}`;
        code = sanitizeStudentCode(
          rosterItem?.studentCode || generatedCode,
          'student',
        );
        name = sanitizeText(
          rosterItem?.studentName ||
            `นศ.พยาบาล ${cleanGroup} (#${String(st.stationNumber).padStart(2, '0')})`,
          100,
          `นศ.พยาบาล #${st.stationNumber}`,
        );
        studentCounter++;
      }

      const label = isInstructor
        ? `อ. ${name}`.slice(0, 80)
        : `${code} ${name}`.slice(0, 80);

      if (st.existsInDb) {
        batch.update(stationRef, {
          status: 'occupied',
          occupiedByUid: user.uid,
          occupiedByCode: code,
          occupiedByLabel: label,
          currentLogId: logId,
          checkedInAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(stationRef, {
          stationId: st.stationId,
          labId: LAB_ID,
          stationNumber: st.stationNumber,
          row: st.row,
          seatInRow: st.seatInRow,
          side: st.side,
          status: 'occupied',
          occupiedByUid: user.uid,
          occupiedByCode: code,
          occupiedByLabel: label,
          currentLogId: logId,
          checkedInAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(logRef, {
        logId,
        userId: user.uid,
        role: isInstructor ? 'instructor' : 'student',
        studentCode: code,
        studentName: name,
        yearLevel: isInstructor ? 0 : cleanYear,
        stationId: st.stationId,
        stationNumber: st.stationNumber,
        row: st.row,
        seatInRow: st.seatInRow,
        purpose: cleanPurpose,
        checkInMethod: 'class_batch',
        status: 'active',
        checkInAt: serverTimestamp(),
        durationMinutes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      totalCheckedIn++;
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stations');
    }
  }

  return {
    totalCheckedIn,
    studentCount: studentCounter,
    instructorCheckedIn,
  };
}

export async function adminStartFullClassSession(params: {
  user: User;
  stations: ComputerStation[];
  instructorName: string;
  instructorCode: string;
  purpose: string;
}): Promise<number> {
  const res = await checkInBatchStations({
    ...params,
    studentCount: 56,
    includeInstructor: true,
  });
  return res.totalCheckedIn;
}

export async function releaseBatchStations(params: {
  user: User;
  isAdmin: boolean;
  stations: ComputerStation[];
}): Promise<number> {
  const { user, isAdmin, stations } = params;
  const occupied = stations.filter(
    (s) =>
      s.status === 'occupied' && (isAdmin || s.occupiedByUid === user.uid),
  );
  if (occupied.length === 0) return 0;

  const CHUNK_SIZE = 15;
  for (let i = 0; i < occupied.length; i += CHUNK_SIZE) {
    const chunk = occupied.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const st of chunk) {
      const stationRef = doc(db, 'stations', st.stationId);
      batch.update(stationRef, {
        status: 'available',
        occupiedByUid: '',
        occupiedByCode: '',
        occupiedByLabel: '',
        currentLogId: '',
        updatedAt: serverTimestamp(),
      });

      if (st.currentLogId) {
        const logRef = doc(db, 'usage_logs', st.currentLogId);
        const elapsedMs = st.checkedInAt
          ? Math.max(0, Date.now() - st.checkedInAt.getTime())
          : 60000;
        const durationMinutes = Math.min(
          1440,
          Math.max(1, Math.round(elapsedMs / 60000)),
        );
        batch.update(logRef, {
          status: 'completed',
          checkOutAt: serverTimestamp(),
          durationMinutes,
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stations');
    }
  }

  return occupied.length;
}

export async function adminReleaseAllStations(
  stations: ComputerStation[],
): Promise<number> {
  const occupied = stations.filter((s) => s.status === 'occupied');
  if (occupied.length === 0) return 0;

  const CHUNK_SIZE = 15;
  for (let i = 0; i < occupied.length; i += CHUNK_SIZE) {
    const chunk = occupied.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);

    for (const st of chunk) {
      const stationRef = doc(db, 'stations', st.stationId);
      batch.update(stationRef, {
        status: 'available',
        occupiedByUid: '',
        occupiedByCode: '',
        occupiedByLabel: '',
        currentLogId: '',
        updatedAt: serverTimestamp(),
      });

      if (st.currentLogId) {
        const logRef = doc(db, 'usage_logs', st.currentLogId);
        const elapsedMs = st.checkedInAt
          ? Math.max(0, Date.now() - st.checkedInAt.getTime())
          : 60000;
        const durationMinutes = Math.min(
          1440,
          Math.max(1, Math.round(elapsedMs / 60000)),
        );
        batch.update(logRef, {
          status: 'completed',
          checkOutAt: serverTimestamp(),
          durationMinutes,
          updatedAt: serverTimestamp(),
        });
      }
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stations');
    }
  }

  return occupied.length;
}

export async function adminToggleMaintenance(
  station: ComputerStation,
  toMaintenance: boolean,
): Promise<void> {
  const stationRef = doc(db, 'stations', station.stationId);
  try {
    if (station.existsInDb) {
      await updateDoc(stationRef, {
        status: toMaintenance ? 'maintenance' : 'available',
        occupiedByUid: '',
        occupiedByCode: '',
        occupiedByLabel: '',
        currentLogId: '',
        checkedInAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(stationRef, {
        stationId: station.stationId,
        labId: LAB_ID,
        stationNumber: station.stationNumber,
        row: station.row,
        seatInRow: station.seatInRow,
        side: station.side,
        status: toMaintenance ? 'maintenance' : 'available',
        occupiedByUid: '',
        occupiedByCode: '',
        occupiedByLabel: '',
        currentLogId: '',
        checkedInAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stations/${station.stationId}`);
  }
}

export async function adminForceReleaseStation(station: ComputerStation): Promise<void> {
  const batch = writeBatch(db);
  const stationRef = doc(db, 'stations', station.stationId);

  batch.update(stationRef, {
    status: 'available',
    occupiedByUid: '',
    occupiedByCode: '',
    occupiedByLabel: '',
    currentLogId: '',
    updatedAt: serverTimestamp(),
  });

  if (station.currentLogId) {
    const logRef = doc(db, 'usage_logs', station.currentLogId);
    const elapsedMs = station.checkedInAt
      ? Math.max(0, Date.now() - station.checkedInAt.getTime())
      : 60000;
    const durationMinutes = Math.min(1440, Math.max(1, Math.round(elapsedMs / 60000)));
    batch.update(logRef, {
      status: 'completed',
      checkOutAt: serverTimestamp(),
      durationMinutes,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stations/${station.stationId}`);
  }
}
