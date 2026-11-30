import React, { useState, useEffect, useRef } from 'react';
import {
  Role,
  Department,
  DepartmentSchedule,
  Staff,
  ScheduleCode,
  AppNotification,
  AuthUser,
  DeleteRequest,
  GlobalUISettings,
  DepartmentRecord,
  DepartmentAccountRecord,
  WeeklySubmission,
  WorkforceRequest,
  AuditLogEntry,
  AuditActionType,
  DataBackupSnapshot
} from './types';
import { createEmptyMonthSchedule } from './initialData';
import Header from './components/Header';
import ScheduleGrid, { getDefaultMonth, getISOWeekForDate } from './components/ScheduleGrid';
import StatsDashboard from './components/StatsDashboard';
import AIAdvisor from './components/AIAdvisor';
import Login from './components/Login';
import PasswordModal from './components/PasswordModal';
import CommunicationCenter from './components/CommunicationCenter';
import PersonalScheduleView from './components/PersonalScheduleView';
import DepartmentStaffManagement from './components/DepartmentStaffManagement';
import WeeklyApprovalCenter from './components/WeeklyApprovalCenter';
import AuditHistoryModal from './components/AuditHistoryModal';
import {
  FileSpreadsheet,
  BarChart3,
  CheckCircle,
  Clock,
  AlertTriangle,
  X,
  Trash,
  MessageSquare,
  ClipboardCheck,
  Building2,
  History
} from 'lucide-react';
import {
  assertPermission,
  canAccessDepartment,
  canDeleteDepartment,
  canEditCellByWeeklyStatus,
  canEditStaffDirect,
  canImportStaffExcel,
  canManageBackups,
  canManageDepartments,
  canReviewWeeklySchedule,
  canReviewWorkforceChange,
  canUnlockApprovedSchedule,
  canWipeSystemData,
  normalizeDeptAccountId,
  resolveAuthorizedUserName
} from './lib/rbac';
import {
  seedInitialDataIfEmpty,
  subscribeToSchedules,
  saveScheduleToFirestore,
  deleteScheduleFromFirestore,
  subscribeToStaff,
  saveStaffToFirestore,
  deleteStaffDeptFromFirestore,
  subscribeToNotifications,
  addNotificationToFirestore,
  markNotificationReadInFirestore,
  subscribeToDeleteRequests,
  addDeleteRequestToFirestore,
  removeDeleteRequestFromFirestore,
  deleteNotificationFromFirestore,
  DEFAULT_UI_SETTINGS,
  getLocalUISettingsSnapshot,
  hasLocalCustomUISettings,
  cacheUISettingsLocally,
  subscribeToUISettings,
  saveUISettingsToFirestore,
  subscribeToDepartments,
  saveDepartmentToFirestore,
  deleteDepartmentDocFromFirestore,
  syncDepartmentsFromStaffMap,
  buildDeptCode,
  subscribeToDepartmentAccounts,
  saveDepartmentAccountToFirestore,
  deleteDepartmentAccountFromFirestore,
  subscribeToWeeklySubmissions,
  saveWeeklySubmissionToFirestore,
  deleteWeeklySubmissionFromFirestore,
  makeWeeklySubmissionId,
  subscribeToWorkforceRequests,
  saveWorkforceRequestToFirestore,
  subscribeToAuditLogs,
  addAuditLogToFirestore,
  subscribeToBackups,
  saveBackupSnapshotToFirestore
} from './lib/firebase';

const LOCAL_STORAGE_KEY_SCHEDULES = 'song_thuong_dept_schedules_v1';
const LOCAL_STORAGE_KEY_STAFT = 'song_thuong_staff_list_v1';

