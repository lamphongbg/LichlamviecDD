import React, { useState, useEffect, useRef } from 'react';
import {
  DepartmentSchedule,
  Staff,
  ScheduleCode,
  DaySchedule,
  Department,
  Role,
  DeleteRequest,
  WeeklyStaffStats,
  AuthUser,
  DepartmentRecord,
  WeeklySubmission,
  WorkforceRequest
} from '../types';
import { getVietnameseHoliday, HolidayInfo } from '../initialData';
import { canEditCellByWeeklyStatus, normalizeDeptAccountId } from '../lib/rbac';
import { makeWeeklySubmissionId } from '../lib/firebase';
import {
  Plus,
  Trash,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  HelpCircle,
  Check,
  FileDown,
  FileUp,
  Sliders,
  Edit3,
  Users,
  Calendar,
  Shield,
  UserPlus,
  UserMinus,
  Send,
  Undo2,
  Lock,
  ListChecks,
  X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { exportExcelTemplate, calculateWeeklyStaffStats, ensureStatsWithItems, getShortMajor } from './ExcelExporter';
import MonthSelector from './MonthSelector';
import WeeklyScheduleModal, { LOCAL_STORAGE_KEY_WEEKLY_STATS } from './WeeklyScheduleModal';
import { WorkforceRequestCreateModal, WorkforceRequestTrackerPanel } from './WorkforceRequestModals';

interface ScheduleGridProps {
  currentRole: Role;
  currentUser?: AuthUser | null;
  selectedDepartment: Department;
  departments?: DepartmentRecord[];
  departmentSchedules: DepartmentSchedule[];
  staffList: Record<string, Staff[]>;
  weeklySubmissions?: WeeklySubmission[];
  workforceRequests?: WorkforceRequest[];
  hospitalName?: string;
  onUpdateSchedule: (dept: Department, staffId: string, date: string, code: ScheduleCode, targetMonth?: string) => void;
  onAddStaff: (dept: Department, name: string, gender: 'Nam' | 'Nữ', major: string, isChief: boolean) => void;
  onRemoveStaff: (dept: Department, staffId: string) => void;
  onUpdateStatus: (dept: Department, status: DepartmentSchedule['status'], feedback?: string) => void;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  deleteRequests?: DeleteRequest[];
  onRequestDeleteStaff?: (dept: Department, staffId: string, staffName: string) => void;
  onApproveDeleteStaff?: (requestId: string) => void;
  onRejectDeleteStaff?: (requestId: string) => void;
  onUpdateStaff?: (dept: Department, staffId: string, updatedFields: Partial<Staff>, newDept?: Department) => void;
  onRenameMajor?: (oldMajor: string, newMajor: string) => void;
  enableCellDropdown?: boolean;
  enableBottomKeypad?: boolean;
  onBulkUpdateSchedules?: (updated: DepartmentSchedule[]) => void;
  onAddDepartment?: (deptName: string) => void;
  onSubmitWeeklySchedule?: (payload: { department: Department; weekNumber: number; year: number; rangeStr: string; month: string }) => void;
  onRecallWeeklySchedule?: (payload: { department: Department; weekNumber: number; year: number }) => void;
  onCreateWorkforceRequest?: (payload: {
    type: 'ADD' | 'REDUCE';
    department: Department;
    quantity?: number;
    positionTitle?: string;
    major?: string;
    targetStaffId?: string;
    targetStaffName?: string;
    actionMode?: 'INACTIVE' | 'TRANSFER' | 'REMOVE';
    targetTransferDept?: Department;
    reason: string;
    notes?: string;
  }) => void;
  onApproveWorkforceRequest?: (requestId: string, feedback?: string) => void;
  onRejectWorkforceRequest?: (requestId: string, reason: string) => void;
}

// Helper to get the ISO week number for any Date object
export const getISOWeekForDate = (date: Date): number => {
  const tempDate = new Date(date.getTime());
  tempDate.setHours(0, 0, 0, 0);
  tempDate.setDate(tempDate.getDate() + 3 - (tempDate.getDay() + 6) % 7);
  const week1 = new Date(tempDate.getFullYear(), 0, 4);
  return 1 + Math.round(((tempDate.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
};

// Reference date rule:
// - Monday (1) to Wednesday (3): current working week
// - Thursday (4) to Sunday (0): next working week (starts next Monday)
export const getDefaultScheduleReferenceDate = (now: Date = new Date()): Date => {
  const ref = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayOfWeek = ref.getDay();
  if (dayOfWeek >= 1 && dayOfWeek <= 3) {
    return ref;
  }
  const daysUntilNextMonday = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  ref.setDate(ref.getDate() + daysUntilNextMonday);
  return ref;
};

export const getDefaultMonth = (now: Date = new Date()): string => {
  const targetDate = getDefaultScheduleReferenceDate(now);
  const yr = targetDate.getFullYear();
  const mn = String(targetDate.getMonth() + 1).padStart(2, '0');
  return `${yr}-${mn}`;
};

export const getDefaultWeekForMonth = (selectedMonth: string): number => {
  const [year, month] = selectedMonth.split('-').map(Number);

  // Get all days of the month and their week numbers in chronological order
  const daysInMonth = new Date(year, month, 0).getDate();
  const weeksInMonth: number[] = [];

  for (let i = 1; i <= daysInMonth; i++) {
    const d = new Date(year, month - 1, i);
    const w = getISOWeekForDate(d);
    if (!weeksInMonth.includes(w)) {
      weeksInMonth.push(w);
    }
  }

  // Check if the target reference date (current week for Mon-Wed, next week for Thu-Sun) belongs to this selected month
  const targetDate = getDefaultScheduleReferenceDate();
  const targetYear = targetDate.getFullYear();
  const targetMonth = targetDate.getMonth() + 1;

  if (year === targetYear && month === targetMonth) {
    const targetWeek = getISOWeekForDate(targetDate);
    if (weeksInMonth.includes(targetWeek)) {
      return targetWeek;
    }
  }

  // Default to the first week of the month
  return weeksInMonth[0] || 1;
};

export default function ScheduleGrid({
  currentRole,
  currentUser = null,
  selectedDepartment,
  departments = [],
  departmentSchedules,
  staffList,
  weeklySubmissions = [],
  workforceRequests = [],
  hospitalName,
  onUpdateSchedule,
  onAddStaff,
  onRemoveStaff,
  onUpdateStatus,
  selectedMonth,
  onChangeMonth,
  deleteRequests = [],
  onApproveDeleteStaff,
  onRejectDeleteStaff,
  onUpdateStaff,
  onRenameMajor,
  enableCellDropdown = true,
  enableBottomKeypad = true,
  onBulkUpdateSchedules,
  onAddDepartment,
  onSubmitWeeklySchedule,
  onRecallWeeklySchedule,
  onCreateWorkforceRequest,
  onApproveWorkforceRequest,
  onRejectWorkforceRequest
}: ScheduleGridProps) {
  const days = React.useMemo(() => {
    const [yearStr, monthStrPart] = selectedMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStrPart, 10); // 1-12
    const length = new Date(year, month, 0).getDate(); // gets length of month
    
    const displayDays = [];
    const dayNames = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    for (let i = 1; i <= length; i++) {
      const dateStr = i < 10 ? `0${i}` : `${i}`;
      const dateObj = new Date(year, month - 1, i);
      const dayIndex = dateObj.getDay();
      displayDays.push({
        dateStr,
        dayIndex,
        dayName: dayNames[dayIndex],
        isSunday: dayIndex === 0,
        holiday: getVietnameseHoliday(year, month, i),
      });
    }
    return displayDays;
  }, [selectedMonth]);

  const [searchTerm, setSearchTerm] = useState('');
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);
  const [activeCell, setActiveCell] = useState<{ staffId: string; date: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ staffId: string; dateStr: string } | null>(null);
  const [selectedCells, setSelectedCells] = useState<{ staffId: string; dateStr: string }[]>([]);

  useEffect(() => {
    const handleGlobalMouseUp = () => {
      setIsDragging(false);
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    window.addEventListener('touchend', handleGlobalMouseUp);
    return () => {
      window.removeEventListener('mouseup', handleGlobalMouseUp);
      window.removeEventListener('touchend', handleGlobalMouseUp);
    };
  }, []);

  const [isEditingCell, setIsEditingCell] = useState<boolean>(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showStaffManagementModal, setShowStaffManagementModal] = useState(false);
  const [manageDept, setManageDept] = useState<Department>(selectedDepartment);
  const [manageSearch, setManageSearch] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffGender, setNewStaffGender] = useState<'Nam' | 'Nữ'>('Nữ');
  const [newStaffMajor, setNewStaffMajor] = useState('CNĐĐ');
  const [newStaffIsChief, setNewStaffIsChief] = useState(false);
  const [rejectionFeedback, setRejectionFeedback] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [selectedDeptForApproval, setSelectedDeptForApproval] = useState<Department>('Nội - Nhi');
  const [selectedWeek, setSelectedWeek] = useState<number | 'ALL'>(() => getDefaultWeekForMonth(selectedMonth));

  // Staff editing states
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [editStaffName, setEditStaffName] = useState('');
  const [editStaffGender, setEditStaffGender] = useState<'Nam' | 'Nữ'>('Nữ');
  const [editStaffMajor, setEditStaffMajor] = useState('');
  const [editStaffIsChief, setEditStaffIsChief] = useState(false);
  const [editStaffDept, setEditStaffDept] = useState<Department>('Nội - Nhi');
  const [originalStaffDept, setOriginalStaffDept] = useState<Department>('Nội - Nhi');
  const [addFormDept, setAddFormDept] = useState<Department>(selectedDepartment);
  const [showChiefNurseGuide, setShowChiefNurseGuide] = useState(false);
  const [showWeeklyScheduleModal, setShowWeeklyScheduleModal] = useState(false);
  const [activeWeeklyStats, setActiveWeeklyStats] = useState<WeeklyStaffStats>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY_WEEKLY_STATS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return ensureStatsWithItems({ ...calculateWeeklyStaffStats(staffList), ...parsed, isCustom: true });
      } catch (e) {
        console.error(e);
      }
    }
    return ensureStatsWithItems(calculateWeeklyStaffStats(staffList));
  });

  useEffect(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY_WEEKLY_STATS);
    if (!saved) {
      setActiveWeeklyStats(ensureStatsWithItems(calculateWeeklyStaffStats(staffList)));
    }
  }, [staffList]);

  // Strict Chief Nurse department isolation
  const effectiveDepartment: Department =
    currentUser?.role === 'CHIEF_NURSE' && currentUser.department
      ? currentUser.department
      : selectedDepartment;

  // Inline notices & workforce request modals
  const [inlineNotice, setInlineNotice] = useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);
  const [workforceModalMode, setWorkforceModalMode] = useState<'ADD' | 'REDUCE' | null>(null);
  const [showWorkforceTracker, setShowWorkforceTracker] = useState(false);

  useEffect(() => {
    if (!inlineNotice) return;
    const t = setTimeout(() => setInlineNotice(null), 4500);
    return () => clearTimeout(t);
  }, [inlineNotice]);

  // Custom major titles persistence
  const DEFAULT_MAJORS_LIST = React.useMemo(
    () => [
      { code: 'CNĐĐ', label: 'CN Điều dưỡng (CNĐĐ)' },
      { code: 'CĐĐĐ', label: 'CĐ Điều dưỡng (CĐĐĐ)' },
      { code: 'ĐDTC', label: 'ĐD Trung cấp (ĐDTC)' },
      { code: 'YSĐK', label: 'Y sĩ Đa khoa (YSĐK)' },
      { code: 'TSCT', label: 'TC Hộ sinh (TSCT)' },
      { code: 'CĐPHCN', label: 'CĐ Phục hồi CN (CĐPHCN)' },
    ],
    []
  );

  const [savedCustomMajors, setSavedCustomMajors] = useState<{ code: string; label: string }[]>(() => {
    try {
      const saved = localStorage.getItem('app_custom_majors_list');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [removedDefaultMajors, setRemovedDefaultMajors] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('app_removed_default_majors');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [isAddingCustomMajorEdit, setIsAddingCustomMajorEdit] = useState(false);
  const [isAddingCustomMajorNew, setIsAddingCustomMajorNew] = useState(false);
  const [customMajorInputEdit, setCustomMajorInputEdit] = useState('');
  const [customMajorInputNew, setCustomMajorInputNew] = useState('');
  const [isEditingMajorEdit, setIsEditingMajorEdit] = useState(false);
  const [isEditingMajorNew, setIsEditingMajorNew] = useState(false);
  const [editMajorInputEdit, setEditMajorInputEdit] = useState('');
  const [editMajorInputNew, setEditMajorInputNew] = useState('');

  const staffCountByMajor = React.useMemo(() => {
    const counts: Record<string, number> = {};
    if (staffList && typeof staffList === 'object') {
      Object.values(staffList).forEach((list) => {
        if (Array.isArray(list)) {
          list.forEach((staff) => {
            if (staff && staff.major) {
              counts[staff.major] = (counts[staff.major] || 0) + 1;
            }
          });
        }
      });
    }
    return counts;
  }, [staffList]);

  const allMajors = React.useMemo(() => {
    const map = new Map<string, string>();
    DEFAULT_MAJORS_LIST.forEach((m) => {
      if (!removedDefaultMajors.includes(m.code) || (staffCountByMajor[m.code] || 0) > 0) {
        map.set(m.code, m.label);
      }
    });
    if (Array.isArray(savedCustomMajors)) {
      savedCustomMajors.forEach((m) => map.set(m.code, m.label));
    }

    if (staffList && typeof staffList === 'object') {
      Object.values(staffList).forEach((list) => {
        if (Array.isArray(list)) {
          list.forEach((staff) => {
            if (staff && staff.major && !map.has(staff.major)) {
              map.set(staff.major, staff.major);
            }
          });
        }
      });
    }

    return Array.from(map.entries()).map(([code, label]) => ({ code, label }));
  }, [DEFAULT_MAJORS_LIST, removedDefaultMajors, savedCustomMajors, staffCountByMajor, staffList]);

  const persistCustomMajors = (nextList: { code: string; label: string }[]) => {
    setSavedCustomMajors(nextList);
    try {
      localStorage.setItem('app_custom_majors_list', JSON.stringify(nextList));
    } catch (e) {
      console.error('Failed to save custom majors list', e);
    }
  };

  const persistRemovedDefaults = (nextRemoved: string[]) => {
    setRemovedDefaultMajors(nextRemoved);
    try {
      localStorage.setItem('app_removed_default_majors', JSON.stringify(nextRemoved));
    } catch (e) {
      console.error('Failed to save removed default majors', e);
    }
  };

  const handleAddCustomMajorSubmit = (target: 'edit' | 'new') => {
    const val = (target === 'edit' ? customMajorInputEdit : customMajorInputNew).trim();
    if (!val) return;

    const existing = allMajors.find((m) => m.code.toLowerCase() === val.toLowerCase());
    const resolvedVal = existing ? existing.code : val;

    if (!existing) {
      if (DEFAULT_MAJORS_LIST.some((m) => m.code === val) && removedDefaultMajors.includes(val)) {
        persistRemovedDefaults(removedDefaultMajors.filter((c) => c !== val));
      } else {
        persistCustomMajors([...savedCustomMajors, { code: val, label: val }]);
      }
    }

    if (target === 'edit') {
      setEditStaffMajor(resolvedVal);
      setCustomMajorInputEdit('');
      setIsAddingCustomMajorEdit(false);
    } else {
      setNewStaffMajor(resolvedVal);
      setCustomMajorInputNew('');
      setIsAddingCustomMajorNew(false);
    }
  };

  const handleRenameMajorSubmit = (target: 'edit' | 'new') => {
    const oldCode = target === 'edit' ? editStaffMajor : newStaffMajor;
    const rawNewVal = (target === 'edit' ? editMajorInputEdit : editMajorInputNew).trim();
    if (!rawNewVal || rawNewVal === oldCode) {
      if (target === 'edit') {
        setIsEditingMajorEdit(false);
        setEditMajorInputEdit('');
      } else {
        setIsEditingMajorNew(false);
        setEditMajorInputNew('');
      }
      return;
    }

    const existingTarget = allMajors.find(
      (m) => m.code !== oldCode && m.code.toLowerCase() === rawNewVal.toLowerCase()
    );
    const resolvedNewCode = existingTarget ? existingTarget.code : rawNewVal;

    const isOldDefault = DEFAULT_MAJORS_LIST.some((m) => m.code === oldCode);
    let nextRemoved = [...removedDefaultMajors];
    if (isOldDefault && !nextRemoved.includes(oldCode)) {
      nextRemoved.push(oldCode);
    }
    if (DEFAULT_MAJORS_LIST.some((m) => m.code === resolvedNewCode)) {
      nextRemoved = nextRemoved.filter((c) => c !== resolvedNewCode);
    }
    persistRemovedDefaults(nextRemoved);

    let nextCustom = savedCustomMajors.filter((m) => m.code !== oldCode);
    const isNewActiveDefault =
      DEFAULT_MAJORS_LIST.some((m) => m.code === resolvedNewCode) && !nextRemoved.includes(resolvedNewCode);
    if (!isNewActiveDefault && !nextCustom.some((m) => m.code === resolvedNewCode)) {
      nextCustom = [...nextCustom, { code: resolvedNewCode, label: resolvedNewCode }];
    }
    persistCustomMajors(nextCustom);

    onRenameMajor?.(oldCode, resolvedNewCode);

    if (editStaffMajor === oldCode || target === 'edit') {
      setEditStaffMajor(resolvedNewCode);
    }
    if (newStaffMajor === oldCode || target === 'new') {
      setNewStaffMajor(resolvedNewCode);
    }

    if (target === 'edit') {
      setIsEditingMajorEdit(false);
      setEditMajorInputEdit('');
    } else {
      setIsEditingMajorNew(false);
      setEditMajorInputNew('');
    }
  };

  const handleDeleteMajor = (target: 'edit' | 'new') => {
    const codeToDelete = target === 'edit' ? editStaffMajor : newStaffMajor;
    const count = staffCountByMajor[codeToDelete] || 0;
    if (count > 0 || allMajors.length <= 1) return;

    confirmAction(
      'Xóa trình độ chuyên môn',
      `Bạn có chắc chắn muốn xóa trình độ chuyên môn "${codeToDelete}" khỏi danh sách? Hiện không có nhân sự nào thuộc chuyên môn này.`,
      () => {
        if (DEFAULT_MAJORS_LIST.some((m) => m.code === codeToDelete)) {
          if (!removedDefaultMajors.includes(codeToDelete)) {
            persistRemovedDefaults([...removedDefaultMajors, codeToDelete]);
          }
        }
        persistCustomMajors(savedCustomMajors.filter((m) => m.code !== codeToDelete));

        const fallback = allMajors.find((m) => m.code !== codeToDelete)?.code || 'CNĐĐ';
        if (editStaffMajor === codeToDelete) setEditStaffMajor(fallback);
        if (newStaffMajor === codeToDelete) setNewStaffMajor(fallback);
      }
    );
  };

  useEffect(() => {
    setAddFormDept(selectedDepartment);
    setManageDept(selectedDepartment);
    setSelectedDeptForApproval(selectedDepartment);
    setEditStaffDept(selectedDepartment);
  }, [selectedDepartment]);

  // Reset selected week when selectedMonth changes
  useEffect(() => {
    setSelectedWeek(getDefaultWeekForMonth(selectedMonth));
  }, [selectedMonth]);

  // Scroll active cell into view when selected
  useEffect(() => {
    if (activeCell) {
      const { staffId, date } = activeCell;
      const tdEl = document.getElementById(`td-${staffId}-${date}`);
      if (tdEl) {
        tdEl.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'nearest'
        });
        // Physically focus the cell for immediate keyboard accessibility
        tdEl.focus({ preventScroll: true });
      }
    }
  }, [activeCell]);



  const containerRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);

  // Close active cell input helper when clicking outside the table and outside the input helper area
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      if (!activeCell) return;

      // Check if target is inside the table container
      if (containerRef.current && containerRef.current.contains(e.target as Node)) {
        return;
      }

      // Check if target is inside the floating footer / input helper panel
      if (footerRef.current && footerRef.current.contains(e.target as Node)) {
        return;
      }

      // If they clicked on a modal or overlay with high z-index, don't dismiss the active cell
      const target = e.target as HTMLElement;
      if (target) {
        try {
          if (target.closest('.z-\\[100\\]') || target.closest('.z-50') || target.closest('.z-\\[110\\]')) {
            return;
          }
        } catch (err) {
          // Safe fallback
        }
      }

      setActiveCell(null);
      setIsEditingCell(false);
    };

    document.addEventListener('mousedown', handleDocumentClick);
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick);
    };
  }, [activeCell]);

  // Helper to get week number of the year for a given day string using ISO 8601
  const getWeekNoOfYear = (dateStr: string): number => {
    const dayNum = parseInt(dateStr);
    const [year, month] = selectedMonth.split('-').map(Number);
    const dateObj = new Date(year, month - 1, dayNum);
    
    const tempDate = new Date(dateObj.valueOf());
    tempDate.setHours(0, 0, 0, 0);
    // Thursday in current week decides the year.
    tempDate.setDate(tempDate.getDate() + 3 - (tempDate.getDay() + 6) % 7);
    // January 4 is always in week 1.
    const week1 = new Date(tempDate.getFullYear(), 0, 4);
    // Adjust to Thursday in week 1 and calculate number of weeks from date of week 1.
    return 1 + Math.round(((tempDate.valueOf() - week1.valueOf()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
  };

  const getMondayOfISOWeek = (week: number, year: number): Date => {
    const simple = new Date(year, 0, 4);
    const dayOfWeek = simple.getDay();
    const isoDay = dayOfWeek === 0 ? 7 : dayOfWeek;
    const mondayOfWeek1 = new Date(simple.getTime() - (isoDay - 1) * 24 * 60 * 60 * 1000);
    return new Date(mondayOfWeek1.getTime() + (week - 1) * 7 * 24 * 60 * 60 * 1000);
  };

  interface DisplayDay {
    dateStr: string;
    label: string;
    dayIndex: number;
    dayName: string;
    isSunday: boolean;
    isCurrentMonth: boolean;
    targetMonth: string;
    targetDayKey: string;
    holiday?: HolidayInfo | null;
  }

  const getISOWeekDates = (weekNum: number, year: number, selectedMonthStr: string): DisplayDay[] => {
    const monday = getMondayOfISOWeek(weekNum, year);
    const displayDays: DisplayDay[] = [];
    const dayNames = ['Chủ Nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    const [monYear, monMonth] = selectedMonthStr.split('-').map(Number);

    for (let i = 0; i < 7; i++) {
       const d = new Date(monday.getTime() + i * 24 * 60 * 60 * 1000);
       const dayYear = d.getFullYear();
       const dayMonth = d.getMonth() + 1;
       const dayDate = d.getDate();
       const dayIndex = d.getDay();

       const isCurrentMonth = (dayYear === monYear && dayMonth === monMonth);
       
       const mmStr = dayMonth < 10 ? `0${dayMonth}` : `${dayMonth}`;
       const ddStr = dayDate < 10 ? `0${dayDate}` : `${dayDate}`;
       
       const targetMonth = `${dayYear}-${mmStr}`;
       const targetDayKey = ddStr;
       
       let dateStr = '';
       let label = '';
       
       if (isCurrentMonth) {
         dateStr = ddStr;
         label = ddStr;
       } else {
         dateStr = `${dayYear}-${mmStr}-${ddStr}`;
         label = `${ddStr}/${mmStr}`;
       }

       displayDays.push({
         dateStr,
         label,
         dayIndex,
         dayName: dayNames[dayIndex],
         isSunday: dayIndex === 0,
         isCurrentMonth,
         targetMonth,
         targetDayKey,
         holiday: getVietnameseHoliday(dayYear, dayMonth, dayDate),
       });
    }
    
    return displayDays;
  };

  const [yearNum] = selectedMonth.split('-').map(Number);

  const filteredDays: DisplayDay[] = React.useMemo(() => {
    return selectedWeek === 'ALL' 
      ? days.map(d => ({
          dateStr: d.dateStr,
          label: d.dateStr,
          dayIndex: d.dayIndex,
          dayName: d.dayName,
          isSunday: d.isSunday,
          isCurrentMonth: true,
          targetMonth: selectedMonth,
          targetDayKey: d.dateStr,
          holiday: d.holiday
        }))
      : getISOWeekDates(selectedWeek, yearNum, selectedMonth);
  }, [selectedWeek, days, yearNum, selectedMonth]);

  // Find understaffed warning days for any given department
  const getDeptWarningDays = React.useCallback((dept: Department) => {
    const deptSchedule = departmentSchedules.find(s => s.department === dept && s.month === selectedMonth);
    const warningDays = new Set<string>();
    if (!deptSchedule) return warningDays;
    
    const limit = dept === 'YHCT - PHCN' || dept === 'LCK' ? 3 : 1;
    filteredDays.forEach(d => {
      let deptActive = 0;
      deptSchedule.schedules.forEach(s => {
        const code = s.schedule[d.dateStr];
        if (code === 'X' || code === 'Đ' || code === 'T') deptActive += 1.0;
        else if (code === 'X/2' || code === 'S' || code === 'C') deptActive += 0.5;
      });
      
      if (deptActive < limit) {
        warningDays.add(d.dateStr);
      }
    });
    return warningDays;
  }, [departmentSchedules, filteredDays, selectedMonth]);

  // Active department warning days set based on current role and selection
  const activeDeptWarnings = React.useMemo(() => {
    if (currentRole !== 'HEAD_OF_NURSING' && currentRole !== 'ADMIN') {
      return new Set<string>();
    }
    const targetDept = selectedDeptForApproval;
    return getDeptWarningDays(targetDept);
  }, [currentRole, selectedDeptForApproval, getDeptWarningDays]);

  const lastScrolledDeptRef = useRef<string>('');

  // Reset scroll tracker on context change
  useEffect(() => {
    lastScrolledDeptRef.current = '';
  }, [currentRole, selectedMonth, selectedWeek]);

  // Handle auto-focus, scroll to department and warning day column when selectedDeptForApproval changes
  useEffect(() => {
    if (currentRole === 'CHIEF_NURSE') return;
    if (!selectedDeptForApproval) return;

    // Only scroll if selected dept actually changed, protecting editing interactions from being scrolled-shifted
    if (lastScrolledDeptRef.current === selectedDeptForApproval) {
      return;
    }
    lastScrolledDeptRef.current = selectedDeptForApproval;

    // 1. Scroll vertically to the selected department header
    const deptId = `dept-row-divider-${selectedDeptForApproval}`;
    const deptEl = document.getElementById(deptId);
    if (deptEl) {
      deptEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // 2. Find target warning day or default to today/first day
    let targetDateStr = '';
    const warningsSet = getDeptWarningDays(selectedDeptForApproval);
    
    if (warningsSet.size > 0) {
      // Find first warning day in order
      const firstWarnDay = filteredDays.find(d => warningsSet.has(d.dateStr));
      if (firstWarnDay) {
        targetDateStr = firstWarnDay.dateStr;
      }
    }

    if (!targetDateStr && filteredDays.length > 0) {
      // Standard fallback to today if today is in the active days
      const today = new Date();
      const todayDateNum = today.getDate();
      const todayDayLabel = todayDateNum < 10 ? `0${todayDateNum}` : String(todayDateNum);
      const todayMatch = filteredDays.find(d => {
        if (d.dateStr.includes('-')) {
          const parts = d.dateStr.split('-');
          return parseInt(parts[2], 10) === todayDateNum;
        }
        return d.dateStr === todayDayLabel;
      });
      if (todayMatch) {
        targetDateStr = todayMatch.dateStr;
      } else {
        targetDateStr = filteredDays[0].dateStr;
      }
    }

    if (targetDateStr) {
      // Scroll horizontally to target column
      const timer = setTimeout(() => {
        const colEl = document.getElementById(`th-day-${targetDateStr}`);
        if (colEl && containerRef.current) {
          const container = containerRef.current;
          const rect = colEl.getBoundingClientRect();
          const containerRect = container.getBoundingClientRect();
          const elementLeft = rect.left - containerRect.left + container.scrollLeft;
          container.scrollTo({
            left: elementLeft - containerRect.width / 2 + rect.width / 2,
            behavior: 'smooth'
          });
        }
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [selectedDeptForApproval, currentRole, filteredDays, getDeptWarningDays]);

  // Get all unique weeks of the year present in this month
  const uniqueWeeksWithRange = React.useMemo(() => {
    const weekMap: Record<number, string[]> = {};
    days.forEach(d => {
      const wNum = getWeekNoOfYear(d.dateStr);
      if (!weekMap[wNum]) {
        weekMap[wNum] = [];
      }
      weekMap[wNum].push(d.dateStr);
    });

    return Object.keys(weekMap).map(Number).sort((a, b) => a - b).map(wNum => {
      const monday = getMondayOfISOWeek(wNum, yearNum);
      const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000);
      
      const formatDayMonth = (dateObj: Date) => {
        const dd = dateObj.getDate() < 10 ? `0${dateObj.getDate()}` : `${dateObj.getDate()}`;
        const mm = (dateObj.getMonth() + 1) < 10 ? `0${(dateObj.getMonth() + 1)}` : `${(dateObj.getMonth() + 1)}`;
        return `${dd}/${mm}`;
      };

      const rangeStr = `${formatDayMonth(monday)} - ${formatDayMonth(sunday)}`;
      return {
        weekNum: wNum,
        rangeStr
      };
    });
  }, [days, selectedMonth, yearNum]);
  const isTodayColumn = (dateStr: string) => {
    const today = new Date();
    const todayYear = today.getFullYear();
    const todayMonth = today.getMonth() + 1;
    const todayDate = today.getDate();
    
    if (dateStr.includes('-')) {
      const parts = dateStr.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      return y === todayYear && m === todayMonth && d === todayDate;
    } else {
      const [selYearStr, selMonthStr] = selectedMonth.split('-');
      const sy = parseInt(selYearStr, 10);
      const sm = parseInt(selMonthStr, 10);
      
      const dayNum = parseInt(dateStr, 10);
      return sy === todayYear && sm === todayMonth && dayNum === todayDate;
    }
  };

  const handleGoToToday = () => {
    const today = new Date();
    const todayMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    onChangeMonth(todayMonthStr);
    
    setSelectedWeek('ALL');
    
    const todayDateNum = today.getDate();
    const formattedDate = todayDateNum < 10 ? `0${todayDateNum}` : String(todayDateNum);
    
    const activeDeptSchedules = departmentSchedules.filter(s => currentRole === 'ADMIN' || s.department === selectedDepartment);
    const firstDept = activeDeptSchedules[0]?.department;
    if (firstDept) {
      const deptStaff = staffList[firstDept] || [];
      if (deptStaff.length > 0) {
        setActiveCell({
          staffId: deptStaff[0].id,
          date: formattedDate
        });
      }
    }
  };

  const isStaffVisibleInMonth = React.useCallback((dept: Department, staff: Staff) => {
    if (staff.status !== 'INACTIVE') return true;
    const deptSche = departmentSchedules.find(s => s.department === dept && s.month === selectedMonth);
    const staffSche = deptSche?.schedules.find(sc => sc.staffId === staff.id);
    if (!staffSche) return false;
    return Object.values(staffSche.schedule || {}).some(code => !!code);
  }, [departmentSchedules, selectedMonth]);

  // Filter schedules based on role and active tab (Chief Nurse strictly scoped)
  const activeSchedules = currentRole === 'CHIEF_NURSE'
    ? departmentSchedules.filter(s => s.department === effectiveDepartment && s.month === selectedMonth)
    : departmentSchedules.filter(s => s.month === selectedMonth);

  // Compute ordered list of all visible staff members in the grid
  const orderedStaffs = React.useMemo(() => {
    const list: Staff[] = [];
    activeSchedules.forEach(deptSchedule => {
      const deptStaffList = staffList[deptSchedule.department] || [];
      const filteredStaffList = deptStaffList.filter(staff =>
        isStaffVisibleInMonth(deptSchedule.department, staff) &&
        (staff.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          staff.major.toLowerCase().includes(searchTerm.toLowerCase()))
      );
      list.push(...filteredStaffList);
    });
    return list;
  }, [activeSchedules, staffList, searchTerm, isStaffVisibleInMonth]);

  const currentDeptSchedule = departmentSchedules.find(s => s.department === effectiveDepartment && s.month === selectedMonth);

  const activeWeekKey = selectedWeek !== 'ALL' ? `${yearNum}-W${String(selectedWeek).padStart(2, '0')}` : null;
  const activeWeekAltKey = selectedWeek !== 'ALL' ? `${yearNum}-W${selectedWeek}` : null;
  const activeWeekInfo = selectedWeek !== 'ALL' ? uniqueWeeksWithRange.find(w => w.weekNum === selectedWeek) : undefined;

  const getWeeklySubForDept = React.useCallback(
    (dept: Department): WeeklySubmission | undefined => {
      if (!activeWeekKey) return undefined;
      const targetId = makeWeeklySubmissionId(activeWeekKey, dept);
      return weeklySubmissions.find(
        w => w.id === targetId || ((w.weekKey === activeWeekKey || w.weekKey === activeWeekAltKey) && w.department === dept)
      );
    },
    [activeWeekKey, activeWeekAltKey, weeklySubmissions]
  );

  const activeWeeklySubmission = getWeeklySubForDept(effectiveDepartment);
  const effectiveDepartmentRecord = departments.find(d => d.name === effectiveDepartment);

  const scopedWorkforceRequests = React.useMemo(() => {
    if (currentRole === 'CHIEF_NURSE') {
      return workforceRequests.filter(r => r.department === effectiveDepartment);
    }
    return workforceRequests;
  }, [workforceRequests, currentRole, effectiveDepartment]);

  const pendingWorkforceCount = scopedWorkforceRequests.filter(r => r.status === 'PENDING').length;

  // Symbols list for popup selections with state local persistence
  const [symbols, setSymbols] = useState<{ code: ScheduleCode; label: string; desc: string; color: string }[]>(() => {
    const cached = localStorage.getItem('song_thuong_convention_symbols_v1');
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {
        console.error('Failed to parse cached symbols', e);
      }
    }
    return [
      { code: 'X', label: 'X', desc: 'Làm cả ngày (1.0)', color: 'bg-emerald-100 text-emerald-800 font-bold border-emerald-300' },
      { code: 'X/2', label: 'X/2', desc: 'Làm nửa ngày (0.5)', color: 'bg-emerald-50 text-emerald-700 font-bold border-emerald-200' },
      { code: 'S', label: 'S', desc: 'Làm sáng (0.5)', color: 'bg-teal-50 text-teal-700 font-bold border-teal-200' },
      { code: 'C', label: 'C', desc: 'Làm chiều (0.5)', color: 'bg-cyan-50 text-cyan-700 font-bold border-cyan-200' },
      { code: 'Đ', label: 'Đ', desc: 'Trực đêm (1.0)', color: 'bg-indigo-900 text-indigo-100 font-bold border-indigo-700' },
      { code: 'T', label: 'T', desc: 'Trực 24h (1.0)', color: 'bg-purple-900 text-purple-100 font-bold border-purple-700' },
      { code: '0', label: '0', desc: 'Nghỉ cả ngày', color: 'bg-rose-100 text-rose-800 font-bold border-rose-300' },
      { code: 'H', label: 'H', desc: 'Đi học chuyên nghiệp', color: 'bg-amber-100 text-amber-800 font-bold border-amber-300' },
      { code: 'KL', label: 'KL', desc: 'Nghỉ không lương', color: 'bg-gray-100 text-gray-700 font-semibold border-gray-300' },
      { code: 'TS', label: 'TS', desc: 'Nghỉ thai sản', color: 'bg-purple-100 text-purple-800 font-bold border-purple-300' },
      { code: 'P', label: 'P', desc: 'Nghỉ phép năm (cộng phép)', color: 'bg-pink-100 text-pink-800 font-bold border-pink-300' },
      { code: '', label: 'Xóa', desc: 'Chưa xếp lịch', color: 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50' }
    ];
  });

  const [showSymbolsConfig, setShowSymbolsConfig] = useState(false);
  const [editingSymbols, setEditingSymbols] = useState<typeof symbols>([]);

  // Excel Import States
  const [showExcelImport, setShowExcelImport] = useState(false);
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [excelParsedData, setExcelParsedData] = useState<{
    staff: Staff;
    department: Department;
    newSchedule: DaySchedule;
    changesCount: number;
    rowsParsed: { dateStr: string; oldCode: string; newCode: string }[];
  }[] | null>(null);
  const [excelImportError, setExcelImportError] = useState<string | null>(null);
  const [excelIsProcessing, setExcelIsProcessing] = useState(false);

  // State for a custom elegant confirmation modal to bypass iframe window.confirm blocks
  const [customConfirm, setCustomConfirm] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const confirmAction = (title: string, message: string, onConfirm: () => void) => {
    setCustomConfirm({
      title,
      message,
      onConfirm: () => {
        onConfirm();
        setCustomConfirm(null);
      }
    });
  };

  // Map keyboard events to schedule actions (Arrow navigation and direct input typing)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!activeCell) return;
      
      const { staffId, date } = activeCell;
      const dept = getStaffDepartment(staffId);
      if (!dept) return;

      // Check if we are active in a typing input/textarea
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        return; 
      }

      // If active element is a select dropdown inside our cell, let it handle the keys
      if (document.activeElement?.tagName === 'SELECT' && isEditingCell) {
        if (e.key === 'Escape') {
          setIsEditingCell(false);
          // Restore focus to td
          const tdEl = document.getElementById(`td-${staffId}-${date}`);
          tdEl?.focus();
        }
        return;
      }

      const key = e.key;
      const lowerKey = key.toLowerCase();

      // 1. Arrow keys navigation support (Excel style: Up, Down, Left, Right)
      if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'ArrowUp' || key === 'ArrowDown') {
        e.preventDefault();
        
        const currentDayIndex = filteredDays.findIndex(d => d.dateStr === date);
        const currentStaffIndex = orderedStaffs.findIndex(s => s.id === staffId);
        
        let nextDayIndex = currentDayIndex;
        let nextStaffIndex = currentStaffIndex;

        if (key === 'ArrowRight') {
          if (currentDayIndex + 1 < filteredDays.length) {
            nextDayIndex = currentDayIndex + 1;
          }
        } else if (key === 'ArrowLeft') {
          if (currentDayIndex > 0) {
            nextDayIndex = currentDayIndex - 1;
          }
        } else if (key === 'ArrowDown') {
          if (currentStaffIndex + 1 < orderedStaffs.length) {
            nextStaffIndex = currentStaffIndex + 1;
          }
        } else if (key === 'ArrowUp') {
          if (currentStaffIndex > 0) {
            nextStaffIndex = currentStaffIndex - 1;
          }
        }

        if (nextDayIndex !== currentDayIndex || nextStaffIndex !== currentStaffIndex) {
          const nextStaffId = orderedStaffs[nextStaffIndex].id;
          const nextDateStr = filteredDays[nextDayIndex].dateStr;
          setActiveCell({
            staffId: nextStaffId,
            date: nextDateStr
          });
          setSelectedCells([{ staffId: nextStaffId, dateStr: nextDateStr }]);
          setIsEditingCell(false);
        }
        return;
      }

      // 2. Escape key to clear selection
      if (key === 'Escape') {
        e.preventDefault();
        setActiveCell(null);
        setSelectedCells([]);
        setIsEditingCell(false);
        return;
      }

      // 3. Enter or Space bar to open dropdown select
      if (key === 'Enter') {
        e.preventDefault();
        setIsEditingCell(true);
        return;
      }

      let codeToApply: ScheduleCode | null = null;

      // 4. Backspace/Delete key or space (if not Enter triggering) -> Clear schedule day and auto-advance
      if (lowerKey === 'backspace' || lowerKey === 'delete') {
        e.preventDefault();
        codeToApply = '';
      }
      // 5. Typing code characters directly on cell
      else if (key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        // Find best matching symbol in the grid symbols list
        const matchedSym = symbols.find(sym => {
          const sCode = sym.code.toLowerCase();
          const sLabel = sym.label.toLowerCase();
          
          if (sCode === lowerKey || sLabel === lowerKey) return true;
          
          // Custom helpers for Vietnamese accents & codes
          if (sym.code === 'Đ' && (lowerKey === 'd' || lowerKey === 'đ')) return true;
          if (sym.label === 'Đ' && (lowerKey === 'd' || lowerKey === 'đ')) return true;
          if (sCode === 'kl' && lowerKey === 'k') return true;
          if (sCode === 'ts' && lowerKey === 't') return true;
          if (sCode === 'x/2' && (lowerKey === '2' || lowerKey === '/')) return true;

          return false;
        });

        if (matchedSym) {
          e.preventDefault();
          codeToApply = matchedSym.code;
        } else {
          // Fallback first character prefix match
          const partMatch = symbols.find(sym => sym.code.toLowerCase().startsWith(lowerKey));
          if (partMatch) {
            e.preventDefault();
            codeToApply = partMatch.code;
          }
        }
      }

      if (codeToApply !== null) {
        if (!isStaffEditable(staffId)) {
          setInlineNotice({
            type: 'error',
            text: 'Ô lịch đang bị khóa (tuần đã duyệt, đang chờ duyệt hoặc khoa tạm ngưng). Không thể chỉnh sửa.'
          });
          setIsEditingCell(false);
          return;
        }
        if (selectedCells.length > 1) {
          handleApplyBatchCode(codeToApply);
        } else {
          const targetDay = filteredDays.find(fd => fd.dateStr === date);
          if (targetDay) {
            onUpdateSchedule(dept, staffId, targetDay.targetDayKey, codeToApply, targetDay.targetMonth);
          } else {
            onUpdateSchedule(dept, staffId, date, codeToApply);
          }
          // Automatically jump to the next cell (next day in filteredDays) on the same staff row
          const currentDayIndex = filteredDays.findIndex(d => d.dateStr === date);
          if (currentDayIndex + 1 < filteredDays.length) {
            const nextDayStr = filteredDays[currentDayIndex + 1].dateStr;
            setActiveCell({
              staffId: staffId,
              date: nextDayStr
            });
            setSelectedCells([{ staffId, dateStr: nextDayStr }]);
          } else {
            // Keep on current cell but select it
            setActiveCell({
              staffId: staffId,
              date: date
            });
            setSelectedCells([{ staffId, dateStr: date }]);
          }
          setIsEditingCell(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeCell, isEditingCell, filteredDays, orderedStaffs, symbols, onUpdateSchedule, selectedCells]);

  const getStaffDepartment = (staffId: string): Department | null => {
    for (const [dept, staffs] of Object.entries(staffList)) {
      if (staffs.some(s => s.id === staffId)) {
        return dept as Department;
      }
    }
    return null;
  };

  const isStaffEditable = (staffId: string): boolean => {
    const dept = getStaffDepartment(staffId);
    if (!dept) return false;
    const deptSchedule = departmentSchedules.find(s => s.department === dept && s.month === selectedMonth);
    const deptRecord = departments.find(d => d.name === dept);
    const weeklySub = getWeeklySubForDept(dept);
    return canEditCellByWeeklyStatus(
      currentUser || ({ username: currentRole.toLowerCase(), role: currentRole, fullName: '', department: effectiveDepartment } as AuthUser),
      currentRole,
      dept,
      deptSchedule?.status || 'DRAFT',
      weeklySub?.status,
      deptRecord?.status
    );
  };

  const getStaffDetails = (staffId: string): Staff | undefined => {
    for (const staffs of Object.values(staffList)) {
      const match = staffs.find(s => s.id === staffId);
      if (match) return match;
    }
    return undefined;
  };

  // Safe numerical summaries of schedule
  const getStaffSummary = (schedule: DaySchedule) => {
    let totalWorkdays = 0;
    let personalLeaves = 0;
    let unpaidLeaves = 0;
    let maternityLeaves = 0;
    let studyDays = 0;

    Object.entries(schedule).forEach(([dateKey, code]) => {
      // Only count days belonging to the primary month (represented by 2-digit keys like "01", "25", etc.)
      if (dateKey.length === 2) {
        if (code === 'X' || code === 'Đ' || code === 'T') totalWorkdays += 1.0;
        else if (code === 'X/2' || code === 'S' || code === 'C') totalWorkdays += 0.5;
        else if (code === 'P') personalLeaves += 1;
        else if (code === 'KL') unpaidLeaves += 1;
        else if (code === 'TS') maternityLeaves += 1;
        else if (code === 'H') studyDays += 1;
      }
    });

    return { totalWorkdays, personalLeaves, unpaidLeaves, maternityLeaves, studyDays };
  };

  const handleCellMouseDown = (staffId: string, dateStr: string, e: React.MouseEvent) => {
    if (e.button !== 0) return; // Only left-click
    setIsDragging(true);
    setDragStart({ staffId, dateStr });
    setSelectedCells([{ staffId, dateStr }]);
    setActiveCell({ staffId, date: dateStr });
  };

  const handleCellMouseEnter = (staffId: string, dateStr: string) => {
    setHoveredDate(dateStr);
    if (!isDragging || !dragStart) return;

    const startStaffIdx = orderedStaffs.findIndex(s => s.id === dragStart.staffId);
    const endStaffIdx = orderedStaffs.findIndex(s => s.id === staffId);
    const startDayIdx = filteredDays.findIndex(d => d.dateStr === dragStart.dateStr);
    const endDayIdx = filteredDays.findIndex(d => d.dateStr === dateStr);

    if (startStaffIdx === -1 || endStaffIdx === -1 || startDayIdx === -1 || endDayIdx === -1) return;

    const minStaffIdx = Math.min(startStaffIdx, endStaffIdx);
    const maxStaffIdx = Math.max(startStaffIdx, endStaffIdx);
    const minDayIdx = Math.min(startDayIdx, endDayIdx);
    const maxDayIdx = Math.max(startDayIdx, endDayIdx);

    const newSelection: { staffId: string; dateStr: string }[] = [];
    for (let sIdx = minStaffIdx; sIdx <= maxStaffIdx; sIdx++) {
      const s = orderedStaffs[sIdx];
      for (let dIdx = minDayIdx; dIdx <= maxDayIdx; dIdx++) {
        const d = filteredDays[dIdx];
        newSelection.push({ staffId: s.id, dateStr: d.dateStr });
      }
    }
    setSelectedCells(newSelection);
  };

  const handleTouchStart = (staffId: string, dateStr: string, e: React.TouchEvent) => {
    setIsDragging(true);
    setDragStart({ staffId, dateStr });
    setSelectedCells([{ staffId, dateStr }]);
    setActiveCell({ staffId, date: dateStr });
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || !dragStart) return;
    const touch = e.touches[0];
    const targetEl = document.elementFromPoint(touch.clientX, touch.clientY);
    if (!targetEl) return;
    
    const tdEl = targetEl.closest('td[id^="td-"]');
    if (tdEl) {
      const idParts = tdEl.id.split('-');
      if (idParts.length >= 3) {
        const dateStr = idParts[idParts.length - 1];
        const staffId = idParts.slice(1, idParts.length - 1).join('-');
        handleCellMouseEnter(staffId, dateStr);
      }
    }
  };

  const handleApplyBatchCode = (code: ScheduleCode) => {
    if (selectedCells.length === 0) return;

    const editableCells = selectedCells.filter(cell => isStaffEditable(cell.staffId));
    if (editableCells.length === 0) {
      setInlineNotice({
        type: 'error',
        text: 'Các ô đã chọn đang bị khóa chỉnh sửa do tuần đã duyệt hoặc khoa tạm ngưng.'
      });
      setSelectedCells([]);
      setActiveCell(null);
      return;
    }

    if (onBulkUpdateSchedules) {
      // Clone the current schedules
      const updatedSchedules = JSON.parse(JSON.stringify(departmentSchedules)) as DepartmentSchedule[];

      editableCells.forEach(cell => {
        const dept = getStaffDepartment(cell.staffId);
        if (!dept) return;

        const targetDay = filteredDays.find(fd => fd.dateStr === cell.dateStr);
        const dayKey = targetDay ? targetDay.targetDayKey : cell.dateStr;
        const targetMonth = targetDay ? targetDay.targetMonth : selectedMonth;

        let deptSche = updatedSchedules.find(s => s.department === dept && s.month === targetMonth);
        if (!deptSche) {
          const newSche: DepartmentSchedule = {
            department: dept,
            month: targetMonth,
            status: 'DRAFT',
            schedules: [],
            updatedAt: new Date().toISOString()
          };
          updatedSchedules.push(newSche);
          deptSche = newSche;
        }

        let staffSche = deptSche.schedules.find(s => s.staffId === cell.staffId);
        if (!staffSche) {
          staffSche = {
            staffId: cell.staffId,
            schedule: {},
            notes: ''
          };
          deptSche.schedules.push(staffSche);
        }

        staffSche.schedule[dayKey] = code;
      });

      onBulkUpdateSchedules(updatedSchedules);
    } else {
      // Fallback
      editableCells.forEach(cell => {
        const dept = getStaffDepartment(cell.staffId);
        if (!dept) return;
        const targetDay = filteredDays.find(fd => fd.dateStr === cell.dateStr);
        if (targetDay) {
          onUpdateSchedule(dept, cell.staffId, targetDay.targetDayKey, code, targetDay.targetMonth);
        } else {
          onUpdateSchedule(dept, cell.staffId, cell.dateStr, code);
        }
      });
    }

    setSelectedCells([]);
    setActiveCell(null);
  };

  const handleApplyCode = (code: ScheduleCode) => {
    if (!activeCell) return;
    const { staffId, date } = activeCell;
    if (!isStaffEditable(staffId)) {
      setInlineNotice({
        type: 'error',
        text: 'Ô lịch đang bị khóa (tuần đã duyệt hoặc khoa tạm ngưng). Không thể cập nhật.'
      });
      return;
    }
    const dept = getStaffDepartment(staffId);
    if (dept) {
      const targetDay = filteredDays.find(fd => fd.dateStr === date);
      if (targetDay) {
        onUpdateSchedule(dept, staffId, targetDay.targetDayKey, code, targetDay.targetMonth);
      } else {
        onUpdateSchedule(dept, staffId, date, code);
      }
      
      // Automatically jump to the next cell on the same staff row
      const currentDayIndex = filteredDays.findIndex(d => d.dateStr === date);
      if (currentDayIndex + 1 < filteredDays.length) {
        setActiveCell({
          staffId: staffId,
          date: filteredDays[currentDayIndex + 1].dateStr
        });
      } else {
        // Keep on current cell but select it
        setActiveCell({
          staffId: staffId,
          date: date
        });
      }
    }
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffName.trim()) return;
    onAddStaff(addFormDept, newStaffName, newStaffGender, newStaffMajor, newStaffIsChief);
    setNewStaffName('');
    setNewStaffIsChief(false);
    setShowAddForm(false);
  };

  const handleProcessExcel = (file: File) => {
    setExcelIsProcessing(true);
    setExcelImportError(null);
    setExcelParsedData(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        if (!data) throw new Error("Không thể đọc dữ liệu file.");
        
        let workbook;
        if (file.name.endsWith('.xls')) {
          workbook = XLSX.read(data, { type: 'binary' });
        } else {
          workbook = XLSX.read(data, { type: 'array' });
        }
        
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        if (!worksheet) throw new Error("File Excel không có sheet nào.");
        
        const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1 }) as any[][];
        if (rawRows.length === 0) throw new Error("File Excel rỗng.");
        
        const [yearStr, monthStrPart] = selectedMonth.split('-');
        const year = parseInt(yearStr, 10);
        const monthNum = parseInt(monthStrPart, 10);
        const length = new Date(year, monthNum, 0).getDate();
        
        const allStaffs: { staff: Staff; department: Department }[] = [];
        Object.entries(staffList).forEach(([dept, list]) => {
          list.forEach(s => {
            allStaffs.push({ staff: s, department: dept as Department });
          });
        });
        
        const results: {
          staff: Staff;
          department: Department;
          newSchedule: DaySchedule;
          changesCount: number;
          rowsParsed: { dateStr: string; oldCode: string; newCode: string }[];
        }[] = [];
        
        const cleanName = (val: any) => {
          if (!val || typeof val !== 'string') return '';
          return val.trim().toLowerCase().replace(/\s+/g, ' ');
        };
        
        const cleanValue = (val: any): ScheduleCode => {
          if (val === undefined || val === null) return '';
          const str = String(val).trim().toUpperCase();
          if (str === '—' || str === '-' || str === '') return '';
          if (str === 'X' || str === '1' || str === '1.0' || str === 'X (LÀM CẢ NGÀY (1.0))') return 'X';
          if (str === '0' || str === 'O' || str === 'REST' || str === '0 (NGHỈ)') return '0';
          const matched = symbols.find(s => s.code.toUpperCase() === str);
          if (matched) return matched.code as ScheduleCode;
          return str as ScheduleCode;
        };
        
        rawRows.forEach((row) => {
          if (!row || row.length < 3) return;
          
          const potentialName1 = row[2];
          const potentialName2 = row[1];
          
          const cleanedName1 = cleanName(potentialName1);
          const cleanedName2 = cleanName(potentialName2);
          
          const match = allStaffs.find(item => {
            const sysCleanedN = cleanName(item.staff.name);
            return (cleanedName1 && sysCleanedN === cleanedName1) || (cleanedName2 && sysCleanedN === cleanedName2);
          });
          
          if (match) {
            let startColIdx = 5;
            if (cleanedName2 && cleanName(match.staff.name) === cleanedName2) {
              startColIdx = 4;
            }
            
            const deptSche = departmentSchedules.find(s => s.department === match.department && s.month === selectedMonth);
            const staffSche = deptSche?.schedules.find(sc => sc.staffId === match.staff.id);
            const extSchedule = staffSche?.schedule || {};
            
            const newSchedule: DaySchedule = { ...extSchedule };
            const rowsParsed: { dateStr: string; oldCode: string; newCode: string }[] = [];
            let changesCount = 0;
            
            for (let i = 1; i <= length; i++) {
              const dateStr = i < 10 ? `0${i}` : `${i}`;
              const cellVal = row[startColIdx + i - 1];
              const parsedCode = cleanValue(cellVal);
              const oldCode = extSchedule[dateStr] || '';
              
              if (parsedCode !== oldCode) {
                newSchedule[dateStr] = parsedCode;
                changesCount++;
                rowsParsed.push({
                  dateStr,
                  oldCode: oldCode || '—',
                  newCode: parsedCode || '—'
                });
              }
            }
            
            results.push({
              staff: match.staff,
              department: match.department,
              newSchedule,
              changesCount,
              rowsParsed
            });
          }
        });
        
        if (results.length === 0) {
          throw new Error("Không tìm thấy nhân sự nào trùng khớp tên với danh sách của bệnh viện trong file Excel này. Vui lòng kiểm tra lại cột Họ và Tên.");
        }
        
        setExcelParsedData(results);
      } catch (err: any) {
        console.error(err);
        setExcelImportError(err.message || "Đã xảy ra lỗi khi xử lý file Excel.");
      } finally {
        setExcelIsProcessing(false);
      }
    };

    reader.onerror = () => {
      setExcelImportError("Không thể đọc file.");
      setExcelIsProcessing(false);
    };

    if (file.name.endsWith('.xls')) {
      reader.readAsBinaryString(file);
    } else {
      reader.readAsArrayBuffer(file);
    }
  };

  const handleSaveImport = () => {
    if (!excelParsedData || !onBulkUpdateSchedules) return;
    
    let updatedSchedules = [...departmentSchedules];
    let totalImportedStaffs = 0;
    let totalImportedCells = 0;
    
    excelParsedData.forEach(item => {
      if (item.changesCount === 0) return;
      
      const dept = item.department;
      let deptSche = updatedSchedules.find(s => s.department === dept && s.month === selectedMonth);
      
      if (!deptSche) {
        const staffs = staffList[dept] || [];
        const staffSchedules = staffs.map(staff => ({
          staffId: staff.id,
          schedule: {}
        }));
        
        deptSche = {
          department: dept,
          month: selectedMonth,
          schedules: staffSchedules,
          status: 'DRAFT',
          updatedAt: new Date().toISOString()
        };
        updatedSchedules.push(deptSche);
      }
      
      const updatedSchedulesInDept = deptSche.schedules.map(sc => {
        if (sc.staffId === item.staff.id) {
          totalImportedStaffs++;
          totalImportedCells += item.changesCount;
          return {
            ...sc,
            schedule: item.newSchedule
          };
        }
        return sc;
      });
      
      updatedSchedules = updatedSchedules.map(s => {
        if (s.department === dept && s.month === selectedMonth) {
          return {
            ...s,
            schedules: updatedSchedulesInDept,
            updatedAt: new Date().toISOString()
          };
        }
        return s;
      });
    });
    
    onBulkUpdateSchedules(updatedSchedules);
    setShowExcelImport(false);
    setExcelFile(null);
    setExcelParsedData(null);
    
    confirmAction(
      "Nhập Excel thành công",
      `Đã cập nhật lịch làm việc thành công cho ${totalImportedStaffs} nhân viên, ghi nhận ${totalImportedCells} sự thay đổi so với lịch cũ.`,
      () => {}
    );
  };

  const statusColors = {
    DRAFT: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
    SUBMITTED: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    APPROVED: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]',
    REJECTED: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
  };

  const statusLabels = {
    DRAFT: 'Bản Nháp (Chưa Gửi)',
    SUBMITTED: 'Chờ Phê Duyệt',
    APPROVED: 'Đã Duyệt',
    REJECTED: 'Từ Chối - Chờ Sửa'
  };

  return (
    <div className="his-card overflow-hidden">
      
      {/* Khu vực 2 & 3: Bộ điều khiển thời gian, tìm kiếm, điều hành và phê duyệt */}
      <div className="his-toolbar p-3 sm:p-3.5 flex flex-col gap-3">
        
        {/* Khu vực 2 — Hàng 1: Nhãn THÁNG + Nút tháng trước/tháng sau + Tháng/năm đang chọn */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-bold text-[#172B4D] uppercase tracking-wider">THÁNG</span>
            <MonthSelector selectedMonth={selectedMonth} onChangeMonth={onChangeMonth} />
          </div>

          <div className="text-[11px] text-[#64748B] font-medium hidden lg:block">
            {selectedWeek === 'ALL' 
              ? "• Mẹo: Chọn xem từng tuần để tối ưu tỉ lệ hiển thị."
              : `• Đang xem độc lập Tuần ${selectedWeek}. Nhập phím tắt tự nhảy ô trong tuần.`
            }
          </div>
        </div>

        {/* Khu vực 2 — Hàng 2: Cả tháng + Danh sách các tuần trên 1 hàng ngang duy nhất (cuộn ngang nếu thiếu chỗ) */}
        <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto scrollbar-thin p-1 bg-[#EFF3F8] border border-[#DCE4EE] rounded-lg w-full">
          <button
            id="week-btn-all"
            type="button"
            onClick={() => setSelectedWeek('ALL')}
            className={`h-8 px-3 text-xs font-bold rounded-md transition-colors cursor-pointer shrink-0 whitespace-nowrap tabular-nums border ${
              selectedWeek === 'ALL'
                ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                : 'bg-white text-[#475569] border-[#DCE4EE] hover:bg-[#EFF6FF] hover:border-[#93C5FD] hover:text-[#1677FF]'
            }`}
          >
            Cả tháng ({days.length} ngày)
          </button>
          {uniqueWeeksWithRange.map(({ weekNum, rangeStr }) => (
            <button
              key={weekNum}
              id={`week-btn-${weekNum}`}
              type="button"
              onClick={() => setSelectedWeek(weekNum)}
              className={`h-8 px-3 text-xs font-bold rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0 whitespace-nowrap tabular-nums border ${
                selectedWeek === weekNum
                  ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                  : 'bg-white text-[#475569] border-[#DCE4EE] hover:bg-[#EFF6FF] hover:border-[#93C5FD] hover:text-[#1677FF]'
              }`}
            >
              <span>Tuần {weekNum}</span>
              <span className={`text-[10.5px] font-mono font-medium ${selectedWeek === weekNum ? 'text-[#DBEAFE]' : 'text-[#64748B]'}`}>({rangeStr})</span>
            </button>
          ))}
        </div>

        {/* Khu vực 2 — Hàng 3: Thanh tìm kiếm nhân sự */}
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B] pointer-events-none" />
          <input
            type="text"
            placeholder="Tìm họ tên, chuyên ngành..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="his-input w-full h-9 pl-9 pr-3 text-xs font-medium"
          />
        </div>

        {/* Khu vực 3: Điều hành và phê duyệt (Nhóm A: Quy trình duyệt khoa | Nhóm B: Quản lý và thao tác) */}
        <div
          className={`flex flex-col gap-2.5 border-t border-[#DCE4EE] pt-3 ${
            currentRole === 'CHIEF_NURSE'
              ? 'lg:flex-row lg:items-center lg:justify-between'
              : '2xl:flex-row 2xl:items-center 2xl:justify-between'
          }`}
        >
          
          {/* Nhóm A – QUY TRÌNH DUYỆT KHOA (Bên trái) */}
          <div className="flex flex-wrap items-center gap-2">
            
            {/* Chief Nurse status info & Submit btn */}
            {currentRole === 'CHIEF_NURSE' && currentDeptSchedule && (
              <div className="inline-flex flex-wrap items-center gap-2 bg-white px-2.5 py-1.5 border border-[#DCE4EE] rounded-lg">
                <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">Khoa:</span>
                <span className={`px-2.5 py-1 text-[11px] font-bold border rounded-md ${statusColors[currentDeptSchedule.status]}`}>
                  {statusLabels[currentDeptSchedule.status]}
                </span>
                
                {(currentDeptSchedule.status === 'DRAFT' || currentDeptSchedule.status === 'REJECTED') && (
                  <button
                    id="btn-submit-dept-schedule"
                    onClick={() => onUpdateStatus(selectedDepartment, 'SUBMITTED')}
                    className="his-btn his-btn-primary h-[34px] px-3 text-xs"
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Nộp lịch</span>
                  </button>
                )}

                {currentDeptSchedule.feedback && (
                  <div className="flex items-center gap-1.5 text-[#B91C1C] font-semibold bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-1 rounded-md text-[11px]">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" />
                    <span className="max-w-[200px] truncate" title={currentDeptSchedule.feedback}>
                      <strong>Sửa:</strong> {currentDeptSchedule.feedback}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Admin / Head of Nursing Approvals */}
            {(currentRole === 'HEAD_OF_NURSING' || currentRole === 'ADMIN') && (
              <div className="inline-flex flex-wrap items-center gap-2 bg-[#EFF6FF] px-2.5 py-1.5 rounded-lg border border-[#BFDBFE]">
                <label htmlFor="dept-approve" className="text-xs font-bold text-[#172B4D] shrink-0">Duyệt khoa:</label>
                <select
                  id="dept-approve"
                  value={selectedDeptForApproval}
                  onChange={(e) => setSelectedDeptForApproval(e.target.value as Department)}
                  className="h-[34px] text-xs font-bold text-[#172B4D] bg-white border border-[#CBD5E1] px-2.5 focus:outline-none focus:border-[#1677FF] rounded-lg cursor-pointer max-w-[170px] truncate"
                >
                  {departmentSchedules.filter(s => s.month === selectedMonth).map(s => (
                    <option key={s.department} value={s.department}>Khoa {s.department} ({statusLabels[s.status]})</option>
                  ))}
                </select>

                {(() => {
                  const numWarningDays = activeDeptWarnings.size;
                  return numWarningDays > 0 ? (
                    <span className="inline-flex items-center gap-1.5 h-[34px] text-xs bg-[#FFF7ED] text-[#C2410C] border border-[#FDBA74] px-2.5 rounded-lg font-bold shrink-0 tabular-nums" title={`Có ${numWarningDays} ngày chưa đạt quân số tối thiểu!`}>
                      <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0" />
                      <span>Cần sửa: {numWarningDays} ngày</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 h-[34px] text-xs bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] px-2.5 rounded-lg font-bold shrink-0">
                      <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                      <span>Hợp lệ</span>
                    </span>
                  );
                })()}

                <div className="inline-flex items-center gap-1.5">
                  <button
                    id="btn-head-approve"
                    onClick={() => onUpdateStatus(selectedDeptForApproval, 'APPROVED')}
                    className="his-btn his-btn-success h-[34px] px-3 text-xs"
                    title="Phê duyệt lịch làm việc khoa đang chọn"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Duyệt</span>
                  </button>

                  <button
                    id="btn-head-reject"
                    onClick={() => {
                      setShowRejectModal(true);
                    }}
                    className="his-btn his-btn-danger h-[34px] px-3 text-xs"
                    title="Bác bỏ hoặc yêu cầu khoa sửa lại lịch đăng ký"
                  >
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span>Ý kiến</span>
                  </button>
                </div>
              </div>
            )}

          </div>

          {/* Nhóm B – QUẢN LÝ VÀ THAO TÁC (1 hàng đồng bộ, ưu tiên từ quan trọng đến phụ) */}
          <div className="flex items-center gap-2 flex-nowrap overflow-x-auto scrollbar-none pb-0.5 sm:pb-0">
            
            {/* 1. Tạo lịch làm việc tuần — Nút hành động chính (Primary CTA) */}
            {(currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING' || currentRole === 'CHIEF_NURSE') && (
              <button
                id="btn-create-weekly-schedule"
                onClick={() => setShowWeeklyScheduleModal(true)}
                className="his-btn his-btn-primary h-9 px-3.5 text-xs shrink-0"
                title="Tạo lịch làm việc tuần, lựa chọn xuất Excel hoặc Word và tùy chỉnh số lượng chuyên môn"
              >
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Tạo lịch làm việc tuần</span>
              </button>
            )}

            {/* 2. Nhân sự — Nút phụ quan trọng (Trắng viền xanh) */}
            <button
              id="btn-manage-staff-directory"
              onClick={() => {
                setManageDept(selectedDepartment);
                setShowStaffManagementModal(true);
              }}
              className="his-btn his-btn-outline-primary h-[34px] px-3 text-xs shrink-0 tabular-nums"
              title="Quản lý danh sách nhân sự - thêm mới, đổi thông tin nhân viên"
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>Nhân sự ({orderedStaffs.length})</span>
            </button>

            {/* 3. Nhập Excel (Admin) — Nút phụ quan trọng (Trắng viền xanh, nằm cùng Nhóm B) */}
            {currentRole === 'ADMIN' && (
              <button
                id="btn-admin-import-excel"
                onClick={() => {
                  setExcelFile(null);
                  setExcelParsedData(null);
                  setExcelImportError(null);
                  setShowExcelImport(true);
                }}
                className="his-btn his-btn-outline-primary h-[34px] px-3 text-xs shrink-0"
                title="Nhập dữ liệu phân ca làm việc từ file Excel"
              >
                <FileUp className="w-4 h-4 shrink-0" />
                <span>Nhập Excel</span>
              </button>
            )}

            {/* 4. Ký hiệu (Admin) — Nút phụ trung tính */}
            {currentRole === 'ADMIN' && (
              <button
                id="btn-admin-config-symbols"
                onClick={() => {
                  setEditingSymbols(JSON.parse(JSON.stringify(symbols)));
                  setShowSymbolsConfig(true);
                }}
                className="his-btn his-btn-secondary h-[34px] px-3 text-xs shrink-0"
                title="Quản lý cấu hình & ký hiệu quy ước ca làm việc"
              >
                <Sliders className="w-4 h-4 text-[#475569] shrink-0" />
                <span>Ký hiệu</span>
              </button>
            )}

            {/* 5. Hướng dẫn — Nút phụ nhẹ nhàng */}
            <button
              id="btn-chief-nurse-manual"
              onClick={() => setShowChiefNurseGuide(true)}
              className="his-btn his-btn-secondary h-[34px] px-3 text-xs shrink-0"
              title="Đọc cẩm nang toàn bộ thao tác lập lịch, phân quyền"
            >
              <HelpCircle className="w-4 h-4 text-[#475569] shrink-0" />
              <span>Hướng dẫn</span>
            </button>

          </div>

        </div>

      </div>

      {/* Admin Deletion Approvals Panel */}
      {currentRole === 'ADMIN' && deleteRequests.filter(r => r.status === 'PENDING').length > 0 && (
        <div className="mx-4 mt-3 p-4 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg animate-fade-in">
          <div className="flex items-center gap-2 mb-1.5">
            <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
            <span className="text-xs font-bold text-[#92400E] uppercase tracking-wide">
              Yêu cầu xóa nhân sự chờ Admin phê duyệt ({deleteRequests.filter(r => r.status === 'PENDING').length})
            </span>
          </div>
          <p className="text-xs text-[#92400E] mb-3 font-medium">
            Các chuyên viên, Điều dưỡng trưởng khoa đã đề xuất xóa nhân sự sau đây. Vui lòng ấn &quot;Duyệt Xóa&quot; để gỡ bỏ hoặc &quot;Từ chối&quot; để bỏ qua đề xuất.
          </p>
          <div className="overflow-x-auto border border-[#FDE68A] rounded-lg bg-white">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FEF3C7] text-[11px] font-bold text-[#92400E] uppercase tracking-wider border-b border-[#FDE68A]">
                  <th className="p-2.5 pl-4">Nhân sự đề xuất xóa</th>
                  <th className="p-2.5">Khoa phòng</th>
                  <th className="p-2.5">Người đề xuất</th>
                  <th className="p-2.5">Thời gian</th>
                  <th className="p-2.5 pr-4 text-right">Thao tác phê duyệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FEF3C7]">
                {deleteRequests.filter(r => r.status === 'PENDING').map(req => (
                  <tr key={req.id} className="text-xs text-[#334155] hover:bg-[#FFFBEB] transition-colors">
                    <td className="p-2.5 pl-4 font-semibold text-[#172B4D]">{req.staffName}</td>
                    <td className="p-2.5 font-medium">{req.department}</td>
                    <td className="p-2.5 text-[#64748B] font-medium">{req.requestedBy}</td>
                    <td className="p-2.5 text-[11px] font-mono tabular-nums text-[#64748B]">
                      {new Date(req.timestamp).toLocaleString('vi-VN')}
                    </td>
                    <td className="p-2.5 pr-4 text-right">
                      <div className="inline-flex gap-2 justify-end">
                        <button
                          id={`reject-delete-req-${req.id}`}
                          type="button"
                          onClick={() => onRejectDeleteStaff?.(req.id)}
                          className="his-btn his-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <XCircle className="w-3.5 h-3.5 text-[#64748B]" />
                          <span>Từ chối</span>
                        </button>
                        <button
                          id={`approve-delete-req-${req.id}`}
                          type="button"
                          onClick={() => {
                            confirmAction(
                              "Phê duyệt yêu cầu xóa",
                              `Xác nhận đồng ý phê duyệt xóa nhân viên ${req.staffName} khỏi khoa ${req.department}? Thao tác này sẽ gỡ bỏ dữ liệu và lịch trực của họ.`,
                              () => {
                                onApproveDeleteStaff?.(req.id);
                              }
                            );
                          }}
                          className="his-btn his-btn-danger px-2.5 py-1 text-[11px]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Duyệt Xóa</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Khu vực 4: Tổng hợp chuyên môn và trình độ học vấn (Chỉ hiển thị với Admin và Trưởng phòng điều dưỡng) */}
      {selectedWeek !== 'ALL' && (currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING') && (
        <div className="mx-3 sm:mx-4 my-2.5 p-3.5 bg-white border border-[#DCE4EE] rounded-xl shadow-xs animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[#DCE4EE]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#172B4D] uppercase tracking-wide flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#1677FF] shrink-0" />
                <span>Tổng hợp chuyên môn &amp; trình độ học vấn — Tuần {selectedWeek}</span>
              </span>
              {activeWeeklyStats.isCustom && (
                <span className="text-[11px] bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] px-2 py-0.5 rounded-md font-bold">
                  Đã chỉnh sửa thủ công
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowWeeklyScheduleModal(true)}
              className="his-btn his-btn-secondary h-8 px-3 text-xs"
              title="Chỉnh sửa thủ công các chỉ số tổng hợp"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>Chỉnh sửa số lượng</span>
            </button>
          </div>

          {(() => {
            const statsToDisplay = ensureStatsWithItems(activeWeeklyStats);
            return (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs tabular-nums">
                {/* Nhóm Điều dưỡng */}
                <div className="bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg px-3 py-2 flex flex-col gap-1">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-1">
                    <span className="font-bold text-[#172B4D]">Điều dưỡng</span>
                    <strong className="text-[#1677FF] font-extrabold">{statsToDisplay.totalNurses} người</strong>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-[#475569]">
                    {statsToDisplay.nurseItems?.map((it) => {
                      const clean = it.label.replace(/^ĐĐ:?\s*/i, '');
                      return (
                        <span key={it.id} className="font-medium whitespace-nowrap">
                          {clean}: <strong className="text-[#172B4D]">{it.value}</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Nhóm Kỹ thuật viên */}
                <div className="bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg px-3 py-2 flex flex-col gap-1">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-1">
                    <span className="font-bold text-[#172B4D]">Kỹ thuật viên</span>
                    <strong className="text-[#0F766E] font-extrabold">{statsToDisplay.totalTechs} người</strong>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-[#475569]">
                    {statsToDisplay.techItems?.map((it) => {
                      const clean = it.label.replace(/^KTV:?\s*/i, '');
                      return (
                        <span key={it.id} className="font-medium whitespace-nowrap">
                          {clean}: <strong className="text-[#172B4D]">{it.value}</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Nhóm Y sỹ + khác */}
                <div className="bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg px-3 py-2 flex flex-col gap-1">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-1">
                    <span className="font-bold text-[#172B4D]">Y sỹ + khác</span>
                    <strong className="text-[#334155] font-extrabold">{statsToDisplay.totalOthers} người</strong>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-[#475569]">
                    {statsToDisplay.otherItems?.map((it) => {
                      const clean = it.label.replace(/^YS:?\s*/i, '');
                      return (
                        <span key={it.id} className="font-medium whitespace-nowrap">
                          {clean}: <strong className="text-[#172B4D]">{it.value}</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="mt-2.5 px-3 py-2 rounded-lg bg-[#ECFDF5] border border-[#BBF7D0] flex flex-wrap items-center justify-between gap-2 text-[#15803D] font-bold text-xs tabular-nums">
            <span>Tổng cộng toàn viện: <strong className="text-[13px]">{activeWeeklyStats.totalStaffs} người</strong></span>
            <span className="text-[11px] text-[#475569] font-normal italic">
              Khung số liệu này sẽ tự động xuất cùng bảng tuần ra Excel &amp; Word
            </span>
          </div>
        </div>
      )}

      {/* Inline Notification Banner */}
      {inlineNotice && (
        <div
          className={`mx-3 sm:mx-4 mb-2 px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 ${
            inlineNotice.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              : inlineNotice.type === 'success'
                ? 'bg-[#ECFDF5] border-[#BBF7D0] text-[#15803D]'
                : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
          }`}
        >
          <div className="flex items-center gap-2">
            {inlineNotice.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
            )}
            <span>{inlineNotice.text}</span>
          </div>
          <button type="button" onClick={() => setInlineNotice(null)} className="p-0.5 rounded hover:bg-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Thanh hành động Nhân lực & Gửi lịch tuần trực tiếp phía trên bảng */}
      <div className="mx-3 sm:mx-4 mb-2.5 p-2.5 bg-[#F8FAFC] border border-[#DCE4EE] rounded-xl flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="btn-propose-add-workforce"
              type="button"
              onClick={() => setWorkforceModalMode('ADD')}
              className="his-btn px-3 py-1.5 text-xs bg-[#ECFDF5] hover:bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC] cursor-pointer"
              title={`Đề xuất bổ sung nhân lực cho khoa ${effectiveDepartment}`}
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>+ Đề xuất thêm nhân lực</span>
            </button>

            <button
              id="btn-propose-reduce-workforce"
              type="button"
              onClick={() => setWorkforceModalMode('REDUCE')}
              className="his-btn px-3 py-1.5 text-xs bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA] cursor-pointer"
              title={`Yêu cầu giảm hoặc điều chuyển nhân lực khỏi khoa ${effectiveDepartment}`}
            >
              <UserMinus className="w-3.5 h-3.5 shrink-0" />
              <span>− Yêu cầu giảm nhân lực</span>
            </button>

            <button
              id="btn-toggle-workforce-tracker"
              type="button"
              onClick={() => setShowWorkforceTracker((prev) => !prev)}
              className={`his-btn px-3 py-1.5 text-xs border cursor-pointer tabular-nums ${
                showWorkforceTracker
                  ? 'bg-[#172B4D] text-white border-[#172B4D]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F1F5F9]'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" />
              <span>
                Theo dõi đề xuất ({scopedWorkforceRequests.length})
              </span>
              {pendingWorkforceCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#D97706] text-white text-[10px] font-extrabold">
                  {pendingWorkforceCount} chờ
                </span>
              )}
            </button>
          </div>

          {selectedWeek !== 'ALL' && (
            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const wStatus = activeWeeklySubmission?.status || 'DRAFT';
                const statusBadgeMap: Record<string, { label: string; cls: string }> = {
                  DRAFT: { label: `Tuần ${selectedWeek}: Chưa gửi lịch`, cls: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]' },
                  SUBMITTED: { label: `Tuần ${selectedWeek}: Đã gửi – Chờ duyệt`, cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
                  APPROVED: { label: `Tuần ${selectedWeek}: Đã duyệt (Đã khóa)`, cls: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' },
                  REVISION_REQUESTED: { label: `Tuần ${selectedWeek}: Yêu cầu chỉnh sửa`, cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FDBA74]' },
                  REJECTED: { label: `Tuần ${selectedWeek}: Đã từ chối`, cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' }
                };
                const meta = statusBadgeMap[wStatus] || statusBadgeMap.DRAFT;
                return (
                  <>
                    <span className={`px-2.5 py-1 rounded-md border text-[11px] font-bold inline-flex items-center gap-1.5 ${meta.cls}`}>
                      {wStatus === 'APPROVED' && <Lock className="w-3 h-3 shrink-0" />}
                      <span>{meta.label}</span>
                    </span>

                    {effectiveDepartmentRecord?.status === 'PAUSED' && (
                      <span className="px-2 py-1 rounded-md bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] text-[11px] font-bold">
                        Khoa đang tạm ngưng
                      </span>
                    )}

                    {(wStatus === 'DRAFT' || wStatus === 'REVISION_REQUESTED' || wStatus === 'REJECTED') &&
                      effectiveDepartmentRecord?.status !== 'PAUSED' &&
                      onSubmitWeeklySchedule && (
                        <button
                          id="btn-submit-weekly-schedule"
                          type="button"
                          onClick={() => {
                            onSubmitWeeklySchedule({
                              department: effectiveDepartment,
                              weekNumber: selectedWeek,
                              year: yearNum,
                              rangeStr: activeWeekInfo?.rangeStr || '',
                              month: selectedMonth
                            });
                            setInlineNotice({
                              type: 'success',
                              text: `Đã gửi lịch làm việc Tuần ${selectedWeek} (Khoa ${effectiveDepartment}) lên Phòng Điều dưỡng chờ duyệt.`
                            });
                          }}
                          className="his-btn his-btn-primary px-3 py-1.5 text-xs cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5 shrink-0" />
                          <span>Gửi lịch làm việc tuần {selectedWeek}</span>
                        </button>
                      )}

                    {wStatus === 'SUBMITTED' && currentRole === 'CHIEF_NURSE' && onRecallWeeklySchedule && (
                      <button
                        id="btn-recall-weekly-schedule"
                        type="button"
                        onClick={() => {
                          onRecallWeeklySchedule({
                            department: effectiveDepartment,
                            weekNumber: selectedWeek,
                            year: yearNum
                          });
                          setInlineNotice({
                            type: 'info',
                            text: `Đã thu hồi lịch Tuần ${selectedWeek} (Khoa ${effectiveDepartment}) về bản nháp để tiếp tục chỉnh sửa.`
                          });
                        }}
                        className="his-btn his-btn-secondary px-3 py-1.5 text-xs cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5 shrink-0 text-[#475569]" />
                        <span>Thu hồi lịch</span>
                      </button>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {activeWeeklySubmission &&
          (activeWeeklySubmission.status === 'REVISION_REQUESTED' || activeWeeklySubmission.status === 'REJECTED') &&
          (activeWeeklySubmission.revisionReason || activeWeeklySubmission.feedback) && (
            <div className="px-3 py-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[11px] text-[#B91C1C] flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" />
              <span>
                Phản hồi lịch Tuần {activeWeeklySubmission.weekNumber} ({activeWeeklySubmission.reviewedBy || 'Phòng Điều dưỡng'}):{' '}
                {activeWeeklySubmission.revisionReason || activeWeeklySubmission.feedback}
              </span>
            </div>
          )}
      </div>

      {showWorkforceTracker && (
        <WorkforceRequestTrackerPanel
          requests={workforceRequests}
          currentRole={currentRole}
          currentUser={currentUser || null}
          selectedDepartment={effectiveDepartment}
          onApproveAndExecute={(reqId, feedback) => onApproveWorkforceRequest?.(reqId, feedback)}
          onRejectRequest={(reqId, reason) => onRejectWorkforceRequest?.(reqId, reason)}
        />
      )}

      {/* Khu vực 5: Bảng đăng ký lịch làm việc */}
      <div className="overflow-auto relative max-h-[calc(100vh-210px)] border-t-2 border-[#64748B] bg-white scrollbar-thin" ref={containerRef}>
        <table className="w-full text-xs text-center border-separate border-spacing-0 min-w-[1000px]">
          
          {/* Table Headers */}
          <thead className="bg-[#172B4D] text-white sticky top-0 z-20 select-none">
            
            {/* Headers Level 1 */}
            <tr>
              <th rowSpan={2} className="px-1.5 py-2.5 border-b-2 border-b-[#475569] border-r-0 text-[11px] uppercase font-bold tracking-wider bg-[#0F213E] text-[#F1F5F9] sticky left-0 top-0 z-[31] box-border" style={{ minWidth: '40px', maxWidth: '40px', width: '40px' }}>STT</th>
              <th rowSpan={2} className="px-2 py-2.5 border-l border-l-[#475569] border-b-2 border-b-[#475569] border-r-0 text-[11px] uppercase font-bold tracking-wider bg-[#0F213E] text-[#F1F5F9] sticky left-[40px] top-0 z-[32] box-border" style={{ minWidth: '88px', maxWidth: '88px', width: '88px' }}>Khoa / phòng</th>
              <th rowSpan={2} className="px-2.5 py-2.5 border-l border-l-[#475569] border-b-2 border-b-[#475569] border-r-[3px] border-r-[#94A3B8] text-[11px] uppercase font-bold tracking-wider bg-[#0F213E] text-[#F1F5F9] text-left sticky left-[128px] top-0 z-[33] box-border his-table-sticky-shadow" style={{ minWidth: '156px', maxWidth: '156px', width: '156px' }}>Họ và Tên</th>
              <th rowSpan={2} className="px-1.5 py-2.5 border-b-2 border-b-[#475569] border-r border-r-[#475569] text-[11px] uppercase font-bold tracking-wider w-14 bg-[#0F213E] text-[#F1F5F9] sticky top-0 z-20">Giới tính</th>
              <th rowSpan={2} className="px-2 py-2.5 border-b-2 border-b-[#475569] border-r-[3px] border-r-[#94A3B8] text-[11px] uppercase font-bold tracking-wider w-24 bg-[#0F213E] text-[#F1F5F9] sticky top-0 z-20">Chuyên ngành</th>
              
              <th colSpan={filteredDays.length} className="px-2 py-1.5 border-b border-b-[#475569] border-r-[3px] border-r-[#94A3B8] text-[11.5px] font-bold text-[#BFDBFE] bg-[#172B4D] uppercase tracking-wider sticky top-0 z-20">
                <span className="sticky left-[292px] inline-block px-1 whitespace-nowrap">
                  Ngày trong tháng (Tháng {selectedMonth.split('-')[1]} năm {selectedMonth.split('-')[0]})
                </span>
              </th>
              
              <th rowSpan={2} className="px-2 py-2.5 border-b-2 border-b-[#475569] border-r border-r-[#475569] text-[11px] uppercase font-bold tracking-wider w-[72px] bg-[#0F213E] text-[#F1F5F9] sticky top-0 z-20" title="Tổng ngày công làm việc">Tổng công</th>
              <th rowSpan={2} className="px-2 py-2.5 border-b-2 border-b-[#475569] border-r border-r-[#475569] text-[11px] uppercase font-bold tracking-wider w-[68px] bg-[#0F213E] text-[#F1F5F9] sticky top-0 z-20" title="Cộng phép nghỉ P">Cộng phép</th>
              <th rowSpan={2} className="px-2 py-2.5 border-b-2 border-b-[#475569] text-[11px] uppercase font-bold tracking-wider w-[72px] bg-[#0F213E] text-[#F1F5F9] sticky top-0 z-20">Tùy chọn</th>
            </tr>

            {/* Headers Level 2 (Individual days columns) */}
            <tr>
              {filteredDays.map((d, dayIdx) => {
                const isToday = isTodayColumn(d.dateStr);
                const isWarningDay = (currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING') ? false : activeDeptWarnings.has(d.dateStr);
                const isHoliday = !!d.holiday;
                const isHoveredCol = hoveredDate === d.dateStr;
                const isLastDay = dayIdx === filteredDays.length - 1;
                return (
                  <th
                    key={d.dateStr}
                    id={`th-day-${d.dateStr}`}
                    onMouseEnter={() => setHoveredDate(d.dateStr)}
                    onMouseLeave={() => setHoveredDate(null)}
                    className={`px-1 py-1.5 border-b-2 border-b-[#475569] ${isLastDay ? 'border-r-[3px] border-r-[#94A3B8]' : 'border-r border-r-[#475569]'} align-middle transition-colors relative cursor-pointer tabular-nums ${
                      isToday ? 'bg-[#F59E0B] text-[#0F172A] font-extrabold ring-1 ring-[#FDE68A] ring-inset' :
                      isWarningDay ? 'bg-[#991B1B] text-[#FEE2E2] font-bold' :
                      isHoveredCol ? 'bg-[#1677FF] text-white font-bold z-30' :
                      !d.isCurrentMonth ? 'bg-[#0F172A] text-[#94A3B8]' :
                      isHoliday ? 'bg-[#991B1B] text-[#FEF08A] font-bold' :
                      d.isSunday ? 'bg-[#7F1D1D] text-[#FECACA] font-bold' : 'bg-[#172B4D] text-[#E2E8F0]'
                    }`}
                    style={{ width: selectedWeek === 'ALL' ? '36px' : '46px', minWidth: selectedWeek === 'ALL' ? '36px' : '46px' }}
                    title={
                      isHoliday 
                        ? `Ngày lễ: ${d.holiday?.name}`
                        : isWarningDay 
                          ? `Thiếu quân số tối thiểu khoa phòng ngày này (${currentRole === 'CHIEF_NURSE' ? selectedDepartment : selectedDeptForApproval})!` 
                          : isToday 
                            ? "Ngày hiện tại (Hôm nay)" 
                            : undefined
                    }
                  >
                    <div className={`text-[12px] font-bold leading-none tabular-nums ${isToday ? 'text-[#0F172A]' : isWarningDay ? 'text-[#FEE2E2]' : isHoveredCol ? 'text-white' : isHoliday ? 'text-[#FEF08A]' : !d.isCurrentMonth ? 'text-[#64748B]' : ''}`}>{d.label}</div>
                    <div className={`text-[10px] leading-tight font-semibold mt-0.5 ${isToday ? 'text-[#451A03]' : isWarningDay ? 'text-[#FECACA]' : isHoveredCol ? 'text-[#DBEAFE]' : isHoliday ? 'text-[#FEE2E2] uppercase' : !d.isCurrentMonth ? 'text-[#64748B]' : d.isSunday ? 'text-[#FCA5A5]' : 'text-[#94A3B8]'}`}>
                      {isHoliday ? (d.holiday?.shortName || 'LỄ') : d.dayIndex === 0 ? 'CN' : 'T' + (d.dayIndex + 1)}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="bg-white">
            
            {activeSchedules.map((deptSchedule, sectionIdx) => {
              const deptStaffList = staffList[deptSchedule.department] || [];
              const filteredStaffList = deptStaffList.filter(staff =>
                isStaffVisibleInMonth(deptSchedule.department, staff) &&
                (staff.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                  staff.major.toLowerCase().includes(searchTerm.toLowerCase()))
              );

              if (filteredStaffList.length === 0) return null;

              const deptRecord = departments.find(d => d.name === deptSchedule.department);
              const deptWeeklySub = getWeeklySubForDept(deptSchedule.department);
              const canEdit = canEditCellByWeeklyStatus(
                currentUser || ({ username: currentRole.toLowerCase(), role: currentRole, fullName: '', department: effectiveDepartment } as AuthUser),
                currentRole,
                deptSchedule.department,
                deptSchedule.status,
                deptWeeklySub?.status,
                deptRecord?.status
              );

              return (
                <React.Fragment key={deptSchedule.department}>
                  
                  {/* Department Divider Header (shown on combined views) */}
                  {currentRole !== 'CHIEF_NURSE' && (
                    <tr 
                      id={`dept-row-divider-${deptSchedule.department}`} 
                      className={`text-left font-bold transition-colors ${
                        selectedDeptForApproval === deptSchedule.department 
                          ? 'bg-[#DBEAFE] text-[#172B4D]' 
                          : 'bg-[#EFF3F8] text-[#172B4D]'
                      }`}
                    >
                      <td colSpan={8 + filteredDays.length} className="p-0 border-t-2 border-t-[#64748B] border-b-2 border-b-[#64748B]">
                        <div className="sticky left-0 inline-flex flex-wrap items-center gap-2 px-3 py-2 text-xs font-bold text-[#172B4D] tracking-wide max-w-[calc(100vw-40px)]">
                          <span>Khoa {deptSchedule.department} — Trực thuộc Bộ phận Điều dưỡng Phân cấp ({filteredStaffList.length} nhân sự)</span>
                          <span className={`px-2 py-0.5 text-[10.5px] border rounded-md font-bold ${statusColors[deptSchedule.status]}`}>
                            Trạng thái: {statusLabels[deptSchedule.status]}
                          </span>
                          {deptWeeklySub && (
                            <span className="px-2 py-0.5 text-[10.5px] border rounded-md font-bold bg-white text-[#1D4ED8] border-[#BFDBFE]">
                              Tuần {deptWeeklySub.weekNumber}: {deptWeeklySub.status === 'APPROVED' ? 'Đã duyệt (Khóa)' : deptWeeklySub.status === 'SUBMITTED' ? 'Chờ duyệt' : deptWeeklySub.status === 'REVISION_REQUESTED' ? 'Yêu cầu sửa' : deptWeeklySub.status === 'REJECTED' ? 'Từ chối' : 'Bản nháp'}
                            </span>
                          )}
                          {deptRecord?.status === 'PAUSED' && (
                            <span className="text-[10.5px] bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] px-2 py-0.5 rounded-md font-bold">
                              Khoa tạm ngưng
                            </span>
                          )}
                          {deptSchedule.status === 'SUBMITTED' && (
                            <span className="text-[10.5px] bg-[#D97706] text-white px-2 py-0.5 rounded-md font-bold">
                              Chờ kiểm duyệt
                            </span>
                          )}
                          {selectedDeptForApproval === deptSchedule.department && (
                            <span className="text-[10.5px] bg-[#1677FF] text-white px-2 py-0.5 rounded-md font-bold">
                              Đang chọn
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Employees Rows */}
                  {filteredStaffList.map((staff, staffIdx) => {
                    const staffSchedule = deptSchedule.schedules.find(s => s.staffId === staff.id);
                    const schedule = staffSchedule?.schedule || {};
                    const { totalWorkdays, personalLeaves } = getStaffSummary(schedule);

                    const isNearBottom = filteredStaffList.length > 2 && staffIdx >= filteredStaffList.length - 2;
                    const rowBaseBg = staff.isChief
                      ? 'bg-[#FFF5F7]'
                      : staffIdx % 2 === 1
                        ? 'bg-[#F8FAFC]'
                        : 'bg-white';
                    const stickyCellBg = staff.isChief
                      ? 'bg-[#FFF5F7] group-hover:bg-[#FFE4E6]'
                      : staffIdx % 2 === 1
                        ? 'bg-[#F8FAFC] group-hover:bg-[#EFF6FF]'
                        : 'bg-white group-hover:bg-[#EFF6FF]';

                    return (
                      <tr 
                        key={staff.id} 
                        className={`hover:bg-[#EFF6FF] transition-colors group ${rowBaseBg} ${staff.isChief ? 'font-medium' : ''}`}
                      >
                        {/* STT Column */}
                        <td 
                          className={`px-1.5 py-2 border-b border-b-transparent border-r-0 font-mono tabular-nums text-[#475569] font-semibold text-xs sticky left-0 z-[11] box-border ${stickyCellBg}`}
                          style={{ minWidth: '40px', maxWidth: '40px', width: '40px', boxShadow: 'inset 0 -1px 0 #94A3B8' }}
                        >
                          {sectionIdx * 10 + staffIdx + 1}
                        </td>

                        {/* Department Column (merged vertically per department) */}
                        {staffIdx === 0 && (
                          <td 
                            rowSpan={filteredStaffList.length}
                            className="px-2 py-2 border-l border-l-[#94A3B8] border-b border-b-[#64748B] border-r-0 text-[#172B4D] font-bold text-xs sticky left-[40px] z-[12] box-border align-middle bg-[#F8FAFC]"
                            style={{ minWidth: '88px', maxWidth: '88px', width: '88px' }}
                          >
                            {deptSchedule.department}
                          </td>
                        )}

                        {/* Name Column */}
                        <td 
                          className={`px-2.5 py-2 border-l border-l-[#94A3B8] border-b border-b-transparent border-r-[3px] border-r-[#94A3B8] text-left font-bold text-xs sticky left-[128px] z-[13] box-border his-table-sticky-shadow ${
                            staff.isChief ? 'text-[#9F1239]' : 'text-[#172B4D]'
                          } ${stickyCellBg}`}
                          style={{ minWidth: '156px', maxWidth: '156px', width: '156px', boxShadow: '3px 0 6px rgba(15, 33, 62, 0.16), inset 0 -1px 0 #94A3B8' }}
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{staff.name}</span>
                            {staff.isChief && (
                              <span className="text-[10px] bg-[#FFE4E6] text-[#9F1239] border border-[#FECDD3] px-1.5 py-0.5 rounded font-bold uppercase tracking-wide">
                                Trưởng
                              </span>
                            )}
                            {staff.status === 'INACTIVE' && (
                              <span className="text-[10px] bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1] px-1.5 py-0.5 rounded font-bold">
                                Đã nghỉ
                              </span>
                            )}
                            {deleteRequests?.find(r => r.staffId === staff.id && r.status === 'PENDING') && (
                              <span className="text-[10px] bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] px-1.5 py-0.5 rounded font-bold whitespace-nowrap" title="Đang chờ Admin phê duyệt yêu cầu xóa">
                                Chờ duyệt xóa
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Gender Column */}
                        <td className="px-2 py-2 border-b border-b-[#94A3B8] border-r border-r-[#94A3B8] text-[#475569] text-center text-xs font-medium">
                          {staff.gender}
                        </td>

                        {/* Qualification Major Column */}
                        <td
                          className="px-2 py-2 border-b border-b-[#94A3B8] border-r-[3px] border-r-[#94A3B8] font-semibold text-[#334155] text-xs text-center whitespace-nowrap"
                          title={staff.major}
                        >
                          {getShortMajor(staff.major)}
                        </td>

                        {/* Scheduling Days Columns */}
                        {filteredDays.map((d, dayIdx) => {
                          const targetDeptSchedule = departmentSchedules.find(s => s.department === deptSchedule.department && s.month === d.targetMonth);
                          const targetStaffSchedule = targetDeptSchedule?.schedules.find(s => s.staffId === staff.id);
                          const code = targetStaffSchedule?.schedule[d.targetDayKey] || '';
                          const isActiveCell = activeCell?.staffId === staff.id && activeCell?.date === d.dateStr;
                          const isSelected = isActiveCell || selectedCells.some(cell => cell.staffId === staff.id && cell.dateStr === d.dateStr);
                          const isLastDay = dayIdx === filteredDays.length - 1;

                          // Dynamic styles based on symbols (Solid HEX for Win 7 Chrome 109)
                          let symbolColor = 'text-[#94A3B8] font-normal';
                          let cellBg = '';

                          if (!d.isCurrentMonth) {
                            cellBg = 'bg-[#F1F5F9]';
                          } else if (d.holiday) {
                            cellBg = 'bg-[#FEF2F2]';
                          } else if (d.isSunday) {
                            cellBg = 'bg-[#FFF1F2]';
                          }

                          const isWarningDay = (currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING') ? false : activeDeptWarnings.has(d.dateStr);
                          const isApprovalTargetDept = deptSchedule.department === (currentRole === 'CHIEF_NURSE' ? selectedDepartment : selectedDeptForApproval);
                          const warningCellStyles = isWarningDay && isApprovalTargetDept
                            ? (isSelected ? 'ring-2 ring-[#DC2626] bg-[#FECACA] font-bold text-[#7F1D1D]' : 'bg-[#FEE2E2] text-[#7F1D1D] font-bold')
                            : '';

                          if (code === 'X') {
                            symbolColor = d.isCurrentMonth 
                              ? 'text-[#15803D] bg-[#ECFDF5] font-bold border border-[#86EFAC]' 
                              : 'text-[#16A34A] bg-[#F0FDF4] font-semibold border border-[#BBF7D0]';
                          } else if (code === 'X/2' || code === 'S' || code === 'C') {
                            symbolColor = d.isCurrentMonth
                              ? 'text-[#0F766E] bg-[#F0FDFA] font-semibold border border-[#99F6E4]'
                              : 'text-[#0D9488] bg-[#F0FDFA] font-medium border border-[#CCFBF1]';
                          } else if (code === 'Đ') {
                            symbolColor = d.isCurrentMonth
                              ? 'text-white bg-[#172B4D] font-bold border border-[#0F213E]'
                              : 'text-[#E2E8F0] bg-[#334155] font-semibold border border-[#1E293B]';
                          } else if (code === 'T') {
                            symbolColor = d.isCurrentMonth
                              ? 'text-white bg-[#4C1D95] font-bold border border-[#3B0764]'
                              : 'text-[#EDE9FE] bg-[#6D28D9] font-semibold border border-[#5B21B6]';
                          } else if (code === '0' || code === 'O') {
                            symbolColor = d.holiday
                              ? 'text-[#B91C1C] font-bold bg-[#FEE2E2] border border-[#FCA5A5]'
                              : d.isSunday 
                                ? 'text-[#BE123C] font-bold bg-[#FFE4E6] border border-[#FDA4AF]' 
                                : (d.isCurrentMonth ? 'text-[#B91C1C] font-bold bg-[#FEF2F2] border border-[#FECACA]' : 'text-[#DC2626] font-medium bg-[#FEF2F2] border border-[#FEE2E2]');
                          } else if (code === 'P') {
                            symbolColor = d.isCurrentMonth ? 'text-[#BE185D] bg-[#FDF2F8] font-bold border border-[#FBCFE8]' : 'text-[#DB2777] bg-[#FDF2F8] font-medium border border-[#FCE7F3]';
                          } else if (code === 'KL') {
                            symbolColor = d.isCurrentMonth ? 'text-[#475569] bg-[#E2E8F0] font-semibold border border-[#CBD5E1]' : 'text-[#64748B] bg-[#F1F5F9] font-normal border border-[#E2E8F0]';
                          } else if (code === 'TS') {
                            symbolColor = d.isCurrentMonth ? 'text-[#6D28D9] bg-[#F5F3FF] font-bold border border-[#DDD6FE]' : 'text-[#7C3AED] bg-[#F5F3FF] font-medium border border-[#EDE9FE]';
                          } else if (code === 'H') {
                            symbolColor = d.isCurrentMonth ? 'text-[#B45309] bg-[#FFFBEB] font-bold border border-[#FDE68A]' : 'text-[#D97706] bg-[#FFFBEB] font-medium border border-[#FEF3C7]';
                          }

                          const matchedSymbol = symbols.find(s => s.code === code);
                          const symbolDesc = code 
                            ? `${matchedSymbol?.label || code}: ${matchedSymbol?.desc || ''}`
                            : 'Chưa xếp lịch';
                          const cellTitle = `${staff.name} | Ngày ${d.label} | ${symbolDesc}${d.holiday ? ` (Lễ: ${d.holiday.name})` : ''}`;

                          return (
                            <td
                              key={d.dateStr}
                              id={`td-${staff.id}-${d.dateStr}`}
                              title={cellTitle}
                              tabIndex={canEdit ? 0 : undefined}
                              onMouseDown={(e) => {
                                if (canEdit) {
                                  handleCellMouseDown(staff.id, d.dateStr, e);
                                }
                              }}
                              onMouseEnter={() => {
                                setHoveredDate(d.dateStr);
                                if (canEdit) {
                                  handleCellMouseEnter(staff.id, d.dateStr);
                                }
                              }}
                              onMouseLeave={() => setHoveredDate(null)}
                              onTouchStart={(e) => {
                                if (canEdit) {
                                  handleTouchStart(staff.id, d.dateStr, e);
                                }
                              }}
                              onTouchMove={handleTouchMove}
                              onClick={() => {
                                if (canEdit) {
                                  setActiveCell({ staffId: staff.id, date: d.dateStr });
                                  if (selectedCells.length <= 1) {
                                    setIsEditingCell(enableCellDropdown);
                                  }
                                }
                              }}
                              onDoubleClick={() => {
                                if (canEdit) {
                                  setIsEditingCell(enableCellDropdown);
                                }
                              }}
                              onContextMenu={(e) => {
                                if (canEdit) {
                                  e.preventDefault();
                                  setActiveCell({ staffId: staff.id, date: d.dateStr });
                                  setSelectedCells([{ staffId: staff.id, dateStr: d.dateStr }]);
                                  setIsEditingCell(enableCellDropdown);
                                }
                              }}
                              className={`p-[3px] border-b border-b-[#94A3B8] ${isLastDay ? 'border-r-[3px] border-r-[#94A3B8]' : 'border-r border-r-[#94A3B8]'} relative group cursor-pointer transition-colors select-none align-middle text-center focus:outline-none ${
                                isTodayColumn(d.dateStr) ? 'bg-[#FEF3C7]' : cellBg
                              } ${warningCellStyles} ${
                                hoveredDate === d.dateStr && !isSelected && !warningCellStyles ? 'bg-[#E0F2FE]' : ''
                              } ${
                                isSelected && !warningCellStyles ? 'ring-2 ring-[#1677FF] ring-inset bg-[#DBEAFE] z-20 font-bold' : ''
                              }`}
                              style={{ height: '38px' }}
                            >
                              <div className={`w-full h-full flex items-center justify-center text-xs rounded transition-colors relative ${symbolColor}`}>
                                {code === '' ? '—' : ((symbols.find(s => s.code === code)?.label) || code)}
                                
                                {/* Small visual dropdown trigger for mouse selection without key blocks */}
                                {canEdit && isActiveCell && (
                                  <button 
                                    type="button"
                                    className="absolute right-0.5 bottom-0.5 w-3.5 h-3.5 flex items-center justify-center bg-white shadow-xs border border-[#93C5FD] rounded text-[8px] font-bold text-[#1677FF] hover:bg-[#EFF6FF] transition-colors cursor-pointer z-20"
                                    title="Chọn từ danh sách"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setIsEditingCell(true);
                                    }}
                                  >
                                    ▼
                                  </button>
                                )}
                              </div>

                              {canEdit && isActiveCell && isEditingCell && enableCellDropdown && (
                                <>
                                  {/* Transparent backdrop spanning viewport to close custom dropdown on clicking outside */}
                                  <div 
                                    className="fixed inset-0 z-40 bg-transparent cursor-default"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setIsEditingCell(false);
                                    }}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setIsEditingCell(false);
                                    }}
                                  />
                                  {/* Custom dropdown overlay list */}
                                  <div 
                                    className={`absolute left-1/2 -translate-x-1/2 z-50 py-0 min-w-[215px] max-h-[160px] overflow-y-auto whitespace-nowrap animate-scale-up bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg shadow-lg ${
                                      isNearBottom ? 'bottom-full mb-1' : 'top-full mt-1'
                                    }`}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {symbols.map(sym => (
                                      <button
                                        key={sym.code || 'clear'}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onUpdateSchedule(getStaffDepartment(staff.id) || 'Nội - Nhi', staff.id, d.targetDayKey, sym.code as ScheduleCode, d.targetMonth);
                                          
                                          // Automatically jump to the next cell (next day in filteredDays) on the same staff row
                                          const currentDayIndex = filteredDays.findIndex(day => day.dateStr === d.dateStr);
                                          if (currentDayIndex + 1 < filteredDays.length) {
                                            setActiveCell({
                                              staffId: staff.id,
                                              date: filteredDays[currentDayIndex + 1].dateStr
                                            });
                                            setIsEditingCell(true);
                                          } else {
                                            setActiveCell(null);
                                            setIsEditingCell(false);
                                          }
                                        }}
                                        className="w-full text-center px-4 py-1.5 hover:bg-[#1677FF] hover:text-white text-[11px] font-bold text-[#172B4D] border-b border-[#DBEAFE] last:border-b-0 cursor-pointer block transition-colors"
                                      >
                                        {sym.code ? `${sym.label} (${sym.desc})` : `Xóa (${sym.desc})`}
                                      </button>
                                    ))}
                                  </div>
                                </>
                              )}
                            </td>
                          );
                        })}

                        {/* Aggregate Workdays Column */}
                        <td className="px-2 py-2 border-b border-b-[#94A3B8] border-r border-r-[#94A3B8] font-bold tabular-nums text-[#172B4D] bg-[#F8FAFC] text-[13px] text-center">
                          {totalWorkdays}
                        </td>

                        {/* Aggregate Leaves Column */}
                        <td className="px-2 py-2 border-b border-b-[#94A3B8] border-r border-r-[#94A3B8] font-bold tabular-nums text-[#B91C1C] bg-[#F8FAFC] text-[13px] text-center">
                          {personalLeaves}
                        </td>

                        {/* Actions Column */}
                        <td className="px-1.5 py-1.5 border-b border-b-[#94A3B8] align-middle text-center bg-[#F8FAFC] text-xs text-[#475569]">
                          {canEdit ? (
                            <div className="flex items-center justify-center gap-1.5 min-w-[60px]">
                              {/* Edit Employee Info button */}
                              <button
                                id={`edit-btn-${staff.id}`}
                                onClick={() => {
                                  setEditingStaff(staff);
                                  setEditStaffName(staff.name);
                                  setEditStaffGender(staff.gender);
                                  setEditStaffMajor(staff.major);
                                  setEditStaffIsChief(!!staff.isChief);
                                  setEditStaffDept(deptSchedule.department);
                                  setOriginalStaffDept(deptSchedule.department);
                                }}
                                className="h-7 w-7 inline-flex items-center justify-center text-[#1677FF] hover:text-[#0958D9] hover:bg-[#DBEAFE] rounded-md cursor-pointer transition-colors"
                                title="Chỉnh sửa thông tin thành viên"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>

                              {/* Delete Employee button */}
                              {currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING' ? (
                                <button
                                  id={`delete-btn-${staff.id}`}
                                  onClick={() => {
                                    confirmAction(
                                      "Xác nhận xóa nhân sự",
                                      `Bạn có chắc chắn muốn xóa nhân sự ${staff.name} khỏi danh sách khoa?`,
                                      () => {
                                        onRemoveStaff(deptSchedule.department, staff.id);
                                      }
                                    );
                                  }}
                                  className="h-7 w-7 inline-flex items-center justify-center text-[#DC2626] hover:text-[#991B1B] hover:bg-[#FEE2E2] rounded-md cursor-pointer transition-colors"
                                  title="Xóa nhân viên"
                                >
                                  <Trash className="w-4 h-4" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  className="h-7 w-7 inline-flex items-center justify-center text-[#CBD5E1] rounded-md cursor-not-allowed"
                                  title="Chỉ Admin hoặc Phòng điều dưỡng mới được quyền xóa"
                                >
                                  <Trash className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10.5px] text-[#64748B] font-medium">Đã khóa</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Compact Legend & Table Summary Footer */}
      <div className="px-4 py-2.5 bg-[#F8FAFC] border-t-2 border-[#64748B] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-bold text-[#172B4D]">Quy ước nhanh:</span>
          <span><strong className="text-[#15803D]">X</strong> Cả ngày</span>
          <span className="text-[#CBD5E1]">·</span>
          <span><strong className="text-[#0F766E]">X/2 · S · C</strong> Nửa ngày</span>
          <span className="text-[#CBD5E1]">·</span>
          <span><strong className="text-[#172B4D]">Đ</strong> Trực đêm</span>
          <span className="text-[#CBD5E1]">·</span>
          <span><strong className="text-[#4C1D95]">T</strong> Trực 24h</span>
          <span className="text-[#CBD5E1]">·</span>
          <span><strong className="text-[#BE185D]">P</strong> Nghỉ phép</span>
          <span className="text-[#CBD5E1]">·</span>
          <span><strong className="text-[#B91C1C]">0</strong> Nghỉ</span>
        </div>
        <div className="font-semibold text-[#475569] tabular-nums">
          Hiển thị: <span className="text-[#172B4D] font-bold">{orderedStaffs.length}</span> nhân sự
        </div>
      </div>

      {/* Drag-to-Select Batch Assign Floating Toolbar */}
      {selectedCells.length > 1 && selectedCells.some(cell => isStaffEditable(cell.staffId)) && (
        <div className="fixed bottom-0 left-0 right-0 z-[70] bg-[#172B4D] border-t-2 border-[#1677FF] text-white shadow-2xl p-4 md:px-8 flex flex-col md:flex-row items-center justify-between gap-4 animate-fade-in">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#E2E8F0]">
                Đang bôi đen chọn <span className="text-[#93C5FD] font-bold text-sm bg-[#0F213E] px-2 py-0.5 rounded border border-[#334155] tabular-nums">{selectedCells.length} ô</span> trên bảng phân ca.
              </span>
              <span className="text-[10.5px] text-[#CBD5E1] tracking-wide uppercase font-semibold bg-[#0F213E] px-2 py-0.5 rounded border border-[#334155]">Phân lịch hàng loạt</span>
            </div>
            <div className="hidden lg:flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#CBD5E1] font-mono">
              <span className="bg-[#0F213E] border border-[#334155] px-2 py-0.5 rounded text-[#93C5FD] font-bold">Gõ phím chữ: Điền ca hàng loạt</span>
              <span className="bg-[#0F213E] border border-[#334155] px-2 py-0.5 rounded text-[#FCA5A5] font-bold">Del/Backspace: Xóa lịch bôi đen</span>
            </div>
          </div>

          <div className="flex flex-col gap-2 w-full md:w-auto">
            <div className="flex flex-wrap items-center justify-center gap-1.5 w-full md:w-auto">
              {symbols.map((sym) => {
                let shortcutKey = sym.code || 'Del';
                if (sym.code === 'X/2') shortcutKey = '2';
                else if (sym.code === 'KL') shortcutKey = 'K';
                else if (sym.code === 'TS') shortcutKey = 'T';
                return (
                  <button
                    key={sym.code}
                    onClick={() => handleApplyBatchCode(sym.code)}
                    className={`px-3 py-1.5 text-xs font-bold border rounded-md cursor-pointer transition-transform hover:scale-105 active:scale-95 flex flex-col items-center min-w-[56px] relative group ${sym.color}`}
                    title={`Gán ca ${sym.label || 'Xóa'} cho tất cả các ô đã chọn`}
                  >
                    <span>{sym.label || 'Xóa'}</span>
                    <span className="text-[9.5px] font-bold uppercase tracking-wide block mt-0.5 font-mono text-[#475569] bg-[#F1F5F9] px-1 rounded-sm border border-[#CBD5E1]">
                      phím {shortcutKey}
                    </span>
                  </button>
                );
              })}
              <button
                onClick={() => {
                  setSelectedCells([]);
                  setActiveCell(null);
                }}
                className="px-3.5 py-2 text-xs border border-[#475569] bg-[#0F213E] rounded-md hover:bg-[#1E3A5F] text-[#E2E8F0] hover:text-white transition-colors font-semibold cursor-pointer"
              >
                Hủy bôi đen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Popover Floating Selector for Selected Cell - Sticky Viewport Footer */}
      {activeCell && selectedCells.length <= 1 && enableBottomKeypad && (
        <div ref={footerRef} className="fixed bottom-0 left-0 right-0 z-[60] bg-[#172B4D] border-t-2 border-[#1677FF] text-white shadow-2xl p-4 md:px-8 flex flex-col md:flex-row items-center justify-between gap-4 animate-fade-in">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#E2E8F0]">
                Đang phân lịch ngày {activeCell.date.includes('-') ? activeCell.date.split('-').reverse().join('/') : `${activeCell.date}/${selectedMonth.split('-')[1]}/${selectedMonth.split('-')[0]}`} cho nhân viên:
                <span className="text-[#93C5FD] font-bold text-sm ml-1.5 select-all bg-[#0F213E] px-2.5 py-1 rounded border border-[#334155]">
                  {getStaffDetails(activeCell.staffId)?.name}
                </span>
              </span>
              <span className="text-[10.5px] text-[#CBD5E1] tracking-wide uppercase font-semibold bg-[#0F213E] px-2 py-0.5 rounded border border-[#334155]">({getStaffDetails(activeCell.staffId)?.major})</span>
            </div>
            {/* Visual Shortcut Guide Banner */}
            <div className="hidden lg:flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#CBD5E1] font-mono">
              <span className="bg-[#0F213E] border border-[#334155] px-2 py-0.5 rounded text-[#93C5FD] font-bold">Mũi tên (← ↑ ↓ →): Di chuyển ô</span>
              <span className="bg-[#0F213E] border border-[#334155] px-2 py-0.5 rounded text-[#FDE68A] font-bold">Gõ phím chữ: Điền ca nhanh</span>
              <span className="bg-[#0F213E] border border-[#334155] px-2 py-0.5 rounded text-[#FCA5A5] font-bold">Del/Backspace: Xóa lịch</span>
            </div>
          </div>

          <div className="flex flex-col gap-2 w-full md:w-auto">
            <div className="flex flex-wrap items-center justify-center gap-1.5 w-full md:w-auto">
              {symbols.map((sym) => {
                let shortcutKey = sym.code || 'Del';
                if (sym.code === 'X/2') shortcutKey = '2';
                else if (sym.code === 'KL') shortcutKey = 'K';
                else if (sym.code === 'TS') shortcutKey = 'T';
                return (
                  <button
                    key={sym.code}
                    id={`sym-select-${sym.code || 'clear'}`}
                    onClick={() => handleApplyCode(sym.code)}
                    className={`px-3 py-1.5 text-xs font-bold border rounded-md cursor-pointer transition-transform hover:scale-105 active:scale-95 flex flex-col items-center min-w-[56px] relative group ${sym.color}`}
                    title={`${sym.desc} (Phím tắt: ${shortcutKey})`}
                  >
                    <span>{sym.label || 'Xóa'}</span>
                    <span className="text-[9.5px] font-bold uppercase tracking-wide block mt-0.5 font-mono text-[#475569] bg-[#F1F5F9] px-1 rounded-sm border border-[#CBD5E1]">
                      phím {shortcutKey}
                    </span>
                  </button>
                );
              })}
              <button
                id="btn-close-cell-edit"
                onClick={() => setActiveCell(null)}
                className="px-3.5 py-2 text-xs border border-[#475569] bg-[#0F213E] rounded-md hover:bg-[#1E3A5F] text-[#E2E8F0] hover:text-white transition-colors font-semibold cursor-pointer"
              >
                Hủy / Đóng
              </button>
            </div>
            {/* Visual Shortcut Guide Banner for mobile */}
            <div className="flex lg:hidden flex-wrap items-center justify-center gap-1.5 text-[10px] text-[#CBD5E1] font-mono mt-1">
              <span className="bg-[#0F213E] border border-[#334155] px-1.5 py-0.5 rounded text-[#93C5FD] font-bold">Mũi tên: Di chuyển</span>
              <span className="bg-[#0F213E] border border-[#334155] px-1.5 py-0.5 rounded text-[#FDE68A] font-bold">Gõ chữ: Điền ca</span>
              <span className="bg-[#0F213E] border border-[#334155] px-1.5 py-0.5 rounded text-[#FCA5A5] font-bold">Del: Xóa</span>
            </div>
          </div>
        </div>
      )}



      {/* Rejection Feedback Prompt Dialog Modal */}
      {showRejectModal && (
        <div className="his-modal-backdrop fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center gap-2">
              <AlertTriangle className="text-[#F59E0B] w-4 h-4 shrink-0" />
              <h3 id="reject-modal-title" className="text-xs font-extrabold uppercase tracking-wider">
                Yêu Cầu Chỉnh Sửa Lịch Trực
              </h3>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#475569] leading-relaxed">
                Hãy cung cấp phản hồi chi tiết để Điều dưỡng trưởng khoa <strong className="text-[#172B4D]">{selectedDeptForApproval}</strong> nắm được lý do và tiến hành điều chỉnh.
              </p>

              <textarea
                id="reject-feedback-textarea"
                required
                rows={4}
                placeholder="Nhập lý do bác bỏ... ví dụ: Lịch ngày chủ nhật 15/03 bị thiếu hụt điều dưỡng đi làm, cần bổ sung thêm nhân lực..."
                value={rejectionFeedback}
                onChange={(e) => setRejectionFeedback(e.target.value)}
                className="his-input w-full mt-3.5 p-3 text-xs font-medium focus:outline-none"
              />

              <div className="flex items-center justify-end gap-2 mt-5 pt-3 border-t border-[#E2E8F0]">
                <button
                  id="btn-cancel-reject"
                  onClick={() => {
                    setShowRejectModal(false);
                    setRejectionFeedback('');
                  }}
                  className="his-btn his-btn-secondary px-4 py-2 text-xs cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  id="btn-confirm-reject"
                  onClick={() => {
                    if (rejectionFeedback.trim()) {
                      onUpdateStatus(selectedDeptForApproval, 'REJECTED', rejectionFeedback);
                      setShowRejectModal(false);
                      setRejectionFeedback('');
                    } else {
                      setInlineNotice({ type: 'error', text: 'Vui lòng điền phản hồi đầy đủ trước khi gửi!' });
                    }
                  }}
                  className="his-btn his-btn-danger px-4 py-2 text-xs cursor-pointer"
                >
                  Gửi yêu cầu chỉnh sửa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom elegant confirmation overlay modal to replace browser window.confirm */}
      {customConfirm && (
        <div className="his-modal-backdrop fixed inset-0 z-[150] overflow-y-auto flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-sm w-full overflow-hidden text-left">
            <div className="px-5 py-3 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center gap-2">
              <AlertTriangle className="text-[#F59E0B] w-4 h-4 shrink-0" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                {customConfirm.title}
              </h3>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#475569] font-medium leading-relaxed">
                {customConfirm.message}
              </p>

              <div className="flex items-center justify-end gap-2 mt-5 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setCustomConfirm(null)}
                  className="his-btn his-btn-secondary px-3.5 py-1.5 text-xs cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    customConfirm.onConfirm();
                  }}
                  className="his-btn his-btn-danger px-4 py-1.5 text-xs cursor-pointer"
                >
                  Xác nhận
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Configuration of symbols and legends Modal */}
      {showSymbolsConfig && (
        <div className="his-modal-backdrop fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden text-left">
            
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center justify-between sticky top-0 z-10 shrink-0">
              <div className="flex items-center gap-2.5 text-left">
                <div className="p-1.5 rounded-md bg-[#253B5E] text-[#38BDF8]">
                  <Sliders className="w-4 h-4" />
                </div>
                <h3 className="font-sans font-extrabold text-sm uppercase tracking-wider">
                  CẤU HÌNH KÝ HIỆU QUY ƯỚC LẬP LỊCH TRỰC
                </h3>
              </div>
              <button
                onClick={() => setShowSymbolsConfig(false)}
                className="text-[#CBD5E1] hover:text-white hover:bg-[#253B5E] px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-colors"
                type="button"
              >
                Đóng ×
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4 text-[#334155] text-xs">
              <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg p-3.5 text-[11px] text-[#1E3A8A] leading-relaxed text-left">
                <strong>Hướng dẫn dành cho Quản trị viên:</strong> Bạn có thể thay đổi ký tự hiển thị (Ký hiệu viết tắt) hoặc chỉnh sửa Mô tả giải thích tương ứng với mỗi mã ca trực trong hệ thống. Lưới hiển thị, cẩm nang giới thiệu và tính năng gõ nhanh siêu tốc sẽ tự động cập nhật theo cấu hình mới này.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {editingSymbols.map((sym, idx) => (
                  <div key={sym.code || 'clear'} className="p-3 border border-[#DCE4EE] rounded-lg bg-[#F8FAFC] flex flex-col gap-2">
                    <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-1.5 justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-6 h-6 rounded border flex items-center justify-center text-[10px] font-extrabold ${sym.color}`}>
                          {sym.label || '—'}
                        </span>
                        <span className="text-[10px] font-bold text-[#64748B] uppercase tracking-wide">
                          Mã gốc: <span className="font-mono bg-[#E2E8F0] px-1.5 py-0.5 rounded text-[#0F172A]">{sym.code || 'Trống/Xóa'}</span>
                        </span>
                      </div>
                      <span className="text-[9px] text-[#94A3B8] italic">Thứ tự {idx + 1}</span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-1">
                        <label className="text-[9px] font-bold uppercase tracking-wider text-[#64748B] block mb-1">
                          Ký hiệu
                        </label>
                        <input
                          type="text"
                          maxLength={5}
                          value={sym.label}
                          onChange={(e) => {
                            const newEditing = [...editingSymbols];
                            newEditing[idx] = { ...sym, label: e.target.value };
                            setEditingSymbols(newEditing);
                          }}
                          className="his-input w-full text-xs font-black text-center p-1.5 focus:outline-none"
                          placeholder="Mã..."
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="text-[9px] font-bold uppercase tracking-wider text-[#64748B] block mb-1">
                          Giải thích mô tả
                        </label>
                        <input
                          type="text"
                          value={sym.desc}
                          onChange={(e) => {
                            const newEditing = [...editingSymbols];
                            newEditing[idx] = { ...sym, desc: e.target.value };
                            setEditingSymbols(newEditing);
                          }}
                          className="his-input w-full text-xs font-semibold p-1.5 focus:outline-none"
                          placeholder="Mô tả..."
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#DCE4EE] flex items-center justify-between sticky bottom-0 z-10 shrink-0">
              <button
                type="button"
                onClick={() => {
                  confirmAction(
                    "Xác nhận khôi phục mặc định",
                    "Bạn có chắc chắn muốn khôi phục toàn bộ ký hiệu về giá trị ban đầu?",
                    () => {
                      const defaultSymbols = [
                        { code: 'X', label: 'X', desc: 'Làm cả ngày (1.0)', color: 'bg-emerald-100 text-emerald-800 font-bold border-emerald-300' },
                        { code: 'X/2', label: 'X/2', desc: 'Làm nửa ngày (0.5)', color: 'bg-emerald-50 text-emerald-700 font-bold border-emerald-200' },
                        { code: 'S', label: 'S', desc: 'Làm sáng (0.5)', color: 'bg-teal-50 text-teal-700 font-bold border-teal-200' },
                        { code: 'C', label: 'C', desc: 'Làm chiều (0.5)', color: 'bg-cyan-50 text-cyan-700 font-bold border-cyan-200' },
                        { code: 'Đ', label: 'Đ', desc: 'Trực đêm (1.0)', color: 'bg-indigo-900 text-indigo-100 font-bold border-indigo-700' },
                        { code: 'T', label: 'T', desc: 'Trực 24h (1.0)', color: 'bg-purple-900 text-purple-100 font-bold border-purple-700' },
                        { code: '0', label: '0', desc: 'Nghỉ cả ngày', color: 'bg-rose-100 text-rose-800 font-bold border-rose-300' },
                        { code: 'H', label: 'H', desc: 'Đi học chuyên nghiệp', color: 'bg-amber-100 text-amber-800 font-bold border-amber-300' },
                        { code: 'KL', label: 'KL', desc: 'Nghỉ không lương', color: 'bg-gray-100 text-gray-700 font-semibold border-gray-300' },
                        { code: 'TS', label: 'TS', desc: 'Nghỉ thai sản', color: 'bg-purple-100 text-purple-800 font-bold border-purple-300' },
                        { code: 'P', label: 'P', desc: 'Nghỉ phép năm (cộng phép)', color: 'bg-pink-100 text-pink-800 font-bold border-pink-300' },
                        { code: '', label: 'Xóa', desc: 'Chưa xếp lịch', color: 'bg-white text-gray-400 border-gray-200 hover:bg-gray-50' }
                      ];
                      localStorage.setItem('song_thuong_convention_symbols_v1', JSON.stringify(defaultSymbols));
                      setSymbols(defaultSymbols);
                      setShowSymbolsConfig(false);
                    }
                  );
                }}
                className="his-btn his-btn-danger px-3 py-1.5 text-[11px] cursor-pointer"
              >
                Khôi phục mặc định
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowSymbolsConfig(false)}
                  className="his-btn his-btn-secondary px-4 py-1.5 text-xs cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const invalid = editingSymbols.some(s => s.code && !s.label.trim());
                    if (invalid) {
                      setInlineNotice({ type: 'error', text: 'Vui lòng không để trống bất kỳ ký tự viết tắt nào!' });
                      return;
                    }
                    localStorage.setItem('song_thuong_convention_symbols_v1', JSON.stringify(editingSymbols));
                    setSymbols(editingSymbols);
                    setShowSymbolsConfig(false);
                  }}
                  className="his-btn his-btn-primary px-5 py-1.5 text-xs cursor-pointer"
                >
                  Lưu cấu hình
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Comprehensive Chief Nurse Operations Guide Modal */}
      {showChiefNurseGuide && (
        <div className="his-modal-backdrop fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center justify-between sticky top-0 z-10 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-md bg-[#253B5E] text-[#38BDF8]">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <h3 className="font-sans font-extrabold text-sm uppercase tracking-wider">
                  CẨM NANG THAO TÁC TOÀN DIỆN CHO ĐIỀU DƯỠNG TRƯỞNG KHOA
                </h3>
              </div>
              <button
                onClick={() => setShowChiefNurseGuide(false)}
                className="text-[#CBD5E1] hover:text-white hover:bg-[#253B5E] px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-colors"
                type="button"
              >
                Đóng ×
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div className="p-6 overflow-y-auto flex-1 space-y-5 text-[#334155] text-xs leading-relaxed">
              
              {/* Introduction */}
              <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg p-3.5 flex items-start gap-3 text-[11px] text-[#1E3A8A]">
                <div className="p-1.5 rounded-md bg-[#DBEAFE] text-[#1D4ED8] shrink-0 mt-0.5">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  Chào mừng <strong>Điều dưỡng Trưởng khoa</strong>! Đây là tài liệu hướng dẫn nhanh giúp bạn làm chủ 100% công cụ sắp xếp lịch làm việc, đăng ký nhân lực, cân đối ngày công, quản lý hồ sơ nhân viên và nộp duyệt lịch chính xác tại viện.
                </div>
              </div>

              {/* Step 1 */}
              <div>
                <h4 className="font-bold text-[#0F172A] border-l-4 border-[#1677FF] pl-2.5 mb-2 uppercase tracking-wide">
                  1. NHẬP LIỆU SIÊU TỐC BẰNG BÀN PHÍM (SPEED-TYPING)
                </h4>
                <p className="mb-2 text-[11px] text-[#475569]">
                  Thay vì click chuột từng ô mất thời gian, bạn hãy click vào ô ngày đầu tiên của một nhân viên, sau đó gõ một trong các ký tự viết tắt bên dưới. Hệ thống sẽ áp dụng mã ca và <strong>tự động chuyển sang ngày tiếp theo bên phải</strong>:
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {symbols.filter(sym => sym.code).map(sym => (
                    <div key={sym.code} className="flex items-center gap-2 p-1.5 border border-[#E2E8F0] rounded bg-[#F8FAFC]">
                      <span className={`w-6 h-6 rounded font-extrabold flex items-center justify-center text-[10px] shrink-0 ${
                        sym.code === 'X' ? 'bg-[#1677FF] text-white' :
                        sym.code === 'X/2' ? 'bg-[#F59E0B] text-white' :
                        sym.code === 'S' ? 'bg-[#0D9488] text-white' :
                        sym.code === 'C' ? 'bg-[#4F46E5] text-white' :
                        sym.code === '0' ? 'bg-[#DC2626] text-white' :
                        sym.code === 'H' ? 'bg-[#7C3AED] text-white' :
                        sym.code === 'KL' ? 'bg-[#64748B] text-white' :
                        sym.code === 'TS' ? 'bg-[#DB2777] text-white' :
                        'bg-[#16A34A] text-white'
                      }`}>{sym.label}</span>
                      <span className="text-[10px] font-bold text-[#334155] truncate" title={sym.desc}>{sym.desc}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Step 2 */}
              <div>
                <h4 className="font-bold text-[#0F172A] border-l-4 border-[#1677FF] pl-2.5 mb-2 uppercase tracking-wide">
                  2. QUẢN LÝ THÀNH VIÊN VÀ CHUYÊN NGÀNH KHOA
                </h4>
                <div className="space-y-2">
                  <div className="flex gap-2.5">
                    <span className="w-4 h-4 bg-[#DBEAFE] text-[#1D4ED8] rounded-full flex items-center justify-center font-bold text-[10px] mt-0.5 shrink-0">1</span>
                    <p>
                      <strong>Thêm nhân sự:</strong> Nhấp vào nút <strong>"+ Thêm nhân viên mới"</strong> ở thanh hành động bên trên. Nhập Họ và tên, chọn Giới tính, ghi nhận Chuyên ngành phụ chuyên biệt (ví dụ: CNĐD, CĐĐD,...), và tùy chọn bật "Là ĐD Trưởng" để đưa nhân viên vào hệ thống dữ liệu phòng.
                    </p>
                  </div>
                  <div className="flex gap-2.5">
                    <span className="w-4 h-4 bg-[#DBEAFE] text-[#1D4ED8] rounded-full flex items-center justify-center font-bold text-[10px] mt-0.5 shrink-0">2</span>
                    <p>
                      <strong>Xóa nhân sự khỏi khoa:</strong> Đưa chuột lướt vào cột <strong>"TÙY CHỌN"</strong> của nhân viên cần gỡ trên lưới. Biểu tượng <strong>Thùng rác màu đỏ</strong> sẽ hiển thị thao tác gỡ bỏ. Khi nhấp chọn, hệ thống sẽ xác nhận rồi tiến hành loại trừ nhân sự đó.
                    </p>
                  </div>
                </div>
              </div>

              {/* Step 3 */}
              <div>
                <h4 className="font-bold text-[#0F172A] border-l-4 border-[#1677FF] pl-2.5 mb-2 uppercase tracking-wide">
                  3. NỘP CHUẨN DUYỆT LỊCH KHOA HÀNG THÁNG
                </h4>
                <div className="bg-[#F8FAFC] p-3 rounded-lg border border-[#DCE4EE] relative overflow-hidden mb-2">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-center text-[10px]">
                    <div className="p-2 bg-white rounded border border-[#E2E8F0]">
                      <span className="text-[8px] text-[#94A3B8] font-bold block uppercase leading-none">B1</span>
                      <strong className="text-[#1E293B] leading-tight">LẬP BẢN NHÁP</strong>
                      <p className="text-[9px] text-[#64748B] mt-1">Trạng thái "Bản nháp". Sửa đổi tự do, chưa gửi báo cáo.</p>
                    </div>
                    <div className="p-2 bg-white rounded border border-[#E2E8F0]">
                      <span className="text-[8px] text-[#94A3B8] font-bold block uppercase leading-none">B2</span>
                      <strong className="text-[#1677FF] leading-tight">NỘP LÊN VIỆN</strong>
                      <p className="text-[9px] text-[#64748B] mt-1">Bấm nút "Nộp lịch gửi Phòng Điều dưỡng" để báo hoàn tất.</p>
                    </div>
                    <div className="p-2 bg-white rounded border border-[#E2E8F0]">
                      <span className="text-[8px] text-[#94A3B8] font-bold block uppercase leading-none">B3</span>
                      <strong className="text-[#D97706] leading-tight">CHỜ PHÊ DUYỆT</strong>
                      <p className="text-[9px] text-[#64748B] mt-1">Lãnh đạo hoặc Trưởng phòng ĐD vào xem xét &amp; thẩm định.</p>
                    </div>
                    <div className="p-2 bg-white rounded border border-[#E2E8F0]">
                      <span className="text-[8px] text-[#94A3B8] font-bold block uppercase leading-none">B4</span>
                      <strong className="text-[#16A34A] leading-tight">ĐÃ PHÊ DUYỆT</strong>
                      <p className="text-[9px] text-[#64748B] mt-1">Hệ thống chuyển trạng thái "Đã duyệt" và khóa sửa đổi.</p>
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-2 text-[10px] text-[#B91C1C] bg-[#FEF2F2] p-2.5 border border-[#FECACA] rounded-lg">
                  <AlertTriangle className="w-3.5 h-3.5 flex-none mt-0.5 text-[#DC2626]" />
                  <div>
                    <strong>Xử lý khi bị từ chối phê duyệt:</strong> Nếu lịch không hợp lý, Trưởng phòng Điều dưỡng sẽ chuyển trạng thái về <strong>"Từ Chối - Chờ Sửa"</strong> kèm dòng phản hồi lý do ở phần thông báo đỏ. Bạn hãy tiến hành điều chỉnh đúng yêu cầu rồi bấm lại nút cập nhật nộp lại lịch làm việc.
                  </div>
                </div>
              </div>

              {/* Step 4 */}
              <div>
                <h4 className="font-bold text-[#0F172A] border-l-4 border-[#1677FF] pl-2.5 mb-2 uppercase tracking-wide">
                  4. ĐỐI SOÁT CHỈ TIÊU &amp; NHẬP XUẤT PHÁP LÝ
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <p className="font-bold text-[#0F172A] text-[11px] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#1677FF] shrink-0" />
                      <span>Chỉ số tự động tính toán:</span>
                    </p>
                    <p className="text-[10px] text-[#475569]">
                      Theo dõi cột <strong>"TỔNG CÔNG"</strong> và <strong>"CỘNG PHÉP"</strong> nằm sát bên phải của dòng. Hệ thống tự động đếm tổng số ngày làm việc tương ứng của từng ca theo thời gian thực để hỗ trợ đối chiếu công lương.
                    </p>
                  </div>
                  <div className="space-y-1 p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <p className="font-bold text-[#0F172A] text-[11px] flex items-center gap-1.5">
                      <FileDown className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                      <span>Tải về Excel Mẫu ban hành:</span>
                    </p>
                    <p className="text-[10px] text-[#475569]">
                      Nhấp nút xuất bảng <strong>"Tải về Excel Mẫu"</strong> để nhận ngay bản ghi phân công làm việc chuẩn mẫu Excel chính xác nhất, phục vụ việc in ấn lưu file cứng tại phòng khoa nhanh chóng.
                    </p>
                  </div>
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="bg-[#F8FAFC] px-6 py-3.5 border-t border-[#DCE4EE] flex items-center justify-between sticky bottom-0 z-10 shrink-0">
              <span className="text-[9.5px] font-mono text-[#64748B] font-bold uppercase tracking-wider">
                Y Tế Sông Thương • Lịch Giao Trực Khoa
              </span>
              <button
                id="btn-close-chief-nurse-guide"
                onClick={() => setShowChiefNurseGuide(false)}
                className="his-btn his-btn-primary px-4 py-1.5 text-xs cursor-pointer"
                type="button"
              >
                Đã hiểu, Bắt đầu làm việc!
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Dynamic Excel Importer Modal */}
      {showExcelImport && currentRole === 'ADMIN' && (
        <div className="his-modal-backdrop fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden text-left">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center justify-between sticky top-0 z-10 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-md bg-[#253B5E] text-[#34D399]">
                  <FileUp className="w-4 h-4" />
                </div>
                <h3 className="font-sans font-extrabold text-sm uppercase tracking-wider">
                  NHẬP LỊCH LÀM VIỆC HÀNG LOẠT TỪ EXCEL
                </h3>
              </div>
              <button
                onClick={() => {
                  setShowExcelImport(false);
                  setExcelFile(null);
                  setExcelParsedData(null);
                  setExcelImportError(null);
                }}
                className="text-[#CBD5E1] hover:text-white hover:bg-[#253B5E] px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-colors"
                type="button"
              >
                Đóng ×
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto flex-1 space-y-4 text-xs text-[#334155]">
              {/* Export template option */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg p-4">
                <div className="text-left w-full sm:w-auto">
                  <p className="font-bold text-[#0F172A] text-[11px] uppercase tracking-wide">
                    TẢI FILE EXCEL MẪU ĐỊNH DẠNG CHUẨN
                  </p>
                  <p className="text-[10.5px] text-[#64748B] mt-0.5 leading-normal">
                    Hệ thống tự động biên soạn danh sách nhân sự &amp; số ngày trong <b>Tháng {selectedMonth.split('-')[1]}/{selectedMonth.split('-')[0]}</b> thành file Excel mẫu đồng bộ.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => exportExcelTemplate(departmentSchedules, staffList, selectedMonth)}
                  className="his-btn his-btn-success w-full sm:w-auto py-2 px-4 text-xs shrink-0 cursor-pointer"
                >
                  <FileDown className="w-4 h-4 shrink-0" />
                  <span>Tải file Excel mẫu</span>
                </button>
              </div>

              {/* Instructions */}
              <div className="bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg p-4 text-[11px] text-[#065F46] leading-relaxed">
                <p className="font-bold mb-1">Cấu trúc file mẫu được khuyến nghị:</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Lịch làm việc sẽ được nạp trực tiếp vào <b>Tháng {selectedMonth.split('-')[1]}/{selectedMonth.split('-')[0]}</b>.</li>
                  <li>Cột <b>C (Họ và Tên)</b> chứa họ và tên nhân viên chính xác như trên hệ thống.</li>
                  <li>Cột bắt đầu từ cột <b>F (Ngày 01)</b> đến ngày cuối cùng của tháng (01, 02, 03...).</li>
                  <li>Các ký tự quy ước: <b>X</b> (làm cả ngày), <b>0</b> (nghỉ), <b>P</b> (phép), <b>S</b> (sáng), <b>C</b> (chiều), <b>TS</b> (thai sản), <b>KL</b> (không lương)...</li>
                  <li>Hệ thống sẽ đối chiếu tên nhân viên và cập nhật toàn bộ ô ca làm việc tương ứng.</li>
                </ul>
              </div>

              {/* Upload drag-n-drop */}
              <div className="border-2 border-dashed border-[#A7F3D0] rounded-lg p-6 bg-[#F8FAFC] text-center relative hover:bg-[#ECFDF5] transition-colors">
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setExcelFile(file);
                      setExcelImportError(null);
                      setExcelParsedData(null);
                      handleProcessExcel(file);
                    }
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <FileUp className="w-10 h-10 text-[#16A34A] mx-auto mb-2" />
                <p className="font-semibold text-[#065F46] text-[13px]">
                  Kéo thả file Excel (.xlsx hoặc .xls) vào đây hoặc click để chọn file
                </p>
                <p className="text-[10px] text-[#64748B] mt-1">
                  Dung lượng tối đa 10MB
                </p>
              </div>

              {/* Error messages */}
              {excelImportError && (
                <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] p-3.5 rounded-lg flex items-start gap-2 text-[11px]">
                  <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Đã xảy ra lỗi khi đọc file:</p>
                    <p className="mt-1">{excelImportError}</p>
                  </div>
                </div>
              )}

              {/* Processing Spinner */}
              {excelIsProcessing && (
                <div className="py-8 text-center text-[#64748B]">
                  <div className="w-8 h-8 border-4 border-[#16A34A] border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                  <p className="font-semibold">Đang đọc dữ liệu bảng ca Excel...</p>
                </div>
              )}

              {/* File details */}
              {excelFile && !excelIsProcessing && (
                <div className="bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg p-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <div>
                      <p className="font-bold text-[#0F172A] text-[11px] truncate max-w-[300px]">{excelFile.name}</p>
                      <p className="text-[10px] text-[#64748B]">{(excelFile.size / 1024).toFixed(1)} KB</p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setExcelFile(null);
                      setExcelParsedData(null);
                      setExcelImportError(null);
                    }}
                    className="text-[#64748B] hover:text-[#DC2626] text-[10px] font-bold py-1 px-2 hover:bg-[#FEF2F2] rounded cursor-pointer"
                    type="button"
                  >
                    Gỡ bỏ
                  </button>
                </div>
              )}

              {/* Parsed results review */}
              {excelParsedData && !excelIsProcessing && (
                <div className="space-y-3">
                  <p className="font-bold text-[#0F172A] text-[12px] flex items-center gap-1.5">
                    <span>Kết quả tìm kiếm và đối chiếu:</span>
                    <span className="text-[#16A34A] bg-[#ECFDF5] border border-[#BBF7D0] px-2 py-0.5 rounded text-[10px]">
                      {excelParsedData.length} nhân sự phù hợp
                    </span>
                  </p>
                  
                  <div className="border border-[#DCE4EE] rounded-lg divide-y divide-[#E2E8F0] max-h-[220px] overflow-y-auto bg-white">
                    {excelParsedData.map((item, idx) => (
                      <div key={idx} className="p-3 hover:bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#0F172A] text-[11.5px]">{item.staff.name}</p>
                          <p className="text-[10px] text-[#64748B]">
                            Khoa: <span className="font-semibold text-[#334155]">{item.department}</span> • Trình độ: {item.staff.major}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded font-bold text-[9.5px] ${
                            item.changesCount > 0 
                              ? 'bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]' 
                              : 'bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1]'
                          }`}>
                            {item.changesCount > 0 ? `Có ${item.changesCount} ngày đổi ca` : 'Trùng khớp / Không thay đổi'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="px-6 py-3.5 bg-[#F8FAFC] border-t border-[#DCE4EE] flex items-center justify-between sticky bottom-0 z-10 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowExcelImport(false);
                  setExcelFile(null);
                  setExcelParsedData(null);
                  setExcelImportError(null);
                }}
                className="his-btn his-btn-secondary px-4 py-2 text-xs cursor-pointer"
              >
                Hủy bỏ
              </button>
              
              <button
                type="button"
                disabled={!excelParsedData || excelParsedData.length === 0}
                onClick={handleSaveImport}
                className={`his-btn px-5 py-2 text-xs flex items-center gap-1.5 ${
                  excelParsedData && excelParsedData.length > 0
                    ? 'his-btn-success cursor-pointer'
                    : 'bg-[#E2E8F0] text-[#94A3B8] border-[#CBD5E1] cursor-not-allowed'
                }`}
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>Nạp lịch vào hệ thống</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Staff Info Modal */}
      {editingStaff && (
        <div className="his-modal-backdrop fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-[#38BDF8]" />
                <span>Chỉnh sửa thông tin nhân viên</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="text-[#CBD5E1] hover:text-white hover:bg-[#253B5E] px-2 py-0.5 rounded text-xs font-bold cursor-pointer transition-colors"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editStaffName.trim()) {
                  setInlineNotice({ type: 'error', text: 'Vui lòng nhập tên nhân viên' });
                  return;
                }
                onUpdateStaff?.(originalStaffDept, editingStaff.id, {
                  name: editStaffName.trim(),
                  gender: editStaffGender,
                  major: editStaffMajor,
                  isChief: editStaffIsChief
                }, editStaffDept);
                setEditingStaff(null);
              }}
              className="p-5 flex flex-col gap-4"
            >
              {/* Name field */}
              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-bold text-[#334155] uppercase tracking-wider">Họ và tên</label>
                <input
                  id="edit-staff-name-input"
                  type="text"
                  value={editStaffName}
                  onChange={(e) => setEditStaffName(e.target.value)}
                  className="his-input px-3 py-2 text-xs font-semibold focus:outline-none text-[#0F172A]"
                  placeholder="Nhập tên nhân viên"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-3 sm:gap-4">
                {/* Gender select */}
                <div className="flex flex-col gap-1 min-w-0">
                  <label className="text-[11px] font-bold text-[#334155] uppercase tracking-wider">Giới tính</label>
                  <select
                    id="edit-staff-gender-select"
                    value={editStaffGender}
                    onChange={(e) => setEditStaffGender(e.target.value as 'Nam' | 'Nữ')}
                    className="his-select w-full px-3 py-2 text-xs font-semibold focus:outline-none bg-white text-[#0F172A]"
                  >
                    <option value="Nam">Nam</option>
                    <option value="Nữ">Nữ</option>
                  </select>
                </div>

                {/* Major select */}
                <div className="flex flex-col gap-1 min-w-0">
                  <label className="text-[11px] font-bold text-[#334155] uppercase tracking-wider">Trình độ chuyên môn</label>
                  {isAddingCustomMajorEdit ? (
                    <div className="flex items-center gap-1.5 w-full min-w-0">
                      <input
                        type="text"
                        value={customMajorInputEdit}
                        onChange={(e) => setCustomMajorInputEdit(e.target.value)}
                        placeholder="Nhập chuyên môn mới..."
                        className="his-input min-w-0 flex-1 px-2.5 py-2 text-xs font-semibold focus:outline-none bg-white text-[#0F172A]"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomMajorSubmit('edit');
                          }
                        }}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => handleAddCustomMajorSubmit('edit')}
                        className="his-btn his-btn-success text-[11px] px-3 py-2 shrink-0 cursor-pointer"
                      >
                        Lưu
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingCustomMajorEdit(false);
                          setCustomMajorInputEdit('');
                        }}
                        className="his-btn his-btn-secondary text-[11px] px-2.5 py-2 shrink-0 cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  ) : isEditingMajorEdit ? (
                    <div className="flex flex-col gap-1 w-full min-w-0">
                      <div className="flex items-center gap-1.5 w-full min-w-0">
                        <input
                          type="text"
                          value={editMajorInputEdit}
                          onChange={(e) => setEditMajorInputEdit(e.target.value)}
                          placeholder="Sửa tên chuyên môn..."
                          className="his-input min-w-0 flex-1 px-2.5 py-2 text-xs font-semibold focus:outline-none bg-white text-[#0F172A]"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleRenameMajorSubmit('edit');
                            }
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameMajorSubmit('edit')}
                          className="his-btn his-btn-success text-[11px] px-3 py-2 shrink-0 cursor-pointer"
                        >
                          Lưu
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingMajorEdit(false);
                            setEditMajorInputEdit('');
                          }}
                          className="his-btn his-btn-secondary text-[11px] px-2.5 py-2 shrink-0 cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                      <span className="text-[10px] text-[#1D4ED8] font-medium">
                        Lưu sẽ đổi tên cho tất cả {staffCountByMajor[editStaffMajor] || 0} nhân sự đang mang &quot;{editStaffMajor}&quot;.
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-1.5 w-full min-w-0">
                        <select
                          id="edit-staff-major-select"
                          value={editStaffMajor}
                          onChange={(e) => {
                            if (e.target.value === 'ADD_NEW') {
                              setIsAddingCustomMajorEdit(true);
                              setCustomMajorInputEdit('');
                            } else {
                              setEditStaffMajor(e.target.value);
                            }
                          }}
                          className="his-select min-w-0 flex-1 px-3 py-2 text-xs font-semibold focus:outline-none bg-white text-[#0F172A]"
                        >
                          {allMajors.map((m) => (
                            <option key={m.code} value={m.code}>{m.label}</option>
                          ))}
                          <option value="ADD_NEW">+ Thêm chuyên môn mới...</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            setEditMajorInputEdit(editStaffMajor);
                            setIsEditingMajorEdit(true);
                          }}
                          className="h-[34px] w-[34px] inline-flex items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#1677FF] hover:bg-[#EFF6FF] hover:border-[#93C5FD] shrink-0 cursor-pointer transition-colors"
                          title={`Sửa tên trình độ chuyên môn "${editStaffMajor}" (cập nhật cho toàn bộ nhân sự mang chuyên môn này)`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {(() => {
                          const count = staffCountByMajor[editStaffMajor] || 0;
                          const canDeleteMajor = count === 0 && allMajors.length > 1;
                          return (
                            <button
                              type="button"
                              disabled={!canDeleteMajor}
                              onClick={() => handleDeleteMajor('edit')}
                              className={`h-[34px] w-[34px] inline-flex items-center justify-center rounded-lg border shrink-0 transition-colors ${
                                canDeleteMajor
                                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2] hover:border-[#F87171] cursor-pointer'
                                  : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed'
                              }`}
                              title={
                                count > 0
                                  ? `Không thể xóa: đang có ${count} nhân sự thuộc chuyên môn "${editStaffMajor}"`
                                  : allMajors.length <= 1
                                    ? 'Phải giữ lại ít nhất 1 trình độ chuyên môn'
                                    : `Xóa trình độ chuyên môn "${editStaffMajor}"`
                              }
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          );
                        })()}
                      </div>
                      <span className="text-[10px] text-[#64748B] font-medium">
                        {(staffCountByMajor[editStaffMajor] || 0) > 0
                          ? `Đang có ${staffCountByMajor[editStaffMajor]} nhân sự thuộc chuyên môn này (chỉ xóa khi = 0)`
                          : 'Chưa có nhân sự — có thể bấm thùng rác để xóa'}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Department transfer option for Admin */}
              {currentRole === 'ADMIN' && (
                <div className="bg-[#EFF6FF] border border-[#BFDBFE] p-3 rounded-lg flex flex-col gap-1.5">
                  <label htmlFor="edit-staff-dept-transfer-select" className="text-[11px] font-bold text-[#1E40AF] uppercase tracking-wider">
                    Điều chuyển Khoa / Phòng Công tác
                  </label>
                  <select
                    id="edit-staff-dept-transfer-select"
                    value={editStaffDept}
                    onChange={(e) => setEditStaffDept(e.target.value as Department)}
                    className="his-select w-full px-3 py-2 text-xs font-semibold focus:outline-none bg-white text-[#0F172A] cursor-pointer"
                  >
                    {Object.keys(staffList).map((dept) => (
                      <option key={dept} value={dept}>Khoa {dept}</option>
                    ))}
                  </select>
                  <p className="text-[9.5px] text-[#1D4ED8] leading-tight">
                    * Quyền Admin: Chọn khoa/phòng khác để điều chuyển nhân viên này. Toàn bộ lịch làm việc đã đăng ký của họ cũng sẽ tự động được bàn giao đầy đủ.
                  </p>
                </div>
              )}

              {/* Chief Status block */}
              <div className="bg-[#F8FAFC] border border-[#DCE4EE] p-3 rounded-lg flex items-center justify-between">
                <div className="flex flex-col flex-1 pr-2">
                  <span className="text-xs font-bold text-[#0F172A]">
                    {departments.find(d => d.name === editStaffDept)?.isNursingOffice || normalizeDeptAccountId(editStaffDept) === 'phongdieuduong'
                      ? 'Cương vị lãnh đạo (Trưởng phòng)'
                      : 'Cương vị lãnh đạo (ĐD Trưởng)'}
                  </span>
                  <span className="text-[10px] text-[#64748B]">
                    {currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING'
                      ? "Đánh dấu nổi bật & phân bổ ở đầu bảng của khoa"
                      : "Chỉ Phòng Điều dưỡng hoặc Admin mới được thay đổi"
                    }
                  </span>
                </div>
                <input
                  id="edit-staff-chief-checkbox"
                  type="checkbox"
                  checked={editStaffIsChief}
                  disabled={currentRole !== 'ADMIN' && currentRole !== 'HEAD_OF_NURSING'}
                  onChange={(e) => setEditStaffIsChief(e.target.checked)}
                  className={`w-4 h-4 accent-[#DB2777] rounded border-[#CBD5E1] ${
                    currentRole !== 'ADMIN' && currentRole !== 'HEAD_OF_NURSING' ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                />
              </div>

              {/* Action buttons */}
              <div className="flex gap-2.5 mt-1 pt-3 border-t border-[#E2E8F0]">
                <button
                  id="btn-edit-staff-cancel"
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="his-btn his-btn-secondary flex-1 text-xs py-2 cursor-pointer text-center"
                >
                  Bỏ qua
                </button>
                <button
                  id="btn-edit-staff-submit"
                  type="submit"
                  className="his-btn his-btn-primary flex-1 text-xs py-2 cursor-pointer text-center"
                >
                  Cập nhật thông tin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff Management and Directory Modal */}
      {showStaffManagementModal && (
        <div className="his-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="his-modal-panel max-w-4xl w-full flex flex-col max-h-[90vh] overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center justify-between shrink-0">
              <h3 className="text-sm font-extrabold uppercase tracking-wide flex items-center gap-2.5">
                <div className="p-1.5 rounded-md bg-[#253B5E] text-[#38BDF8]">
                  <Users className="w-4 h-4" />
                </div>
                <span>Trang Quản Lý Nhân Viên Khoa Phòng</span>
              </h3>
              <button
                onClick={() => setShowStaffManagementModal(false)}
                className="text-[#CBD5E1] hover:text-white font-bold px-2.5 py-1 hover:bg-[#253B5E] rounded cursor-pointer text-sm transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="p-5 flex flex-col flex-1 min-h-0 overflow-hidden">
              {/* Department Filter & Search Bar */}
              <div className="bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg p-3 mb-4 flex flex-wrap gap-4 items-center justify-between shrink-0">
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#334155]">Đang quản lý khoa:</span>
                    {currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING' ? (
                      <select
                        id="manage-staff-dept-select"
                        value={manageDept}
                        onChange={(e) => setManageDept(e.target.value as Department)}
                        className="his-select px-3 py-1.5 text-xs font-bold text-[#0F172A] bg-white cursor-pointer"
                      >
                        {Object.keys(staffList).map((dept) => (
                          <option key={dept} value={dept}>Khoa {dept}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs bg-[#E2E8F0] text-[#0F172A] border border-[#CBD5E1] rounded-md py-1 px-3 font-extrabold">
                        Khoa {manageDept}
                      </span>
                    )}
                  </div>

                  {/* Add new department tool for Admin / Head of Nursing */}
                  {(currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING') && (
                    <div className="flex items-center gap-1.5 border-l border-[#CBD5E1] pl-3 md:pl-4">
                      <input
                        type="text"
                        placeholder="Nhập tên khoa, phòng mới..."
                        id="new-dept-input"
                        className="his-input px-2.5 py-1 text-xs font-semibold text-[#0F172A] bg-white max-w-[170px]"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const val = (e.target as HTMLInputElement).value.trim();
                            if (val && onAddDepartment) {
                              onAddDepartment(val);
                              setManageDept(val);
                              (e.target as HTMLInputElement).value = '';
                            }
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const input = document.getElementById('new-dept-input') as HTMLInputElement;
                          const val = input?.value.trim();
                          if (!val) {
                            setInlineNotice({ type: 'error', text: 'Vui lòng nhập tên khoa, phòng mới' });
                            return;
                          }
                          if (onAddDepartment) {
                            onAddDepartment(val);
                            setManageDept(val);
                            if (input) input.value = '';
                          }
                        }}
                        className="his-btn his-btn-primary text-xs px-2.5 py-1 cursor-pointer"
                      >
                        + Thêm khoa
                      </button>
                    </div>
                  )}
                </div>
                <div className="relative max-w-xs w-full">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
                  <input
                    id="manage-staff-search"
                    type="text"
                    placeholder="Tìm nhân viên trong khoa..."
                    value={manageSearch}
                    onChange={(e) => setManageSearch(e.target.value)}
                    className="his-input w-full pl-8 pr-3 py-1 text-xs font-semibold text-[#0F172A]"
                  />
                </div>
              </div>

              {/* Main Grid: Left Side (Add Staff Form) - Right Side (Current List) */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 overflow-hidden flex-1 min-h-0">
                
                {/* Left Column (Add Staff Form): Takes 5 cols */}
                <div className="md:col-span-5 bg-[#F8FAFC] border border-[#DCE4EE] p-4 flex flex-col justify-between overflow-y-auto rounded-lg">
                  <div>
                    <h4 className="text-xs font-extrabold text-[#172B4D] uppercase tracking-wider mb-3 pb-1.5 border-b border-[#DCE4EE] flex items-center gap-1.5">
                      <Plus className="w-4 h-4 bg-[#DCFCE7] text-[#16A34A] rounded p-0.5" />
                      <span>Thêm nhân viên mới</span>
                    </h4>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newStaffName.trim()) {
                          setInlineNotice({ type: 'error', text: 'Vui lòng nhập họ tên nhân viên mới' });
                          return;
                        }
                        const addedName = newStaffName.trim();
                        onAddStaff(manageDept, addedName, newStaffGender, newStaffMajor, newStaffIsChief);
                        setNewStaffName('');
                        setNewStaffIsChief(false);
                        setInlineNotice({ type: 'success', text: `Đã thêm nhân viên ${addedName} vào khoa ${manageDept} thành công!` });
                      }}
                      className="flex flex-col gap-3"
                    >
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-[#64748B] uppercase">Họ và Tên</label>
                        <input
                          id="new-staff-modal-name"
                          type="text"
                          required
                          placeholder="Nhập họ và tên cần thêm..."
                          value={newStaffName}
                          onChange={(e) => setNewStaffName(e.target.value)}
                          className="his-input px-2.5 py-1.5 text-xs font-semibold focus:outline-none text-[#0F172A]"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-3">
                        <div className="flex flex-col gap-1 min-w-0">
                          <label className="text-[10px] font-bold text-[#64748B] uppercase">Giới tính</label>
                          <select
                            id="new-staff-modal-gender"
                            value={newStaffGender}
                            onChange={(e) => setNewStaffGender(e.target.value as 'Nam' | 'Nữ')}
                            className="his-select w-full px-2.5 py-1.5 text-xs font-semibold bg-white text-[#0F172A]"
                          >
                            <option value="Nữ">Nữ</option>
                            <option value="Nam">Nam</option>
                          </select>
                        </div>
                        <div className="flex flex-col gap-1 min-w-0">
                          <label className="text-[10px] font-bold text-[#64748B] uppercase">Chuyên môn</label>
                          {isAddingCustomMajorNew ? (
                            <div className="flex items-center gap-1.5 w-full min-w-0">
                              <input
                                type="text"
                                value={customMajorInputNew}
                                onChange={(e) => setCustomMajorInputNew(e.target.value)}
                                placeholder="Nhập chuyên môn mới..."
                                className="his-input min-w-0 flex-1 px-2 py-1.5 text-xs font-semibold text-[#0F172A] bg-white"
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddCustomMajorSubmit('new');
                                  }
                                }}
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => handleAddCustomMajorSubmit('new')}
                                className="his-btn his-btn-success text-[11px] px-2.5 py-1.5 shrink-0 cursor-pointer"
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsAddingCustomMajorNew(false);
                                  setCustomMajorInputNew('');
                                }}
                                className="his-btn his-btn-secondary text-[11px] px-2 py-1.5 shrink-0 cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : isEditingMajorNew ? (
                            <div className="flex flex-col gap-1 w-full min-w-0">
                              <div className="flex items-center gap-1.5 w-full min-w-0">
                                <input
                                  type="text"
                                  value={editMajorInputNew}
                                  onChange={(e) => setEditMajorInputNew(e.target.value)}
                                  placeholder="Sửa tên chuyên môn..."
                                  className="his-input min-w-0 flex-1 px-2 py-1.5 text-xs font-semibold text-[#0F172A] bg-white"
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleRenameMajorSubmit('new');
                                    }
                                  }}
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRenameMajorSubmit('new')}
                                  className="his-btn his-btn-success text-[11px] px-2.5 py-1.5 shrink-0 cursor-pointer"
                                >
                                  Lưu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsEditingMajorNew(false);
                                    setEditMajorInputNew('');
                                  }}
                                  className="his-btn his-btn-secondary text-[11px] px-2 py-1.5 shrink-0 cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </div>
                              <span className="text-[10px] text-[#1D4ED8] font-medium">
                                Lưu sẽ đổi tên cho tất cả {staffCountByMajor[newStaffMajor] || 0} nhân sự đang mang &quot;{newStaffMajor}&quot;.
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1 min-w-0">
                              <div className="flex items-center gap-1.5 w-full min-w-0">
                                <select
                                  id="new-staff-modal-major"
                                  value={newStaffMajor}
                                  onChange={(e) => {
                                    if (e.target.value === 'ADD_NEW') {
                                      setIsAddingCustomMajorNew(true);
                                      setCustomMajorInputNew('');
                                    } else {
                                      setNewStaffMajor(e.target.value);
                                    }
                                  }}
                                  className="his-select min-w-0 flex-1 px-2.5 py-1.5 text-xs font-semibold bg-white text-[#0F172A]"
                                >
                                  {allMajors.map((m) => (
                                    <option key={m.code} value={m.code}>{m.label}</option>
                                  ))}
                                  <option value="ADD_NEW">+ Thêm chuyên môn mới...</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditMajorInputNew(newStaffMajor);
                                    setIsEditingMajorNew(true);
                                  }}
                                  className="h-[30px] w-[30px] inline-flex items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#1677FF] hover:bg-[#EFF6FF] hover:border-[#93C5FD] shrink-0 cursor-pointer transition-colors"
                                  title={`Sửa tên trình độ chuyên môn "${newStaffMajor}" (cập nhật cho toàn bộ nhân sự mang chuyên môn này)`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {(() => {
                                  const count = staffCountByMajor[newStaffMajor] || 0;
                                  const canDeleteMajor = count === 0 && allMajors.length > 1;
                                  return (
                                    <button
                                      type="button"
                                      disabled={!canDeleteMajor}
                                      onClick={() => handleDeleteMajor('new')}
                                      className={`h-[30px] w-[30px] inline-flex items-center justify-center rounded-lg border shrink-0 transition-colors ${
                                        canDeleteMajor
                                          ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2] hover:border-[#F87171] cursor-pointer'
                                          : 'border-[#E2E8F0] bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed'
                                      }`}
                                      title={
                                        count > 0
                                          ? `Không thể xóa: đang có ${count} nhân sự thuộc chuyên môn "${newStaffMajor}"`
                                          : allMajors.length <= 1
                                            ? 'Phải giữ lại ít nhất 1 trình độ chuyên môn'
                                            : `Xóa trình độ chuyên môn "${newStaffMajor}"`
                                      }
                                    >
                                      <Trash className="w-3.5 h-3.5" />
                                    </button>
                                  );
                                })()}
                              </div>
                              <span className="text-[10px] text-[#64748B] font-medium">
                                {(staffCountByMajor[newStaffMajor] || 0) > 0
                                  ? `Đang có ${staffCountByMajor[newStaffMajor]} nhân sự thuộc chuyên môn này (chỉ xóa khi = 0)`
                                  : 'Chưa có nhân sự — có thể bấm thùng rác để xóa'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Chief Coach Row */}
                      <div className="bg-[#F1F5F9] border border-[#CBD5E1] p-3 rounded-lg flex items-center justify-between mt-1">
                        <div className="flex flex-col flex-1 pr-2">
                          <span className="text-[11px] font-bold text-[#0F172A]">
                            {departments.find(d => d.name === manageDept)?.isNursingOffice || normalizeDeptAccountId(manageDept) === 'phongdieuduong'
                              ? 'Là Trưởng phòng'
                              : 'Là điều dưỡng trưởng khoa'}
                          </span>
                          <span className="text-[9.5px] text-[#64748B] leading-tight">
                            {currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING'
                              ? "Đánh dấu nổi bật & phân bổ ở đầu bảng của khoa"
                              : "Chỉ Phòng Điều dưỡng hoặc Admin mới được phân chức danh này"
                            }
                          </span>
                        </div>
                        <input
                          id="new-staff-modal-chief"
                          type="checkbox"
                          checked={newStaffIsChief}
                          disabled={currentRole !== 'ADMIN' && currentRole !== 'HEAD_OF_NURSING'}
                          onChange={(e) => setNewStaffIsChief(e.target.checked)}
                          className={`w-4 h-4 accent-[#DB2777] rounded border-[#CBD5E1] ${
                            currentRole !== 'ADMIN' && currentRole !== 'HEAD_OF_NURSING' ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                          }`}
                        />
                      </div>

                      <button
                        type="submit"
                        className="his-btn his-btn-success w-full mt-2 text-xs py-2 cursor-pointer text-center"
                      >
                        + Thêm nhân sự vào khoa
                      </button>
                    </form>
                  </div>

                  {/* Info Tip block */}
                  <div className="mt-4 p-3 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg text-[10.5px] text-[#1E40AF] leading-relaxed font-medium">
                    <strong>Chú ý phân quyền:</strong> Chỉ tài khoản của <span className="font-bold underline text-[#1E3A8A]">Phòng điều dưỡng</span> hoặc <span className="font-bold underline text-[#1E3A8A]">Admin tối cao</span> mới có đặc quyền gỡ bỏ nhân viên hoặc bổ nhiệm <strong>Điều dưỡng trưởng khoa</strong>.
                  </div>
                </div>

                {/* Right Column (Staff list of manageDept): Takes 7 cols */}
                <div className="md:col-span-7 flex flex-col min-h-0 overflow-y-auto">
                  <h4 className="text-xs font-extrabold text-[#172B4D] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#1677FF]" />
                    <span>Danh sách nhân sự Khoa ({staffList[manageDept]?.length || 0} người)</span>
                  </h4>

                  <div className="border border-[#DCE4EE] rounded-lg overflow-hidden bg-white flex-1 min-h-[300px] flex flex-col">
                    <div className="overflow-x-auto flex-1">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#F1F5F9] text-[10px] font-bold text-[#475569] uppercase tracking-wider border-b border-[#CBD5E1]">
                            <th className="p-2.5 pl-4">Họ và Tên</th>
                            <th className="p-2.5">Giới tính</th>
                            <th className="p-2.5">Trình độ</th>
                            <th className="p-2.5 pr-4 text-right">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {(() => {
                            const list = staffList[manageDept] || [];
                            const filtered = list.filter(s =>
                              s.name.toLowerCase().includes(manageSearch.toLowerCase()) ||
                              s.major.toLowerCase().includes(manageSearch.toLowerCase())
                            );
                            if (filtered.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={4} className="p-8 text-center text-xs text-[#94A3B8] font-medium">
                                    Không tìm thấy nhân viên nào khớp yêu cầu.
                                  </td>
                                </tr>
                              );
                            }
                            return filtered.map(s => (
                              <tr key={s.id} className={`text-xs hover:bg-[#F8FAFC] transition-colors ${s.isChief ? 'bg-[#FDF2F8]' : ''}`}>
                                <td className="p-2.5 pl-4 font-semibold text-[#0F172A]">
                                  <div className="flex items-center gap-1.5">
                                    <span>{s.name}</span>
                                    {s.isChief && (
                                      <span className="text-[8.5px] bg-[#FCE7F3] text-[#9D174D] border border-[#FBCFE8] px-1.5 py-0.5 rounded font-extrabold uppercase">
                                        ĐD Trưởng
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2.5 text-[#64748B] font-medium">{s.gender}</td>
                                <td className="p-2.5 text-[#475569] font-mono text-[10.5px] whitespace-nowrap" title={s.major}>{getShortMajor(s.major)}</td>
                                <td className="p-2.5 pr-4 text-right">
                                  <div className="inline-flex gap-2">
                                    {/* Edit Button */}
                                    <button
                                      id={`modal-edit-${s.id}`}
                                      onClick={() => {
                                        setEditingStaff(s);
                                        setEditStaffName(s.name);
                                        setEditStaffGender(s.gender);
                                        setEditStaffMajor(s.major);
                                        setEditStaffIsChief(!!s.isChief);
                                        setEditStaffDept(manageDept);
                                        setOriginalStaffDept(manageDept);
                                      }}
                                      className="text-[#1677FF] hover:text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] px-2 py-1 rounded border border-[#BFDBFE] transition-colors font-bold text-[10px] cursor-pointer"
                                      title="Sửa thông tin"
                                    >
                                      Cập nhật
                                    </button>

                                    {/* Delete Button */}
                                    {currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING' ? (
                                      <button
                                        id={`modal-delete-${s.id}`}
                                        onClick={() => {
                                          confirmAction(
                                            "Xác nhận xóa nhân sự",
                                            `Bạn có chắc chắn muốn xóa nhân sự ${s.name} khỏi danh sách khoa? Mọi lịch công tác của họ sẽ bị thu hồi!`,
                                            () => {
                                              onRemoveStaff(manageDept, s.id);
                                            }
                                          );
                                        }}
                                        className="text-[#DC2626] hover:text-[#B91C1C] bg-[#FEF2F2] hover:bg-[#FEE2E2] px-2 py-1 rounded border border-[#FECACA] transition-colors font-bold text-[10px] cursor-pointer"
                                        title="Xóa nhân sự trực tiếp"
                                      >
                                        Xóa
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled
                                        className="text-[#94A3B8] border border-[#E2E8F0] px-2 py-1 rounded cursor-not-allowed opacity-60 font-bold text-[10px]"
                                        title="Chỉ Admin hoặc Phòng điều dưỡng mới được xóa"
                                      >
                                        Khóa xóa
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ));
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>

                </div>

              </div>

              {/* Footer buttons */}
              <div className="border-t border-[#DCE4EE] pt-3.5 mt-4 text-right shrink-0">
                <button
                  onClick={() => setShowStaffManagementModal(false)}
                  className="his-btn his-btn-primary text-xs px-5 py-2 cursor-pointer"
                >
                  Hoàn tất quản lý
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Weekly Schedule Generation & Export Modal */}
      <WeeklyScheduleModal
        isOpen={showWeeklyScheduleModal}
        onClose={() => setShowWeeklyScheduleModal(false)}
        departmentSchedules={departmentSchedules}
        staffList={staffList}
        selectedMonth={selectedMonth}
        selectedWeek={selectedWeek}
        onChangeWeek={(w) => setSelectedWeek(w)}
        filteredDays={filteredDays}
        uniqueWeeks={uniqueWeeksWithRange}
        onStatsUpdated={(stats) => setActiveWeeklyStats(stats)}
        currentRole={currentRole}
        selectedDepartment={effectiveDepartment}
        weeklySubmissions={weeklySubmissions}
        hospitalName={hospitalName}
        exportedBy={currentUser?.fullName}
      />

      {/* Workforce Change Request Modal (Add / Reduce) */}
      <WorkforceRequestCreateModal
        isOpen={workforceModalMode !== null}
        mode={workforceModalMode || 'ADD'}
        onClose={() => setWorkforceModalMode(null)}
        department={effectiveDepartment}
        departments={Object.keys(staffList)}
        staffs={staffList[effectiveDepartment] || []}
        onSubmit={(payload) => {
          onCreateWorkforceRequest?.(payload);
          setInlineNotice({
            type: 'success',
            text:
              payload.type === 'ADD'
                ? `Đã gửi đề xuất thêm nhân lực cho Khoa ${payload.department} lên Phòng Điều dưỡng.`
                : `Đã gửi yêu cầu giảm/điều chuyển nhân lực (${payload.targetStaffName}) cho Khoa ${payload.department}.`
          });
        }}
      />

    </div>
  );
}
