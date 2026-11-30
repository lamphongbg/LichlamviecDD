import React, { useMemo, useState } from 'react';
import {
  AuthUser,
  Department,
  DepartmentRecord,
  DepartmentSchedule,
  Role,
  Staff,
  WeeklySubmission,
  WeeklySubmissionStatus
} from '../types';
import {
  analyzeWeeklyDepartmentSchedule,
  exportWeeklyToPdf,
  exportWeeklyToXlsx,
  getStaffCodeForDay,
  getWeekDisplayDays,
  getWeeksInMonthList
} from './WeeklyExportUtils';
import { getShortMajor } from './ExcelExporter';
import MonthSelector from './MonthSelector';
import {
  ClipboardCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  LockOpen,
  FileSpreadsheet,
  FileDown,
  Clock,
  Edit3,
  Eye,
  X
} from 'lucide-react';

interface WeeklyApprovalCenterProps {
  currentUser: AuthUser;
  currentRole: Role;
  selectedMonth: string;
  onChangeMonth: (m: string) => void;
  departments: DepartmentRecord[];
  departmentSchedules: DepartmentSchedule[];
  staffList: Record<string, Staff[]>;
  weeklySubmissions: WeeklySubmission[];
  hospitalName?: string;
  onReviewWeekly: (payload: {
    department: Department;
    weekNumber: number;
    year: number;
    rangeStr: string;
    month: string;
    decision: 'APPROVED' | 'REVISION_REQUESTED' | 'REJECTED';
    reason?: string;
  }) => void;
  onUnlockWeekly: (payload: {
    department: Department;
    weekNumber: number;
    year: number;
    reason: string;
  }) => void;
}

