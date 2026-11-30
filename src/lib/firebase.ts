import { initializeApp } from 'firebase/app';
import { 
  getFirestore,
  collection, 
  doc, 
  setDoc, 
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot, 
  updateDoc, 
  deleteDoc,
  writeBatch
} from 'firebase/firestore';
import {
  DepartmentSchedule,
  Staff,
  AppNotification,
  DeleteRequest,
  Directive,
  ChatMessage,
  DirectiveReply,
  GlobalUISettings,
  DepartmentRecord,
  DepartmentAccountRecord,
  WeeklySubmission,
  WorkforceRequest,
  AuditLogEntry,
  DataBackupSnapshot
} from '../types';
import { getInitialDepartmentSchedules, INITIAL_STAFF } from '../initialData';
import { normalizeDeptAccountId } from './rbac';

const firebaseConfig = {
  projectId: "gen-lang-client-0809150444",
  appId: "1:284328229401:web:0b4edc4a88f9ceb9ea8888",
  apiKey: "AIzaSyBGL0WEn3vuqtLbnR8KO0QkH9AuT8Ekx-g",
  authDomain: "gen-lang-client-0809150444.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-ngklchlmviciudng-d35a0f68-c6c6-47d7-bcb9-2c9024244576",
  storageBucket: "gen-lang-client-0809150444.firebasestorage.app",
  messagingSenderId: "284328229401",
  measurementId: ""
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firestore with specific database ID
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId || '(default)');

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  };
}

export function logFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: null,
      email: null,
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
    }
  }
}
testConnection();

// Helper to sanitize undefined values recursively for Firestore compatibility
function sanitizeForFirestore(obj: any): any {
  if (obj === undefined) {
    return null;
  }
  if (obj === null) {
    return null;
  }
  if (Array.isArray(obj)) {
    return obj.map(sanitizeForFirestore);
  }
  if (typeof obj === 'object') {
    const clean: any = {};
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const val = obj[key];
        if (val !== undefined) {
          clean[key] = sanitizeForFirestore(val);
        }
      }
    }
    return clean;
  }
  return obj;
}

export function buildDeptCode(name: string): string {
  const trimmed = name.trim();
  if (trimmed === 'Nội - Nhi') return 'NN';
  if (trimmed === 'Ngoại') return 'NG';
  if (trimmed === 'YHCT - PHCN') return 'YHCT';
  if (trimmed === 'LCK') return 'LCK';
  if (trimmed === 'Phòng Điều Dưỡng') return 'PDD';
  const words = trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 1) return words[0].substring(0, 6).toUpperCase();
  return words.map(w => w[0]).join('').toUpperCase().substring(0, 8);
}