export default function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => {
    const cachedUser = localStorage.getItem('song_thuong_auth_user_v1');
    if (cachedUser) {
      try {
        return JSON.parse(cachedUser);
      } catch (e) {
        console.error("Error loading cached user on init state:", e);
      }
    }
    return null;
  });
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentRole, setCurrentRole] = useState<Role>(() => {
    const cachedUser = localStorage.getItem('song_thuong_auth_user_v1');
    if (cachedUser) {
      try {
        const parsed = JSON.parse(cachedUser);
        if (parsed && parsed.role) return parsed.role;
      } catch (e) {}
    }
    return 'CHIEF_NURSE';
  });
  const [selectedDepartment, setSelectedDepartment] = useState<Department>(() => {
    const cachedUser = localStorage.getItem('song_thuong_auth_user_v1');
    if (cachedUser) {
      try {
        const parsed = JSON.parse(cachedUser);
        if (parsed && parsed.department) return parsed.department;
      } catch (e) {}
    }
    return 'Nội - Nhi';
  });
  const [selectedMonth, setSelectedMonth] = useState(() => getDefaultMonth());
  const [activeTab, setActiveTab] = useState<
    'GRID' | 'WEEKLY_APPROVAL' | 'DEPT_STAFF_ADMIN' | 'DASHBOARD' | 'COMMUNICATION' | 'AUDIT_HISTORY'
  >('GRID');
  
  // Global Admin UI & Input Settings (Synced via Firestore across all browsers & devices)
  const [uiSettings, setUiSettings] = useState<GlobalUISettings>(() => getLocalUISettingsSnapshot());
  const [remoteUiExists, setRemoteUiExists] = useState<boolean | null>(null);
  const [uiSyncStatus, setUiSyncStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const uiSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uiDirtyUntilRef = useRef<number>(0);
  const hasAutoMigratedUiRef = useRef<boolean>(false);

  const enableCellDropdown = uiSettings.enableCellDropdown;
  const enableBottomKeypad = uiSettings.enableBottomKeypad;
  
  // State for database / local persistence
  const [departmentSchedules, setDepartmentSchedules] = useState<DepartmentSchedule[]>([]);
  const [staffList, setStaffList] = useState<Record<string, Staff[]>>({});
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [departmentAccounts, setDepartmentAccounts] = useState<DepartmentAccountRecord[]>([]);
  const [weeklySubmissions, setWeeklySubmissions] = useState<WeeklySubmission[]>([]);
  const [workforceRequests, setWorkforceRequests] = useState<WorkforceRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [backups, setBackups] = useState<DataBackupSnapshot[]>([]);
  const [isDepartmentsLoaded, setIsDepartmentsLoaded] = useState(false);
  const syncedDeptKeysRef = useRef<string>('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [deleteRequests, setDeleteRequests] = useState<DeleteRequest[]>(() => {
    const cached = localStorage.getItem('song_thuong_delete_requests_v1');
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {
        console.error("Error reading deleteRequests from registry", e);
      }
    }
    return [];
  });

  const [isSchedulesLoaded, setIsSchedulesLoaded] = useState(false);
  const autoCreatedMonthDeptRef = useRef<Set<string>>(new Set());

  // Dynamically initialize blank DRAFT schedules for selectedMonth if not already present in Firestore
  useEffect(() => {
    if (!isSchedulesLoaded || Object.keys(staffList).length === 0) return;

    const depts = Object.keys(staffList);
    const missingDepts = depts.filter(dept => {
      const key = `${selectedMonth}_${dept}`;
      if (autoCreatedMonthDeptRef.current.has(key)) return false;
      return !departmentSchedules.some(s => s.department === dept && s.month === selectedMonth);
    });

    if (missingDepts.length > 0) {
      missingDepts.forEach(dept => autoCreatedMonthDeptRef.current.add(`${selectedMonth}_${dept}`));
      const [yearStr, monthStr] = selectedMonth.split('-');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);

      const newSchedules: DepartmentSchedule[] = missingDepts.map(dept => {
        const staffs = staffList[dept] || [];
        const staffSchedules = staffs.map(staff => ({
          staffId: staff.id,
          schedule: createEmptyMonthSchedule(year, month - 1)
        }));

        return {
          department: dept,
          month: selectedMonth,
          schedules: staffSchedules,
          status: 'DRAFT' as const,
          updatedAt: new Date().toISOString()
        };
      });

      const updated = [...departmentSchedules, ...newSchedules];
      setDepartmentSchedules(updated);
      localStorage.setItem(LOCAL_STORAGE_KEY_SCHEDULES, JSON.stringify(updated));
      newSchedules.forEach(schedule => {
        saveScheduleToFirestore(schedule).catch(err => console.error("Error saving new empty month schedule to Firestore:", err));
      });
    }
  }, [isSchedulesLoaded, selectedMonth, departmentSchedules, staffList]);

  // States for custom modals to bypass browser window.confirm / alert blocks
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [resetScope, setResetScope] = useState<'ALL' | 'YEAR' | 'MONTH' | 'DAY'>('ALL');
  const [resetDate, setResetDate] = useState<string>(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [resetMonth, setResetMonth] = useState<string>(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  });
  const [resetYear, setResetYear] = useState<string>(() => {
    return String(new Date().getFullYear());
  });
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [permissionErrorToast, setPermissionErrorToast] = useState<string | null>(null);

  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => {
        setSuccessToast(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [successToast]);

  useEffect(() => {
    if (permissionErrorToast) {
      const timer = setTimeout(() => {
        setPermissionErrorToast(null);
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [permissionErrorToast]);

  // Reset admin/head-only tabs if simulated role switches to CHIEF_NURSE
  useEffect(() => {
    if (currentRole === 'CHIEF_NURSE' && (activeTab === 'WEEKLY_APPROVAL' || activeTab === 'DEPT_STAFF_ADMIN')) {
      setActiveTab('GRID');
    }
  }, [currentRole, activeTab]);

  // Ensure Chief Nurse remains strictly locked to their assigned department
  useEffect(() => {
    if (currentUser?.role === 'CHIEF_NURSE' && currentUser.department && selectedDepartment !== currentUser.department) {
      setSelectedDepartment(currentUser.department);
    }
  }, [currentUser, selectedDepartment]);

  // AI Advisor States
  const [aiReport, setAiReport] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);

  // Load persistent configurations on mount and setup real-time sync
  useEffect(() => {
    let unsubSchedules: (() => void) | undefined;
    let unsubStaff: (() => void) | undefined;
    let unsubNotifications: (() => void) | undefined;
    let unsubDeleteReqs: (() => void) | undefined;
    let unsubUISettings: (() => void) | undefined;
    let unsubDepartments: (() => void) | undefined;
    let unsubDeptAccounts: (() => void) | undefined;
    let unsubWeeklySubs: (() => void) | undefined;
    let unsubWorkforceReqs: (() => void) | undefined;
    let unsubAuditLogs: (() => void) | undefined;
    let unsubBackups: (() => void) | undefined;

    unsubUISettings = subscribeToUISettings((remoteSettings) => {
      if (remoteSettings) {
        setRemoteUiExists(true);
        // Avoid overwriting active Admin typing/dragging within grace window
        if (Date.now() > uiDirtyUntilRef.current && !uiSaveTimerRef.current) {
          setUiSettings(remoteSettings);
          cacheUISettingsLocally(remoteSettings);
        }
      } else {
        setRemoteUiExists(false);
      }
    });

    const init = async () => {
      await seedInitialDataIfEmpty();
      
      unsubSchedules = subscribeToSchedules((schedules) => {
        setDepartmentSchedules(schedules);
        setIsSchedulesLoaded(true);
      });

      unsubStaff = subscribeToStaff((staffMap) => {
        setStaffList(staffMap);
      });

      unsubNotifications = subscribeToNotifications((notifs) => {
        setNotifications(notifs);
      });

      unsubDeleteReqs = subscribeToDeleteRequests((reqs) => {
        setDeleteRequests(reqs);
      });

      unsubDepartments = subscribeToDepartments((depts) => {
        setDepartments(depts);
        setIsDepartmentsLoaded(true);
      });

      unsubDeptAccounts = subscribeToDepartmentAccounts((accounts) => {
        setDepartmentAccounts(accounts);
      });

      unsubWeeklySubs = subscribeToWeeklySubmissions((subs) => {
        setWeeklySubmissions(subs);
      });

      unsubWorkforceReqs = subscribeToWorkforceRequests((reqs) => {
        setWorkforceRequests(reqs);
      });

      unsubAuditLogs = subscribeToAuditLogs((logs) => {
        setAuditLogs(logs);
      });

      unsubBackups = subscribeToBackups((snaps) => {
        setBackups(snaps);
      });
    };

    init().catch(err => console.error("Error initializing Firebase:", err));

    return () => {
      if (unsubUISettings) unsubUISettings();
      if (unsubSchedules) unsubSchedules();
      if (unsubStaff) unsubStaff();
      if (unsubNotifications) unsubNotifications();
      if (unsubDeleteReqs) unsubDeleteReqs();
      if (unsubDepartments) unsubDepartments();
      if (unsubDeptAccounts) unsubDeptAccounts();
      if (unsubWeeklySubs) unsubWeeklySubs();
      if (unsubWorkforceReqs) unsubWorkforceReqs();
      if (unsubAuditLogs) unsubAuditLogs();
      if (unsubBackups) unsubBackups();
      if (uiSaveTimerRef.current) clearTimeout(uiSaveTimerRef.current);
    };
  }, []);

  // Non-destructive hydration of departments collection from existing staff keys + Phòng Điều Dưỡng
  useEffect(() => {
    if (!isDepartmentsLoaded || Object.keys(staffList).length === 0) return;
    const staffKeysSig = Object.keys(staffList).sort().join('|');
    const missingFromDepts = Object.keys(staffList).some(k => !departments.some(d => d.name === k));
    const needsPddInit = !localStorage.getItem('song_thuong_pdd_initialized_v1') && !departments.some(d => d.name === 'Phòng Điều Dưỡng');
    if ((missingFromDepts || needsPddInit) && syncedDeptKeysRef.current !== `${staffKeysSig}__${departments.length}`) {
      syncedDeptKeysRef.current = `${staffKeysSig}__${departments.length}`;
      syncDepartmentsFromStaffMap(departments, staffList).catch(err => {
        console.error('Error syncing departments from staffMap:', err);
      });
    }
  }, [isDepartmentsLoaded, departments, staffList]);

  // Auto-migrate Admin's existing localStorage UI customization to Firestore if appSettings/uiConfig does not exist yet
  useEffect(() => {
    if (
      currentUser?.role === 'ADMIN' &&
      remoteUiExists === false &&
      !hasAutoMigratedUiRef.current &&
      hasLocalCustomUISettings()
    ) {
      hasAutoMigratedUiRef.current = true;
      const localSnapshot = getLocalUISettingsSnapshot();
      setUiSyncStatus('saving');
      saveUISettingsToFirestore({ ...localSnapshot, updatedBy: currentUser.username })
        .then(() => {
          setRemoteUiExists(true);
          setUiSyncStatus('saved');
        })
        .catch(() => {
          setUiSyncStatus('error');
        });
    }
  }, [currentUser?.role, currentUser?.username, remoteUiExists]);

  const handleUpdateUISettings = (patch: Partial<GlobalUISettings>, immediate = false) => {
    setUiSettings((prev) => {
      const next: GlobalUISettings = {
        ...prev,
        ...patch,
        updatedBy: currentUser?.username || prev.updatedBy
      };
      cacheUISettingsLocally(next);
      uiDirtyUntilRef.current = Date.now() + 2500;

      if (uiSaveTimerRef.current) {
        clearTimeout(uiSaveTimerRef.current);
        uiSaveTimerRef.current = null;
      }

      const persist = () => {
        setUiSyncStatus('saving');
        saveUISettingsToFirestore(next)
          .then(() => {
            setRemoteUiExists(true);
            setUiSyncStatus('saved');
            uiSaveTimerRef.current = null;
          })
          .catch(() => {
            setUiSyncStatus('error');
            uiSaveTimerRef.current = null;
          });
      };

      if (immediate) {
        persist();
      } else {
        setUiSyncStatus('saving');
        uiSaveTimerRef.current = setTimeout(persist, 350);
      }

      return next;
    });
  };

  const handleResetUISettings = () => {
    const resetState: GlobalUISettings = {
      ...DEFAULT_UI_SETTINGS,
      updatedBy: currentUser?.username
    };
    if (uiSaveTimerRef.current) {
      clearTimeout(uiSaveTimerRef.current);
      uiSaveTimerRef.current = null;
    }
    uiDirtyUntilRef.current = Date.now() + 2500;
    setUiSettings(resetState);
    cacheUISettingsLocally(resetState);
    setUiSyncStatus('saving');
    saveUISettingsToFirestore(resetState)
      .then(() => {
        setRemoteUiExists(true);
        setUiSyncStatus('saved');
      })
      .catch(() => {
        setUiSyncStatus('error');
      });
  };

  // Sync state helpers to persistent Storage & Firestore
  const updateCachedSchedules = (updated: DepartmentSchedule[]) => {
    setDepartmentSchedules(updated);
    localStorage.setItem(LOCAL_STORAGE_KEY_SCHEDULES, JSON.stringify(updated));
    // Sync each schedule to Firestore
    updated.forEach(schedule => {
      saveScheduleToFirestore(schedule).catch(err => console.error("Error saving schedule to Firestore:", err));
    });
  };

  const updateCachedStaff = (updated: Record<string, Staff[]>) => {
    setStaffList(updated);
    localStorage.setItem(LOCAL_STORAGE_KEY_STAFT, JSON.stringify(updated));
    // Sync each department's staff list to Firestore
    Object.entries(updated).forEach(([dept, list]) => {
      saveStaffToFirestore(dept, list).catch(err => console.error("Error saving staff to Firestore:", err));
    });
  };

  const addNotification = (
    type: AppNotification['type'],
    title: string,
    message: string,
    targetRole: Role,
    targetDepartment?: Department
  ) => {
    const newNotif: AppNotification = {
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      type,
      title,
      message,
      timestamp: new Date().toISOString(),
      isRead: false,
      targetRole,
      targetDepartment
    };
    addNotificationToFirestore(newNotif).catch(err => console.error("Error adding notification to Firestore:", err));
  };

  const handleMarkAsRead = (id: string) => {
    markNotificationReadInFirestore(id).catch(err => console.error("Error marking notification read:", err));
  };

  const handleMarkAllAsReadByRole = (role: Role, department?: Department) => {
    notifications.forEach(n => {
      let isTarget = false;
      if (role === 'CHIEF_NURSE') {
        isTarget = n.targetRole === 'CHIEF_NURSE' && (!n.targetDepartment || n.targetDepartment === department);
      } else if (role === 'HEAD_OF_NURSING') {
        isTarget = n.targetRole === 'HEAD_OF_NURSING';
      } else {
        isTarget = n.targetRole === 'ADMIN' || n.targetRole === 'CHIEF_NURSE' || n.targetRole === 'HEAD_OF_NURSING';
      }
      if (isTarget && !n.isRead) {
        markNotificationReadInFirestore(n.id).catch(err => console.error("Error marking notification read:", err));
      }
    });
  };

  const handleClearNotificationsByRole = (role: Role, department?: Department) => {
    notifications.forEach(n => {
      let isTarget = false;
      if (role === 'CHIEF_NURSE') {
        isTarget = n.targetRole === 'CHIEF_NURSE' && (!n.targetDepartment || n.targetDepartment === department);
      } else if (role === 'HEAD_OF_NURSING') {
        isTarget = n.targetRole === 'HEAD_OF_NURSING';
      } else {
        isTarget = n.targetRole === 'ADMIN' || n.targetRole === 'CHIEF_NURSE' || n.targetRole === 'HEAD_OF_NURSING';
      }
      if (isTarget) {
        deleteNotificationFromFirestore(n.id).catch(err => console.error("Error deleting notification:", err));
      }
    });
  };

  const handleLoginSuccess = (user: AuthUser) => {
    setCurrentUser(user);
    setCurrentRole(user.role);
    if (user.department) {
      setSelectedDepartment(user.department);
    }
    localStorage.setItem('song_thuong_auth_user_v1', JSON.stringify(user));
  };

  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem('song_thuong_auth_user_v1');
    setCurrentRole('CHIEF_NURSE');
    setSelectedDepartment('Nội - Nhi');
  };

  // Keep logged-in user's display name synchronized with current authorized staff roster
  useEffect(() => {
    if (!currentUser) return;
    let liveNames: Record<string, string> = {};
    try {
      const cachedNames = localStorage.getItem('song_thuong_account_names_v3');
      if (cachedNames) liveNames = JSON.parse(cachedNames);
    } catch {
      // ignore parse error
    }
    const liveFullName = resolveAuthorizedUserName({
      role: currentUser.role,
      department: currentUser.department,
      username: currentUser.username,
      fallbackName: currentUser.fullName,
      staffList,
      departmentRecords: departments,
      departmentAccounts,
      accountNames: liveNames
    });
    if (liveFullName && liveFullName !== currentUser.fullName) {
      const updatedUser: AuthUser = { ...currentUser, fullName: liveFullName };
      setCurrentUser(updatedUser);
      localStorage.setItem('song_thuong_auth_user_v1', JSON.stringify(updatedUser));
    }
  }, [currentUser, staffList, departments, departmentAccounts]);

  // Audit trail helper
  const logAudit = (
    actionType: AuditActionType,
    actionLabel: string,
    targetType: AuditLogEntry['targetType'],
    targetId: string,
    targetLabel: string,
    extra?: { department?: string; reason?: string; beforeSummary?: string; afterSummary?: string }
  ) => {
    const entry: AuditLogEntry = {
      id: `audit-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      timestamp: new Date().toISOString(),
      actorName: currentUser?.fullName || currentRole,
      actorRole: currentUser?.role || currentRole,
      actorUsername: currentUser?.username || 'system',
      action: actionType,
      actionLabel,
      targetType,
      targetId,
      targetLabel,
      department: extra?.department,
      reason: extra?.reason,
      beforeData: extra?.beforeSummary,
      afterData: extra?.afterSummary
    };
    addAuditLogToFirestore(entry).catch(err => console.error('Error adding audit log:', err));
  };

  const guardAction = (fn: () => void) => {
    try {
      fn();
    } catch (err: any) {
      setPermissionErrorToast(err?.message || 'Bạn không có quyền thực hiện thao tác này.');
    }
  };

  // 1. Update individual shift code for a specific nurse and date
  const handleUpdateSchedule = (
    dept: Department,
    staffId: string,
    date: string,
    code: ScheduleCode,
    targetMonth?: string
  ) => {
    const activeMonth = targetMonth || selectedMonth;
    const deptRecord = departments.find(d => d.name === dept);
    const deptSchedule = departmentSchedules.find(s => s.department === dept && s.month === activeMonth);

    // Check weekly submission lock for the edited date
    let weeklyStatusForDate: WeeklySubmission['status'] | undefined;
    if (/^\d{4}-\d{2}$/.test(activeMonth) && /^\d{2}$/.test(date)) {
      const [yNum, mNum] = activeMonth.split('-').map(Number);
      const dNum = parseInt(date, 10);
      if (!isNaN(yNum) && !isNaN(mNum) && !isNaN(dNum)) {
        const isoWeek = getISOWeekForDate(new Date(yNum, mNum - 1, dNum));
        const weekKey = `${yNum}-W${String(isoWeek).padStart(2, '0')}`;
        const subId = makeWeeklySubmissionId(weekKey, dept);
        weeklyStatusForDate = weeklySubmissions.find(w => w.id === subId || (w.weekKey === weekKey && w.department === dept))?.status;
      }
    }

    if (
      !canEditCellByWeeklyStatus(
        currentUser,
        currentRole,
        dept,
        deptSchedule?.status || 'DRAFT',
        weeklyStatusForDate,
        deptRecord?.status
      )
    ) {
      setPermissionErrorToast(`Không thể chỉnh sửa ca khoa ${dept}: tuần đã duyệt khóa hoặc tài khoản không có quyền.`);
      return;
    }
    
    // Lazy initialize blank DRAFT schedules for activeMonth if missing (e.g., cross-month week edits)
    let currentSchedules = [...departmentSchedules];
    const depts = Object.keys(staffList).length > 0
      ? Object.keys(staffList)
      : ['Nội - Nhi', 'Ngoại', 'YHCT - PHCN', 'LCK'];
    const missingDepts = depts.filter(d => !currentSchedules.some(s => s.department === d && s.month === activeMonth));
    if (missingDepts.length > 0) {
      const [yearStr, monthStr] = activeMonth.split('-');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);

      const newSchedules = missingDepts.map(d => {
        const staffs = staffList[d] || [];
        const staffSchedules = staffs.map(staff => ({
          staffId: staff.id,
          schedule: createEmptyMonthSchedule(year, month - 1)
        }));

        return {
          department: d,
          month: activeMonth,
          schedules: staffSchedules,
          status: 'DRAFT' as const,
          updatedAt: new Date().toISOString()
        };
      });
      currentSchedules = [...currentSchedules, ...newSchedules];
      newSchedules.forEach(s => {
        saveScheduleToFirestore(s).catch(err => console.error("Error saving schedule to Firestore:", err));
      });
    }

    const updated = currentSchedules.map(deptSche => {
      if (deptSche.department !== dept || deptSche.month !== activeMonth) return deptSche;

      const updatedStaffSchedules = deptSche.schedules.map(staffSche => {
        if (staffSche.staffId !== staffId) return staffSche;
        return {
          ...staffSche,
          schedule: {
            ...staffSche.schedule,
            [date]: code
          }
        };
      });

      return {
        ...deptSche,
        schedules: updatedStaffSchedules,
        updatedAt: new Date().toISOString()
      };
    });

    setDepartmentSchedules(updated);
    localStorage.setItem(LOCAL_STORAGE_KEY_SCHEDULES, JSON.stringify(updated));
    const changedSchedule = updated.find(s => s.department === dept && s.month === activeMonth);
    if (changedSchedule) {
      saveScheduleToFirestore(changedSchedule).catch(err => console.error("Error saving schedule to Firestore:", err));
    }

    // Trigger automatic notification about change
    let staffName = 'Nhân sự';
    const deptStaff = staffList[dept] || [];
    const staffMember = deptStaff.find(s => s.id === staffId);
    if (staffMember) {
      staffName = staffMember.name;
    }
    
    addNotification(
      'CHANGE',
      `Thay đổi lịch làm việc Khoa ${dept}`,
      `Có thay đổi lịch làm việc ngày ${date} của nhân sự ${staffName} sang ca "${code || 'Trống/Xóa'}"`,
      'CHIEF_NURSE',
      dept
    );
    addNotification(
      'CHANGE',
      `Thay đổi lịch làm việc Khoa ${dept}`,
      `Trưởng khoa ${dept} đã cập nhật lịch làm việc ngày ${date} của nhân sự ${staffName} thành "${code || 'Trống/Xóa'}".`,
      'HEAD_OF_NURSING'
    );
  };

  // 2. Add new nurse to the roster
  const handleAddStaff = (
    dept: Department,
    name: string,
    gender: 'Nam' | 'Nữ',
    major: string,
    isChief: boolean
  ) => {
    guardAction(() => {
      assertPermission(
        canEditStaffDirect(currentUser, currentRole) ||
          (currentRole === 'CHIEF_NURSE' && canAccessDepartment(currentUser, dept, currentRole)),
        `Bạn không có quyền thêm nhân sự vào khoa ${dept}.`
      );
      const newId = `${normalizeDeptAccountId(dept).slice(0, 6)}-${Date.now()}`;
      const newStaffMember: Staff = {
        id: newId,
        name,
        gender,
        major,
        isChief,
        status: 'ACTIVE',
        updatedAt: new Date().toISOString()
      };

      const updatedStaffList = {
        ...staffList,
        [dept]: [...(staffList[dept] || []), newStaffMember]
      };
      updateCachedStaff(updatedStaffList);

      const updatedSchedules = departmentSchedules.map(deptSche => {
        if (deptSche.department !== dept) return deptSche;
        const [yearStr, monthStr] = deptSche.month.split('-');
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const length = new Date(year, month, 0).getDate();

        const defaultCodes: Record<string, ScheduleCode> = {};
        for (let i = 1; i <= length; i++) {
          const dKey = i < 10 ? `0${i}` : `${i}`;
          defaultCodes[dKey] = '';
        }

        return {
          ...deptSche,
          schedules: [...deptSche.schedules, { staffId: newId, schedule: defaultCodes }],
          updatedAt: new Date().toISOString()
        };
      });
      updateCachedSchedules(updatedSchedules);

      logAudit('STAFF_CREATE', 'Thêm nhân sự mới', 'STAFF', newId, name, {
        department: dept,
        afterSummary: `${name} (${major})`
      });
    });
  };

  // 2.0 Full staff add from Admin Department & Staff Management
  const handleAddStaffFull = (dept: Department, staffFields: Omit<Staff, 'id'>) => {
    guardAction(() => {
      assertPermission(
        canEditStaffDirect(currentUser, currentRole),
        'Chỉ Admin hoặc Trưởng phòng Điều dưỡng mới được phép thêm nhân sự trực tiếp.'
      );
      const newId = `${normalizeDeptAccountId(dept).slice(0, 6)}-${Date.now()}-${Math.floor(Math.random() * 100)}`;
      const newStaffMember: Staff = {
        ...staffFields,
        id: newId,
        status: staffFields.status || 'ACTIVE',
        updatedAt: new Date().toISOString()
      };

      const updatedStaffList = {
        ...staffList,
        [dept]: [...(staffList[dept] || []), newStaffMember]
      };
      updateCachedStaff(updatedStaffList);

      const updatedSchedules = departmentSchedules.map(deptSche => {
        if (deptSche.department !== dept) return deptSche;
        const [yearStr, monthStr] = deptSche.month.split('-');
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const length = new Date(year, month, 0).getDate();
        const defaultCodes: Record<string, ScheduleCode> = {};
        for (let i = 1; i <= length; i++) {
          defaultCodes[i < 10 ? `0${i}` : `${i}`] = '';
        }
        return {
          ...deptSche,
          schedules: [...deptSche.schedules, { staffId: newId, schedule: defaultCodes }],
          updatedAt: new Date().toISOString()
        };
      });
      updateCachedSchedules(updatedSchedules);

      logAudit('STAFF_CREATE', 'Thêm hồ sơ nhân sự', 'STAFF', newId, newStaffMember.name, {
        department: dept,
        afterSummary: `${newStaffMember.employeeCode || 'Chưa cấp mã'} • ${newStaffMember.major}`
      });
      setSuccessToast(`Đã thêm nhân sự ${newStaffMember.name} vào ${dept}.`);
    });
  };

  // 2.1. Add new department/room (inline or Admin)
  const handleCreateDepartment = (payload: { name: string; code: string; description: string; isNursingOffice?: boolean }) => {
    guardAction(() => {
      assertPermission(canManageDepartments(currentUser, currentRole), 'Chỉ Admin mới được phép tạo phòng/khoa mới.');
      const trimmedName = payload.name.trim();
      const trimmedCode = (payload.code || buildDeptCode(trimmedName)).trim().toUpperCase();
      if (!trimmedName) return;
      if (departments.some(d => d.name.toLowerCase() === trimmedName.toLowerCase()) || staffList[trimmedName]) {
        setPermissionErrorToast(`Khoa/Phòng "${trimmedName}" đã tồn tại trong hệ thống!`);
        return;
      }

      const now = new Date().toISOString();
      const accountId = normalizeDeptAccountId(trimmedName);
      const deptId = accountId.startsWith('dept_') ? accountId : `dept_${accountId}`;
      const newDeptRecord: DepartmentRecord = {
        id: deptId,
        name: trimmedName,
        code: trimmedCode,
        description: payload.description.trim() || `Khoa / Phòng ${trimmedName}`,
        status: 'ACTIVE',
        isNursingOffice: !!payload.isNursingOffice || trimmedName === 'Phòng Điều Dưỡng',
        createdAt: now,
        updatedAt: now,
        createdBy: currentUser?.username || 'admin'
      };

      saveDepartmentToFirestore(newDeptRecord).catch(err => console.error('Error saving dept:', err));

      // Create corresponding department login account record
      const newAccountRecord: DepartmentAccountRecord = {
        accountId,
        departmentName: trimmedName,
        displayName: newDeptRecord.isNursingOffice ? 'Trưởng phòng Điều dưỡng' : `ĐD Trưởng ${trimmedName}`,
        role: newDeptRecord.isNursingOffice ? 'HEAD_OF_NURSING' : 'CHIEF_NURSE',
        password: '',
        status: 'ACTIVE',
        updatedAt: now
      };
      saveDepartmentAccountToFirestore(newAccountRecord).catch(err => console.error('Error saving dept account:', err));

      // Initialize empty staff roster & schedule for active month
      const updatedStaffList = {
        ...staffList,
        [trimmedName]: staffList[trimmedName] || []
      };
      updateCachedStaff(updatedStaffList);

      if (!departmentSchedules.some(s => s.department === trimmedName && s.month === selectedMonth)) {
        const newSchedule: DepartmentSchedule = {
          department: trimmedName,
          month: selectedMonth,
          schedules: [],
          status: 'DRAFT',
          updatedAt: now
        };
        updateCachedSchedules([...departmentSchedules, newSchedule]);
      }

      logAudit('DEPT_CREATE', 'Tạo phòng/khoa mới', 'DEPARTMENT', deptId, trimmedName, {
        department: trimmedName,
        afterSummary: `Mã: ${trimmedCode}`
      });
      setSuccessToast(`Đã tạo thành công "${trimmedName}" (${trimmedCode}) và cấp tài khoản đăng nhập.`);
    });
  };

  const handleAddDepartment = (deptName: string) => {
    const trimmed = deptName.trim();
    if (!trimmed) return;
    handleCreateDepartment({
      name: trimmed,
      code: buildDeptCode(trimmed),
      description: `Khoa / Bộ phận ${trimmed}`,
      isNursingOffice: trimmed === 'Phòng Điều Dưỡng'
    });
  };

  const handleUpdateDepartment = (deptId: string, payload: { name: string; code: string; description: string }) => {
    guardAction(() => {
      assertPermission(canManageDepartments(currentUser, currentRole), 'Chỉ Admin mới được phép chỉnh sửa phòng/khoa.');
      const existing = departments.find(d => d.id === deptId);
      if (!existing) return;

      const oldName = existing.name;
      const newName = payload.name.trim();
      const newCode = payload.code.trim().toUpperCase() || existing.code;
      if (!newName) return;

      if (newName !== oldName && (departments.some(d => d.id !== deptId && d.name.toLowerCase() === newName.toLowerCase()) || staffList[newName])) {
        setPermissionErrorToast(`Tên phòng/khoa "${newName}" đã tồn tại!`);
        return;
      }

      const now = new Date().toISOString();
      const updatedDept: DepartmentRecord = {
        ...existing,
        name: newName,
        code: newCode,
        description: payload.description.trim(),
        updatedAt: now
      };
      saveDepartmentToFirestore(updatedDept).catch(err => console.error('Error updating dept:', err));

      // Propagate rename across staff, schedules, weeklySubmissions, workforceRequests, and accounts
      if (newName !== oldName) {
        const deptStaff = staffList[oldName] || [];
        const nextStaffMap = { ...staffList };
        delete nextStaffMap[oldName];
        nextStaffMap[newName] = deptStaff;
        setStaffList(nextStaffMap);
        localStorage.setItem(LOCAL_STORAGE_KEY_STAFT, JSON.stringify(nextStaffMap));
        saveStaffToFirestore(newName, deptStaff).catch(err => console.error(err));
        deleteStaffDeptFromFirestore(oldName).catch(err => console.error(err));

        const nextSchedules: DepartmentSchedule[] = departmentSchedules.map(s => {
          if (s.department !== oldName) return s;
          const renamed = { ...s, department: newName, updatedAt: now };
          saveScheduleToFirestore(renamed).catch(err => console.error(err));
          deleteScheduleFromFirestore(s.month, oldName).catch(err => console.error(err));
          return renamed;
        });
        setDepartmentSchedules(nextSchedules);
        localStorage.setItem(LOCAL_STORAGE_KEY_SCHEDULES, JSON.stringify(nextSchedules));

        weeklySubmissions.forEach(ws => {
          if (ws.department === oldName) {
            const newId = makeWeeklySubmissionId(ws.weekKey, newName);
            saveWeeklySubmissionToFirestore({ ...ws, id: newId, department: newName, updatedAt: now }).catch(err => console.error(err));
            deleteWeeklySubmissionFromFirestore(ws.id).catch(err => console.error(err));
          }
        });

        workforceRequests.forEach(wr => {
          if (wr.department === oldName || wr.targetTransferDept === oldName) {
            saveWorkforceRequestToFirestore({
              ...wr,
              department: wr.department === oldName ? newName : wr.department,
              targetTransferDept: wr.targetTransferDept === oldName ? newName : wr.targetTransferDept
            }).catch(err => console.error(err));
          }
        });

        const oldAccId = normalizeDeptAccountId(oldName);
        const newAccId = normalizeDeptAccountId(newName);
        const oldAcc = departmentAccounts.find(a => a.accountId === oldAccId || a.departmentName === oldName);
        if (oldAcc) {
          saveDepartmentAccountToFirestore({
            ...oldAcc,
            accountId: newAccId,
            departmentName: newName,
            updatedAt: now
          }).catch(err => console.error(err));
          if (oldAcc.accountId !== newAccId) {
            deleteDepartmentAccountFromFirestore(oldAcc.accountId).catch(err => console.error(err));
          }
        }
      }

      logAudit('DEPT_UPDATE', 'Cập nhật thông tin phòng/khoa', 'DEPARTMENT', deptId, newName, {
        department: newName,
        beforeSummary: `${oldName} (${existing.code})`,
        afterSummary: `${newName} (${newCode})`
      });
      setSuccessToast(`Đã cập nhật thông tin "${newName}".`);
    });
  };

  const handleToggleDepartmentStatus = (deptId: string) => {
    guardAction(() => {
      assertPermission(canManageDepartments(currentUser, currentRole), 'Chỉ Admin mới được phép thay đổi trạng thái phòng/khoa.');
      const existing = departments.find(d => d.id === deptId);
      if (!existing) return;
      const nextStatus = existing.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
      const updated: DepartmentRecord = {
        ...existing,
        status: nextStatus,
        updatedAt: new Date().toISOString()
      };
      saveDepartmentToFirestore(updated).catch(err => console.error(err));
      logAudit('DEPT_TOGGLE_STATUS', nextStatus === 'PAUSED' ? 'Tạm ngưng hoạt động phòng/khoa' : 'Kích hoạt lại phòng/khoa', 'DEPARTMENT', deptId, existing.name, {
        department: existing.name,
        beforeSummary: existing.status,
        afterSummary: nextStatus
      });
      setSuccessToast(`Đã chuyển "${existing.name}" sang trạng thái ${nextStatus === 'ACTIVE' ? 'Đang hoạt động' : 'Tạm ngưng'}.`);
    });
  };

  const handleDeleteDepartment = (deptId: string, preserveHistory: boolean) => {
    guardAction(() => {
      assertPermission(canDeleteDepartment(currentUser, currentRole), 'Chỉ Admin mới được phép xóa phòng/khoa.');
      const existing = departments.find(d => d.id === deptId);
      if (!existing) return;
      const deptName = existing.name;

      deleteDepartmentDocFromFirestore(deptId).catch(err => console.error(err));
      const accId = normalizeDeptAccountId(deptName);
      deleteDepartmentAccountFromFirestore(accId).catch(err => console.error(err));

      if (!preserveHistory) {
        const nextStaffMap = { ...staffList };
        delete nextStaffMap[deptName];
        setStaffList(nextStaffMap);
        localStorage.setItem(LOCAL_STORAGE_KEY_STAFT, JSON.stringify(nextStaffMap));
        deleteStaffDeptFromFirestore(deptName).catch(err => console.error(err));

        const remainingSchedules = departmentSchedules.filter(s => s.department !== deptName);
        departmentSchedules.filter(s => s.department === deptName).forEach(s => {
          deleteScheduleFromFirestore(s.month, deptName).catch(err => console.error(err));
        });
        setDepartmentSchedules(remainingSchedules);
        localStorage.setItem(LOCAL_STORAGE_KEY_SCHEDULES, JSON.stringify(remainingSchedules));

        weeklySubmissions.filter(ws => ws.department === deptName).forEach(ws => {
          deleteWeeklySubmissionFromFirestore(ws.id).catch(err => console.error(err));
        });
      } else {
        // Archive staff cleanly as INACTIVE while preserving historical schedules
        const archivedStaff = (staffList[deptName] || []).map(st => ({
          ...st,
          status: 'INACTIVE' as const,
          updatedAt: new Date().toISOString()
        }));
        const nextStaffMap = { ...staffList, [deptName]: archivedStaff };
        updateCachedStaff(nextStaffMap);
      }

      if (selectedDepartment === deptName) {
        const fallbackDept = departments.find(d => d.id !== deptId && !d.isNursingOffice)?.name || Object.keys(staffList).find(k => k !== deptName) || 'Nội - Nhi';
        setSelectedDepartment(fallbackDept);
      }

      logAudit('DEPT_DELETE', 'Xóa phòng/khoa khỏi hệ thống', 'DEPARTMENT', deptId, deptName, {
        department: deptName,
        reason: preserveHistory ? 'Xóa phòng và lưu trữ lịch sử cũ' : 'Xóa phòng và toàn bộ dữ liệu liên quan'
      });
      setSuccessToast(`Đã xóa "${deptName}" (${preserveHistory ? 'đã lưu trữ lịch sử cũ' : 'đã xóa toàn bộ dữ liệu'}).`);
    });
  };

  // 3. Remove a nurse from the roster
  const handleRemoveStaff = (dept: Department, staffId: string) => {
    guardAction(() => {
      assertPermission(
        canEditStaffDirect(currentUser, currentRole),
        'Chỉ Admin hoặc Trưởng phòng Điều dưỡng mới được phép xóa nhân sự.'
      );
      const removedStaff = (staffList[dept] || []).find(s => s.id === staffId);
      const updatedStaffList = {
        ...staffList,
        [dept]: (staffList[dept] || []).filter(s => s.id !== staffId)
      };
      updateCachedStaff(updatedStaffList);

      const updatedSchedules = departmentSchedules.map(deptSche => {
        if (deptSche.department !== dept) return deptSche;
        return {
          ...deptSche,
          schedules: deptSche.schedules.filter(s => s.staffId !== staffId),
          updatedAt: new Date().toISOString()
        };
      });
      updateCachedSchedules(updatedSchedules);

      deleteRequests.forEach(r => {
        if (r.staffId === staffId) {
          removeDeleteRequestFromFirestore(r.id).catch(err => console.error("Error removing delete request from Firestore:", err));
        }
      });

      if (removedStaff) {
        logAudit('STAFF_DELETE', 'Xóa nhân sự khỏi khoa', 'STAFF', staffId, removedStaff.name, {
          department: dept
        });
      }
    });
  };

  // 3.1. Update existing staff member info (or transfer department if newDept is provided and different)
  const handleUpdateStaff = (dept: Department, staffId: string, updatedFields: Partial<Staff>, newDept?: Department) => {
    const isTransfer = !!(newDept && newDept !== dept);
    if (isTransfer && !canEditStaffDirect(currentUser, currentRole)) {
      setPermissionErrorToast('Chỉ Admin hoặc Trưởng phòng Điều dưỡng mới được phép điều chuyển nhân sự giữa các khoa.');
      return;
    }
    if (!canEditStaffDirect(currentUser, currentRole) && !(currentRole === 'CHIEF_NURSE' && canAccessDepartment(currentUser, dept, currentRole))) {
      setPermissionErrorToast(`Bạn không có quyền chỉnh sửa nhân sự khoa ${dept}.`);
      return;
    }
    let updatedStaffList = { ...staffList };
    const staffToMove = (staffList[dept] || []).find(s => s.id === staffId);
    const actualTransfer = isTransfer && staffToMove;

    if (actualTransfer) {
      // Remove from old department
      updatedStaffList[dept] = (staffList[dept] || []).filter(s => s.id !== staffId);
      // Apply updates and add to new department
      const updatedStaff = { ...staffToMove, ...updatedFields, updatedAt: new Date().toISOString() };
      updatedStaffList[newDept] = [...(updatedStaffList[newDept] || []), updatedStaff];
      
      // Perform schedule transfer for all months
      const updatedSchedules = departmentSchedules.map(deptSche => {
        // If this is the old department, remove the staff member's schedule
        if (deptSche.department === dept) {
          return {
            ...deptSche,
            schedules: deptSche.schedules.filter(s => s.staffId !== staffId),
            updatedAt: new Date().toISOString()
          };
        }
        return deptSche;
      });

      const finalSchedules = [...updatedSchedules];
      
      departmentSchedules.forEach(oldDeptSche => {
        if (oldDeptSche.department === dept) {
          const staffScheduleToMove = oldDeptSche.schedules.find(s => s.staffId === staffId);
          if (staffScheduleToMove) {
            // Find or create the corresponding DepartmentSchedule in newDept for the same month
            const targetIndex = finalSchedules.findIndex(
              s => s.department === newDept && s.month === oldDeptSche.month
            );
            if (targetIndex !== -1) {
              const targetSche = finalSchedules[targetIndex];
              if (!targetSche.schedules.some(s => s.staffId === staffId)) {
                finalSchedules[targetIndex] = {
                  ...targetSche,
                  schedules: [...targetSche.schedules, staffScheduleToMove],
                  updatedAt: new Date().toISOString()
                };
              }
            } else {
              finalSchedules.push({
                department: newDept,
                month: oldDeptSche.month,
                schedules: [staffScheduleToMove],
                status: 'DRAFT',
                updatedAt: new Date().toISOString()
              });
            }
          }
        }
      });
      
      updateCachedSchedules(finalSchedules);
    } else {
      updatedStaffList[dept] = (staffList[dept] || []).map(s => {
        if (s.id === staffId) {
          return { ...s, ...updatedFields, updatedAt: new Date().toISOString() };
        }
        return s;
      });
    }

    updateCachedStaff(updatedStaffList);

    if (actualTransfer) {
      logAudit('STAFF_TRANSFER', 'Điều chuyển nhân sự giữa các khoa', 'STAFF', staffId, updatedFields.name || staffToMove?.name || 'Nhân sự', {
        department: newDept,
        beforeSummary: `Khoa ${dept}`,
        afterSummary: `Khoa ${newDept}`
      });
      addNotification(
        'CHANGE',
        `Điều chuyển nhân sự`,
        `Đã điều chuyển nhân viên ${updatedFields.name || staffToMove?.name || 'nhân viên'} từ khoa ${dept} sang khoa ${newDept}.`,
        'CHIEF_NURSE',
        dept
      );
      addNotification(
        'CHANGE',
        `Tiếp nhận nhân sự điều chuyển`,
        `Khoa ${newDept} tiếp nhận điều chuyển nhân viên ${updatedFields.name || staffToMove?.name || 'nhân viên'} từ khoa ${dept}.`,
        'CHIEF_NURSE',
        newDept
      );
    } else {
      logAudit('STAFF_UPDATE', 'Cập nhật hồ sơ nhân sự', 'STAFF', staffId, updatedFields.name || staffToMove?.name || 'Nhân sự', {
        department: dept
      });
      addNotification(
        'CHANGE',
        `Cập nhật thông tin nhân viên`,
        `Đã chỉnh sửa thông tin nhân sự ${updatedFields.name || 'nhân viên'} của khoa ${dept}.`,
        'CHIEF_NURSE',
        dept
      );
    }
  };

  // 3.1b. Bulk rename a major/qualification across all departments and sync to Firestore
  const handleRenameMajor = (oldMajor: string, newMajor: string) => {
    const trimmedOld = oldMajor.trim();
    const trimmedNew = newMajor.trim();
    if (!trimmedOld || !trimmedNew || trimmedOld === trimmedNew) return;

    let changedCount = 0;
    const updatedStaffList: Record<string, Staff[]> = {};

    (Object.entries(staffList) as [string, Staff[]][]).forEach(([dept, list]) => {
      updatedStaffList[dept] = (Array.isArray(list) ? list : []).map((s) => {
        if (s.major === trimmedOld) {
          changedCount += 1;
          return { ...s, major: trimmedNew };
        }
        return s;
      });
    });

    if (changedCount > 0) {
      updateCachedStaff(updatedStaffList);
      addNotification(
        'CHANGE',
        `Cập nhật tên trình độ chuyên môn`,
        `Đã đổi trình độ chuyên môn "${trimmedOld}" thành "${trimmedNew}" cho ${changedCount} nhân sự trên toàn viện.`,
        'HEAD_OF_NURSING'
      );
    }
  };

  // 3.2. File deletion request (or delete immediately if role is ADMIN)
  const handleRequestDeleteStaff = (dept: Department, staffId: string, staffName: string) => {
    if (currentRole === 'ADMIN') {
      handleRemoveStaff(dept, staffId);
      addNotification(
        'CHANGE',
        `Xóa nhân sự trực tiếp`,
        `Quyền Admin tối cao đã thực hiện xóa nhân sự ${staffName} khỏi hệ thống khoa ${dept}.`,
        'CHIEF_NURSE',
        dept
      );
      return;
    }

    // Otherwise, create a Deletion Request for Admin
    const requsterLabel = currentRole === 'HEAD_OF_NURSING' ? 'Trưởng phòng ĐD' : `Điều dưỡng trưởng khoa ${dept}`;
    const newRequest: DeleteRequest = {
      id: `del-req-${Date.now()}`,
      staffId,
      staffName,
      department: dept,
      requestedBy: requsterLabel,
      timestamp: new Date().toISOString(),
      status: 'PENDING'
    };

    addDeleteRequestToFirestore(newRequest).catch(err => console.error("Error adding delete request to Firestore:", err));

    addNotification(
      'PENDING',
      `Yêu cầu phê duyệt xóa nhân sự`,
      `Nhận yêu cầu xóa nhân sự ${staffName} tại khoa ${dept} nộp bởi ${requsterLabel}. Chờ Admin phê duyệt.`,
      'ADMIN'
    );
  };

  // 3.3. Approve staff deletion request (by ADMIN)
  const handleApproveDeleteStaff = (requestId: string) => {
    const request = deleteRequests.find(r => r.id === requestId);
    if (!request) return;

    // Filter staff out of listing and update rosters
    handleRemoveStaff(request.department, request.staffId);

    // Update request status to APPROVED in Firestore
    const updatedRequest: DeleteRequest = {
      ...request,
      status: 'APPROVED'
    };
    addDeleteRequestToFirestore(updatedRequest).catch(err => console.error("Error updating delete request in Firestore:", err));

    addNotification(
      'APPROVED',
      `Đã duyệt xóa nhân sự`,
      `Admin đã PHÊ DUYỆT yêu cầu xóa nhân viên ${request.staffName} tại khoa ${request.department}.`,
      'CHIEF_NURSE',
      request.department
    );
  };

  // 3.4. Reject staff deletion request (by ADMIN)
  const handleRejectDeleteStaff = (requestId: string) => {
    const request = deleteRequests.find(r => r.id === requestId);
    if (!request) return;

    // Update request status to REJECTED in Firestore
    const updatedRequest: DeleteRequest = {
      ...request,
      status: 'REJECTED'
    };
    addDeleteRequestToFirestore(updatedRequest).catch(err => console.error("Error updating delete request in Firestore:", err));

    addNotification(
      'REJECTED',
      `Từ chối yêu cầu xóa nhân sự`,
      `Admin đã bác bỏ và TỪ CHỐI yêu cầu xóa nhân viên ${request.staffName} của khoa ${request.department}.`,
      'CHIEF_NURSE',
      request.department
    );
  };

  // 4. Update approval pipeline status
  const handleUpdateStatus = (
    dept: Department,
    status: DepartmentSchedule['status'],
    feedback?: string
  ) => {
    const updated = departmentSchedules.map(deptSche => {
      if (deptSche.department !== dept || deptSche.month !== selectedMonth) return deptSche;
      return {
        ...deptSche,
        status,
        feedback: feedback || undefined,
        updatedAt: new Date().toISOString()
      };
    });
    updateCachedSchedules(updated);

    const monthParts = selectedMonth.split('-');
    const formattedMonth = `tháng ${monthParts[1]}/${monthParts[0]}`;

    // Trigger automatic notifications of states: SUBMITTED (PENDING), APPROVED, REJECTED
    if (status === 'SUBMITTED') {
      addNotification(
        'PENDING',
        `Yêu cầu phê duyệt Lịch Trực Khoa ${dept}`,
        `Trưởng khoa ${dept} đã gửi bảng lịch làm việc ${formattedMonth}. Vui lòng phê duyệt hoặc từ chối bổ sung.`,
        'HEAD_OF_NURSING'
      );
      addNotification(
        'PENDING',
        `Đã nộp lịch kiểm duyệt Khoa ${dept}`,
        `Bảng xếp lịch ${formattedMonth} đã được nộp thành công lên Phòng Điều dưỡng và đang chờ xét duyệt.`,
        'CHIEF_NURSE',
        dept
      );
    } else if (status === 'APPROVED') {
      addNotification(
        'APPROVED',
        `Lịch làm việc đã được PHÊ DUYỆT - Khoa ${dept}`,
        `Chúc mừng! Trưởng phòng Điều dưỡng đã chính thức phê duyệt lịch làm việc của Khoa ${dept} cho ${formattedMonth}.`,
        'CHIEF_NURSE',
        dept
      );
      addNotification(
        'APPROVED',
        `Đã duyệt lịch làm việc Khoa ${dept}`,
        `Bạn đã phê duyệt thành công bảng đăng ký nhân lực làm việc ${formattedMonth} cho Khoa ${dept}.`,
        'HEAD_OF_NURSING'
      );
    } else if (status === 'REJECTED') {
      addNotification(
        'REJECTED',
        `Lịch làm việc bị TỪ CHỐI DUYỆT - Khoa ${dept}`,
        `Cảnh báo: Trưởng phòng từ chối bảng lịch làm việc ${formattedMonth} Khoa ${dept}. Ghi chú phản hồi: "${feedback || 'Vui lòng bổ sung nhân lực ca kíp phù hợp.'}"`,
        'CHIEF_NURSE',
        dept
      );
      addNotification(
        'REJECTED',
        `Đã từ chối duyệt lịch Khoa ${dept}`,
        `Bạn đã từ chối bảng đăng ký nhân lực làm việc khoa ${dept} (${formattedMonth}) và yêu cầu chỉnh sửa với lý do: "${feedback}"`,
        'HEAD_OF_NURSING'
      );
    }
  };

  // 5. Clear / Wipe entire database and schedule boards
  const handleResetData = () => {
    if (!canWipeSystemData(currentUser)) {
      setPermissionErrorToast('Chỉ tài khoản Admin mới được phép xóa dữ liệu toàn hệ thống.');
      return;
    }
    setIsResetConfirmOpen(true);
  };

  // Backup & Restore handlers (Admin)
  const handleCreateBackup = async (reason: string) => {
    assertPermission(canManageBackups(currentUser), 'Chỉ Admin mới có quyền sao lưu dữ liệu.');
    const totalStaffCount = (Object.values(staffList) as Staff[][]).reduce<number>(
      (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
      0
    );
    const snapshot: DataBackupSnapshot = {
      id: `backup-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: new Date().toISOString(),
      createdBy: currentUser?.fullName || 'Admin',
      reason: reason || 'Sao lưu dữ liệu hệ thống',
      departmentsCount: departments.length,
      staffCount: totalStaffCount,
      schedulesCount: departmentSchedules.length,
      departments,
      staffMap: staffList,
      schedules: departmentSchedules,
      weeklySubmissions,
      workforceRequests
    };
    await saveBackupSnapshotToFirestore(snapshot);
    logAudit('BACKUP_CREATE', 'Tạo bản sao lưu dữ liệu', 'SYSTEM', snapshot.id, snapshot.reason, {
      reason: snapshot.reason
    });
    setSuccessToast('Đã tạo bản sao lưu dữ liệu thành công.');
  };

  const handleRestoreBackup = async (snapshotId: string) => {
    assertPermission(canManageBackups(currentUser), 'Chỉ Admin mới có quyền khôi phục dữ liệu.');
    const snap = backups.find(b => b.id === snapshotId);
    if (!snap) return;

    // Auto safety snapshot before restore
    await handleCreateBackup(`Sao lưu tự động trước khi khôi phục bản ${new Date(snap.createdAt).toLocaleString('vi-VN')}`);

    // Restore departments
    for (const d of snap.departments || []) {
      await saveDepartmentToFirestore(d);
    }
    // Restore staffMap
    if (snap.staffMap) {
      updateCachedStaff(snap.staffMap);
    }
    // Restore schedules
    if (snap.schedules) {
      updateCachedSchedules(snap.schedules);
    }
    // Restore weekly submissions
    for (const ws of snap.weeklySubmissions || []) {
      await saveWeeklySubmissionToFirestore(ws);
    }
    // Restore workforce requests
    for (const wr of snap.workforceRequests || []) {
      await saveWorkforceRequestToFirestore(wr);
    }

    logAudit('BACKUP_RESTORE', 'Khôi phục dữ liệu từ bản sao lưu', 'SYSTEM', snapshotId, snap.reason, {
      reason: `Khôi phục trạng thái lúc ${new Date(snap.createdAt).toLocaleString('vi-VN')}`
    });
    setSuccessToast('Đã khôi phục toàn bộ dữ liệu từ bản sao lưu đã chọn.');
  };

  // Bulk Excel Staff Import (Admin only)
  const handleBulkImportStaff = async (
    rows: {
      employeeCode: string;
      name: string;
      major: string;
      position: string;
      department: string;
      phone: string;
      status: 'ACTIVE' | 'INACTIVE';
      gender: 'Nam' | 'Nữ';
    }[],
    duplicateStrategy: 'SKIP' | 'UPDATE'
  ): Promise<{ created: number; updated: number; skipped: number }> => {
    assertPermission(canImportStaffExcel(currentUser, currentRole), 'Chỉ Admin mới có quyền nhập danh sách nhân sự từ Excel.');

    // Auto-backup before bulk commit
    await handleCreateBackup(`Sao lưu tự động trước khi nhập ${rows.length} nhân sự từ Excel`);

    const nextStaffMap: Record<string, Staff[]> = {};
    Object.entries(staffList).forEach(([d, list]) => {
      nextStaffMap[d] = [...(Array.isArray(list) ? list : [])];
    });

    const newlyCreatedStaffIdsByDept: Record<string, string[]> = {};
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const now = new Date().toISOString();

    for (const row of rows) {
      const deptName = row.department.trim();
      if (!nextStaffMap[deptName]) {
        nextStaffMap[deptName] = [];
        // Create department record & account if missing
        if (!departments.some(d => d.name === deptName)) {
          const accId = normalizeDeptAccountId(deptName);
          const deptRec: DepartmentRecord = {
            id: accId.startsWith('dept_') ? accId : `dept_${accId}`,
            name: deptName,
            code: buildDeptCode(deptName),
            description: `Khoa / Phòng ${deptName}`,
            status: 'ACTIVE',
            isNursingOffice: deptName === 'Phòng Điều Dưỡng',
            createdAt: now,
            updatedAt: now,
            createdBy: currentUser?.username || 'admin'
          };
          await saveDepartmentToFirestore(deptRec);
          await saveDepartmentAccountToFirestore({
            accountId: accId,
            departmentName: deptName,
            displayName: `ĐD Trưởng ${deptName}`,
            role: deptName === 'Phòng Điều Dưỡng' ? 'HEAD_OF_NURSING' : 'CHIEF_NURSE',
            password: '',
            status: 'ACTIVE',
            updatedAt: now
          });
        }
      }

      // Check existing by employeeCode or name across all depts
      let foundDept: string | null = null;
      let foundIdx = -1;
      for (const [d, list] of Object.entries(nextStaffMap)) {
        const idx = list.findIndex(
          s =>
            (row.employeeCode && s.employeeCode && s.employeeCode.toLowerCase() === row.employeeCode.toLowerCase()) ||
            (s.name.trim().toLowerCase() === row.name.trim().toLowerCase() && d.toLowerCase() === deptName.toLowerCase())
        );
        if (idx !== -1) {
          foundDept = d;
          foundIdx = idx;
          break;
        }
      }

      const isChiefPos = row.position.toLowerCase().includes('trưởng');

      if (foundDept !== null && foundIdx !== -1) {
        if (duplicateStrategy === 'SKIP') {
          skipped++;
          continue;
        }
        const existingStaff = nextStaffMap[foundDept][foundIdx];
        const updatedStaff: Staff = {
          ...existingStaff,
          employeeCode: row.employeeCode || existingStaff.employeeCode,
          name: row.name,
          major: row.major,
          position: row.position || existingStaff.position,
          phone: row.phone || existingStaff.phone,
          status: row.status,
          gender: row.gender || existingStaff.gender,
          isChief: isChiefPos || existingStaff.isChief,
          updatedAt: now
        };
        if (foundDept !== deptName) {
          nextStaffMap[foundDept].splice(foundIdx, 1);
          nextStaffMap[deptName].push(updatedStaff);
        } else {
          nextStaffMap[foundDept][foundIdx] = updatedStaff;
        }
        updated++;
      } else {
        const newId = `${normalizeDeptAccountId(deptName).slice(0, 6)}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        const newStaff: Staff = {
          id: newId,
          employeeCode: row.employeeCode || undefined,
          name: row.name,
          gender: row.gender || 'Nữ',
          major: row.major,
          position: row.position || undefined,
          phone: row.phone || undefined,
          status: row.status || 'ACTIVE',
          isChief: isChiefPos,
          updatedAt: now
        };
        nextStaffMap[deptName].push(newStaff);
        if (!newlyCreatedStaffIdsByDept[deptName]) newlyCreatedStaffIdsByDept[deptName] = [];
        newlyCreatedStaffIdsByDept[deptName].push(newId);
        created++;
      }
    }

    updateCachedStaff(nextStaffMap);

    // Ensure active month schedules have empty rows for newly imported staff
    if (Object.keys(newlyCreatedStaffIdsByDept).length > 0) {
      const [yStr, mStr] = selectedMonth.split('-');
      const y = parseInt(yStr, 10);
      const m = parseInt(mStr, 10);
      const nextSchedules = [...departmentSchedules];
      Object.entries(newlyCreatedStaffIdsByDept).forEach(([deptName, ids]) => {
        const idx = nextSchedules.findIndex(s => s.department === deptName && s.month === selectedMonth);
        if (idx !== -1) {
          const existingIds = new Set(nextSchedules[idx].schedules.map(sc => sc.staffId));
          const addEntries = ids
            .filter(id => !existingIds.has(id))
            .map(id => ({ staffId: id, schedule: createEmptyMonthSchedule(y, m - 1) }));
          nextSchedules[idx] = {
            ...nextSchedules[idx],
            schedules: [...nextSchedules[idx].schedules, ...addEntries],
            updatedAt: now
          };
        } else {
          nextSchedules.push({
            department: deptName,
            month: selectedMonth,
            schedules: (nextStaffMap[deptName] || []).map(st => ({
              staffId: st.id,
              schedule: createEmptyMonthSchedule(y, m - 1)
            })),
            status: 'DRAFT',
            updatedAt: now
          });
        }
      });
      updateCachedSchedules(nextSchedules);
    }

    logAudit('STAFF_IMPORT_EXCEL', 'Nhập danh sách nhân sự từ Excel', 'SYSTEM', `import-${Date.now()}`, `${rows.length} dòng`, {
      afterSummary: `Thêm mới: ${created}, Cập nhật: ${updated}, Bỏ qua: ${skipped}`
    });
    setSuccessToast(`Nhập Excel nhân sự hoàn tất: +${created} mới, ${updated} cập nhật, ${skipped} bỏ qua.`);
    return { created, updated, skipped };
  };

  // Weekly Submission & Approval Handlers
  const handleSubmitWeeklySchedule = (payload: {
    department: Department;
    weekNumber: number;
    year: number;
    rangeStr: string;
    month: string;
  }) => {
    guardAction(() => {
      assertPermission(
        canAccessDepartment(currentUser, payload.department, currentRole),
        `Bạn không có quyền gửi lịch của khoa ${payload.department}.`
      );
      const weekKey = `${payload.year}-W${String(payload.weekNumber).padStart(2, '0')}`;
      const id = makeWeeklySubmissionId(weekKey, payload.department);
      const existing = weeklySubmissions.find(w => w.id === id);
      const now = new Date().toISOString();

      const submission: WeeklySubmission = {
        id,
        weekKey,
        weekNumber: payload.weekNumber,
        year: payload.year,
        rangeStr: payload.rangeStr || existing?.rangeStr || '',
        month: payload.month,
        department: payload.department,
        status: 'SUBMITTED',
        submittedBy: currentUser?.fullName || `ĐD Trưởng ${payload.department}`,
        submittedAt: now,
        unlockHistory: existing?.unlockHistory || [],
        updatedAt: now
      };
      saveWeeklySubmissionToFirestore(submission).catch(err => console.error(err));

      addNotification(
        'PENDING',
        `Gửi lịch Tuần ${payload.weekNumber} — Khoa ${payload.department}`,
        `${submission.submittedBy} đã gửi lịch làm việc Tuần ${payload.weekNumber} (${payload.rangeStr}) chờ phê duyệt.`,
        'HEAD_OF_NURSING'
      );
      addNotification(
        'PENDING',
        `Gửi lịch Tuần ${payload.weekNumber} — Khoa ${payload.department}`,
        `Khoa ${payload.department} vừa gửi lịch Tuần ${payload.weekNumber} lên Phòng Điều dưỡng.`,
        'ADMIN'
      );
      logAudit('WEEKLY_SUBMIT', `Gửi lịch làm việc Tuần ${payload.weekNumber}`, 'WEEKLY_SCHEDULE', id, `Tuần ${payload.weekNumber} - ${payload.department}`, {
        department: payload.department
      });
    });
  };

  const handleRecallWeeklySchedule = (payload: { department: Department; weekNumber: number; year: number }) => {
    guardAction(() => {
      assertPermission(
        canAccessDepartment(currentUser, payload.department, currentRole),
        `Bạn không có quyền thu hồi lịch của khoa ${payload.department}.`
      );
      const weekKey = `${payload.year}-W${String(payload.weekNumber).padStart(2, '0')}`;
      const id = makeWeeklySubmissionId(weekKey, payload.department);
      const existing = weeklySubmissions.find(w => w.id === id);
      if (!existing || existing.status !== 'SUBMITTED') {
        setPermissionErrorToast('Chỉ có thể thu hồi lịch khi đang ở trạng thái Chờ duyệt.');
        return;
      }
      const updated: WeeklySubmission = {
        ...existing,
        status: 'DRAFT',
        updatedAt: new Date().toISOString()
      };
      saveWeeklySubmissionToFirestore(updated).catch(err => console.error(err));
      logAudit('WEEKLY_RECALL', `Thu hồi lịch Tuần ${payload.weekNumber}`, 'WEEKLY_SCHEDULE', id, `Tuần ${payload.weekNumber} - ${payload.department}`, {
        department: payload.department
      });
    });
  };

  const handleReviewWeeklySchedule = (payload: {
    department: Department;
    weekNumber: number;
    year: number;
    rangeStr: string;
    month: string;
    decision: 'APPROVED' | 'REVISION_REQUESTED' | 'REJECTED';
    reason?: string;
  }) => {
    guardAction(() => {
      assertPermission(
        canReviewWeeklySchedule(currentUser, currentRole),
        'Chỉ Admin hoặc Trưởng phòng Điều dưỡng mới được phép duyệt hoặc từ chối lịch tuần.'
      );
      if ((payload.decision === 'REVISION_REQUESTED' || payload.decision === 'REJECTED') && !payload.reason?.trim()) {
        setPermissionErrorToast('Vui lòng nhập lý do rõ ràng khi yêu cầu chỉnh sửa hoặc từ chối lịch tuần.');
        return;
      }
      const weekKey = `${payload.year}-W${String(payload.weekNumber).padStart(2, '0')}`;
      const id = makeWeeklySubmissionId(weekKey, payload.department);
      const existing = weeklySubmissions.find(w => w.id === id);
      const now = new Date().toISOString();

      const updated: WeeklySubmission = {
        id,
        weekKey,
        weekNumber: payload.weekNumber,
        year: payload.year,
        rangeStr: payload.rangeStr || existing?.rangeStr || '',
        month: payload.month || existing?.month || selectedMonth,
        department: payload.department,
        status: payload.decision,
        submittedBy: existing?.submittedBy,
        submittedAt: existing?.submittedAt,
        reviewedBy: currentUser?.fullName || 'Trưởng phòng Điều dưỡng',
        reviewedByRole: currentRole,
        reviewedAt: now,
        revisionReason: payload.reason?.trim() || undefined,
        feedback: payload.reason?.trim() || undefined,
        unlockHistory: existing?.unlockHistory || [],
        updatedAt: now
      };
      saveWeeklySubmissionToFirestore(updated).catch(err => console.error(err));

      const actionType: AuditActionType =
        payload.decision === 'APPROVED'
          ? 'WEEKLY_APPROVE'
          : payload.decision === 'REVISION_REQUESTED'
            ? 'WEEKLY_REQUEST_REVISION'
            : 'WEEKLY_REJECT';
      const actionLabel =
        payload.decision === 'APPROVED'
          ? `Phê duyệt lịch Tuần ${payload.weekNumber}`
          : payload.decision === 'REVISION_REQUESTED'
            ? `Yêu cầu chỉnh sửa lịch Tuần ${payload.weekNumber}`
            : `Từ chối lịch Tuần ${payload.weekNumber}`;

      addNotification(
        payload.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED',
        `${actionLabel} — Khoa ${payload.department}`,
        payload.decision === 'APPROVED'
          ? `Lịch làm việc Tuần ${payload.weekNumber} khoa ${payload.department} đã được phê duyệt và khóa chỉnh sửa.`
          : `${actionLabel} khoa ${payload.department}. Lý do: ${payload.reason}`,
        'CHIEF_NURSE',
        payload.department
      );

      logAudit(actionType, actionLabel, 'WEEKLY_SCHEDULE', id, `Tuần ${payload.weekNumber} - ${payload.department}`, {
        department: payload.department,
        reason: payload.reason
      });
      setSuccessToast(`${actionLabel} thành công cho Khoa ${payload.department}.`);
    });
  };

  const handleUnlockWeeklySchedule = (payload: { department: Department; weekNumber: number; year: number; reason: string }) => {
    guardAction(() => {
      assertPermission(
        canUnlockApprovedSchedule(currentUser, currentRole),
        'Chỉ Admin hoặc Trưởng phòng Điều dưỡng mới được phép mở khóa lịch đã duyệt.'
      );
      if (!payload.reason.trim()) {
        setPermissionErrorToast('Bắt buộc nhập lý do mở khóa lịch đã duyệt.');
        return;
      }
      const weekKey = `${payload.year}-W${String(payload.weekNumber).padStart(2, '0')}`;
      const id = makeWeeklySubmissionId(weekKey, payload.department);
      const existing = weeklySubmissions.find(w => w.id === id);
      if (!existing) return;

      const now = new Date().toISOString();
      const updated: WeeklySubmission = {
        ...existing,
        status: 'REVISION_REQUESTED',
        revisionReason: `Mở khóa chỉnh sửa: ${payload.reason.trim()}`,
        unlockHistory: [
          ...(existing.unlockHistory || []),
          {
            unlockedBy: currentUser?.fullName || currentRole,
            unlockedByRole: currentRole,
            unlockedAt: now,
            reason: payload.reason.trim()
          }
        ],
        updatedAt: now
      };
      saveWeeklySubmissionToFirestore(updated).catch(err => console.error(err));

      addNotification(
        'CHANGE',
        `Mở khóa lịch Tuần ${payload.weekNumber} — Khoa ${payload.department}`,
        `${currentUser?.fullName || currentRole} đã mở khóa lịch Tuần ${payload.weekNumber} để chỉnh sửa. Lý do: ${payload.reason.trim()}`,
        'CHIEF_NURSE',
        payload.department
      );

      logAudit('WEEKLY_UNLOCK', `Mở khóa lịch đã duyệt Tuần ${payload.weekNumber}`, 'WEEKLY_SCHEDULE', id, `Tuần ${payload.weekNumber} - ${payload.department}`, {
        department: payload.department,
        reason: payload.reason.trim()
      });
      setSuccessToast(`Đã mở khóa lịch Tuần ${payload.weekNumber} cho Khoa ${payload.department}.`);
    });
  };

  // Workforce Change Request Handlers
  const handleCreateWorkforceRequest = (payload: {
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
  }) => {
    guardAction(() => {
      assertPermission(
        canAccessDepartment(currentUser, payload.department, currentRole),
        `Bạn không có quyền tạo đề xuất nhân lực cho khoa ${payload.department}.`
      );
      const now = new Date().toISOString();
      const req: WorkforceRequest = {
        id: `wf-req-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        type: payload.type,
        department: payload.department,
        requestedBy: currentUser?.fullName || `ĐD Trưởng ${payload.department}`,
        requestedByUsername: currentUser?.username || 'system',
        requestedAt: now,
        quantity: payload.quantity,
        positionTitle: payload.positionTitle,
        major: payload.major,
        targetStaffId: payload.targetStaffId,
        targetStaffName: payload.targetStaffName,
        actionMode: payload.actionMode,
        targetTransferDept: payload.targetTransferDept,
        reason: payload.reason,
        notes: payload.notes,
        status: 'PENDING'
      };
      saveWorkforceRequestToFirestore(req).catch(err => console.error(err));

      const title =
        req.type === 'ADD'
          ? `Đề xuất thêm ${req.quantity || 1} nhân lực — Khoa ${req.department}`
          : `Yêu cầu giảm nhân lực (${req.targetStaffName}) — Khoa ${req.department}`;
      addNotification('PENDING', title, `${req.requestedBy}: ${req.reason}`, 'HEAD_OF_NURSING');
      addNotification('PENDING', title, `${req.requestedBy}: ${req.reason}`, 'ADMIN');
      logAudit('WORKFORCE_REQUEST_CREATE', title, 'WORKFORCE_REQUEST', req.id, req.department, {
        department: req.department,
        reason: req.reason
      });
    });
  };

  const handleApproveWorkforceRequest = (requestId: string, feedback?: string) => {
    guardAction(() => {
      assertPermission(
        canReviewWorkforceChange(currentUser, currentRole),
        'Chỉ Admin hoặc Trưởng phòng Điều dưỡng mới được duyệt đề xuất nhân lực.'
      );
      const req = workforceRequests.find(r => r.id === requestId);
      if (!req || req.status !== 'PENDING') return;

      const now = new Date().toISOString();
      // Execute change non-destructively
      if (req.type === 'ADD') {
        const count = Math.max(1, req.quantity || 1);
        const addedStaffs: Staff[] = [];
        for (let i = 0; i < count; i++) {
          const newId = `${normalizeDeptAccountId(req.department).slice(0, 6)}-${Date.now()}-${i}-${Math.floor(Math.random() * 100)}`;
          addedStaffs.push({
            id: newId,
            name: `${req.positionTitle || 'Điều dưỡng'} mới ${i + 1}`,
            gender: 'Nữ',
            major: req.major || 'CNĐĐ',
            position: req.positionTitle || 'Điều dưỡng',
            status: 'ACTIVE',
            updatedAt: now
          });
        }
        const nextStaffList = {
          ...staffList,
          [req.department]: [...(staffList[req.department] || []), ...addedStaffs]
        };
        updateCachedStaff(nextStaffList);

        const nextSchedules = departmentSchedules.map(ds => {
          if (ds.department !== req.department) return ds;
          const [yStr, mStr] = ds.month.split('-');
          const y = parseInt(yStr, 10);
          const m = parseInt(mStr, 10);
          return {
            ...ds,
            schedules: [
              ...ds.schedules,
              ...addedStaffs.map(st => ({ staffId: st.id, schedule: createEmptyMonthSchedule(y, m - 1) }))
            ],
            updatedAt: now
          };
        });
        updateCachedSchedules(nextSchedules);
      } else if (req.type === 'REDUCE' && req.targetStaffId) {
        if (req.actionMode === 'TRANSFER' && req.targetTransferDept) {
          handleUpdateStaff(req.department, req.targetStaffId, {}, req.targetTransferDept);
        } else if (req.actionMode === 'REMOVE') {
          // Remove from active roster without wiping historical department schedules
          const nextStaffList = {
            ...staffList,
            [req.department]: (staffList[req.department] || []).filter(s => s.id !== req.targetStaffId)
          };
          updateCachedStaff(nextStaffList);
        } else {
          // INACTIVE preserves historical schedules completely
          const nextStaffList = {
            ...staffList,
            [req.department]: (staffList[req.department] || []).map(s =>
              s.id === req.targetStaffId ? { ...s, status: 'INACTIVE' as const, updatedAt: now } : s
            )
          };
          updateCachedStaff(nextStaffList);
        }
      }

      const updatedReq: WorkforceRequest = {
        ...req,
        status: 'EXECUTED',
        reviewedBy: currentUser?.fullName || 'Trưởng phòng Điều dưỡng',
        reviewedAt: now,
        reviewFeedback: feedback || 'Đã phê duyệt và cập nhật nhân sự',
        executedAt: now
      };
      saveWorkforceRequestToFirestore(updatedReq).catch(err => console.error(err));

      addNotification(
        'APPROVED',
        `Đã duyệt đề xuất nhân lực — Khoa ${req.department}`,
        `${updatedReq.reviewedBy} đã phê duyệt & thực hiện đề xuất ${req.type === 'ADD' ? `thêm ${req.quantity || 1} nhân sự` : `giảm ${req.targetStaffName}`}.`,
        'CHIEF_NURSE',
        req.department
      );
      logAudit('WORKFORCE_REQUEST_APPROVE', 'Duyệt & thực hiện đề xuất nhân lực', 'WORKFORCE_REQUEST', req.id, req.department, {
        department: req.department,
        reason: req.reason
      });
      setSuccessToast(`Đã phê duyệt và thực hiện đề xuất nhân lực cho Khoa ${req.department}.`);
    });
  };

  const handleRejectWorkforceRequest = (requestId: string, reason: string) => {
    guardAction(() => {
      assertPermission(
        canReviewWorkforceChange(currentUser, currentRole),
        'Chỉ Admin hoặc Trưởng phòng Điều dưỡng mới được từ chối đề xuất nhân lực.'
      );
      const req = workforceRequests.find(r => r.id === requestId);
      if (!req || req.status !== 'PENDING') return;
      const now = new Date().toISOString();
      const updatedReq: WorkforceRequest = {
        ...req,
        status: 'REJECTED',
        reviewedBy: currentUser?.fullName || 'Trưởng phòng Điều dưỡng',
        reviewedAt: now,
        reviewFeedback: reason
      };
      saveWorkforceRequestToFirestore(updatedReq).catch(err => console.error(err));

      addNotification(
        'REJECTED',
        `Từ chối đề xuất nhân lực — Khoa ${req.department}`,
        `Đề xuất ${req.type === 'ADD' ? 'thêm nhân lực' : `giảm ${req.targetStaffName}`} đã bị từ chối. Lý do: ${reason}`,
        'CHIEF_NURSE',
        req.department
      );
      logAudit('WORKFORCE_REQUEST_REJECT', 'Từ chối đề xuất nhân lực', 'WORKFORCE_REQUEST', req.id, req.department, {
        department: req.department,
        reason
      });
      setSuccessToast(`Đã từ chối đề xuất nhân lực của Khoa ${req.department}.`);
    });
  };

  const executeResetData = () => {
    if (!canWipeSystemData(currentUser)) {
      setPermissionErrorToast('Chỉ tài khoản Admin mới được phép xóa dữ liệu.');
      return;
    }
    let clearedSchedules = [...departmentSchedules];
    let toastMessage = '';

    if (resetScope === 'ALL') {
      // Clear all codes to empty string "" (Not scheduled / Blank)
      clearedSchedules = departmentSchedules.map(deptSche => {
        const updatedSchedules = deptSche.schedules.map(staffSche => {
          const emptyCodes: Record<string, ScheduleCode> = {};
          Object.keys(staffSche.schedule).forEach(dayKey => {
            emptyCodes[dayKey] = ''; // Set every cell to blank
          });
          return {
            ...staffSche,
            schedule: emptyCodes
          };
        });

        return {
          ...deptSche,
          status: 'DRAFT' as const,
          schedules: updatedSchedules,
          feedback: undefined,
          updatedAt: new Date().toISOString()
        };
      });

      // Delete deleteRequests and notifications in Firestore
      deleteRequests.forEach(r => {
        removeDeleteRequestFromFirestore(r.id).catch(err => console.error(err));
      });

      notifications.forEach(n => {
        deleteNotificationFromFirestore(n.id).catch(err => console.error(err));
      });
      
      // Clear custom symbols convention back to default values
      localStorage.removeItem('song_thuong_convention_symbols_v1');
      
      toastMessage = 'Đã xóa sạch toàn bộ dữ liệu lịch làm việc! Tất cả các bảng đăng ký nhân lực hiện có trạng thái Trống để sẵn sàng xếp lịch mới.';
    } else if (resetScope === 'YEAR') {
      // Clear all codes of schedules in a specific year
      clearedSchedules = departmentSchedules.map(deptSche => {
        if (deptSche.month.startsWith(resetYear)) {
          const updatedSchedules = deptSche.schedules.map(staffSche => {
            const emptyCodes: Record<string, ScheduleCode> = {};
            Object.keys(staffSche.schedule).forEach(dayKey => {
              emptyCodes[dayKey] = '';
            });
            return {
              ...staffSche,
              schedule: emptyCodes
            };
          });

          return {
            ...deptSche,
            status: 'DRAFT' as const,
            schedules: updatedSchedules,
            feedback: undefined,
            updatedAt: new Date().toISOString()
          };
        }
        return deptSche;
      });

      toastMessage = `Đã xóa sạch toàn bộ dữ liệu lịch làm việc của năm ${resetYear}!`;
    } else if (resetScope === 'MONTH') {
      // Clear all codes of schedules in a specific month
      const formattedMonthStr = resetMonth; // e.g. "2026-07"
      const [year, monthVal] = formattedMonthStr.split('-');
      
      clearedSchedules = departmentSchedules.map(deptSche => {
        if (deptSche.month === formattedMonthStr) {
          const updatedSchedules = deptSche.schedules.map(staffSche => {
            const emptyCodes: Record<string, ScheduleCode> = {};
            Object.keys(staffSche.schedule).forEach(dayKey => {
              emptyCodes[dayKey] = '';
            });
            return {
              ...staffSche,
              schedule: emptyCodes
            };
          });

          return {
            ...deptSche,
            status: 'DRAFT' as const,
            schedules: updatedSchedules,
            feedback: undefined,
            updatedAt: new Date().toISOString()
          };
        }
        return deptSche;
      });

      toastMessage = `Đã xóa sạch toàn bộ dữ liệu lịch làm việc của tháng ${monthVal}/${year}!`;
    } else if (resetScope === 'DAY') {
      // Clear a specific day in a specific month
      const [year, monthVal, dayVal] = resetDate.split('-');
      const targetMonthStr = `${year}-${monthVal}`; // e.g. "2026-07"
      const targetDayKey = dayVal; // e.g. "03"

      clearedSchedules = departmentSchedules.map(deptSche => {
        if (deptSche.month === targetMonthStr) {
          const updatedSchedules = deptSche.schedules.map(staffSche => {
            const updatedCodes = { ...staffSche.schedule };
            if (updatedCodes.hasOwnProperty(targetDayKey)) {
              updatedCodes[targetDayKey] = '';
            } else {
              updatedCodes[targetDayKey] = '';
            }
            return {
              ...staffSche,
              schedule: updatedCodes
            };
          });

          return {
            ...deptSche,
            schedules: updatedSchedules,
            updatedAt: new Date().toISOString()
          };
        }
        return deptSche;
      });

      toastMessage = `Đã xóa dữ liệu lịch làm việc của ngày ${dayVal}/${monthVal}/${year}!`;
    }

    updateCachedSchedules(clearedSchedules);
    logAudit('DATA_WIPE', `Xóa dữ liệu lịch (${resetScope})`, 'SYSTEM', `wipe-${resetScope}`, resetScope, {
      reason: toastMessage
    });
    setAiReport(null);
    setIsResetConfirmOpen(false);
    setSuccessToast(toastMessage);
  };

  // 6. Request Gemini dynamic Workforce Analysis
  const handleTriggerAI = async () => {
    setAiLoading(true);
    setAiPanelOpen(true);
    setAiReport(null);

    try {
      const response = await fetch('/api/analyze-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentSchedules,
          staffList,
          selectedMonth
        })
      });

      const data = await response.json();
      if (data.error) {
        setAiReport(`### ❌ LỖI KẾT NỐI AI\n\n${data.error}`);
      } else {
        setAiReport(data.analysis);
      }
    } catch (err: any) {
      console.error(err);
      setAiReport(`### ❌ LỖI HỆ THỐNG\n\nKhông thể kết nối đến máy chủ phân tích AI. Vui lòng kiểm tra cổng vận hành.`);
    } finally {
      setAiLoading(false);
    }
  };

  if (!currentUser) {
    return (
      <Login
        onLoginSuccess={handleLoginSuccess}
        uiSettings={uiSettings}
        departments={departments}
        staffList={staffList}
        departmentAccounts={departmentAccounts}
      />
    );
  }

  if (currentUser.role === 'STAFF') {
    return (
      <PersonalScheduleView
        currentUser={currentUser}
        departmentSchedules={departmentSchedules}
        onLogout={handleLogout}
        staffList={staffList}
        uiSettings={uiSettings}
      />
    );
  }

  const pendingWeeklyApprovalCount = weeklySubmissions.filter(w => w.status === 'SUBMITTED').length;
  const pendingWorkforceAdminCount = workforceRequests.filter(r => r.status === 'PENDING').length;

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-[#172B4D] flex flex-col font-sans antialiased">
      {/* Upper Navigation block */}
      <Header
        currentUser={currentUser}
        onLogout={handleLogout}
        onOpenPasswordModal={() => setIsPasswordModalOpen(true)}
        currentRole={currentRole}
        onChangeRole={setCurrentRole}
        selectedDepartment={selectedDepartment}
        onChangeDepartment={setSelectedDepartment}
        onResetData={handleResetData}
        onTriggerAI={handleTriggerAI}
        isAiLoading={aiLoading}
        notifications={notifications}
        onMarkAsRead={handleMarkAsRead}
        onMarkAllAsRead={handleMarkAllAsReadByRole}
        onClearNotifications={handleClearNotificationsByRole}
        enableCellDropdown={enableCellDropdown}
        onChangeEnableCellDropdown={(val) => {
          handleUpdateUISettings({ enableCellDropdown: val }, true);
        }}
        enableBottomKeypad={enableBottomKeypad}
        onChangeEnableBottomKeypad={(val) => {
          handleUpdateUISettings({ enableBottomKeypad: val }, true);
        }}
        departments={
          departments.length > 0
            ? departments.filter(d => !d.isNursingOffice).map(d => d.name)
            : Object.keys(staffList)
        }
        departmentRecords={departments}
        staffList={staffList}
        departmentAccounts={departmentAccounts}
        uiSettings={uiSettings}
        onUpdateUISettings={handleUpdateUISettings}
        onResetUISettings={handleResetUISettings}
        uiSyncStatus={uiSyncStatus}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col gap-4">
        {permissionErrorToast && (
          <div className="px-4 py-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-bold flex items-center justify-between gap-2 shadow-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0" />
              <span>{permissionErrorToast}</span>
            </div>
            <button type="button" onClick={() => setPermissionErrorToast(null)} className="p-1 rounded hover:bg-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Khu vực 1: Điều hướng phân hệ */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-[#DCE4EE] pb-3 gap-3">
          <div className="inline-flex items-center gap-1.5 bg-[#EFF3F8] p-1 rounded-xl border border-[#DCE4EE] shadow-xs max-w-full overflow-x-auto scrollbar-none flex-nowrap">
            <button
              id="tab-btn-grid"
              onClick={() => setActiveTab('GRID')}
              className={`h-9 inline-flex items-center gap-2 px-4 text-xs font-bold rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                activeTab === 'GRID'
                  ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                  : 'bg-white text-[#475569] border-[#DCE4EE] hover:text-[#172B4D] hover:border-[#94A3B8]'
              }`}
            >
              <FileSpreadsheet className={`w-4 h-4 shrink-0 ${activeTab === 'GRID' ? 'text-white' : 'text-[#64748B]'}`} />
              <span>Bảng đăng ký chi tiết</span>
            </button>

            {(currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING') && (
              <button
                id="tab-btn-weekly-approval"
                onClick={() => setActiveTab('WEEKLY_APPROVAL')}
                className={`h-9 inline-flex items-center gap-2 px-4 text-xs font-bold rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                  activeTab === 'WEEKLY_APPROVAL'
                    ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                    : 'bg-white text-[#475569] border-[#DCE4EE] hover:text-[#172B4D] hover:border-[#94A3B8]'
                }`}
              >
                <ClipboardCheck className={`w-4 h-4 shrink-0 ${activeTab === 'WEEKLY_APPROVAL' ? 'text-white' : 'text-[#64748B]'}`} />
                <span>Duyệt lịch làm việc các khoa</span>
                {pendingWeeklyApprovalCount > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                    activeTab === 'WEEKLY_APPROVAL' ? 'bg-white text-[#1677FF]' : 'bg-[#D97706] text-white'
                  }`}>
                    {pendingWeeklyApprovalCount}
                  </span>
                )}
              </button>
            )}

            {(currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING') && (
              <button
                id="tab-btn-dept-staff-admin"
                onClick={() => setActiveTab('DEPT_STAFF_ADMIN')}
                className={`h-9 inline-flex items-center gap-2 px-4 text-xs font-bold rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                  activeTab === 'DEPT_STAFF_ADMIN'
                    ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                    : 'bg-white text-[#475569] border-[#DCE4EE] hover:text-[#172B4D] hover:border-[#94A3B8]'
                }`}
              >
                <Building2 className={`w-4 h-4 shrink-0 ${activeTab === 'DEPT_STAFF_ADMIN' ? 'text-white' : 'text-[#64748B]'}`} />
                <span>Quản lý phòng &amp; nhân sự</span>
                {pendingWorkforceAdminCount > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                    activeTab === 'DEPT_STAFF_ADMIN' ? 'bg-white text-[#1677FF]' : 'bg-[#16A34A] text-white'
                  }`}>
                    {pendingWorkforceAdminCount}
                  </span>
                )}
              </button>
            )}

            <button
              id="tab-btn-dashboard"
              onClick={() => setActiveTab('DASHBOARD')}
              className={`h-9 inline-flex items-center gap-2 px-4 text-xs font-bold rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                activeTab === 'DASHBOARD'
                  ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                  : 'bg-white text-[#475569] border-[#DCE4EE] hover:text-[#172B4D] hover:border-[#94A3B8]'
              }`}
            >
              <BarChart3 className={`w-4 h-4 shrink-0 ${activeTab === 'DASHBOARD' ? 'text-white' : 'text-[#64748B]'}`} />
              <span>Phân tích &amp; Báo cáo</span>
            </button>

            <button
              id="tab-btn-communication"
              onClick={() => setActiveTab('COMMUNICATION')}
              className={`h-9 inline-flex items-center gap-2 px-4 text-xs font-bold rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                activeTab === 'COMMUNICATION'
                  ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                  : 'bg-white text-[#475569] border-[#DCE4EE] hover:text-[#172B4D] hover:border-[#94A3B8]'
              }`}
            >
              <MessageSquare className={`w-4 h-4 shrink-0 ${activeTab === 'COMMUNICATION' ? 'text-white' : 'text-[#64748B]'}`} />
              <span>Liên lạc &amp; Chỉ đạo</span>
            </button>

            <button
              id="tab-btn-audit-history"
              onClick={() => setActiveTab('AUDIT_HISTORY')}
              className={`h-9 inline-flex items-center gap-2 px-4 text-xs font-bold rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 border ${
                activeTab === 'AUDIT_HISTORY'
                  ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-xs'
                  : 'bg-white text-[#475569] border-[#DCE4EE] hover:text-[#172B4D] hover:border-[#94A3B8]'
              }`}
            >
              <History className={`w-4 h-4 shrink-0 ${activeTab === 'AUDIT_HISTORY' ? 'text-white' : 'text-[#64748B]'}`} />
              <span>Lịch sử hoạt động</span>
            </button>
          </div>

          {/* Quick status recap for the Chief Nurse */}
          {currentRole === 'CHIEF_NURSE' && (
            <div className="flex items-center gap-2 text-xs text-[#475569] bg-white border border-[#DCE4EE] shadow-xs px-3 h-9 rounded-lg shrink-0">
              <Clock className="w-4 h-4 text-[#1677FF] shrink-0" />
              <span className="truncate">
                Dữ liệu lịch trực đồng bộ đám mây Firebase (Thời gian thực). Tên bạn điều hành:{' '}
                <strong className="text-[#172B4D]">
                  {resolveAuthorizedUserName({
                    role: 'CHIEF_NURSE',
                    department: selectedDepartment,
                    staffList,
                    departmentRecords: departments,
                    departmentAccounts
                  })}
                </strong>
              </span>
            </div>
          )}
        </div>

        {/* Content render tab */}
        {activeTab === 'GRID' ? (
          <ScheduleGrid
            currentRole={currentRole}
            currentUser={currentUser}
            selectedDepartment={selectedDepartment}
            departments={departments}
            departmentSchedules={departmentSchedules}
            staffList={staffList}
            weeklySubmissions={weeklySubmissions}
            workforceRequests={workforceRequests}
            hospitalName={uiSettings.hospitalName}
            onUpdateSchedule={handleUpdateSchedule}
            onAddStaff={handleAddStaff}
            onRemoveStaff={handleRemoveStaff}
            onUpdateStatus={handleUpdateStatus}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            deleteRequests={deleteRequests}
            onRequestDeleteStaff={handleRequestDeleteStaff}
            onApproveDeleteStaff={handleApproveDeleteStaff}
            onRejectDeleteStaff={handleRejectDeleteStaff}
            onUpdateStaff={handleUpdateStaff}
            onRenameMajor={handleRenameMajor}
            enableCellDropdown={enableCellDropdown}
            enableBottomKeypad={enableBottomKeypad}
            onBulkUpdateSchedules={updateCachedSchedules}
            onAddDepartment={handleAddDepartment}
            onSubmitWeeklySchedule={handleSubmitWeeklySchedule}
            onRecallWeeklySchedule={handleRecallWeeklySchedule}
            onCreateWorkforceRequest={handleCreateWorkforceRequest}
            onApproveWorkforceRequest={handleApproveWorkforceRequest}
            onRejectWorkforceRequest={handleRejectWorkforceRequest}
          />
        ) : activeTab === 'WEEKLY_APPROVAL' ? (
          <WeeklyApprovalCenter
            currentUser={currentUser}
            currentRole={currentRole}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            departments={departments}
            departmentSchedules={departmentSchedules}
            staffList={staffList}
            weeklySubmissions={weeklySubmissions}
            hospitalName={uiSettings.hospitalName}
            onReviewWeekly={handleReviewWeeklySchedule}
            onUnlockWeekly={handleUnlockWeeklySchedule}
          />
        ) : activeTab === 'DEPT_STAFF_ADMIN' ? (
          <DepartmentStaffManagement
            currentUser={currentUser}
            currentRole={currentRole}
            departments={departments}
            staffList={staffList}
            departmentSchedules={departmentSchedules}
            onCreateDepartment={handleCreateDepartment}
            onUpdateDepartment={handleUpdateDepartment}
            onToggleDepartmentStatus={handleToggleDepartmentStatus}
            onDeleteDepartment={handleDeleteDepartment}
            onAddStaffFull={handleAddStaffFull}
            onUpdateStaff={handleUpdateStaff}
            onRemoveStaff={handleRemoveStaff}
            onBulkImportStaff={handleBulkImportStaff}
          />
        ) : activeTab === 'DASHBOARD' ? (
          <StatsDashboard
            departmentSchedules={departmentSchedules}
            staffList={staffList}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
            aiReport={aiReport}
            aiLoading={aiLoading}
            onTriggerAI={handleTriggerAI}
            currentRole={currentRole}
          />
        ) : activeTab === 'COMMUNICATION' ? (
          <CommunicationCenter
            currentUser={currentUser!}
            staffList={staffList}
          />
        ) : (
          <AuditHistoryModal
            currentUser={currentUser}
            currentRole={currentRole}
            auditLogs={auditLogs}
            backups={backups}
            onCreateBackup={handleCreateBackup}
            onRestoreBackup={handleRestoreBackup}
          />
        )}
      </main>

      {/* Slide-over Right AI Advisor Sidebar Panel */}
      <AIAdvisor
        isOpen={aiPanelOpen}
        onClose={() => setAiPanelOpen(false)}
        isLoading={aiLoading}
        analysisReport={aiReport}
        onTriggerAnalysis={handleTriggerAI}
      />

      {/* Password Management & Reset Dialog */}
      <PasswordModal
        isOpen={isPasswordModalOpen}
        onClose={() => setIsPasswordModalOpen(false)}
        currentUser={currentUser}
        departments={departments}
        departmentAccounts={departmentAccounts}
        staffList={staffList}
        onSaveDepartmentAccount={(acc) => {
          saveDepartmentAccountToFirestore(acc).catch(err => console.error(err));
        }}
      />

      {/* Custom Confirmation Modal for resetting data */}
      {isResetConfirmOpen && (
        <div id="reset-confirm-modal" className="fixed inset-0 z-50 flex items-center justify-center p-4 his-modal-backdrop animate-fade-in">
          <div className="his-modal-panel max-w-md w-full overflow-hidden animate-scale-up">
            {/* Header */}
            <div className="bg-[#172B4D] text-white px-5 py-4 flex items-center gap-3">
              <div className="p-2 bg-[#DC2626] text-white rounded-lg shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Cấu hình xóa dữ liệu</h3>
                <p className="text-[11px] text-[#CBD5E1] font-medium">BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG BẮC GIANG</p>
              </div>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#172B4D] mb-2">Chọn phạm vi thời gian cần xóa:</label>
                <div className="grid grid-cols-4 gap-1 p-1 bg-[#F1F5F9] rounded-lg border border-[#DCE4EE]">
                  <button
                    type="button"
                    onClick={() => setResetScope('DAY')}
                    className={`px-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      resetScope === 'DAY' ? 'bg-white text-[#172B4D] shadow-xs border border-[#CBD5E1]' : 'text-[#64748B] hover:text-[#172B4D]'
                    }`}
                  >
                    Ngày
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetScope('MONTH')}
                    className={`px-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      resetScope === 'MONTH' ? 'bg-white text-[#172B4D] shadow-xs border border-[#CBD5E1]' : 'text-[#64748B] hover:text-[#172B4D]'
                    }`}
                  >
                    Tháng
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetScope('YEAR')}
                    className={`px-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      resetScope === 'YEAR' ? 'bg-white text-[#172B4D] shadow-xs border border-[#CBD5E1]' : 'text-[#64748B] hover:text-[#172B4D]'
                    }`}
                  >
                    Năm
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetScope('ALL')}
                    className={`px-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      resetScope === 'ALL' ? 'bg-white text-[#DC2626] shadow-xs border border-[#FECACA]' : 'text-[#64748B] hover:text-[#172B4D]'
                    }`}
                  >
                    Toàn bộ
                  </button>
                </div>
              </div>

              {/* Dynamic input based on selection */}
              {resetScope === 'DAY' && (
                <div className="animate-fade-in space-y-1.5">
                  <label className="block text-xs font-bold text-[#172B4D]">Chọn ngày cụ thể cần xóa:</label>
                  <input
                    type="date"
                    value={resetDate}
                    onChange={(e) => setResetDate(e.target.value)}
                    className="his-input w-full px-3 py-2 text-xs"
                  />
                  <p className="text-[11px] text-[#64748B]">Chỉ xóa dữ liệu phân ca của riêng ngày đã chọn.</p>
                </div>
              )}

              {resetScope === 'MONTH' && (
                <div className="animate-fade-in space-y-1.5">
                  <label className="block text-xs font-bold text-[#172B4D]">Chọn tháng cần xóa:</label>
                  <input
                    type="month"
                    value={resetMonth}
                    onChange={(e) => setResetMonth(e.target.value)}
                    className="his-input w-full px-3 py-2 text-xs"
                  />
                  <p className="text-[11px] text-[#64748B]">Toàn bộ lịch làm việc của tháng này sẽ được đưa về trạng thái Bản nháp trống.</p>
                </div>
              )}

              {resetScope === 'YEAR' && (
                <div className="animate-fade-in space-y-1.5">
                  <label className="block text-xs font-bold text-[#172B4D]">Chọn năm cần xóa:</label>
                  <select
                    value={resetYear}
                    onChange={(e) => setResetYear(e.target.value)}
                    className="his-select w-full px-3 py-2 text-xs"
                  >
                    {[2024, 2025, 2026, 2027, 2028, 2029, 2030].map(y => (
                      <option key={y} value={String(y)}>Năm {y}</option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[#64748B]">Toàn bộ lịch làm việc của năm này sẽ được đưa về trạng thái Bản nháp trống.</p>
                </div>
              )}

              {resetScope === 'ALL' && (
                <div className="animate-fade-in bg-[#FEF2F2] p-3 rounded-lg border border-[#FECACA] space-y-1.5">
                  <p className="text-xs text-[#991B1B] leading-relaxed font-semibold">
                    Bạn đang chọn xóa TOÀN BỘ dữ liệu trên hệ thống:
                  </p>
                  <ul className="text-[11px] text-[#B91C1C] space-y-1 pl-4 list-disc">
                    <li>Đưa mọi ca làm việc của tất cả nhân sự về trạng thái Trống.</li>
                    <li>Đưa tất cả bảng phân ca về trạng thái Bản Nháp.</li>
                    <li>Gỡ bỏ tất cả các chỉ đạo, thông báo &amp; phản hồi liên quan.</li>
                    <li>Vẫn giữ nguyên danh sách cán bộ nhân sự để tái sử dụng.</li>
                  </ul>
                </div>
              )}

              <div className="text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] p-3 rounded-lg border border-[#FECACA] leading-relaxed flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                <span>Cảnh báo: Hành động xóa dữ liệu này không thể hoàn tác. Vui lòng cân nhắc kỹ trước khi xác nhận.</span>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="bg-[#F8FAFC] border-t border-[#DCE4EE] px-5 py-3 flex items-center justify-end gap-2.5">
              <button
                id="btn-cancel-reset"
                onClick={() => setIsResetConfirmOpen(false)}
                className="his-btn his-btn-secondary px-4 py-1.5 text-xs"
              >
                Hủy bỏ
              </button>
              <button
                id="btn-confirm-reset"
                onClick={executeResetData}
                className="his-btn his-btn-danger px-4 py-1.5 text-xs"
              >
                <Trash className="w-3.5 h-3.5" />
                <span>Xác nhận xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto-dismiss Toast Notification */}
      {successToast && (
        <div
          id="toast-success-reset"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-[#172B4D] text-white py-3 px-4 rounded-xl shadow-xl border border-[#0F213E] max-w-sm animate-fade-in-slide-up"
        >
          <div className="p-1.5 bg-[#16A34A] rounded-lg shrink-0">
            <CheckCircle className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1">
            <p className="text-xs font-semibold leading-normal">{successToast}</p>
          </div>
          <button
            id="btn-close-toast"
            onClick={() => setSuccessToast(null)}
            className="text-[#CBD5E1] hover:text-white rounded p-1 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <footer className="bg-white border-t border-[#DCE4EE] mt-10 py-5">
        <div className="max-w-7xl mx-auto px-4 text-center text-xs text-[#64748B] font-medium">
          <p>© 2026 - Bản quyền thuộc Bệnh Viện Sông Thương Bắc Giang. Bộ quản lý nhân sự số hóa Phòng Điều Dưỡng.</p>
        </div>
      </footer>
    </div>
  );
}
