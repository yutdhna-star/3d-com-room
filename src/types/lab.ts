export type StationStatus = 'available' | 'occupied' | 'maintenance';
export type UserRole = 'student' | 'instructor';

export type CameraViewMode =
  | 'isometric'
  | 'floor_plan'
  | 'section_aa'
  | 'follow_student';

export type FlowStep =
  | 'idle'
  | 'scanning_qr'
  | 'gate_open'
  | 'walking_to_seat'
  | 'seated_active'
  | 'walking_out';

export const LAB_ID = 'bcn-comp-lab-1';
export const INSTRUCTOR_STATION_ID = 'inst-01';
export const TOTAL_STATIONS = 56;
export const TOTAL_ALL_STATIONS = 57;
export const ADMIN_EMAIL = 'yutdhna@bcnchainat.ac.th';

export const USAGE_PURPOSES = [
  'สืบค้นฐานข้อมูลทางการพยาบาล (Nursing Databases)',
  'ทำรายงาน / เอกสารวิชาการ (Academic Report)',
  'ฝึกปฏิบัติระบบสารสนเทศทางการพยาบาล (Health Informatics)',
  'ทำแบบทดสอบ / สอบออนไลน์ (Online Examination)',
  'วิเคราะห์ข้อมูลวิจัยทางการพยาบาล (Nursing Research)',
] as const;

export const INSTRUCTOR_PURPOSES = [
  'สอนปฏิบัติการสารสนเทศทางการพยาบาล (Lab Instruction)',
  'ควบคุมการสอบออนไลน์ (Online Exam Proctor)',
  'บรรยายและสาธิตระบบ EHR / การพยาบาล',
  'เตรียมสื่อการสอนและตรวจสอบห้องปฏิบัติการ',
] as const;

export interface StudentProfile {
  uid: string;
  role: UserRole;
  studentCode: string;
  fullName: string;
  yearLevel: number;
  academicGroup: string;
  email: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StationBlueprint {
  stationId: string;
  labId: string;
  stationNumber: number; // 0 = Instructor podium station, 1..56 = Student stations
  row: number; // 0 = Podium, 1..7 = Student rows
  seatInRow: number;
  side: 'left' | 'right' | 'podium';
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface ComputerStation extends StationBlueprint {
  status: StationStatus;
  occupiedByUid: string;
  occupiedByCode: string;
  occupiedByLabel: string;
  currentLogId: string;
  checkedInAt?: Date | null;
  updatedAt?: Date | null;
  existsInDb?: boolean;
}

export interface UsageLog {
  logId: string;
  userId: string;
  role: UserRole;
  studentCode: string;
  studentName: string;
  yearLevel: number;
  stationId: string;
  stationNumber: number;
  row: number;
  seatInRow: number;
  purpose: string;
  checkInMethod: 'qr_scan' | 'kiosk_manual' | 'class_batch';
  status: 'active' | 'completed';
  checkInAt: Date | null;
  checkOutAt: Date | null;
  durationMinutes: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  message: string;
}
