import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">
              เกิดข้อผิดพลาดในการเชื่อมต่อระบบ
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              ระบบไม่สามารถประมวลผลคำขอนี้ได้ กรุณาตรวจสอบการเข้าสู่ระบบหรือสิทธิ์การใช้งาน แล้วลองใหม่อีกครั้ง
            </p>
            <pre className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono-tabular text-slate-700 overflow-x-auto max-h-40">
              {this.state.message}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors"
            >
              โหลดหน้าใหม่
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