// Helper to seed initial data ONLY ONCE on a brand-new empty Firestore database
export async function seedInitialDataIfEmpty() {
  try {
    const seedMetaRef = doc(db, 'appSettings', 'seedMeta');
    const seedMetaSnap = await getDoc(seedMetaRef);
    if (seedMetaSnap.exists() && seedMetaSnap.data()?.initialized === true) {
      return;
    }

    const schedulesSnap = await getDocs(collection(db, 'schedules'));
    const staffSnap = await getDocs(collection(db, 'staff'));

    // If database already contains real schedules or staff from prior usage, mark initialized and do NOT inject sample data
    if (!schedulesSnap.empty || !staffSnap.empty) {
      await setDoc(seedMetaRef, { initialized: true, seededAt: new Date().toISOString() });
      return;
    }

    if (schedulesSnap.empty) {
      const defaultSchedules = getInitialDepartmentSchedules();
      const batch = writeBatch(db);
      defaultSchedules.forEach(schedule => {
        const docId = `${schedule.month}_${schedule.department.replace(/\//g, '-')}`;
        const ref = doc(db, 'schedules', docId);
        batch.set(ref, sanitizeForFirestore(schedule));
      });
      await batch.commit();
    }

    if (staffSnap.empty) {
      const batch = writeBatch(db);
      Object.entries(INITIAL_STAFF).forEach(([dept, staffs]) => {
        const ref = doc(db, 'staff', dept.replace(/\//g, '-'));
        batch.set(ref, sanitizeForFirestore({ department: dept, list: staffs }));
      });
      await batch.commit();
    }

    const statusesSnap = await getDocs(collection(db, 'memberStatuses'));
    if (statusesSnap.empty) {
      const defaultStatuses: Record<string, string> = {
        admin: '🟢 Đang trực ban',
        phongdieuduong: '🟢 Đang trực ban',
        noinhi: '🟡 Đang đi buồng bệnh',
        ngoai: '🔴 Trong phòng mổ / Giao ban',
        yhct: '🟢 Đang trực ban',
        lck: '⚪ Ngoại tuyến (Nghỉ ca)'
      };
      const batch = writeBatch(db);
      Object.entries(defaultStatuses).forEach(([user, status]) => {
        const ref = doc(db, 'memberStatuses', user);
        batch.set(ref, sanitizeForFirestore({ username: user, status }));
      });
      await batch.commit();
    }

    await setDoc(seedMetaRef, { initialized: true, seededAt: new Date().toISOString() });
  } catch (error) {
    console.error('Error seeding initial Firestore data:', error);
  }
}

// REAL-TIME SUBSCRIPTION UTILITIES

// 1. Department Schedules Sync
export function subscribeToSchedules(onUpdate: (schedules: DepartmentSchedule[]) => void) {
  return onSnapshot(collection(db, 'schedules'), (snapshot) => {
    const schedules: DepartmentSchedule[] = [];
    snapshot.forEach((docSnap) => {
      schedules.push(docSnap.data() as DepartmentSchedule);
    });
    onUpdate(schedules);
  }, (error) => {
    console.error('Firestore schedules subscription error:', error);
  });
}

export async function saveScheduleToFirestore(schedule: DepartmentSchedule) {
  const docId = `${schedule.month}_${schedule.department.replace(/\//g, '-')}`;
  await setDoc(doc(db, 'schedules', docId), sanitizeForFirestore(schedule));
}

export async function deleteScheduleFromFirestore(month: string, department: string) {
  const docId = `${month}_${department.replace(/\//g, '-')}`;
  await deleteDoc(doc(db, 'schedules', docId));
}

// 2. Staff List Sync
export function subscribeToStaff(onUpdate: (staffMap: Record<string, Staff[]>) => void) {
  return onSnapshot(collection(db, 'staff'), (snapshot) => {
    const staffMap: Record<string, Staff[]> = {};
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.department && Array.isArray(data.list)) {
        staffMap[data.department] = data.list;
      }
    });
    onUpdate(staffMap);
  }, (error) => {
    console.error('Firestore staff subscription error:', error);
  });
}

