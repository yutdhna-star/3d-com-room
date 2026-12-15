import {
  ComputerStation,
  INSTRUCTOR_STATION_ID,
  LAB_ID,
  StationBlueprint,
} from '../types/lab';

export const ROOM_CONFIG = {
  width: 7.6,
  length: 12.4,
  height: 3.0,
  wallThickness: 0.16,
  cutawayHeight: 0.85,
  podiumHeight: 0.16,
  doorPosition: { x: 2.35, z: 6.2 },
  scannerPosition: { x: 3.35, z: 7.05 },
  entranceApproach: { x: 3.35, z: 8.15 },
  corridorTurn: { x: 2.35, z: 4.85 },
  aisleCenterX: 0,
};

const LEFT_SEAT_X = [-2.98, -2.28, -1.58, -0.88];
const RIGHT_SEAT_X = [0.88, 1.58, 2.28, 2.98];
const ROW_START_Z = -2.65;
const ROW_PITCH_Z = 1.06;

export const INSTRUCTOR_BLUEPRINT: StationBlueprint = {
  stationId: INSTRUCTOR_STATION_ID,
  labId: LAB_ID,
  stationNumber: 0,
  row: 0,
  seatInRow: 1,
  side: 'podium',
  x: 2.15,
  y: ROOM_CONFIG.podiumHeight,
  z: -4.95,
  yaw: Math.PI,
};

export const STATION_BLUEPRINTS: StationBlueprint[] = (() => {
  const list: StationBlueprint[] = [INSTRUCTOR_BLUEPRINT];
  let stationNumber = 1;

  for (let row = 1; row <= 7; row++) {
    const z = Number((ROW_START_Z + (row - 1) * ROW_PITCH_Z).toFixed(2));
    for (let seatInRow = 1; seatInRow <= 8; seatInRow++) {
      const side: 'left' | 'right' = seatInRow <= 4 ? 'left' : 'right';
      const x =
        side === 'left'
          ? LEFT_SEAT_X[seatInRow - 1]
          : RIGHT_SEAT_X[seatInRow - 5];
      const padded = String(stationNumber).padStart(2, '0');
      list.push({
        stationId: `stn-${padded}`,
        labId: LAB_ID,
        stationNumber,
        row,
        seatInRow,
        side,
        x,
        y: 0,
        z,
        yaw: 0,
      });
      stationNumber++;
    }
  }
  return list;
})();

export function createDefaultStations(): ComputerStation[] {
  return STATION_BLUEPRINTS.map((bp) => ({
    ...bp,
    status: 'available',
    occupiedByUid: '',
    occupiedByCode: '',
    occupiedByLabel: '',
    currentLogId: '',
    checkedInAt: null,
    updatedAt: null,
    existsInDb: false,
  }));
}

export interface Waypoint {
  x: number;
  y: number;
  z: number;
}

export function buildWalkInPath(station: StationBlueprint): Waypoint[] {
  if (station.stationId === INSTRUCTOR_STATION_ID) {
    return [
      { x: ROOM_CONFIG.scannerPosition.x, y: 0, z: ROOM_CONFIG.scannerPosition.z },
      { x: ROOM_CONFIG.doorPosition.x, y: 0, z: ROOM_CONFIG.doorPosition.z + 0.2 },
      { x: ROOM_CONFIG.doorPosition.x, y: 0, z: ROOM_CONFIG.corridorTurn.z },
      { x: ROOM_CONFIG.aisleCenterX, y: 0, z: ROOM_CONFIG.corridorTurn.z },
      { x: ROOM_CONFIG.aisleCenterX, y: 0, z: -3.75 },
      { x: ROOM_CONFIG.aisleCenterX, y: ROOM_CONFIG.podiumHeight, z: -4.45 },
      { x: 1.35, y: ROOM_CONFIG.podiumHeight, z: -4.45 },
      { x: 1.35, y: ROOM_CONFIG.podiumHeight, z: -5.29 },
      { x: station.x, y: ROOM_CONFIG.podiumHeight, z: -5.29 },
    ];
  }

  const rowWalkZ = Number((station.z + 0.44).toFixed(2));
  const seatStopZ = Number((station.z + 0.34).toFixed(2));
  return [
    { x: ROOM_CONFIG.scannerPosition.x, y: 0, z: ROOM_CONFIG.scannerPosition.z },
    { x: ROOM_CONFIG.doorPosition.x, y: 0, z: ROOM_CONFIG.doorPosition.z + 0.2 },
    { x: ROOM_CONFIG.doorPosition.x, y: 0, z: ROOM_CONFIG.corridorTurn.z },
    { x: ROOM_CONFIG.aisleCenterX, y: 0, z: ROOM_CONFIG.corridorTurn.z },
    { x: ROOM_CONFIG.aisleCenterX, y: 0, z: rowWalkZ },
    { x: station.x, y: 0, z: rowWalkZ },
    { x: station.x, y: 0, z: seatStopZ },
  ];
}

export function buildWalkOutPath(station: StationBlueprint): Waypoint[] {
  if (station.stationId === INSTRUCTOR_STATION_ID) {
    return [
      { x: 1.35, y: ROOM_CONFIG.podiumHeight, z: -5.29 },
      { x: 1.35, y: ROOM_CONFIG.podiumHeight, z: -4.45 },
      { x: ROOM_CONFIG.aisleCenterX, y: ROOM_CONFIG.podiumHeight, z: -4.45 },
      { x: ROOM_CONFIG.aisleCenterX, y: 0, z: -3.75 },
      { x: ROOM_CONFIG.aisleCenterX, y: 0, z: ROOM_CONFIG.corridorTurn.z },
      { x: ROOM_CONFIG.doorPosition.x, y: 0, z: ROOM_CONFIG.corridorTurn.z },
      { x: ROOM_CONFIG.doorPosition.x, y: 0, z: ROOM_CONFIG.doorPosition.z + 0.35 },
      { x: ROOM_CONFIG.entranceApproach.x, y: 0, z: ROOM_CONFIG.entranceApproach.z },
    ];
  }

  const rowWalkZ = Number((station.z + 0.44).toFixed(2));
  return [
    { x: station.x, y: 0, z: rowWalkZ },
    { x: ROOM_CONFIG.aisleCenterX, y: 0, z: rowWalkZ },
    { x: ROOM_CONFIG.aisleCenterX, y: 0, z: ROOM_CONFIG.corridorTurn.z },
    { x: ROOM_CONFIG.doorPosition.x, y: 0, z: ROOM_CONFIG.corridorTurn.z },
    { x: ROOM_CONFIG.doorPosition.x, y: 0, z: ROOM_CONFIG.doorPosition.z + 0.35 },
    { x: ROOM_CONFIG.entranceApproach.x, y: 0, z: ROOM_CONFIG.entranceApproach.z },
  ];
}

export function formatStationTitle(
  station: Pick<StationBlueprint, 'stationNumber' | 'row' | 'seatInRow'>,
): string {
  if (station.stationNumber === 0) {
    return 'เครื่องอาจารย์ผู้สอน · เวทีหน้าห้อง (Instructor Podium)';
  }
  return `เครื่องที่ ${String(station.stationNumber).padStart(2, '0')} · แถว ${station.row} ที่นั่ง ${station.seatInRow}`;
}
