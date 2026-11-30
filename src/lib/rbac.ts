import {
  AuthUser,
  Department,
  DepartmentAccountRecord,
  DepartmentRecord,
  Role,
  Staff,
  WeeklySubmissionStatus
} from '../types';

export function normalizeDeptAccountId(deptName: string): string {
  const lower = deptName.trim().toLowerCase();
  if (lower === 'nội - nhi' || lower === 'noi - nhi') return 'noinhi';
  if (lower === 'ngoại' || lower === 'ngoai') return 'ngoai';
  if (lower === 'yhct - phcn') return 'yhct';
  if (lower === 'lck') return 'lck';
  if (lower === 'phòng điều dưỡng' || lower === 'phong dieu duong') return 'phongdieuduong';

  const ascii = lower
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return ascii ? `dept_${ascii}` : `dept_${Date.now()}`;
}

export function isAdminRole(role?: Role | null): boolean {
  return role === 'ADMIN';
}

export function isHeadOfNursingRole(role?: Role | null): boolean {
  return role === 'HEAD_OF_NURSING';
}

export function isChiefNurseRole(role?: Role | null): boolean {
  return role === 'CHIEF_NURSE';
}

export function canManageDepartments(user: AuthUser | null, activeRole?: Role): boolean {
  if (!user) return false;
  return user.role === 'ADMIN' && (activeRole ? activeRole === 'ADMIN' : true);
}

export function canDeleteDepartment(user: AuthUser | null, activeRole?: Role): boolean {
  if (!user) return false;
  return user.role === 'ADMIN' && (activeRole ? activeRole === 'ADMIN' : true);
}

export function canManageDepartmentAccounts(user: AuthUser | null, activeRole?: Role): boolean {
  if (!user) return false;
  return user.role === 'ADMIN' && (activeRole ? activeRole === 'ADMIN' : true);
}

export function canEditStaffDirect(user: AuthUser | null, activeRole?: Role): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'HEAD_OF_NURSING' && (!activeRole || activeRole === 'HEAD_OF_NURSING')) {
    return true;
  }
  return false;
}

export function canImportStaffExcel(user: AuthUser | null, activeRole?: Role): boolean {
  if (!user) return false;
  return user.role === 'ADMIN' && (!activeRole || activeRole === 'ADMIN');
}

export function canWipeSystemData(user: AuthUser | null): boolean {
  return user?.role === 'ADMIN';
}

export function canManageBackups(user: AuthUser | null): boolean {
  return user?.role === 'ADMIN';
}

export function canViewAllAuditLogs(user: AuthUser | null, activeRole?: Role): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN') return !activeRole || activeRole === 'ADMIN' || activeRole === 'HEAD_OF_NURSING';
  return user.role === 'HEAD_OF_NURSING';
}

export function canReviewWeeklySchedule(user: AuthUser | null, activeRole?: Role): boolean {
  if (!user) return false;
  const effRole = user.role === 'ADMIN' && activeRole ? activeRole : user.role;
  return effRole === 'ADMIN' || effRole === 'HEAD_OF_NURSING';
}

export function canUnlockApprovedSchedule(user: AuthUser | null, activeRole?: Role): boolean {
  return canReviewWeeklySchedule(user, activeRole);
}

export function canReviewWorkforceChange(user: AuthUser | null, activeRole?: Role): boolean {
  return canReviewWeeklySchedule(user, activeRole);
}

export function canAccessDepartment(user: AuthUser | null, targetDept: Department, activeRole?: Role): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN') {
    if (activeRole === 'CHIEF_NURSE') return true; // Admin simulating views
    return true;
  }
  if (user.role === 'HEAD_OF_NURSING') {
    return true;
  }
  if (user.role === 'CHIEF_NURSE' || user.role === 'STAFF') {
    return user.department === targetDept;
  }
  return false;
}

export function getEffectiveDepartmentScope(user: AuthUser | null, selectedDept: Department, activeRole?: Role): Department | 'ALL' {
  if (!user) return selectedDept;
  if (user.role === 'CHIEF_NURSE') {
    return user.department || selectedDept;
  }
  if (user.role === 'ADMIN' && activeRole === 'CHIEF_NURSE') {
    return selectedDept;
  }
  return 'ALL';
}

export function canEditCellByWeeklyStatus(
  user: AuthUser | null,
  activeRole: Role,
  targetDept: Department,
  deptMonthStatus: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED',
  weeklyStatus?: WeeklySubmissionStatus,
  deptActiveStatus?: 'ACTIVE' | 'PAUSED'
): boolean {
  if (!user) return false;
  if (!canAccessDepartment(user, targetDept, activeRole)) return false;

  // Paused departments cannot receive edits from Chief Nurse or Head of Nursing; Admin retains emergency override
  if (deptActiveStatus === 'PAUSED' && activeRole !== 'ADMIN') {
    return false;
  }

  if (activeRole === 'ADMIN') {
    return true;
  }

  // If a specific week submission exists, enforce weekly lock state
  if (weeklyStatus) {
    if (weeklyStatus === 'APPROVED') {
      return false; // Locked until explicitly unlocked with audit reason
    }
    if (weeklyStatus === 'SUBMITTED') {
      return activeRole === 'HEAD_OF_NURSING';
    }
    return activeRole === 'CHIEF_NURSE' || activeRole === 'HEAD_OF_NURSING';
  }

  // Fallback to monthly schedule status
  if (activeRole === 'HEAD_OF_NURSING') {
    return deptMonthStatus !== 'APPROVED';
  }
  if (activeRole === 'CHIEF_NURSE') {
    return deptMonthStatus === 'DRAFT' || deptMonthStatus === 'REJECTED';
  }
  return false;
}

