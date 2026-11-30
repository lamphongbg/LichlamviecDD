export type Role = 'CHIEF_NURSE' | 'HEAD_OF_NURSING' | 'ADMIN' | 'STAFF';

export type Department = string;

export type ScheduleCode = 
  | 'X'   // Làm cả ngày (1.0)
  | 'X/2' // Làm nửa ngày (0.5)
  | 'S'   // Làm nửa ngày sáng (0.5)
  | 'C'   // Làm nửa ngày chiều (0.5)
  | 'Đ'   // Trực đêm (1.0)
  | 'T'   // Trực 24h (1.0)
  | '0'   // Nghỉ cả ngày (0.0)
  | 'O'   // Nghỉ cả ngày (alternative 'O', 0.0)
  | 'H'   // Đi học (0.0 but trackable)
  | 'KL'  // Nghỉ không lương (0.0)
  | 'TS'  // Nghỉ thai sản (0.0)
  | 'P'   // Nghỉ phép (0.0 but tracks in leave stats)
  | '';   // Chưa đăng ký

export interface Staff {
  id: string;
  name: string;
  gender: 'Nam' | 'Nữ';
  major: string; // CNĐĐ, CĐĐĐ, ĐDTC, YSĐK, CĐPHCN, TSCT, etc.
  isChief?: boolean; // Highlighted pink in the spreadsheet (Chief Nurse)
  employeeCode?: string;
  position?: string;
  phone?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  updatedAt?: string;
}

export interface DepartmentRecord {
  id: string;
  name: string;
  code: string;
  description?: string;
  status: 'ACTIVE' | 'PAUSED';
  isNursingOffice?: boolean;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface DepartmentAccountRecord {
  accountId: string;
  departmentName: string;
  role: 'CHIEF_NURSE' | 'HEAD_OF_NURSING' | 'ADMIN';
  displayName: string;
  password: string;
  status: 'ACTIVE' | 'PAUSED';
  updatedAt?: string;
}

export type DaySchedule = Record<string, ScheduleCode>; // key: "01" -> "31"

export interface StaffSchedule {
  staffId: string;
  schedule: DaySchedule;
  notes?: string;
}

export interface DepartmentSchedule {
  department: Department;
  month: string; // "2026-03"
  schedules: StaffSchedule[];
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  updatedAt: string;
  feedback?: string; // Feedback from Trưởng phòng điều dưỡng
}

export type WeeklySubmissionStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REVISION_REQUESTED'
  | 'REJECTED';

export interface WeeklyUnlockRecord {
  unlockedBy: string;
  unlockedByRole: Role;
  unlockedAt: string;
  reason: string;
}

export interface WeeklySubmission {
  id: string; // `${year}-W${weekNumber}_${deptIdSafe}`
  weekKey: string; // `${year}-W${weekNumber}`
  weekNumber: number;
  year: number;
  month: string; // Primary display month "YYYY-MM"
  rangeStr: string; // "30/11 - 06/12"
  department: Department;
  status: WeeklySubmissionStatus;
  submittedBy?: string;
  submittedByUsername?: string;
  submittedAt?: string;
  recalledAt?: string;
  reviewedBy?: string;
  reviewedByRole?: Role;
  reviewedAt?: string;
  feedback?: string;
  revisionReason?: string;
  submittedSnapshot?: StaffSchedule[];
  unlockHistory?: WeeklyUnlockRecord[];
  updatedAt: string;
}

export type WorkforceRequestType = 'ADD' | 'REDUCE';
export type WorkforceRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXECUTED';

export interface WorkforceRequest {
  id: string;
  type: WorkforceRequestType;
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
  status: WorkforceRequestStatus;
  requestedBy: string;
  requestedByUsername: string;
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewFeedback?: string;
  executedAt?: string;
}

export type AuditActionType =
  | 'DEPT_CREATE'
  | 'DEPT_UPDATE'
  | 'DEPT_TOGGLE_STATUS'
  | 'DEPT_DELETE'
  | 'STAFF_CREATE'
  | 'STAFF_UPDATE'
  | 'STAFF_TRANSFER'
  | 'STAFF_DELETE'
  | 'STAFF_IMPORT_EXCEL'
  | 'WORKFORCE_REQUEST_CREATE'
  | 'WORKFORCE_REQUEST_APPROVE'
  | 'WORKFORCE_REQUEST_REJECT'
  | 'WEEKLY_SUBMIT'
  | 'WEEKLY_RECALL'
  | 'WEEKLY_APPROVE'
  | 'WEEKLY_REQUEST_REVISION'
  | 'WEEKLY_REJECT'
  | 'WEEKLY_UNLOCK'
  | 'ACCOUNT_UPDATE'
  | 'BACKUP_CREATE'
  | 'BACKUP_RESTORE'
  | 'DATA_WIPE';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorUsername: string;
  actorName: string;
  actorRole: Role;
  department?: Department;
  action: AuditActionType;
  actionLabel: string;
  targetType: 'DEPARTMENT' | 'STAFF' | 'WORKFORCE_REQUEST' | 'WEEKLY_SCHEDULE' | 'ACCOUNT' | 'SYSTEM';
  targetId: string;
  targetLabel: string;
  reason?: string;
  beforeData?: string;
  afterData?: string;
}