export async function saveStaffToFirestore(department: string, list: Staff[]) {
  const docId = department.replace(/\//g, '-');
  await setDoc(doc(db, 'staff', docId), sanitizeForFirestore({ department, list }));
}

export async function deleteStaffDeptFromFirestore(department: string) {
  const docId = department.replace(/\//g, '-');
  await deleteDoc(doc(db, 'staff', docId));
}

// 3. Notifications Sync
export function subscribeToNotifications(onUpdate: (notifications: AppNotification[]) => void) {
  return onSnapshot(collection(db, 'notifications'), (snapshot) => {
    const notifs: AppNotification[] = [];
    snapshot.forEach((docSnap) => {
      notifs.push(docSnap.data() as AppNotification);
    });
    notifs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    onUpdate(notifs);
  }, (error) => {
    console.error('Firestore notifications subscription error:', error);
  });
}

export async function addNotificationToFirestore(notif: AppNotification) {
  await setDoc(doc(db, 'notifications', notif.id), sanitizeForFirestore(notif));
}

export async function markNotificationReadInFirestore(id: string) {
  const ref = doc(db, 'notifications', id);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await updateDoc(ref, { isRead: true });
  }
}

export async function deleteNotificationFromFirestore(id: string) {
  await deleteDoc(doc(db, 'notifications', id));
}

// 4. Delete Requests Sync
export function subscribeToDeleteRequests(onUpdate: (requests: DeleteRequest[]) => void) {
  return onSnapshot(collection(db, 'deleteRequests'), (snapshot) => {
    const reqs: DeleteRequest[] = [];
    snapshot.forEach((docSnap) => {
      reqs.push(docSnap.data() as DeleteRequest);
    });
    onUpdate(reqs);
  }, (error) => {
    console.error('Firestore deleteRequests subscription error:', error);
  });
}

export async function addDeleteRequestToFirestore(req: DeleteRequest) {
  await setDoc(doc(db, 'deleteRequests', req.id), sanitizeForFirestore(req));
}

export async function removeDeleteRequestFromFirestore(id: string) {
  await deleteDoc(doc(db, 'deleteRequests', id));
}

// 5. Directives Sync
export function subscribeToDirectives(onUpdate: (directives: Directive[]) => void) {
  return onSnapshot(collection(db, 'directives'), (snapshot) => {
    const dirs: Directive[] = [];
    snapshot.forEach((docSnap) => {
      dirs.push(docSnap.data() as Directive);
    });
    dirs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    onUpdate(dirs);
  }, (error) => {
    console.error('Firestore directives subscription error:', error);
  });
}

export async function addDirectiveToFirestore(dir: Directive) {
  await setDoc(doc(db, 'directives', dir.id), sanitizeForFirestore(dir));
}

export async function deleteDirectiveFromFirestore(id: string) {
  await deleteDoc(doc(db, 'directives', id));
}

export async function addDirectiveReplyToFirestore(directiveId: string, reply: DirectiveReply) {
  const ref = doc(db, 'directives', directiveId);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const dir = snap.data() as Directive;
    const updatedReplies = [...dir.replies, reply];
    await updateDoc(ref, sanitizeForFirestore({ replies: updatedReplies }));
  }
}

// 6. Chat Messages Sync
export function subscribeToChat(onUpdate: (messages: ChatMessage[]) => void) {
  return onSnapshot(collection(db, 'chat'), (snapshot) => {
    const messages: ChatMessage[] = [];
    snapshot.forEach((docSnap) => {
      messages.push(docSnap.data() as ChatMessage);
    });
    messages.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
    onUpdate(messages);
  }, (error) => {
    console.error('Firestore chat subscription error:', error);
  });
}

export async function addChatMessageToFirestore(msg: ChatMessage) {
  await setDoc(doc(db, 'chat', msg.id), sanitizeForFirestore(msg));
}

export async function deleteChatMessageFromFirestore(id: string) {
  await deleteDoc(doc(db, 'chat', id));
}

export async function clearChatHistoryFromFirestore(recipientUsername?: string, currentUserUsername?: string) {
  const snap = await getDocs(collection(db, 'chat'));
  const batch = writeBatch(db);
  let count = 0;
  snap.forEach((docSnap) => {
    const data = docSnap.data() as ChatMessage;
    if (!recipientUsername) {
      batch.delete(docSnap.ref);
      count++;
    } else if (recipientUsername === 'all') {
      if (data.recipientUsername === 'all') {
        batch.delete(docSnap.ref);
        count++;
      }
    } else if (recipientUsername === 'leadership') {
      if (data.recipientUsername === 'leadership') {
        batch.delete(docSnap.ref);
        count++;
      }
    } else {
      const isDM = (data.senderUsername === currentUserUsername && data.recipientUsername === recipientUsername) ||
                   (data.senderUsername === recipientUsername && data.recipientUsername === currentUserUsername);
      if (isDM) {
        batch.delete(docSnap.ref);
        count++;
      }
    }
  });
  if (count > 0) {
    await batch.commit();
  }
}

export async function autoCleanupOldChatMessages(maxDays = 7) {
  const snap = await getDocs(collection(db, 'chat'));
  const batch = writeBatch(db);
  const cutoffTime = Date.now() - maxDays * 24 * 60 * 60 * 1000;
  let count = 0;
  snap.forEach((docSnap) => {
    const data = docSnap.data() as ChatMessage;
    if (data.timestamp) {
      const msgTime = new Date(data.timestamp).getTime();
      if (msgTime < cutoffTime) {
        batch.delete(docSnap.ref);
        count++;
      }
    }
  });
  if (count > 0) {
    await batch.commit();
  }
  return count;
}