export function assertPermission(allowed: boolean, message: string): void {
  if (!allowed) {
    throw new Error(message);
  }
}

const isGenericLeaderTitle = (name?: string): boolean => {
  if (!name) return true;
  const lower = name.trim().toLowerCase();
  return (
    lower.startsWith('đd trưởng') ||
    lower.startsWith('điều dưỡng trưởng') ||
    lower === 'trưởng phòng điều dưỡng' ||
    lower === 'trưởng phòng'
  );
};

export function findNursingOfficeDeptName(
  staffList?: Record<string, Staff[]>,
  departmentRecords?: DepartmentRecord[]
): string | undefined {
  const fromRec = departmentRecords?.find(
    (d) => d.isNursingOffice || normalizeDeptAccountId(d.name) === 'phongdieuduong'
  );
  if (fromRec) return fromRec.name;
  if (staffList) {
    return Object.keys(staffList).find(
      (k) => normalizeDeptAccountId(k) === 'phongdieuduong'
    );
  }
  return undefined;
}

export function findActiveChiefInDepartment(
  deptName: string,
  staffList?: Record<string, Staff[]>
): Staff | undefined {
  if (!staffList || !deptName) return undefined;
  const list =
    staffList[deptName] ||
    Object.entries(staffList).find(
      ([k]) =>
        k.trim().toLowerCase() === deptName.trim().toLowerCase() ||
        normalizeDeptAccountId(k) === normalizeDeptAccountId(deptName)
    )?.[1];
  if (!Array.isArray(list) || list.length === 0) return undefined;

  const active = list.filter((s) => s.status !== 'INACTIVE');
  const flagged = active.find((s) => s.isChief);
  if (flagged) return flagged;

  return active.find((s) => {
    const pos = (s.position || '').trim().toLowerCase();
    return (
      pos.includes('trưởng phòng') ||
      pos.includes('trưởng khoa') ||
      pos.includes('đd trưởng') ||
      pos.includes('điều dưỡng trưởng')
    );
  });
}

export function resolveAuthorizedUserName(params: {
  role: Role;
  department?: Department;
  username?: string;
  fallbackName?: string;
  staffList?: Record<string, Staff[]>;
  departmentRecords?: DepartmentRecord[];
  departmentAccounts?: DepartmentAccountRecord[];
  accountNames?: Record<string, string>;
}): string {
  const {
    role,
    department,
    username,
    fallbackName,
    staffList,
    departmentRecords,
    departmentAccounts,
    accountNames
  } = params;

  const getAccountCustomName = (accountId: string): string => {
    const fromAcc = departmentAccounts?.find((a) => a.accountId === accountId)?.displayName;
    if (fromAcc && !isGenericLeaderTitle(fromAcc)) return fromAcc;
    const fromMap = accountNames?.[accountId];
    if (fromMap && !isGenericLeaderTitle(fromMap)) return fromMap;
    return '';
  };

  if (role === 'ADMIN') {
    const custom = getAccountCustomName('admin');
    if (custom && !custom.includes('Quản trị viên')) return custom;
    if (fallbackName && !fallbackName.includes('Quản trị viên')) return fallbackName;
    return 'Quản trị viên Hệ thống';
  }

  if (role === 'STAFF') {
    if (staffList && username) {
      const deptStaff = department ? staffList[department] || [] : [];
      const foundInDept = deptStaff.find((s) => s.id === username);
      if (foundInDept?.name) return foundInDept.name;
      for (const list of Object.values(staffList)) {
        const found = Array.isArray(list) ? list.find((s) => s.id === username) : undefined;
        if (found?.name) return found.name;
      }
    }
    return fallbackName || 'Nhân viên y tế';
  }

  if (role === 'HEAD_OF_NURSING') {
    const officeDept = findNursingOfficeDeptName(staffList, departmentRecords) || 'Phòng Điều Dưỡng';
    const chief = findActiveChiefInDepartment(officeDept, staffList);
    if (chief?.name) return chief.name;

    const officeList = staffList?.[officeDept];
    if (Array.isArray(officeList) && officeList.length > 0) {
      const custom = getAccountCustomName('phongdieuduong');
      if (
        custom &&
        officeList.some(
          (s) => s.status !== 'INACTIVE' && s.name.trim().toLowerCase() === custom.trim().toLowerCase()
        )
      ) {
        return custom;
      }
      return 'Trưởng phòng Điều dưỡng';
    }

    return getAccountCustomName('phongdieuduong') || fallbackName || 'Nguyễn Thanh Hương';
  }

  const dept = department || 'Nội - Nhi';
  const accountId = normalizeDeptAccountId(dept);
  const chief = findActiveChiefInDepartment(dept, staffList);
  if (chief?.name) return chief.name;

  const deptList =
    staffList?.[dept] ||
    (staffList
      ? Object.entries(staffList).find(([k]) => normalizeDeptAccountId(k) === accountId)?.[1]
      : undefined);

  if (Array.isArray(deptList) && deptList.length > 0) {
    const custom = getAccountCustomName(accountId);
    if (
      custom &&
      deptList.some(
        (s) => s.status !== 'INACTIVE' && s.name.trim().toLowerCase() === custom.trim().toLowerCase()
      )
    ) {
      return custom;
    }
    return `Điều dưỡng Trưởng ${dept}`;
  }

  const custom = getAccountCustomName(accountId);
  if (custom) return custom;
  if (fallbackName && !isGenericLeaderTitle(fallbackName)) return fallbackName;

  return `Điều dưỡng Trưởng ${dept}`;
}
