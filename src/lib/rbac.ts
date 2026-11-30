import { AuthUser, Department, Role, WeeklySubmissionStatus } from '../types';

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
