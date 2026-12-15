import { Download, Printer, Search } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { UsageLog } from '../types/lab';

interface UsageHistoryViewProps {
  logs: UsageLog[];
  isAdmin: boolean;
  isAuthenticated: boolean;
  onSignInClick: () => void;
}

function formatDateTime(d: Date | null): string {
  if (!d) return '—';
  return d.toLocaleString('th-TH', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatStationCell(log: UsageLog): string {
  if (log.stationNumber === 0) {
    return 'แท่นอาจารย์ผู้สอน (Podium)';
  }
  return `เครื่อง ${String(log.stationNumber).padStart(2, '0')} (แถว ${log.row} / ที่ ${log.seatInRow})`;
}

export const UsageHistoryView: React.FC<UsageHistoryViewProps> = ({
  logs,
  isAdmin,
  isAuthenticated,
  onSignInClick,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (statusFilter !== 'all' && log.status !== statusFilter) return false;
      if (!q) return true;
      const roleLabel = log.role === 'instructor' ? 'อาจารย์ผู้สอน' : 'นักศึกษา';
      return (
        log.studentCode.toLowerCase().includes(q) ||
        log.studentName.toLowerCase().includes(q) ||
        log.purpose.toLowerCase().includes(q) ||
        roleLabel.includes(q) ||
        (log.stationNumber === 0
          ? 'podium อาจารย์'.includes(q)
          : String(log.stationNumber).includes(q))
      );
    });
  }, [logs, search, statusFilter]);

  const stats = useMemo(() => {
    const active = logs.filter((l) => l.status === 'active').length;
    const completed = logs.filter((l) => l.status === 'completed');
    const totalMins = completed.reduce((acc, l) => acc + (l.durationMinutes || 0), 0);
    const avgMins =
      completed.length > 0 ? Math.round(totalMins / completed.length) : 0;
    return {
      total: logs.length,
      active,
      avgMins,
      totalHours: (totalMins / 60).toFixed(1),
    };
  }, [logs]);

  const handleExportCsv = () => {
    const headers = [
      'Log ID',
      'บทบาท',
      'รหัสผู้ใช้งาน',
      'ชื่อ-นามสกุล',
      'ชั้นปี',
      'เครื่องที่',
      'แถว',
      'ที่นั่ง',
      'วัตถุประสงค์',
      'เวลาเข้า',
      'เวลาออก',
      'ระยะเวลา(นาที)',
      'สถานะ',
    ];
    const rows = filtered.map((l) => [
      l.logId,
      l.role === 'instructor' ? 'อาจารย์ผู้สอน' : 'นักศึกษา',
      l.studentCode,
      `"${l.studentName.replace(/"/g, '""')}"`,
      l.role === 'instructor' ? '-' : l.yearLevel,
      l.stationNumber === 0 ? 'Podium' : l.stationNumber,
      l.row,
      l.seatInRow,
      `"${l.purpose.replace(/"/g, '""')}"`,
      formatDateTime(l.checkInAt),
      formatDateTime(l.checkOutAt),
      l.durationMinutes,
      l.status === 'active' ? 'กำลังใช้งาน' : 'เสร็จสิ้น',
    ]);
    const csv =
      '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bcn-chainat-lab-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isAuthenticated) {
    return (
      <div className="flex-1 bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md text-center shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            ประวัติการเข้าใช้งานห้องคอมพิวเตอร์
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            กรุณาเข้าสู่ระบบด้วยบัญชี Google เพื่อดูบันทึกเวลาการเข้า-ออกและประวัติการใช้งานเครื่องคอมพิวเตอร์ของคุณ
          </p>
          <button
            type="button"
            onClick={onSignInClick}
            className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
          >
            เข้าสู่ระบบด้วย Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-slate-50 overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header & Export Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              บันทึกประวัติการใช้งานห้องปฏิบัติการคอมพิวเตอร์
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {isAdmin
                ? 'มุมมองผู้ดูแลระบบ · แสดงรายการเข้าใช้งานของนักศึกษาและอาจารย์ผู้สอนทั้งหมดแบบเรียลไทม์'
                : 'แสดงประวัติการเข้าห้องและใช้งานคอมพิวเตอร์ของคุณ'}
            </p>
          </div>

          <div className="no-print flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ส่งออก CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>พิมพ์รายงาน</span>
            </button>
          </div>
        </div>

        {/* 4-Column Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">จำนวนครั้งที่เข้าใช้งาน</div>
            <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono-tabular">
              {stats.total}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">กำลังใช้งานอยู่ขณะนี้</div>
            <div className="mt-1 text-2xl font-semibold text-teal-700 font-mono-tabular">
              {stats.active}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">ระยะเวลาเฉลี่ยต่อครั้ง</div>
            <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono-tabular">
              {stats.avgMins} นาที
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">ชั่วโมงการใช้งานสะสม</div>
            <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono-tabular">
              {stats.totalHours} ชม.
            </div>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหารหัส, ชื่อ, บทบาท, หมายเลขเครื่อง, หรือวัตถุประสงค์..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'ทั้งหมด' },
                { id: 'active', label: 'กำลังใช้งาน' },
                { id: 'completed', label: 'เสร็จสิ้น' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* History Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              ยังไม่มีประวัติการเข้าใช้งานตามเงื่อนไขที่เลือก
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">รหัสผู้ใช้งาน</th>
                    <th className="py-3 px-4">ชื่อ - นามสกุล</th>
                    <th className="py-3 px-4">เครื่องคอมพิวเตอร์</th>
                    <th className="py-3 px-4">วัตถุประสงค์</th>
                    <th className="py-3 px-4">เวลาเข้า (Check-In)</th>
                    <th className="py-3 px-4">เวลาออก (Check-Out)</th>
                    <th className="py-3 px-4 text-right">ระยะเวลา</th>
                    <th className="py-3 px-4">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                  {filtered.map((log) => (
                    <tr key={log.logId} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-mono-tabular font-medium text-slate-900">
                        {log.studentCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {log.studentName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {log.role === 'instructor'
                            ? 'อาจารย์ผู้สอน'
                            : `นักศึกษา ชั้นปีที่ ${log.yearLevel}`}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular">
                        {formatStationCell(log)}
                      </td>
                      <td className="py-3 px-4 max-w-[220px] truncate" title={log.purpose}>
                        {log.purpose}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        {formatDateTime(log.checkInAt)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">
                        {formatDateTime(log.checkOutAt)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                        {log.status === 'active'
                          ? 'กำลังนับเวลา'
                          : `${log.durationMinutes} นาที`}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium">
                        {log.status === 'active' ? (
                          <span className="text-teal-700">กำลังใช้งาน</span>
                        ) : (
                          <span className="text-slate-500">เสร็จสิ้น</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