export interface DataBackupSnapshot {
  id: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  departmentsCount: number;
  staffCount: number;
  schedulesCount: number;
  departments: DepartmentRecord[];
  staffMap: Record<string, Staff[]>;
  schedules: DepartmentSchedule[];
  weeklySubmissions?: WeeklySubmission[];
  workforceRequests?: WorkforceRequest[];
}

export interface ScheduleSummary {
  staffId: string;
  totalWorkdays: number; // calculated day công
  personalLeaves: number; // accumulated P count
  unpaidLeaves: number; // count of KL
  maternityLeaves: number; // count of TS
  studyDays: number; // count of H
}

export interface AppNotification {
  id: string;
  type: 'REMINDER' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'CHANGE';
  title: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  targetRole: Role;
  targetDepartment?: Department;
}

export interface AuthUser {
  username: string;
  role: Role;
  department?: Department;
  fullName: string;
}

export interface DeleteRequest {
  id: string;
  staffId: string;
  staffName: string;
  department: Department;
  requestedBy: string; // e.g. "Điều dưỡng trưởng Khoa Ngoại" or role name etc
  timestamp: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface DirectiveReply {
  id: string;
  senderName: string;
  senderUsername: string;
  content: string;
  timestamp: string;
}

export interface Directive {
  id: string;
  title: string;
  content: string;
  senderName: string; // e.g. "Nguyễn Thanh Hương"
  senderUsername: string; // e.g. "phongdieuduong"
  recipient: 'ALL' | Department; // "ALL" or specific department
  priority: 'NORMAL' | 'URGENT';
  timestamp: string;
  isOpinionRequest?: boolean; // true if this is a request for advice from a Chief Nurse to Trưởng phòng
  replies: DirectiveReply[];
}

export interface ChatMessage {
  id: string;
  senderUsername: string;
  senderName: string;
  senderRole: Role;
  recipientUsername: 'all' | string; // 'all' for general channel, or direct username
  content: string;
  timestamp: string;
  attachment?: {
    name: string;
    type: 'pdf' | 'excel' | 'image' | 'word' | 'any';
    size: string;
    dataUrl?: string;
  };
  reactions?: Record<string, string[]>; // emoji -> list of usernames
}

export interface StatItem {
  id: string;
  label: string;
  value: number;
}

export interface WeeklyStaffStats {
  // Điều dưỡng
  totalNurses: number;
  nurseItems?: StatItem[];
  nurseUni: number;
  nurseCol: number;
  nurseTC: number;

  // Kỹ thuật viên
  totalTechs: number;
  techItems?: StatItem[];
  techCKI: number;
  techUni: number;
  techCol: number;
  techTC: number;

  // Y sỹ + khác
  totalOthers: number;
  otherItems?: StatItem[];
  ysdkCount: number;
  ysyhctCount: number;
  ysrteCount: number;
  cdDuocCount: number;
  cdNHSCount: number;
  holyCount: number;
  khacCount: number;

  // Tổng cộng toàn viện
  totalStaffs: number;

  // Custom flag
  isCustom?: boolean;
}

export interface GlobalUISettings {
  bgType: 'color' | 'gradient' | 'image';
  bgColorClass: string;
  bgGradientClass: string;
  bgImageUrl: string;
  bgOpacity: number;
  bgBlur: number;
  logoType: string;
  customLogoUrl: string;
  hospitalName: string;
  appTitle: string;
  appSubtitle: string;
  enableCellDropdown: boolean;
  enableBottomKeypad: boolean;
  updatedAt?: string;
  updatedBy?: string;
}