export async function addChatMessageReactionToFirestore(messageId: string, username: string, emoji: string) {
  const ref = doc(db, 'chat', messageId);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const msg = snap.data() as ChatMessage;
    const reactions = msg.reactions || {};
    const userList = reactions[emoji] || [];
    let updatedList: string[];
    if (userList.includes(username)) {
      updatedList = userList.filter(u => u !== username);
    } else {
      updatedList = [...userList, username];
    }
    const updatedReactions = { ...reactions, [emoji]: updatedList };
    if (updatedList.length === 0) {
      delete updatedReactions[emoji];
    }
    await updateDoc(ref, sanitizeForFirestore({ reactions: updatedReactions }));
  }
}

// 7. Member Statuses Sync
export function subscribeToMemberStatuses(onUpdate: (statuses: Record<string, string>) => void) {
  return onSnapshot(collection(db, 'memberStatuses'), (snapshot) => {
    const statuses: Record<string, string> = {};
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (data.username && data.status) {
        statuses[data.username] = data.status;
      }
    });
    onUpdate(statuses);
  }, (error) => {
    console.error('Firestore memberStatuses subscription error:', error);
  });
}

export async function updateMemberStatusInFirestore(username: string, status: string) {
  await setDoc(doc(db, 'memberStatuses', username), sanitizeForFirestore({ username, status }));
}

// 8. Global Admin UI & Theme Configuration Sync (Cross-browser / Cross-device)
const UI_CONFIG_COLLECTION = 'appSettings';
const UI_CONFIG_DOC_ID = 'uiConfig';

export const DEFAULT_UI_SETTINGS: GlobalUISettings = {
  bgType: 'color',
  bgColorClass: 'bg-white border-b border-[#DCE4EE] text-[#172B4D]',
  bgGradientClass: 'bg-gradient-to-r from-[#EFF6FF] via-[#F0FDFA] to-[#ECFDF5] border-b border-[#BFDBFE] text-[#172B4D]',
  bgImageUrl: 'https://images.unsplash.com/photo-1557683316-973673baf926?auto=format&fit=crop&q=80&w=1200',
  bgOpacity: 55,
  bgBlur: 1,
  logoType: 'spreadsheet',
  customLogoUrl: '',
  hospitalName: 'BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG',
  appTitle: 'QUẢN LÝ ĐIỀU DƯỠNG SÔNG THƯƠNG',
  appSubtitle: 'Bảng Đăng Ký Nhân Lực Làm Việc Hàng Tuần',
  enableCellDropdown: true,
  enableBottomKeypad: true
};

export function hasLocalCustomUISettings(): boolean {
  try {
    const keys = [
      'header_bg_type',
      'header_bg_color_class',
      'header_bg_gradient_class',
      'header_bg_image_url',
      'header_bg_opacity',
      'header_bg_blur',
      'header_logo_type',
      'header_custom_logo_url',
      'header_hospital_name',
      'header_app_title',
      'header_app_subtitle',
      'config_enable_cell_dropdown',
      'config_enable_bottom_keypad'
    ];
    return keys.some((k) => localStorage.getItem(k) !== null);
  } catch {
    return false;
  }
}

