import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Clock, Filter, LogOut,
  LayoutGrid, ListTodo, ChevronLeft, ChevronRight, AlertCircle, Bookmark,
  Download, Smartphone, Activity
} from 'lucide-react';
import { AuthUser, DepartmentSchedule, DaySchedule, ScheduleCode, Staff, GlobalUISettings } from '../types';
import { getVietnameseHoliday } from '../initialData';
import { getDefaultMonth } from './ScheduleGrid';

interface PersonalScheduleViewProps {
  currentUser: AuthUser;
  departmentSchedules: DepartmentSchedule[];
  onLogout: () => void;
  staffList: Record<string, Staff[]>;
  uiSettings?: GlobalUISettings;
}

// Map schedule codes to Vietnamese details, weights, and Win 7-safe solid light HIS colors
const SCHEDULE_META: Record<ScheduleCode, {
  label: string;
  sub: string;
  weight: number;
  bg: string;
  text: string;
  border: string;
}> = {
  'X': { label: 'Cả ngày', sub: 'Làm việc cả ngày', weight: 1.0, bg: 'bg-[#EFF6FF]', text: 'text-[#1D4ED8]', border: 'border-[#BFDBFE]' },
  'X/2': { label: 'Nửa ngày', sub: 'Làm việc 0.5 ngày', weight: 0.5, bg: 'bg-[#EEF2FF]', text: 'text-[#4338CA]', border: 'border-[#C7D2FE]' },
  'S': { label: 'Sáng', sub: 'Làm việc ca Sáng', weight: 0.5, bg: 'bg-[#F0F9FF]', text: 'text-[#0369A1]', border: 'border-[#BAE6FD]' },
  'C': { label: 'Chiều', sub: 'Làm việc ca Chiều', weight: 0.5, bg: 'bg-[#F5F3FF]', text: 'text-[#6D28D9]', border: 'border-[#DDD6FE]' },
  'Đ': { label: 'Trực đêm', sub: 'Trực đêm (12h)', weight: 1.0, bg: 'bg-[#172B4D]', text: 'text-white', border: 'border-[#0F213E]' },
  'T': { label: 'Trực 24h', sub: 'Trực liên tục 24h', weight: 1.0, bg: 'bg-[#4C1D95]', text: 'text-white', border: 'border-[#3B0764]' },
  '0': { label: 'Nghỉ', sub: 'Nghỉ ca ngày', weight: 0.0, bg: 'bg-[#F1F5F9]', text: 'text-[#64748B]', border: 'border-[#CBD5E1]' },
  'O': { label: 'Nghỉ', sub: 'Nghỉ ca ngày (O)', weight: 0.0, bg: 'bg-[#F1F5F9]', text: 'text-[#64748B]', border: 'border-[#CBD5E1]' },
  'H': { label: 'Đi học', sub: 'Đi học tập huấn', weight: 0.0, bg: 'bg-[#FFFBEB]', text: 'text-[#B45309]', border: 'border-[#FDE68A]' },
  'KL': { label: 'Không lương', sub: 'Nghỉ không lương', weight: 0.0, bg: 'bg-[#FEF2F2]', text: 'text-[#B91C1C]', border: 'border-[#FECACA]' },
  'TS': { label: 'Thai sản', sub: 'Nghỉ thai sản', weight: 0.0, bg: 'bg-[#FDF2F8]', text: 'text-[#BE185D]', border: 'border-[#FBCFE8]' },
  'P': { label: 'Phép năm', sub: 'Nghỉ phép hưởng lương', weight: 0.0, bg: 'bg-[#ECFDF5]', text: 'text-[#15803D]', border: 'border-[#BBF7D0]' },
  '': { label: 'Chưa đăng ký', sub: 'Chưa có thông tin trực', weight: 0.0, bg: 'bg-[#F8FAFC]', text: 'text-[#94A3B8]', border: 'border-[#E2E8F0]' }
};

