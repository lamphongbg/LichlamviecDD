import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  Department,
  DepartmentSchedule,
  ScheduleCode,
  Staff,
  WeeklyStaffStats,
  WeeklySubmission
} from '../types';
import { getShortMajor, calculateWeeklyStaffStats, ensureStatsWithItems } from './ExcelExporter';
import { getVietnameseHoliday, HolidayInfo } from '../initialData';

export interface WeekDisplayDay {
  dateStr: string;
  label: string;
  dayIndex: number;
  dayName: string;
  shortDayName: string;
  isSunday: boolean;
  isCurrentMonth: boolean;
  targetMonth: string;
  targetDayKey: string;
  fullDateStr: string; // DD/MM/YYYY
  holiday?: HolidayInfo | null;
}

export function getISOWeekForDateObj(date: Date): number {
  const tempDate = new Date(date.getTime());
  tempDate.setHours(0, 0, 0, 0);
  tempDate.setDate(tempDate.getDate() + 3 - ((tempDate.getDay() + 6) % 7));
  const week1 = new Date(tempDate.getFullYear(), 0, 4);
  return 1 + Math.round(((tempDate.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
}

export function getMondayOfISOWeekDate(week: number, year: number): Date {
  const simple = new Date(year, 0, 4);
  const dayOfWeek = simple.getDay();
  const isoDay = dayOfWeek === 0 ? 7 : dayOfWeek;
  const mondayOfWeek1 = new Date(simple.getTime() - (isoDay - 1) * 24 * 60 * 60 * 1000);
  return new Date(mondayOfWeek1.getTime() + (week - 1) * 7 * 24 * 60 * 60 * 1000);
}

export function getWeekDisplayDays(weekNum: number, year: number, selectedMonthStr: string): WeekDisplayDay[] {
  const monday = getMondayOfISOWeekDate(weekNum, year);
  const dayNames = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const shortDayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const [monYear, monMonth] = selectedMonthStr.split('-').map(Number);

  const result: WeekDisplayDay[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getTime() + i * 24 * 60 * 60 * 1000);
    const dayYear = d.getFullYear();
    const dayMonth = d.getMonth() + 1;
    const dayDate = d.getDate();
    const dayIndex = d.getDay();
    const isCurrentMonth = dayYear === monYear && dayMonth === monMonth;
    const mmStr = dayMonth < 10 ? `0${dayMonth}` : `${dayMonth}`;
    const ddStr = dayDate < 10 ? `0${dayDate}` : `${dayDate}`;
    const targetMonth = `${dayYear}-${mmStr}`;
    const targetDayKey = ddStr;

    result.push({
      dateStr: isCurrentMonth ? ddStr : `${dayYear}-${mmStr}-${ddStr}`,
      label: isCurrentMonth ? ddStr : `${ddStr}/${mmStr}`,
      dayIndex,
      dayName: dayNames[dayIndex],
      shortDayName: shortDayNames[dayIndex],
      isSunday: dayIndex === 0,
      isCurrentMonth,
      targetMonth,
      targetDayKey,
      fullDateStr: `${ddStr}/${mmStr}/${dayYear}`,
      holiday: getVietnameseHoliday(dayYear, dayMonth, dayDate)
    });
  }
  return result;
}

export function getWeeksInMonthList(selectedMonth: string): { weekNum: number; rangeStr: string; year: number }[] {
  const [year, month] = selectedMonth.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const weeksSet = new Set<number>();
  for (let i = 1; i <= daysInMonth; i++) {
    weeksSet.add(getISOWeekForDateObj(new Date(year, month - 1, i)));
  }
  return Array.from(weeksSet)
    .sort((a, b) => a - b)
    .map((weekNum) => {
      const monday = getMondayOfISOWeekDate(weekNum, year);
      const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000);
      const fmt = (dt: Date) =>
        `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
      return { weekNum, rangeStr: `${fmt(monday)} - ${fmt(sunday)}`, year };
    });
}

export function getStaffCodeForDay(
  departmentSchedules: DepartmentSchedule[],
  dept: Department,
  staffId: string,
  targetMonth: string,
  targetDayKey: string
): ScheduleCode {
  const deptSche = departmentSchedules.find((s) => s.department === dept && s.month === targetMonth);
  const staffSche = deptSche?.schedules.find((sc) => sc.staffId === staffId);
  return (staffSche?.schedule?.[targetDayKey] || '') as ScheduleCode;
}

export interface WeeklyAnalysisResult {
  dailyWorkingCounts: Record<string, number>;
  dailyOnCallCounts: Record<string, number>;
  understaffedDays: string[];
  conflictWarnings: { staffName: string; dayLabel: string; message: string }[];
  totalAssignedCells: number;
  activeStaffCount: number;
}

export function analyzeWeeklyDepartmentSchedule(
  dept: Department,
  weekDays: WeekDisplayDay[],
  departmentSchedules: DepartmentSchedule[],
  staffList: Record<string, Staff[]>
): WeeklyAnalysisResult {
  const staffs = (staffList[dept] || []).filter((s) => s.status !== 'INACTIVE');
  const minThreshold = dept === 'YHCT - PHCN' || dept === 'LCK' ? 3 : 1;

  const dailyWorkingCounts: Record<string, number> = {};
  const dailyOnCallCounts: Record<string, number> = {};
  const understaffedDays: string[] = [];
  const conflictWarnings: { staffName: string; dayLabel: string; message: string }[] = [];
  let totalAssignedCells = 0;

  weekDays.forEach((d) => {
    let work = 0;
    let onCall = 0;
    staffs.forEach((st) => {
      const code = getStaffCodeForDay(departmentSchedules, dept, st.id, d.targetMonth, d.targetDayKey);
      if (code) totalAssignedCells++;
      if (code === 'X' || code === 'Đ' || code === 'T') work += 1;
      else if (code === 'X/2' || code === 'S' || code === 'C') work += 0.5;
      if (code === 'Đ' || code === 'T') onCall += 1;
    });
    dailyWorkingCounts[d.dateStr] = work;
    dailyOnCallCounts[d.dateStr] = onCall;
    if (work < minThreshold) {
      understaffedDays.push(`${d.shortDayName} (${d.fullDateStr.slice(0, 5)}): ${work}/${minThreshold} người`);
    }
  });

  // Check consecutive heavy shifts (e.g., T followed immediately by T or X)
  staffs.forEach((st) => {
    for (let i = 0; i < weekDays.length - 1; i++) {
      const d1 = weekDays[i];
      const d2 = weekDays[i + 1];
      const c1 = getStaffCodeForDay(departmentSchedules, dept, st.id, d1.targetMonth, d1.targetDayKey);
      const c2 = getStaffCodeForDay(departmentSchedules, dept, st.id, d2.targetMonth, d2.targetDayKey);
      if (c1 === 'T' && (c2 === 'T' || c2 === 'Đ')) {
        conflictWarnings.push({
          staffName: st.name,
          dayLabel: `${d1.fullDateStr.slice(0, 5)} -> ${d2.fullDateStr.slice(0, 5)}`,
          message: `Trực 24h (${c1}) liên tiếp ca trực (${c2}) không có ngày nghỉ bù`
        });
      } else if (c1 === 'Đ' && c2 === 'Đ') {
        conflictWarnings.push({
          staffName: st.name,
          dayLabel: `${d1.fullDateStr.slice(0, 5)} -> ${d2.fullDateStr.slice(0, 5)}`,
          message: `Trực đêm (Đ) 2 đêm liên tiếp`
        });
      }
    }
  });

  return {
    dailyWorkingCounts,
    dailyOnCallCounts,
    understaffedDays,
    conflictWarnings,
    totalAssignedCells,
    activeStaffCount: staffs.length
  };
}

export type WeeklyExportScope = 'HOSPITAL' | 'DEPARTMENT' | 'SUMMARY' | 'APPROVED_ONLY';

export interface WeeklyExportOptions {
  scope: WeeklyExportScope;
  targetDepartment?: Department;
  hospitalName?: string;
  selectedMonth: string;
  weekNumber: number;
  rangeStr: string;
  weekDays: WeekDisplayDay[];
  departmentSchedules: DepartmentSchedule[];
  staffList: Record<string, Staff[]>;
  weeklySubmissions: WeeklySubmission[];
  statsOverride?: WeeklyStaffStats;
  exportedBy?: string;
  paperSize?: 'a4' | 'a3';
  orientation?: 'landscape' | 'portrait';
}

function getExportDepartments(opts: WeeklyExportOptions): Department[] {
  const allDepts = Object.keys(opts.staffList);
  const yearPart = opts.selectedMonth.split('-')[0];
  const weekKeyPadded = `${yearPart}-W${String(opts.weekNumber).padStart(2, '0')}`;
  const weekKeyRaw = `${yearPart}-W${opts.weekNumber}`;
  if (opts.scope === 'DEPARTMENT' && opts.targetDepartment) {
    return allDepts.filter((d) => d === opts.targetDepartment);
  }
  if (opts.scope === 'APPROVED_ONLY') {
    return allDepts.filter((dept) => {
      const sub = opts.weeklySubmissions.find(
        (w) => (w.weekKey === weekKeyPadded || w.weekKey === weekKeyRaw) && w.department === dept
      );
      if (sub) return sub.status === 'APPROVED';
      const monthSche = opts.departmentSchedules.find((s) => s.department === dept && s.month === opts.selectedMonth);
      return monthSche?.status === 'APPROVED';
    });
  }
  return allDepts;
}

function getSubmissionMetaForDept(
  dept: Department,
  opts: WeeklyExportOptions
): { statusLabel: string; creator: string; approver: string } {
  const yearPart = opts.selectedMonth.split('-')[0];
  const weekKeyPadded = `${yearPart}-W${String(opts.weekNumber).padStart(2, '0')}`;
  const weekKeyRaw = `${yearPart}-W${opts.weekNumber}`;
  const sub = opts.weeklySubmissions.find(
    (w) => (w.weekKey === weekKeyPadded || w.weekKey === weekKeyRaw) && w.department === dept
  );
  const statusMap: Record<string, string> = {
    DRAFT: 'Bản nháp',
    SUBMITTED: 'Đã gửi – Chờ duyệt',
    APPROVED: 'Đã phê duyệt',
    REVISION_REQUESTED: 'Yêu cầu chỉnh sửa',
    REJECTED: 'Đã từ chối'
  };
  return {
    statusLabel: sub ? statusMap[sub.status] || sub.status : 'Chưa gửi lịch',
    creator: sub?.submittedBy || opts.staffList[dept]?.find((s) => s.isChief)?.name || 'Điều dưỡng trưởng',
    approver: sub?.reviewedBy || (sub?.status === 'APPROVED' ? 'Phòng Điều dưỡng' : 'Chưa duyệt')
  };
}

function countWeeklyWorkdays(codes: ScheduleCode[]): { work: number; leaves: number } {
  let work = 0;
  let leaves = 0;
  codes.forEach((c) => {
    if (c === 'X' || c === 'Đ' || c === 'T') work += 1;
    else if (c === 'X/2' || c === 'S' || c === 'C') work += 0.5;
    else if (c === 'P') leaves += 1;
  });
  return { work, leaves };
}

// ============================================================================
// 1. REAL EDITABLE .XLSX EXPORT
// ============================================================================
export function exportWeeklyToXlsx(opts: WeeklyExportOptions): { ok: boolean; message: string } {
  const depts = getExportDepartments(opts);
  if (depts.length === 0) {
    return { ok: false, message: 'Không có khoa nào phù hợp với phạm vi xuất đã chọn (VD: Chưa có lịch đã duyệt).' };
  }

  const wb = XLSX.utils.book_new();
  const nowStr = new Date().toLocaleString('vi-VN');
  const hospitalTitle = (opts.hospitalName || 'BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG').toUpperCase();
  const stats = ensureStatsWithItems(opts.statsOverride || calculateWeeklyStaffStats(opts.staffList));

  if (opts.scope === 'SUMMARY') {
    const aoa: any[][] = [
      [hospitalTitle],
      ['BÁO CÁO TỔNG HỢP NHÂN LỰC LÀM VIỆC TUẦN'],
      [`Tuần ${opts.weekNumber} (${opts.rangeStr}) — Tháng ${opts.selectedMonth.split('-')[1]}/${opts.selectedMonth.split('-')[0]}`],
      [`Người xuất: ${opts.exportedBy || 'Hệ thống'} | Thời gian xuất: ${nowStr}`],
      [],
      ['STT', 'Khoa / Phòng', 'Tổng nhân sự', 'Đang hoạt động', 'Trạng thái duyệt tuần', 'Người lập', 'Người duyệt', ...opts.weekDays.map((d) => `${d.shortDayName} (${d.label})`), 'Ghi chú thiếu nhân lực']
    ];

    depts.forEach((dept, idx) => {
      const staffs = opts.staffList[dept] || [];
      const active = staffs.filter((s) => s.status !== 'INACTIVE');
      const analysis = analyzeWeeklyDepartmentSchedule(dept, opts.weekDays, opts.departmentSchedules, opts.staffList);
      const meta = getSubmissionMetaForDept(dept, opts);
      aoa.push([
        idx + 1,
        dept,
        staffs.length,
        active.length,
        meta.statusLabel,
        meta.creator,
        meta.approver,
        ...opts.weekDays.map((d) => analysis.dailyWorkingCounts[d.dateStr] || 0),
        analysis.understaffedDays.length > 0 ? analysis.understaffedDays.join('; ') : 'Đạt chuẩn'
      ]);
    });

    aoa.push([]);
    aoa.push([`Tổng hợp chuyên môn toàn viện: Tổng ${stats.totalStaffs} người | Điều dưỡng: ${stats.totalNurses} | KTV: ${stats.totalTechs} | Y sỹ & khác: ${stats.totalOthers}`]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 14 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 14 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 14 } },
      { s: { r: 3, c: 0 }, e: { r: 3, c: 14 } }
    ];
    ws['!cols'] = [
      { wch: 6 },
      { wch: 22 },
      { wch: 13 },
      { wch: 14 },
      { wch: 20 },
      { wch: 20 },
      { wch: 20 },
      ...opts.weekDays.map(() => ({ wch: 11 })),
      { wch: 32 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, `TongHop_Tuan${opts.weekNumber}`);
    XLSX.writeFile(wb, `Tong_Hop_Nhan_Luc_Tuan_${opts.weekNumber}_${opts.selectedMonth}.xlsx`);
    return { ok: true, message: 'Đã xuất file Excel (.xlsx) tổng hợp nhân lực tuần thành công.' };
  }

  // Detail Weekly Schedule (.xlsx)
  const colCount = 6 + opts.weekDays.length + 2;
  const lastCol = colCount - 1;
  const scopeTitle =
    opts.scope === 'DEPARTMENT'
      ? `KHOA/PHÒNG: ${opts.targetDepartment}`
      : opts.scope === 'APPROVED_ONLY'
        ? 'PHẠM VI: CHỈ CÁC LỊCH ĐÃ PHÊ DUYỆT'
        : 'PHẠM VI: TOÀN VIỆN';

  const singleMeta =
    depts.length === 1
      ? getSubmissionMetaForDept(depts[0], opts)
      : {
          statusLabel: opts.scope === 'APPROVED_ONLY' ? 'Đã phê duyệt' : 'Tổng hợp nhiều khoa',
          creator: opts.exportedBy || 'Phòng Điều dưỡng',
          approver: 'Trưởng phòng Điều dưỡng'
        };

  const aoa: any[][] = [
    [hospitalTitle],
    ['LỊCH LÀM VIỆC TUẦN'],
    [`Tuần ${opts.weekNumber} (${opts.rangeStr}) — ${scopeTitle}`],
    [`Trạng thái: ${singleMeta.statusLabel} | Người lập: ${singleMeta.creator} | Người duyệt: ${singleMeta.approver} | Xuất lúc: ${nowStr}`],
    []
  ];

  const headerRow = [
    'STT',
    'Mã NV',
    'Khoa / Phòng',
    'Họ và Tên',
    'Chức danh / CM',
    'Chức vụ',
    ...opts.weekDays.map((d) => `${d.shortDayName} (${d.label})`),
    'Công tuần',
    'Phép (P)'
  ];
  aoa.push(headerRow);

  let stt = 1;
  depts.forEach((dept) => {
    const staffs = (opts.staffList[dept] || []).filter((s) => s.status !== 'INACTIVE');
    const deptMeta = getSubmissionMetaForDept(dept, opts);
    aoa.push([`Khoa ${dept} (${staffs.length} nhân sự) — ${deptMeta.statusLabel} (Duyệt: ${deptMeta.approver})`]);

    staffs.forEach((st) => {
      const codes = opts.weekDays.map((d) =>
        getStaffCodeForDay(opts.departmentSchedules, dept, st.id, d.targetMonth, d.targetDayKey)
      );
      const { work, leaves } = countWeeklyWorkdays(codes);
      aoa.push([
        stt++,
        st.employeeCode || st.id,
        dept,
        st.name,
        getShortMajor(st.major),
        st.position || (st.isChief ? 'ĐD Trưởng' : 'Điều dưỡng / NVYT'),
        ...codes.map((c) => c || ''),
        work,
        leaves
      ]);
    });

    // Daily working headcount footer for department
    const analysis = analyzeWeeklyDepartmentSchedule(dept, opts.weekDays, opts.departmentSchedules, opts.staffList);
    aoa.push([
      '',
      '',
      dept,
      'Tổng nhân lực đi làm / ngày',
      '',
      '',
      ...opts.weekDays.map((d) => analysis.dailyWorkingCounts[d.dateStr] || 0),
      '',
      ''
    ]);
  });

  aoa.push([]);
  aoa.push(['', 'NGƯỜI LẬP BIỂU', '', '', '', '', 'TRƯỞNG PHÒNG ĐIỀU DƯỠNG', '', '', '', 'BAN GIÁM ĐỐC DUYỆT']);
  aoa.push(['', '(Ký, ghi rõ họ tên)', '', '', '', '', '(Ký, ghi rõ họ tên)', '', '', '', '(Ký, đóng dấu)']);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastCol } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: lastCol } }
  ];
  ws['!cols'] = [
    { wch: 5 },
    { wch: 13 },
    { wch: 18 },
    { wch: 24 },
    { wch: 14 },
    { wch: 18 },
    ...opts.weekDays.map(() => ({ wch: 10 })),
    { wch: 10 },
    { wch: 10 }
  ];

  XLSX.utils.book_append_sheet(wb, ws, `Lich_Tuan_${opts.weekNumber}`);
  const fileSuffix =
    opts.scope === 'DEPARTMENT' && opts.targetDepartment
      ? opts.targetDepartment.replace(/[^\w\d]+/g, '_')
      : opts.scope === 'APPROVED_ONLY'
        ? 'DaDuyet'
        : 'ToanVien';
  XLSX.writeFile(wb, `Lich_Lam_Viec_Tuan_${opts.weekNumber}_${fileSuffix}.xlsx`);
  return { ok: true, message: 'Đã xuất file Excel (.xlsx) chỉnh sửa được thành công.' };
}

// ============================================================================
// 2. VIETNAMESE SAFE MULTI-PAGE PDF EXPORT (CANVAS -> jsPDF, ZERO window.open)
// ============================================================================
interface PdfRowItem {
  kind: 'DEPT_BANNER' | 'STAFF' | 'DEPT_TOTAL';
  cells: string[];
  highlightChief?: boolean;
  bannerText?: string;
}

export function exportWeeklyToPdf(opts: WeeklyExportOptions): { ok: boolean; message: string } {
  const depts = getExportDepartments(opts);
  if (depts.length === 0) {
    return { ok: false, message: 'Không có khoa nào phù hợp với phạm vi xuất PDF đã chọn.' };
  }

  const paper = opts.paperSize || 'a4';
  const orientation = opts.orientation || 'landscape';
  const pdf = new jsPDF({ orientation, unit: 'mm', format: paper });
  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();

  // Render high-DPI pages (150 DPI equivalent -> ~1754x1240 for A4 landscape)
  const scaleFactor = 6; // mm -> px
  const canvasW = Math.round(pageWidthMm * scaleFactor);
  const canvasH = Math.round(pageHeightMm * scaleFactor);
  const marginX = 48;
  const marginY = 44;
  const contentW = canvasW - marginX * 2;

  const hospitalTitle = (opts.hospitalName || 'BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG').toUpperCase();
  const nowStr = new Date().toLocaleString('vi-VN');
  const scopeLabel =
    opts.scope === 'DEPARTMENT'
      ? `Khoa / Phòng: ${opts.targetDepartment}`
      : opts.scope === 'SUMMARY'
        ? 'Báo cáo Tổng hợp Nhân lực Tuần'
        : opts.scope === 'APPROVED_ONLY'
          ? 'Chỉ các lịch đã phê duyệt'
          : 'Toàn bệnh viện';

  const singleMeta =
    depts.length === 1
      ? getSubmissionMetaForDept(depts[0], opts)
      : {
          statusLabel: opts.scope === 'APPROVED_ONLY' ? 'Đã phê duyệt' : 'Theo trạng thái từng khoa',
          creator: opts.exportedBy || 'Phòng Điều dưỡng',
          approver: 'Trưởng phòng Điều dưỡng'
        };

  // Build table columns and rows
  const isSummary = opts.scope === 'SUMMARY';
  const headers = isSummary
    ? ['STT', 'Khoa / Phòng', 'Tổng NS', 'Trạng thái', 'Người duyệt', ...opts.weekDays.map((d) => `${d.shortDayName}\n${d.label}`)]
    : ['STT', 'Khoa/Phòng', 'Họ và Tên', 'Chuyên môn', ...opts.weekDays.map((d) => `${d.shortDayName}\n${d.label}`), 'Công', 'Phép'];

  const colRatios = isSummary
    ? [0.05, 0.22, 0.08, 0.16, 0.14, ...opts.weekDays.map(() => 0.35 / opts.weekDays.length)]
    : [0.045, 0.125, 0.20, 0.10, ...opts.weekDays.map(() => 0.41 / opts.weekDays.length), 0.06, 0.06];
  const colWidths = colRatios.map((r) => r * contentW);

  const rows: PdfRowItem[] = [];
  let stt = 1;

  if (isSummary) {
    depts.forEach((dept, i) => {
      const activeCount = (opts.staffList[dept] || []).filter((s) => s.status !== 'INACTIVE').length;
      const analysis = analyzeWeeklyDepartmentSchedule(dept, opts.weekDays, opts.departmentSchedules, opts.staffList);
      const meta = getSubmissionMetaForDept(dept, opts);
      rows.push({
        kind: 'STAFF',
        cells: [
          String(i + 1),
          dept,
          String(activeCount),
          meta.statusLabel,
          meta.approver,
          ...opts.weekDays.map((d) => String(analysis.dailyWorkingCounts[d.dateStr] || 0))
        ]
      });
    });
  } else {
    depts.forEach((dept) => {
      const staffs = (opts.staffList[dept] || []).filter((s) => s.status !== 'INACTIVE');
      const meta = getSubmissionMetaForDept(dept, opts);
      rows.push({
        kind: 'DEPT_BANNER',
        cells: [],
        bannerText: `Khoa ${dept} (${staffs.length} nhân sự) — Trạng thái: ${meta.statusLabel} | Duyệt: ${meta.approver}`
      });
      staffs.forEach((st) => {
        const codes = opts.weekDays.map((d) =>
          getStaffCodeForDay(opts.departmentSchedules, dept, st.id, d.targetMonth, d.targetDayKey)
        );
        const { work, leaves } = countWeeklyWorkdays(codes);
        rows.push({
          kind: 'STAFF',
          highlightChief: !!st.isChief,
          cells: [
            String(stt++),
            dept,
            st.isChief ? `${st.name} (Trưởng)` : st.name,
            getShortMajor(st.major),
            ...codes.map((c) => c || '—'),
            String(work),
            String(leaves)
          ]
        });
      });
      const analysis = analyzeWeeklyDepartmentSchedule(dept, opts.weekDays, opts.departmentSchedules, opts.staffList);
      rows.push({
        kind: 'DEPT_TOTAL',
        cells: [
          '',
          dept,
          'Tổng đi làm / ngày',
          '',
          ...opts.weekDays.map((d) => String(analysis.dailyWorkingCounts[d.dateStr] || 0)),
          '',
          ''
        ]
      });
    });
  }

  const rowHeight = 28;
  const headerTableH = 38;
  const firstPageTopArea = 135;
  const otherPageTopArea = 65;
  const footerReserve = 90;

  // Paginate rows cleanly
  const pages: PdfRowItem[][] = [];
  let cursor = 0;
  while (cursor < rows.length || pages.length === 0) {
    const isFirst = pages.length === 0;
    const availH = canvasH - marginY * 2 - (isFirst ? firstPageTopArea : otherPageTopArea) - headerTableH - footerReserve;
    const maxRows = Math.max(5, Math.floor(availH / rowHeight));
    pages.push(rows.slice(cursor, cursor + maxRows));
    cursor += maxRows;
    if (rows.length === 0) break;
  }

  pages.forEach((pageRows, pageIdx) => {
    if (pageIdx > 0) pdf.addPage(paper, orientation);
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // White sheet background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);

    let y = marginY;

    if (pageIdx === 0) {
      ctx.fillStyle = '#172B4D';
      ctx.font = 'bold 17px "Times New Roman", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(hospitalTitle, marginX, y + 14);

      ctx.fillStyle = '#475569';
      ctx.font = '13px "Times New Roman", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`Thời gian xuất: ${nowStr}`, canvasW - marginX, y + 14);

      y += 32;
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 26px "Times New Roman", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LỊCH LÀM VIỆC TUẦN', canvasW / 2, y + 20);

      y += 32;
      ctx.fillStyle = '#1E293B';
      ctx.font = 'bold 15px "Times New Roman", Arial, sans-serif';
      ctx.fillText(`Tuần ${opts.weekNumber} (${opts.rangeStr}) — ${scopeLabel}`, canvasW / 2, y + 14);

      y += 24;
      ctx.fillStyle = '#334155';
      ctx.font = '13px "Times New Roman", Arial, sans-serif';
      ctx.fillText(
        `Trạng thái: ${singleMeta.statusLabel}  |  Người lập: ${singleMeta.creator}  |  Người duyệt: ${singleMeta.approver}`,
        canvasW / 2,
        y + 12
      );
      y += 28;
    } else {
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 14px "Times New Roman", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`LỊCH LÀM VIỆC TUẦN ${opts.weekNumber} (${opts.rangeStr}) — ${scopeLabel}`, marginX, y + 14);
      y += 34;
    }

    // Draw Table Header
    ctx.fillStyle = '#172B4D';
    ctx.fillRect(marginX, y, contentW, headerTableH);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1;
    let x = marginX;
    headers.forEach((h, idx) => {
      const w = colWidths[idx];
      ctx.strokeRect(x, y, w, headerTableH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px "Times New Roman", Arial, sans-serif';
      ctx.textAlign = 'center';
      const lines = h.split('\n');
      if (lines.length === 2) {
        ctx.fillText(lines[0], x + w / 2, y + 15);
        ctx.font = '11px "Times New Roman", Arial, sans-serif';
        ctx.fillText(lines[1], x + w / 2, y + 30);
      } else {
        ctx.fillText(h, x + w / 2, y + 23);
      }
      x += w;
    });
    y += headerTableH;

    // Draw Table Rows
    pageRows.forEach((r) => {
      if (r.kind === 'DEPT_BANNER') {
        ctx.fillStyle = '#EFF3F8';
        ctx.fillRect(marginX, y, contentW, rowHeight);
        ctx.strokeStyle = '#64748B';
        ctx.strokeRect(marginX, y, contentW, rowHeight);
        ctx.fillStyle = '#172B4D';
        ctx.font = 'bold 12.5px "Times New Roman", Arial, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(r.bannerText || '', marginX + 10, y + 18);
        y += rowHeight;
        return;
      }

      if (r.kind === 'DEPT_TOTAL') {
        ctx.fillStyle = '#F0FDFA';
      } else if (r.highlightChief) {
        ctx.fillStyle = '#FFF1F2';
      } else {
        ctx.fillStyle = '#FFFFFF';
      }
      ctx.fillRect(marginX, y, contentW, rowHeight);

      let cx = marginX;
      r.cells.forEach((val, idx) => {
        const w = colWidths[idx];
        ctx.strokeStyle = '#94A3B8';
        ctx.strokeRect(cx, y, w, rowHeight);

        const isNameCol = !isSummary ? idx === 2 : idx === 1;
        ctx.fillStyle = r.kind === 'DEPT_TOTAL' ? '#0F766E' : r.highlightChief && isNameCol ? '#9F1239' : '#0F172A';
        ctx.font = r.kind === 'DEPT_TOTAL' || r.highlightChief ? 'bold 12px "Times New Roman", Arial, sans-serif' : '12px "Times New Roman", Arial, sans-serif';

        // Highlight shift badges
        if (!isSummary && idx >= 4 && idx < 4 + opts.weekDays.length) {
          ctx.font = 'bold 12px "Times New Roman", Arial, sans-serif';
          if (val === '0' || val === 'O') ctx.fillStyle = '#B91C1C';
          else if (val === 'Đ' || val === 'T') ctx.fillStyle = '#4338CA';
          else if (val === 'X') ctx.fillStyle = '#15803D';
          else if (val === 'P') ctx.fillStyle = '#BE185D';
        }

        if (isNameCol) {
          ctx.textAlign = 'left';
          ctx.fillText(val, cx + 8, y + 18, w - 14);
        } else {
          ctx.textAlign = 'center';
          ctx.fillText(val, cx + w / 2, y + 18, w - 6);
        }
        cx += w;
      });

      y += rowHeight;
    });

    // Signatures on last page
    if (pageIdx === pages.length - 1) {
      const sigY = Math.min(y + 30, canvasH - marginY - 54);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 13px "Times New Roman", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NGƯỜI LẬP BIỂU', marginX + contentW * 0.18, sigY);
      ctx.fillText('TRƯỞNG PHÒNG ĐIỀU DƯỠNG', marginX + contentW * 0.5, sigY);
      ctx.fillText('BAN GIÁM ĐỐC DUYỆT', marginX + contentW * 0.82, sigY);

      ctx.font = 'italic 11.5px "Times New Roman", Arial, sans-serif';
      ctx.fillStyle = '#475569';
      ctx.fillText('(Ký, ghi rõ họ tên)', marginX + contentW * 0.18, sigY + 18);
      ctx.fillText('(Ký, ghi rõ họ tên)', marginX + contentW * 0.5, sigY + 18);
      ctx.fillText('(Ký, đóng dấu)', marginX + contentW * 0.82, sigY + 18);
    }

    // Page footer
    ctx.fillStyle = '#64748B';
    ctx.font = '11px "Times New Roman", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${hospitalTitle} — Hệ thống Quản lý Điều dưỡng`, marginX, canvasH - 18);
    ctx.textAlign = 'right';
    ctx.fillText(`Trang ${pageIdx + 1} / ${pages.length}`, canvasW - marginX, canvasH - 18);

    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(imgData, 'JPEG', 0, 0, pageWidthMm, pageHeightMm);
  });

  const fileSuffix =
    opts.scope === 'DEPARTMENT' && opts.targetDepartment
      ? opts.targetDepartment.replace(/[^\w\d]+/g, '_')
      : opts.scope === 'SUMMARY'
        ? 'TongHop'
        : opts.scope === 'APPROVED_ONLY'
          ? 'DaDuyet'
          : 'ToanVien';
  pdf.save(`Lich_Lam_Viec_Tuan_${opts.weekNumber}_${fileSuffix}.pdf`);
  return { ok: true, message: `Đã xuất file PDF (${paper.toUpperCase()}) thành công.` };
}