export function getLocalUISettingsSnapshot(): GlobalUISettings {
  try {
    const bgTypeRaw = localStorage.getItem('header_bg_type');
    const bgType: 'color' | 'gradient' | 'image' =
      bgTypeRaw === 'gradient' || bgTypeRaw === 'image' ? bgTypeRaw : DEFAULT_UI_SETTINGS.bgType;

    const opacityRaw = localStorage.getItem('header_bg_opacity');
    const bgOpacity = opacityRaw !== null && !Number.isNaN(parseInt(opacityRaw, 10))
      ? parseInt(opacityRaw, 10)
      : DEFAULT_UI_SETTINGS.bgOpacity;

    const blurRaw = localStorage.getItem('header_bg_blur');
    const bgBlur = blurRaw !== null && !Number.isNaN(parseInt(blurRaw, 10))
      ? parseInt(blurRaw, 10)
      : DEFAULT_UI_SETTINGS.bgBlur;

    const dropdownRaw = localStorage.getItem('config_enable_cell_dropdown');
    const enableCellDropdown = dropdownRaw === null ? DEFAULT_UI_SETTINGS.enableCellDropdown : dropdownRaw === 'true';

    const keypadRaw = localStorage.getItem('config_enable_bottom_keypad');
    const enableBottomKeypad = keypadRaw === null ? DEFAULT_UI_SETTINGS.enableBottomKeypad : keypadRaw === 'true';

    return {
      bgType,
      bgColorClass: localStorage.getItem('header_bg_color_class') || DEFAULT_UI_SETTINGS.bgColorClass,
      bgGradientClass: localStorage.getItem('header_bg_gradient_class') || DEFAULT_UI_SETTINGS.bgGradientClass,
      bgImageUrl: localStorage.getItem('header_bg_image_url') || DEFAULT_UI_SETTINGS.bgImageUrl,
      bgOpacity,
      bgBlur,
      logoType: localStorage.getItem('header_logo_type') || DEFAULT_UI_SETTINGS.logoType,
      customLogoUrl: localStorage.getItem('header_custom_logo_url') ?? DEFAULT_UI_SETTINGS.customLogoUrl,
      hospitalName: localStorage.getItem('header_hospital_name') ?? DEFAULT_UI_SETTINGS.hospitalName,
      appTitle: localStorage.getItem('header_app_title') ?? DEFAULT_UI_SETTINGS.appTitle,
      appSubtitle: localStorage.getItem('header_app_subtitle') ?? DEFAULT_UI_SETTINGS.appSubtitle,
      enableCellDropdown,
      enableBottomKeypad
    };
  } catch {
    return { ...DEFAULT_UI_SETTINGS };
  }
}

export function cacheUISettingsLocally(settings: GlobalUISettings) {
  try {
    localStorage.setItem('header_bg_type', settings.bgType);
    localStorage.setItem('header_bg_color_class', settings.bgColorClass);
    localStorage.setItem('header_bg_gradient_class', settings.bgGradientClass);
    localStorage.setItem('header_bg_image_url', settings.bgImageUrl);
    localStorage.setItem('header_bg_opacity', String(settings.bgOpacity));
    localStorage.setItem('header_bg_blur', String(settings.bgBlur));
    localStorage.setItem('header_logo_type', settings.logoType);
    localStorage.setItem('header_custom_logo_url', settings.customLogoUrl || '');
    localStorage.setItem('header_hospital_name', settings.hospitalName);
    localStorage.setItem('header_app_title', settings.appTitle);
    localStorage.setItem('header_app_subtitle', settings.appSubtitle);
    localStorage.setItem('config_enable_cell_dropdown', String(settings.enableCellDropdown));
    localStorage.setItem('config_enable_bottom_keypad', String(settings.enableBottomKeypad));
  } catch (err) {
    console.warn('Unable to cache UI settings in localStorage:', err);
  }
}

export function subscribeToUISettings(
  onUpdate: (settings: GlobalUISettings | null) => void,
  onError?: (err: unknown) => void
) {
  const path = `${UI_CONFIG_COLLECTION}/${UI_CONFIG_DOC_ID}`;
  const docRef = doc(db, UI_CONFIG_COLLECTION, UI_CONFIG_DOC_ID);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data() as Partial<GlobalUISettings>;
        const merged: GlobalUISettings = {
          ...DEFAULT_UI_SETTINGS,
          ...data,
          bgOpacity: typeof data.bgOpacity === 'number' ? data.bgOpacity : DEFAULT_UI_SETTINGS.bgOpacity,
          bgBlur: typeof data.bgBlur === 'number' ? data.bgBlur : DEFAULT_UI_SETTINGS.bgBlur,
          enableCellDropdown: typeof data.enableCellDropdown === 'boolean' ? data.enableCellDropdown : DEFAULT_UI_SETTINGS.enableCellDropdown,
          enableBottomKeypad: typeof data.enableBottomKeypad === 'boolean' ? data.enableBottomKeypad : DEFAULT_UI_SETTINGS.enableBottomKeypad,
        };
        onUpdate(merged);
      } else {
        onUpdate(null);
      }
    },
    (error) => {
      logFirestoreError(error, OperationType.GET, path);
      if (onError) onError(error);
    }
  );
}