export default function WeeklyApprovalCenter({
  currentUser,
  currentRole,
  selectedMonth,
  onChangeMonth,
  departments,
  departmentSchedules,
  staffList,
  weeklySubmissions,
  hospitalName,
  onReviewWeekly,
  onUnlockWeekly
}: WeeklyApprovalCenterProps) {
  const weeks = useMemo(() => getWeeksInMonthList(selectedMonth), [selectedMonth]);
  const [selectedWeekNum, setSelectedWeekNum] = useState<number>(() => weeks[0]?.weekNum || 1);

  React.useEffect(() => {
    if (!weeks.some((w) => w.weekNum === selectedWeekNum) && weeks.length > 0) {
      setSelectedWeekNum(weeks[0].weekNum);
    }
  }, [weeks, selectedWeekNum]);

  const activeWeekObj = weeks.find((w) => w.weekNum === selectedWeekNum) || weeks[0];
  const weekDays = useMemo(() => {
    if (!activeWeekObj) return [];
    return getWeekDisplayDays(activeWeekObj.weekNum, activeWeekObj.year, selectedMonth);
  }, [activeWeekObj, selectedMonth]);

  const deptNames = useMemo(() => {
    const names = new Set<string>();
    departments.forEach((d) => {
      if (!d.isNursingOffice) names.add(d.name);
    });
    Object.keys(staffList).forEach((k) => {
      if (k !== 'Phòng Điều Dưỡng') names.add(k);
    });
    return Array.from(names);
  }, [departments, staffList]);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNSUBMITTED' | WeeklySubmissionStatus>('ALL');
  const [selectedDept, setSelectedDept] = useState<Department>(() => deptNames[0] || 'Nội - Nhi');

  // Action modal state for revision/reject/unlock reason
  const [actionModal, setActionModal] = useState<{
    mode: 'REVISION_REQUESTED' | 'REJECTED' | 'UNLOCK';
    department: Department;
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const weekKey = activeWeekObj ? `${activeWeekObj.year}-W${String(activeWeekObj.weekNum).padStart(2, '0')}` : '';
  const altWeekKey = activeWeekObj ? `${activeWeekObj.year}-W${activeWeekObj.weekNum}` : '';

  const deptRows = useMemo(() => {
    return deptNames.map((dept) => {
      const sub = weeklySubmissions.find((w) => (w.weekKey === weekKey || w.weekKey === altWeekKey) && w.department === dept);
      const analysis = analyzeWeeklyDepartmentSchedule(dept, weekDays, departmentSchedules, staffList);
      const deptRecord = departments.find((d) => d.name === dept);
      const effectiveStatus: 'UNSUBMITTED' | WeeklySubmissionStatus = sub ? sub.status : 'UNSUBMITTED';
      return {
        dept,
        deptRecord,
        sub,
        effectiveStatus,
        analysis
      };
    });
  }, [deptNames, weeklySubmissions, weekKey, altWeekKey, weekDays, departmentSchedules, staffList, departments]);

  const counts = useMemo(() => {
    return {
      UNSUBMITTED: deptRows.filter((r) => r.effectiveStatus === 'UNSUBMITTED' || r.effectiveStatus === 'DRAFT').length,
      SUBMITTED: deptRows.filter((r) => r.effectiveStatus === 'SUBMITTED').length,
      APPROVED: deptRows.filter((r) => r.effectiveStatus === 'APPROVED').length,
      REVISION_REQUESTED: deptRows.filter((r) => r.effectiveStatus === 'REVISION_REQUESTED').length,
      REJECTED: deptRows.filter((r) => r.effectiveStatus === 'REJECTED').length
    };
  }, [deptRows]);

  const filteredRows = deptRows.filter((r) => {
    if (statusFilter === 'ALL') return true;
    if (statusFilter === 'UNSUBMITTED') return r.effectiveStatus === 'UNSUBMITTED' || r.effectiveStatus === 'DRAFT';
    return r.effectiveStatus === statusFilter;
  });

  const activeRow = deptRows.find((r) => r.dept === selectedDept) || deptRows[0];

  const statusBadge = (st: 'UNSUBMITTED' | WeeklySubmissionStatus) => {
    switch (st) {
      case 'SUBMITTED':
        return { label: 'Đã gửi – Chờ duyệt', cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' };
      case 'APPROVED':
        return { label: 'Đã duyệt', cls: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' };
      case 'REVISION_REQUESTED':
        return { label: 'Yêu cầu chỉnh sửa', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FDBA74]' };
      case 'REJECTED':
        return { label: 'Đã từ chối', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' };
      default:
        return { label: 'Chưa gửi lịch', cls: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]' };
    }
  };

  const handleConfirmReasonModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal || !activeWeekObj) return;
    if (!actionReason.trim()) {
      setActionError('Vui lòng nhập lý do cụ thể trước khi xác nhận.');
      return;
    }
    if (actionModal.mode === 'UNLOCK') {
      onUnlockWeekly({
        department: actionModal.department,
        weekNumber: activeWeekObj.weekNum,
        year: activeWeekObj.year,
        reason: actionReason.trim()
      });
      setToastMsg(`Đã mở khóa lịch tuần ${activeWeekObj.weekNum} cho Khoa ${actionModal.department}.`);
    } else {
      onReviewWeekly({
        department: actionModal.department,
        weekNumber: activeWeekObj.weekNum,
        year: activeWeekObj.year,
        rangeStr: activeWeekObj.rangeStr,
        month: selectedMonth,
        decision: actionModal.mode,
        reason: actionReason.trim()
      });
      setToastMsg(`Đã cập nhật trạng thái lịch tuần ${activeWeekObj.weekNum} cho Khoa ${actionModal.department}.`);
    }
    setActionModal(null);
    setActionReason('');
    setActionError(null);
  };

  const handleExportDept = (format: 'xlsx' | 'pdf', scope: 'DEPARTMENT' | 'HOSPITAL' | 'APPROVED_ONLY') => {
    if (!activeWeekObj) return;
    const opts = {
      scope,
      targetDepartment: scope === 'DEPARTMENT' ? activeRow?.dept : undefined,
      hospitalName,
      selectedMonth,
      weekNumber: activeWeekObj.weekNum,
      rangeStr: activeWeekObj.rangeStr,
      weekDays,
      departmentSchedules,
      staffList,
      weeklySubmissions,
      exportedBy: currentUser.fullName
    };
    const res = format === 'xlsx' ? exportWeeklyToXlsx(opts) : exportWeeklyToPdf(opts);
    setToastMsg(res.message);
  };

  return (
    <div className="his-card overflow-hidden">
      {/* Header */}
      <div className="bg-[#172B4D] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#0F213E]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#00A6A6] flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold uppercase tracking-wide">
              Duyệt Lịch Làm Việc Các Khoa Theo Tuần
            </h2>
            <p className="text-[11px] text-[#CBD5E1] font-medium">
              Thẩm định nhân lực từng ngày, cảnh báo thiếu người/trùng ca trực &amp; phê duyệt chính thức ({currentRole === 'ADMIN' ? 'Admin' : 'Trưởng phòng Điều dưỡng'})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportDept('xlsx', 'HOSPITAL')}
            className="his-btn his-btn-success px-3 py-1.5 text-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Xuất toàn viện (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() => handleExportDept('pdf', 'APPROVED_ONLY')}
            className="his-btn his-btn-primary px-3 py-1.5 text-xs"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>PDF chỉ lịch đã duyệt</span>
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5 bg-[#F4F7FB] space-y-4">
        {toastMsg && (
          <div className="p-2.5 bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg text-xs text-[#15803D] font-semibold flex items-center justify-between">
            <span>{toastMsg}</span>
            <button type="button" onClick={() => setToastMsg(null)} className="text-[#15803D] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Month & Week Selector */}
        <div className="bg-white border border-[#DCE4EE] rounded-xl p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-bold text-[#172B4D] uppercase">Tháng:</span>
              <MonthSelector selectedMonth={selectedMonth} onChangeMonth={onChangeMonth} />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold border cursor-pointer ${
                  statusFilter === 'ALL' ? 'bg-[#172B4D] text-white border-[#172B4D]' : 'bg-white text-[#475569] border-[#DCE4EE]'
                }`}
              >
                Tất cả ({deptRows.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('SUBMITTED')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold border cursor-pointer ${
                  statusFilter === 'SUBMITTED' ? 'bg-[#D97706] text-white border-[#D97706]' : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                }`}
              >
                Chờ duyệt ({counts.SUBMITTED})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('APPROVED')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold border cursor-pointer ${
                  statusFilter === 'APPROVED' ? 'bg-[#16A34A] text-white border-[#16A34A]' : 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                }`}
              >
                Đã duyệt ({counts.APPROVED})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('UNSUBMITTED')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold border cursor-pointer ${
                  statusFilter === 'UNSUBMITTED' ? 'bg-[#475569] text-white border-[#475569]' : 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
                }`}
              >
                Chưa gửi ({counts.UNSUBMITTED})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('REVISION_REQUESTED')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold border cursor-pointer ${
                  statusFilter === 'REVISION_REQUESTED' ? 'bg-[#EA580C] text-white border-[#EA580C]' : 'bg-[#FFF7ED] text-[#C2410C] border-[#FDBA74]'
                }`}
              >
                Cần sửa ({counts.REVISION_REQUESTED})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto p-1 bg-[#EFF3F8] border border-[#DCE4EE] rounded-lg">
            {weeks.map((w) => (
              <button
                key={w.weekNum}
                type="button"
                onClick={() => setSelectedWeekNum(w.weekNum)}
                className={`h-8 px-3 text-xs font-bold rounded-md shrink-0 whitespace-nowrap cursor-pointer border ${
                  selectedWeekNum === w.weekNum
                    ? 'bg-[#1677FF] text-white border-[#1677FF]'
                    : 'bg-white text-[#475569] border-[#DCE4EE] hover:bg-[#EFF6FF]'
                }`}
              >
                Tuần {w.weekNum} <span className="text-[10.5px] opacity-85">({w.rangeStr})</span>
              </button>
            ))}
          </div>
        </div>

        {/* Split Overview & Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Departments list */}
          <div className="lg:col-span-5 bg-white border border-[#DCE4EE] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F8FAFC] border-b border-[#DCE4EE] font-bold text-xs text-[#172B4D] uppercase">
              Danh sách các khoa — Tuần {activeWeekObj?.weekNum}
            </div>
            <div className="divide-y divide-[#DCE4EE]">
              {filteredRows.map((row) => {
                const badge = statusBadge(row.effectiveStatus);
                const isSelected = activeRow?.dept === row.dept;
                return (
                  <div
                    key={row.dept}
                    onClick={() => setSelectedDept(row.dept)}
                    className={`p-3.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EFF6FF] border-l-4 border-l-[#1677FF]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-[#172B4D]">
                        Khoa {row.dept} ({row.analysis.activeStaffCount} NS)
                      </span>
                      <span className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                      {row.analysis.understaffedDays.length > 0 ? (
                        <span className="text-[#C2410C] font-semibold flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Thiếu nhân lực {row.analysis.understaffedDays.length} ngày
                        </span>
                      ) : (
                        <span className="text-[#15803D] font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Đủ định mức ngày
                        </span>
                      )}
                      {row.analysis.conflictWarnings.length > 0 && (
                        <span className="text-[#DC2626] font-semibold">
                          • {row.analysis.conflictWarnings.length} cảnh báo ca liên tiếp
                        </span>
                      )}
                    </div>
                    {row.sub?.submittedAt && (
                      <p className="text-[10.5px] text-[#64748B] mt-1 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Gửi lúc {new Date(row.sub.submittedAt).toLocaleString('vi-VN')} ({row.sub.submittedBy})
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Department Weekly Detail & Approval Actions */}
          <div className="lg:col-span-7 bg-white border border-[#DCE4EE] rounded-xl overflow-hidden flex flex-col">
            {activeRow ? (
              <>
                <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#DCE4EE] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-[#172B4D] uppercase flex items-center gap-1.5">
                      <Eye className="w-4 h-4 text-[#1677FF]" />
                      <span>Chi tiết lịch Khoa {activeRow.dept} — Tuần {activeWeekObj?.weekNum}</span>
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Khoảng thời gian: {activeWeekObj?.rangeStr} • Trạng thái: <strong>{statusBadge(activeRow.effectiveStatus).label}</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExportDept('xlsx', 'DEPARTMENT')}
                      className="his-btn his-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A34A]" />
                      <span>.xlsx khoa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportDept('pdf', 'DEPARTMENT')}
                      className="his-btn his-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#1677FF]" />
                      <span>PDF khoa</span>
                    </button>
                  </div>
                </div>

                {/* Warnings & Feedback */}
                <div className="p-3.5 space-y-2.5 border-b border-[#DCE4EE] bg-white">
                  {activeRow.analysis.understaffedDays.length > 0 && (
                    <div className="p-2.5 bg-[#FFF7ED] border border-[#FDBA74] rounded-lg text-[11px] text-[#9A3412]">
                      <strong>Cảnh báo thiếu nhân lực đi làm:</strong> {activeRow.analysis.understaffedDays.join(' | ')}
                    </div>
                  )}
                  {activeRow.analysis.conflictWarnings.length > 0 && (
                    <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-[11px] text-[#991B1B]">
                      <strong>Cảnh báo ca trực liên tiếp:</strong>{' '}
                      {activeRow.analysis.conflictWarnings.map((c) => `${c.staffName} (${c.dayLabel}: ${c.message})`).join('; ')}
                    </div>
                  )}
                  {(activeRow.sub?.revisionReason || activeRow.sub?.feedback) && (
                    <div className="p-2.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg text-[11px] text-[#1E3A8A]">
                      <strong>Ghi chú/Lý do phản hồi gần nhất ({activeRow.sub.reviewedBy}):</strong>{' '}
                      {activeRow.sub.revisionReason || activeRow.sub.feedback}
                    </div>
                  )}
                </div>

                {/* Weekly Grid Table */}
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-center border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#172B4D] text-white text-[10.5px]">
                        <th className="py-2 px-2 text-left">Họ và tên</th>
                        <th className="py-2 px-2">CM</th>
                        {weekDays.map((d) => (
                          <th key={d.dateStr} className="py-1.5 px-1.5">
                            <div>{d.label}</div>
                            <div className="text-[9.5px] text-[#CBD5E1]">{d.shortDayName}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE4EE]">
                      {(staffList[activeRow.dept] || [])
                        .filter((s) => s.status !== 'INACTIVE')
                        .map((st) => (
                          <tr key={st.id} className={st.isChief ? 'bg-[#FFF5F7]' : 'bg-white'}>
                            <td className="py-1.5 px-2.5 text-left font-bold text-[#172B4D] whitespace-nowrap">
                              {st.name} {st.isChief && <span className="text-[10px] text-[#9F1239]">(Trưởng)</span>}
                            </td>
                            <td className="py-1.5 px-2 text-[#475569] font-semibold">{getShortMajor(st.major)}</td>
                            {weekDays.map((d) => {
                              const code = getStaffCodeForDay(
                                departmentSchedules,
                                activeRow.dept,
                                st.id,
                                d.targetMonth,
                                d.targetDayKey
                              );
                              return (
                                <td key={d.dateStr} className="py-1.5 px-1 font-bold">
                                  <span
                                    className={`inline-block min-w-[24px] px-1 py-0.5 rounded text-[11px] ${
                                      code === '0' || code === 'O'
                                        ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                        : code === 'Đ' || code === 'T'
                                          ? 'bg-[#1E293B] text-white'
                                          : code === 'X'
                                            ? 'bg-[#ECFDF5] text-[#15803D]'
                                            : code === 'P'
                                              ? 'bg-[#FDF2F8] text-[#BE185D]'
                                              : 'text-[#64748B]'
                                    }`}
                                  >
                                    {code || '—'}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      <tr className="bg-[#F0FDFA] font-bold text-[#0F766E]">
                        <td colSpan={2} className="py-2 px-2.5 text-left">
                          Tổng nhân lực đi làm
                        </td>
                        {weekDays.map((d) => (
                          <td key={d.dateStr} className="py-2 px-1 tabular-nums">
                            {activeRow.analysis.dailyWorkingCounts[d.dateStr] || 0}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Action Footer */}
                <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#DCE4EE] flex flex-wrap items-center justify-end gap-2">
                  {activeRow.effectiveStatus === 'APPROVED' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActionReason('');
                        setActionError(null);
                        setActionModal({ mode: 'UNLOCK', department: activeRow.dept });
                      }}
                      className="his-btn bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] px-3.5 py-2 text-xs"
                    >
                      <LockOpen className="w-4 h-4" />
                      <span>Mở khóa để chỉnh sửa sau duyệt</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setActionReason('');
                          setActionError(null);
                          setActionModal({ mode: 'REVISION_REQUESTED', department: activeRow.dept });
                        }}
                        className="his-btn bg-[#FFF7ED] hover:bg-[#FFEDD5] text-[#C2410C] border border-[#FDBA74] px-3.5 py-2 text-xs"
                      >
                        <Edit3 className="w-4 h-4" />
                        <span>Yêu cầu chỉnh sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActionReason('');
                          setActionError(null);
                          setActionModal({ mode: 'REJECTED', department: activeRow.dept });
                        }}
                        className="his-btn his-btn-danger px-3.5 py-2 text-xs"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Từ chối</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!activeWeekObj) return;
                          onReviewWeekly({
                            department: activeRow.dept,
                            weekNumber: activeWeekObj.weekNum,
                            year: activeWeekObj.year,
                            rangeStr: activeWeekObj.rangeStr,
                            month: selectedMonth,
                            decision: 'APPROVED'
                          });
                          setToastMsg(`Đã phê duyệt lịch tuần ${activeWeekObj.weekNum} của Khoa ${activeRow.dept}.`);
                        }}
                        className="his-btn his-btn-success px-4 py-2 text-xs"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Phê duyệt lịch tuần</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-[#64748B]">Chọn một khoa để xem chi tiết lịch tuần.</div>
            )}
          </div>
        </div>
      </div>

      {/* Mandatory Reason Modal (Revision / Reject / Unlock) */}
      {actionModal && (
        <div className="his-modal-backdrop fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white flex items-center justify-between border-b border-[#0F213E]">
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                {actionModal.mode === 'UNLOCK'
                  ? `Mở khóa lịch đã duyệt — Khoa ${actionModal.department}`
                  : actionModal.mode === 'REVISION_REQUESTED'
                    ? `Yêu cầu chỉnh sửa — Khoa ${actionModal.department}`
                    : `Từ chối lịch tuần — Khoa ${actionModal.department}`}
              </h3>
              <button type="button" onClick={() => setActionModal(null)} className="text-[#CBD5E1] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmReasonModal} className="p-5 space-y-3 text-xs bg-white">
              <p className="text-[#475569]">
                {actionModal.mode === 'UNLOCK'
                  ? 'Thao tác mở khóa sau duyệt sẽ được ghi vào Lịch sử hoạt động để đảm bảo minh bạch.'
                  : 'Vui lòng ghi rõ nội dung/lý do để Điều dưỡng trưởng khoa tiếp nhận và chỉnh sửa kịp thời.'}
              </p>
              <textarea
                rows={4}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Nhập lý do bắt buộc..."
                className="his-input w-full p-2.5 text-xs"
                autoFocus
              />
              {actionError && (
                <div className="p-2 bg-[#FEF2F2] border border-[#FECACA] rounded text-[#B91C1C] font-semibold">
                  {actionError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-[#DCE4EE]">
                <button type="button" onClick={() => setActionModal(null)} className="his-btn his-btn-secondary px-3.5 py-2 text-xs">
                  Hủy
                </button>
                <button
                  type="submit"
                  className={`his-btn px-4 py-2 text-xs ${actionModal.mode === 'REJECTED' ? 'his-btn-danger' : 'his-btn-primary'}`}
                >
                  Xác nhận
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