export default function PersonalScheduleView({
  currentUser,
  departmentSchedules,
  onLogout,
  staffList,
  uiSettings
}: PersonalScheduleViewProps) {
  const [selectedMonth, setSelectedMonth] = useState(() => getDefaultMonth());
  const [viewMode, setViewMode] = useState<'TIMELINE' | 'WEEKLY'>('TIMELINE');
  const [showOnlyWorkdays, setShowOnlyWorkdays] = useState(false);

  // Active dates in selectedMonth
  const daysInMonthList = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month, 0);
    const count = date.getDate();
    return Array.from({ length: count }, (_, i) => {
      const dayNum = i + 1;
      return dayNum < 10 ? `0${dayNum}` : `${dayNum}`;
    });
  }, [selectedMonth]);

  // Find department schedule
  const activeDeptSchedule = useMemo(() => {
    return departmentSchedules.find(
      s => s.department === currentUser.department && s.month === selectedMonth
    );
  }, [departmentSchedules, currentUser.department, selectedMonth]);

  // Find this user's personal schedule
  const personalScheduleObj = useMemo(() => {
    if (!activeDeptSchedule) return null;
    return activeDeptSchedule.schedules.find(s => s.staffId === currentUser.username);
  }, [activeDeptSchedule, currentUser.username]);

  // Retrieve user major
  const staffInfo = useMemo(() => {
    const list = staffList[currentUser.department || ''] || [];
    return list.find(s => s.id === currentUser.username);
  }, [staffList, currentUser.department, currentUser.username]);

  const scheduleMap: DaySchedule = useMemo(() => {
    return personalScheduleObj?.schedule || {};
  }, [personalScheduleObj]);

  // Calculate workdays and counts
  const stats = useMemo(() => {
    let totalWorkdays = 0;
    let personalLeaves = 0;
    let unpaidLeaves = 0;
    let maternityLeaves = 0;
    let studyDays = 0;
    let totalShifts = 0;

    daysInMonthList.forEach(day => {
      const code = (scheduleMap[day] || '') as ScheduleCode;
      const meta = SCHEDULE_META[code] || SCHEDULE_META[''];
      totalWorkdays += meta.weight;

      if (meta.weight > 0) {
        totalShifts += 1;
      }

      if (code === 'P') personalLeaves++;
      if (code === 'KL') unpaidLeaves++;
      if (code === 'TS') maternityLeaves++;
      if (code === 'H') studyDays++;
    });

    return { totalWorkdays, personalLeaves, unpaidLeaves, maternityLeaves, studyDays, totalShifts };
  }, [scheduleMap, daysInMonthList]);

  // Helper to determine weekday details
  const getDayDetails = (dayStr: string) => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const date = new Date(year, month - 1, Number(dayStr));
    const dayOfWeek = date.getDay();
    const dayNames = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
    const holiday = getVietnameseHoliday(year, month, Number(dayStr));

    return {
      dayOfWeekName: dayNames[dayOfWeek],
      isSunday: dayOfWeek === 0,
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
      holiday
    };
  };

  // Group days into weeks for Weekly Cards View
  const weeks = useMemo(() => {
    const list: { weekIndex: number; days: { day: string; code: ScheduleCode }[] }[] = [];
    let currentWeekDays: { day: string; code: ScheduleCode }[] = [];
    let weekIndex = 1;

    daysInMonthList.forEach((day, idx) => {
      const code = (scheduleMap[day] || '') as ScheduleCode;
      currentWeekDays.push({ day, code });

      const details = getDayDetails(day);
      // End week on Sunday or end of month
      if (details.isSunday || idx === daysInMonthList.length - 1) {
        list.push({ weekIndex, days: currentWeekDays });
        currentWeekDays = [];
        weekIndex++;
      }
    });

    return list;
  }, [daysInMonthList, scheduleMap, selectedMonth]);

  // Handle month shifting
  const shiftMonth = (direction: 'PREV' | 'NEXT') => {
    const [year, month] = selectedMonth.split('-').map(Number);
    let newYear = year;
    let newMonth = month;
    if (direction === 'PREV') {
      newMonth--;
      if (newMonth === 0) {
        newMonth = 12;
        newYear--;
      }
    } else {
      newMonth++;
      if (newMonth === 13) {
        newMonth = 1;
        newYear++;
      }
    }
    const monthStr = newMonth < 10 ? `0${newMonth}` : `${newMonth}`;
    setSelectedMonth(`${newYear}-${monthStr}`);
  };

  // Filter out non-work days if filter is toggled
  const filteredTimelineDays = useMemo(() => {
    return daysInMonthList.filter(day => {
      if (!showOnlyWorkdays) return true;
      const code = (scheduleMap[day] || '') as ScheduleCode;
      const meta = SCHEDULE_META[code] || SCHEDULE_META[''];
      return meta.weight > 0;
    });
  }, [daysInMonthList, scheduleMap, showOnlyWorkdays]);

  // Exporter for ICS
  const handleExportICS = () => {
    if (!personalScheduleObj) return;

    let icsLines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Song Thuong Hospital//Personal Schedule Sync//VI',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];

    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);

    daysInMonthList.forEach(day => {
      const code = (scheduleMap[day] || '') as ScheduleCode;
      const meta = SCHEDULE_META[code] || SCHEDULE_META[''];
      if (meta.weight === 0 && code !== 'H') return;

      // Determine shift hours based on code
      let startHour = 8, startMin = 0, endHour = 17, endMin = 0;
      if (code === 'S') {
        startHour = 7; startMin = 30; endHour = 12; endMin = 0;
      } else if (code === 'C') {
        startHour = 13; startMin = 0; endHour = 17; endMin = 30;
      } else if (code === 'Đ') {
        startHour = 19; startMin = 0; endHour = 7; endMin = 0;
      } else if (code === 'T') {
        startHour = 7; startMin = 30; endHour = 7; endMin = 30;
      } else if (code === 'X/2') {
        startHour = 8; startMin = 0; endHour = 12; endMin = 0;
      }

      const dayNum = parseInt(day, 10);
      const startDate = new Date(year, month - 1, dayNum, startHour, startMin, 0);
      let endDate = new Date(year, month - 1, dayNum, endHour, endMin, 0);
      if (code === 'Đ' || code === 'T') {
        endDate.setDate(endDate.getDate() + 1);
      }

      const formatICSDate = (d: Date) => {
        const pad = (num: number) => String(num).padStart(2, '0');
        return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
      };

      const nowStr = formatICSDate(new Date());
      const dtStart = formatICSDate(startDate);
      const dtEnd = formatICSDate(endDate);

      const eventUid = `shift-${day}-${currentUser.username}-${selectedMonth}@songthuong.hospital`;
      const summary = `Ca trực: ${meta.label} [${code}] - Khoa ${currentUser.department}`;
      const description = `Nhân viên: ${currentUser.fullName}\\nChức danh: ${staffInfo?.major || 'Điều dưỡng'}\\nCa trực: ${meta.label} (${meta.sub})\\nKhoa: ${currentUser.department}\\nBệnh viện Đa khoa Sông Thương`;
      const location = `Bệnh viện Đa khoa Sông Thương, Bắc Giang`;

      icsLines.push('BEGIN:VEVENT');
      icsLines.push(`UID:${eventUid}`);
      icsLines.push(`DTSTAMP:${nowStr}`);
      icsLines.push(`DTSTART:${dtStart}`);
      icsLines.push(`DTEND:${dtEnd}`);
      icsLines.push(`SUMMARY:${summary}`);
      icsLines.push(`DESCRIPTION:${description}`);
      icsLines.push(`LOCATION:${location}`);
      icsLines.push('BEGIN:VALARM');
      icsLines.push('TRIGGER:-PT30M');
      icsLines.push('ACTION:DISPLAY');
      icsLines.push(`DESCRIPTION:Nhắc nhở: Sắp tới ca trực ${meta.label} [${code}] của bạn!`);
      icsLines.push('END:VALARM');
      icsLines.push('END:VEVENT');
    });

    icsLines.push('END:VCALENDAR');
    const icsContent = icsLines.join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `LichTruc_${currentUser.username}_${selectedMonth}.ics`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-[#172B4D] flex flex-col font-sans">
      {/* HIS Header Container */}
      <header className="sticky top-0 z-20 bg-[#172B4D] border-b border-[#0F213E] px-4 py-3 shadow-sm">
        <div className="max-w-md mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {uiSettings?.logoType === 'custom' && uiSettings.customLogoUrl ? (
              <div className="w-9 h-9 bg-white rounded-lg flex items-center justify-center p-1 border border-[#DCE4EE]">
                <img
                  src={uiSettings.customLogoUrl}
                  alt="Logo"
                  className="w-full h-full object-contain rounded"
                  referrerPolicy="no-referrer"
                />
              </div>
            ) : (
              <div className="w-9 h-9 bg-[#1677FF] rounded-lg flex items-center justify-center text-white">
                <Activity className="w-5 h-5" />
              </div>
            )}
            <div>
              <span className="text-[10px] font-bold tracking-wider text-[#93C5FD] block uppercase">
                {uiSettings?.hospitalName || 'BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG'}
              </span>
              <h1 className="text-sm font-bold tracking-tight text-white">
                CỔNG TRA CỨU CÁ NHÂN
              </h1>
            </div>
          </div>

          <button
            onClick={onLogout}
            className="px-2.5 py-1.5 bg-[#0F213E] hover:bg-[#DC2626] border border-[#334155] hover:border-[#DC2626] rounded-lg text-white transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Đăng xuất</span>
          </button>
        </div>
      </header>

      {/* Main Content Scroll Container */}
      <main className="flex-1 max-w-md w-full mx-auto px-4 py-5 space-y-4 pb-20">
        {/* User Card */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="his-card p-4 flex items-center gap-3.5"
        >
          <div className="w-12 h-12 bg-[#EFF6FF] border border-[#BFDBFE] rounded-full flex items-center justify-center text-[#1677FF] font-bold text-lg shrink-0">
            {currentUser.fullName.split(' ').pop()?.charAt(0) || 'N'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] text-[#00A6A6] font-bold uppercase tracking-wide">
              {currentUser.department} • {staffInfo?.major || 'Điều dưỡng'}
            </p>
            <h2 className="text-base font-bold text-[#172B4D] truncate">
              {currentUser.fullName}
            </h2>
            <p className="text-xs text-[#64748B] flex items-center gap-1.5 mt-0.5 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Lịch trực tháng {selectedMonth.split('-')[1]} năm {selectedMonth.split('-')[0]}</span>
            </p>
          </div>
        </motion.div>

        {/* Month Selector & Controls */}
        <div className="his-card flex items-center justify-between gap-2 p-1.5">
          <button
            onClick={() => shiftMonth('PREV')}
            className="p-2 hover:bg-[#F1F5F9] rounded-lg text-[#475569] hover:text-[#172B4D] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="flex-1 text-center font-bold text-sm tracking-wide text-[#172B4D] tabular-nums">
            Tháng {selectedMonth.split('-')[1]} / {selectedMonth.split('-')[0]}
          </div>

          <button
            onClick={() => shiftMonth('NEXT')}
            className="p-2 hover:bg-[#F1F5F9] rounded-lg text-[#475569] hover:text-[#172B4D] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Schedule Approval Status Alert */}
        {activeDeptSchedule ? (
          <div
            className={`p-3 rounded-lg border flex items-center gap-2.5 text-xs font-semibold ${
              activeDeptSchedule.status === 'APPROVED'
                ? 'bg-[#ECFDF5] border-[#BBF7D0] text-[#15803D]'
                : activeDeptSchedule.status === 'SUBMITTED'
                ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <div className="flex-1">
              Lịch trực của khoa:{' '}
              <span className="font-bold uppercase">
                {activeDeptSchedule.status === 'APPROVED'
                  ? 'Đã duyệt chính thức'
                  : activeDeptSchedule.status === 'SUBMITTED'
                  ? 'Đã trình duyệt'
                  : 'Đang dự thảo'}
              </span>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <div className="flex-1">Khoa chưa lập lịch trực cho tháng này.</div>
          </div>
        )}

        {/* Dynamic Ghi Chú Cá Nhân */}
        {personalScheduleObj?.notes && (
          <motion.div
            initial={{ scale: 0.97, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg flex items-start gap-2.5 text-xs"
          >
            <Bookmark className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-bold text-[#B45309] uppercase tracking-wide block">Ghi chú từ Điều dưỡng Trưởng:</span>
              <p className="text-[#172B4D] font-medium leading-relaxed">"{personalScheduleObj.notes}"</p>
            </div>
          </motion.div>
        )}

        {/* Stats Summary Grid */}
        <div className="grid grid-cols-2 gap-3">
          <div className="his-card p-3.5 flex flex-col justify-between">
            <span className="text-[11px] text-[#1677FF] font-bold uppercase tracking-wide">Tổng công dự kiến</span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-[#172B4D] tabular-nums">{stats.totalWorkdays}</span>
              <span className="text-xs text-[#64748B] font-medium">ngày</span>
            </div>
            <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">Từ {stats.totalShifts} ca đăng ký đi làm</p>
          </div>

          <div className="his-card p-3.5 flex flex-col justify-between">
            <span className="text-[11px] text-[#15803D] font-bold uppercase tracking-wide">Nghỉ phép năm (P)</span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-[#16A34A] tabular-nums">{stats.personalLeaves}</span>
              <span className="text-xs text-[#64748B] font-medium">ngày</span>
            </div>
            <p className="text-[11px] text-[#64748B] mt-1">Được tính lương cơ bản</p>
          </div>

          {stats.unpaidLeaves > 0 && (
            <div className="his-card p-3 flex items-center justify-between">
              <span className="text-xs text-[#475569] font-semibold">Nghỉ không lương (KL):</span>
              <span className="text-sm font-bold text-[#DC2626] tabular-nums">{stats.unpaidLeaves} ngày</span>
            </div>
          )}
          {stats.maternityLeaves > 0 && (
            <div className="his-card p-3 flex items-center justify-between col-span-2">
              <span className="text-xs text-[#475569] font-semibold">Nghỉ thai sản (TS):</span>
              <span className="text-sm font-bold text-[#BE185D] tabular-nums">{stats.maternityLeaves} ngày</span>
            </div>
          )}
          {stats.studyDays > 0 && (
            <div className="his-card p-3 flex items-center justify-between">
              <span className="text-xs text-[#475569] font-semibold">Đi học tập huấn (H):</span>
              <span className="text-sm font-bold text-[#D97706] tabular-nums">{stats.studyDays} ngày</span>
            </div>
          )}
        </div>

        {/* Calendar Synchronization Card */}
        {personalScheduleObj && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="his-card p-4 space-y-3.5"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg text-[#1677FF] shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-[#172B4D] uppercase tracking-wide">
                  Đồng bộ lịch điện thoại
                </h4>
                <p className="text-xs text-[#475569] leading-relaxed">
                  Tải tệp lịch tiêu chuẩn (.ics) để đồng bộ lịch trực tháng này vào ứng dụng lịch điện thoại (iPhone, Samsung, Google Calendar...) nhận nhắc nhở 30 phút trước ca trực.
                </p>
              </div>
            </div>

            <div className="pt-1 flex flex-col gap-2">
              <button
                onClick={handleExportICS}
                className="his-btn his-btn-primary w-full py-2.5 px-4 text-xs font-bold rounded-lg"
              >
                <Download className="w-4 h-4" />
                <span>Xuất lịch trực (.ics)</span>
              </button>

              <div className="p-2.5 bg-[#F8FAFC] rounded-lg border border-[#DCE4EE] text-[11px] text-[#475569] space-y-1">
                <span className="font-bold text-[#172B4D] block">Hướng dẫn cài đặt:</span>
                <p className="leading-relaxed">
                  • <strong>iOS (iPhone):</strong> Tải tệp về → Mở trong ứng dụng Tệp → Chọn "Thêm tất cả" vào Lịch.
                </p>
                <p className="leading-relaxed">
                  • <strong>Android / Google:</strong> Truy cập Google Calendar trên web → Cài đặt → Nhập &amp; xuất → Chọn tệp .ics.
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {/* View Mode Switching Tabs */}
        <div className="flex items-center justify-between border-t border-b border-[#DCE4EE] py-2.5 gap-2">
          {/* Quick Filters */}
          <button
            onClick={() => setShowOnlyWorkdays(!showOnlyWorkdays)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
              showOnlyWorkdays
                ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                : 'bg-white border-[#CBD5E1] text-[#475569] hover:text-[#172B4D]'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Chỉ hiện đi làm</span>
          </button>

          {/* Mode Switcher */}
          <div className="bg-white p-1 rounded-lg border border-[#DCE4EE] flex gap-1">
            <button
              onClick={() => setViewMode('TIMELINE')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'TIMELINE'
                  ? 'bg-[#172B4D] text-white'
                  : 'text-[#64748B] hover:text-[#172B4D]'
              }`}
            >
              <ListTodo className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Dòng thời gian</span>
            </button>
            <button
              onClick={() => setViewMode('WEEKLY')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'WEEKLY'
                  ? 'bg-[#172B4D] text-white'
                  : 'text-[#64748B] hover:text-[#172B4D]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Theo Tuần</span>
            </button>
          </div>
        </div>

        {/* Screen Content Render */}
        <AnimatePresence mode="wait">
          {viewMode === 'TIMELINE' ? (
            <motion.div
              key="timeline"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="space-y-2.5"
            >
              {filteredTimelineDays.length === 0 ? (
                <div className="his-card py-12 text-center text-[#64748B] text-xs font-medium">
                  Không tìm thấy ca trực đi làm nào phù hợp.
                </div>
              ) : (
                filteredTimelineDays.map(day => {
                  const code = (scheduleMap[day] || '') as ScheduleCode;
                  const meta = SCHEDULE_META[code] || SCHEDULE_META[''];
                  const details = getDayDetails(day);

                  return (
                    <div
                      key={day}
                      className={`p-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                        meta.weight > 0
                          ? 'bg-white border-[#DCE4EE] shadow-xs'
                          : 'bg-[#F8FAFC] border-[#E2E8F0]'
                      }`}
                    >
                      {/* Left Date details */}
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-lg flex flex-col items-center justify-center font-bold border shrink-0 tabular-nums ${
                            details.isSunday
                              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                              : details.holiday
                              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                              : 'bg-[#F1F5F9] border-[#CBD5E1] text-[#172B4D]'
                          }`}
                        >
                          <span className="text-base font-bold leading-none">{day}</span>
                          <span className="text-[10px] font-medium mt-0.5">{details.dayOfWeekName.split(' ')[1] || details.dayOfWeekName}</span>
                        </div>

                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-[#172B4D] flex items-center gap-1.5">
                            {meta.weight > 0 ? (
                              <span className="w-2 h-2 rounded-full bg-[#1677FF] shrink-0" />
                            ) : null}
                            <span className="truncate">{meta.sub}</span>
                          </h4>
                          {details.holiday ? (
                            <span className="text-[11px] text-[#B45309] font-semibold block mt-0.5">
                              Ngày lễ: {details.holiday.name}
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#64748B] font-medium mt-0.5 block tabular-nums">
                              {meta.weight > 0 ? `Tích lũy ${meta.weight} ngày công` : 'Nghỉ ngơi / không trực'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Shift Code Badge */}
                      <div className={`px-3 py-1.5 rounded-lg border font-bold text-xs tracking-wider uppercase flex items-center justify-center min-w-[70px] text-center shrink-0 ${meta.bg} ${meta.text} ${meta.border}`}>
                        {code || 'Trống'}
                      </div>
                    </div>
                  );
                })
              )}
            </motion.div>
          ) : (
            <motion.div
              key="weekly"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="space-y-3.5"
            >
              {weeks.map(week => {
                const totalWeekWorkdays = week.days.reduce((acc, curr) => {
                  const meta = SCHEDULE_META[curr.code] || SCHEDULE_META[''];
                  return acc + meta.weight;
                }, 0);

                return (
                  <div
                    key={week.weekIndex}
                    className="his-card p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-[#DCE4EE] pb-2">
                      <span className="text-xs font-bold text-[#172B4D] uppercase tracking-wide">
                        Tuần {week.weekIndex}
                      </span>
                      <span className="text-[11px] font-bold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] px-2.5 py-0.5 rounded-md tabular-nums">
                        {totalWeekWorkdays} ngày công
                      </span>
                    </div>

                    {/* Compact row of week days */}
                    <div className="grid grid-cols-7 gap-1.5 pt-0.5">
                      {week.days.map(({ day, code }) => {
                        const meta = SCHEDULE_META[code] || SCHEDULE_META[''];
                        const details = getDayDetails(day);

                        return (
                          <div
                            key={day}
                            className={`flex flex-col items-center p-1.5 rounded-lg border ${
                              meta.weight > 0
                                ? 'bg-[#EFF6FF] border-[#BFDBFE]'
                                : 'bg-[#F8FAFC] border-[#E2E8F0]'
                            }`}
                          >
                            <span className="text-[11px] font-bold text-[#172B4D] tabular-nums">{day}</span>
                            <span className="text-[10px] text-[#64748B] mt-0.5">
                              {details.dayOfWeekName.split(' ')[1] || 'CN'}
                            </span>

                            <span className={`text-[11px] font-bold uppercase mt-1 ${meta.text}`}>
                              {code || '-'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Legend Modal info */}
        <div className="his-card p-3.5 space-y-2">
          <h5 className="text-[11px] font-bold text-[#475569] uppercase tracking-wider">Ký hiệu phân lịch</h5>
          <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px]">
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xs inline-block" /><span className="text-[#172B4D] font-medium">X: 1 công</span></div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-[#F0F9FF] border border-[#BAE6FD] rounded-xs inline-block" /><span className="text-[#172B4D] font-medium">S: 0.5 công</span></div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-[#F5F3FF] border border-[#DDD6FE] rounded-xs inline-block" /><span className="text-[#172B4D] font-medium">C: 0.5 công</span></div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-[#ECFDF5] border border-[#BBF7D0] rounded-xs inline-block" /><span className="text-[#172B4D] font-medium">P: Phép</span></div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-xs inline-block" /><span className="text-[#172B4D] font-medium">KL: Không lương</span></div>
            <div className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-[#FDF2F8] border border-[#FBCFE8] rounded-xs inline-block" /><span className="text-[#172B4D] font-medium">TS: Thai sản</span></div>
          </div>
        </div>
      </main>

      {/* Persistent Bottom Bar */}
      <footer className="fixed bottom-0 left-0 right-0 z-20 bg-white border-t border-[#DCE4EE] py-2 px-4">
        <div className="max-w-md mx-auto flex items-center justify-between text-[11px] text-[#64748B] font-medium">
          <span>Hệ Thống Phân Công Lịch Trực Sông Thương</span>
          <span className="font-mono text-[#172B4D] font-semibold">HIS • Mobile</span>
        </div>
      </footer>
    </div>
  );
}