export async function saveUISettingsToFirestore(settings: GlobalUISettings) {
  const path = `${UI_CONFIG_COLLECTION}/${UI_CONFIG_DOC_ID}`;
  try {
    const payload: GlobalUISettings = {
      ...DEFAULT_UI_SETTINGS,
      ...settings,
      updatedAt: new Date().toISOString()
    };
    await setDoc(doc(db, UI_CONFIG_COLLECTION, UI_CONFIG_DOC_ID), sanitizeForFirestore(payload));
  } catch (error) {
    logFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

// ============================================================================
// 9. DEPARTMENTS MANAGEMENT & ACCOUNT SYNC
// ============================================================================
export function subscribeToDepartments(onUpdate: (depts: DepartmentRecord[]) => void) {
  return onSnapshot(collection(db, 'departments'), (snapshot) => {
    const list: DepartmentRecord[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as DepartmentRecord);
    });
    list.sort((a, b) => {
      if (a.isNursingOffice && !b.isNursingOffice) return -1;
      if (!a.isNursingOffice && b.isNursingOffice) return 1;
      return a.name.localeCompare(b.name, 'vi');
    });
    onUpdate(list);
  }, (error) => {
    console.error('Firestore departments subscription error:', error);
  });
}

export async function saveDepartmentToFirestore(dept: DepartmentRecord) {
  await setDoc(doc(db, 'departments', dept.id), sanitizeForFirestore(dept));
}

export async function deleteDepartmentDocFromFirestore(deptId: string) {
  await deleteDoc(doc(db, 'departments', deptId));
}

// Non-destructive hydration of departments collection from existing staff keys + Phòng Điều Dưỡng
export async function syncDepartmentsFromStaffMap(
  existingDepts: DepartmentRecord[],
  staffMap: Record<string, Staff[]>
): Promise<DepartmentRecord[]> {
  const now = new Date().toISOString();
  const byName = new Map(existingDepts.map(d => [d.name, d]));
  const created: DepartmentRecord[] = [];

  // Ensure Phòng Điều Dưỡng exists unless Admin explicitly deleted it previously
  const nursingOfficeInitFlag = localStorage.getItem('song_thuong_pdd_initialized_v1');
  if (!byName.has('Phòng Điều Dưỡng') && !nursingOfficeInitFlag) {
    const pdd: DepartmentRecord = {
      id: 'dept_phongdieuduong',
      name: 'Phòng Điều Dưỡng',
      code: 'PDD',
      description: 'Phòng Điều dưỡng — Điều phối & Thẩm định lịch làm việc toàn viện',
      status: 'ACTIVE',
      isNursingOffice: true,
      createdAt: now,
      updatedAt: now,
      createdBy: 'system'
    };
    created.push(pdd);
    localStorage.setItem('song_thuong_pdd_initialized_v1', '1');
  }

  Object.keys(staffMap).forEach((deptName) => {
    if (!byName.has(deptName) && !created.some(c => c.name === deptName)) {
      const accountId = normalizeDeptAccountId(deptName);
      created.push({
        id: accountId.startsWith('dept_') ? accountId : `dept_${accountId}`,
        name: deptName,
        code: buildDeptCode(deptName),
        description: deptName === 'Phòng Điều Dưỡng' ? 'Phòng Điều dưỡng bệnh viện' : `Khoa / Bộ phận ${deptName}`,
        status: 'ACTIVE',
        isNursingOffice: deptName === 'Phòng Điều Dưỡng',
        createdAt: now,
        updatedAt: now,
        createdBy: 'system'
      });
    }
  });

  if (created.length > 0) {
    const batch = writeBatch(db);
    created.forEach((d) => {
      batch.set(doc(db, 'departments', d.id), sanitizeForFirestore(d));
    });
    await batch.commit();
  }

  return [...existingDepts, ...created];
}

// Dynamic department accounts & passwords synced across browsers via Firestore + localStorage fallback
export function subscribeToDepartmentAccounts(onUpdate: (accounts: DepartmentAccountRecord[]) => void) {
  return onSnapshot(collection(db, 'departmentAccounts'), (snapshot) => {
    const list: DepartmentAccountRecord[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as DepartmentAccountRecord);
    });
    try {
      localStorage.setItem('song_thuong_dept_accounts_v1', JSON.stringify(list));
    } catch {}
    onUpdate(list);
  }, (error) => {
    console.error('Firestore departmentAccounts subscription error:', error);
  });
}

export async function saveDepartmentAccountToFirestore(acc: DepartmentAccountRecord) {
  await setDoc(doc(db, 'departmentAccounts', acc.accountId), sanitizeForFirestore(acc));
}

export async function deleteDepartmentAccountFromFirestore(accountId: string) {
  await deleteDoc(doc(db, 'departmentAccounts', accountId));
}

// ============================================================================
// 10. WEEKLY SUBMISSIONS & APPROVAL WORKFLOW
// ============================================================================
export function makeWeeklySubmissionId(weekKey: string, department: string): string {
  const safeDept = department.replace(/[\/\s]+/g, '_');
  return `${weekKey}_${safeDept}`;
}

export function subscribeToWeeklySubmissions(onUpdate: (submissions: WeeklySubmission[]) => void) {
  return onSnapshot(collection(db, 'weeklySubmissions'), (snapshot) => {
    const list: WeeklySubmission[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as WeeklySubmission);
    });
    list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    onUpdate(list);
  }, (error) => {
    console.error('Firestore weeklySubmissions subscription error:', error);
  });
}

export async function saveWeeklySubmissionToFirestore(submission: WeeklySubmission) {
  await setDoc(doc(db, 'weeklySubmissions', submission.id), sanitizeForFirestore(submission));
}

export async function deleteWeeklySubmissionFromFirestore(id: string) {
  await deleteDoc(doc(db, 'weeklySubmissions', id));
}

// ============================================================================
// 11. WORKFORCE CHANGE REQUESTS
// ============================================================================
export function subscribeToWorkforceRequests(onUpdate: (requests: WorkforceRequest[]) => void) {
  return onSnapshot(collection(db, 'workforceRequests'), (snapshot) => {
    const list: WorkforceRequest[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as WorkforceRequest);
    });
    list.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
    onUpdate(list);
  }, (error) => {
    console.error('Firestore workforceRequests subscription error:', error);
  });
}

export async function saveWorkforceRequestToFirestore(req: WorkforceRequest) {
  await setDoc(doc(db, 'workforceRequests', req.id), sanitizeForFirestore(req));
}

// ============================================================================
// 12. AUDIT HISTORY LOGS
// ============================================================================
export function subscribeToAuditLogs(onUpdate: (logs: AuditLogEntry[]) => void) {
  return onSnapshot(collection(db, 'auditLogs'), (snapshot) => {
    const list: AuditLogEntry[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as AuditLogEntry);
    });
    list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    onUpdate(list);
  }, (error) => {
    console.error('Firestore auditLogs subscription error:', error);
  });
}

export async function addAuditLogToFirestore(entry: AuditLogEntry) {
  await setDoc(doc(db, 'auditLogs', entry.id), sanitizeForFirestore(entry));
}

// ============================================================================
// 13. DATA BACKUPS & RESTORE SNAPSHOTS
// ============================================================================
export function subscribeToBackups(onUpdate: (backups: DataBackupSnapshot[]) => void) {
  return onSnapshot(collection(db, 'dataBackups'), (snapshot) => {
    const list: DataBackupSnapshot[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as DataBackupSnapshot);
    });
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    onUpdate(list);
  }, (error) => {
    console.error('Firestore dataBackups subscription error:', error);
  });
}

export async function saveBackupSnapshotToFirestore(snapshot: DataBackupSnapshot) {
  await setDoc(doc(db, 'dataBackups', snapshot.id), sanitizeForFirestore(snapshot));
}
