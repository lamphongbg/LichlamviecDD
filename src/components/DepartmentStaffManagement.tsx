import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AuthUser,
  Department,
  DepartmentRecord,
  DepartmentSchedule,
  Role,
  Staff
} from '../types';
import {
  canDeleteDepartment,
  canEditStaffDirect,
  canImportStaffExcel,
  canManageDepartments,
  normalizeDeptAccountId
} from '../lib/rbac';
import { getShortMajor } from './ExcelExporter';
import {
  Building2,
  Users,
  FileSpreadsheet,
  Plus,
  Edit3,
  Trash2,
  PauseCircle,
  PlayCircle,
  Search,
  Upload,
  Download,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  X
} from 'lucide-react';

interface DepartmentStaffManagementProps {
  currentUser: AuthUser;
  currentRole: Role;
  departments: DepartmentRecord[];
  staffList: Record<string, Staff[]>;
  departmentSchedules: DepartmentSchedule[];
  onCreateDepartment: (payload: { name: string; code: string; description: string; isNursingOffice?: boolean }) => void;
  onUpdateDepartment: (deptId: string, payload: { name: string; code: string; description: string }) => void;
  onToggleDepartmentStatus: (deptId: string) => void;
  onDeleteDepartment: (deptId: string, preserveHistory: boolean) => void;
  onAddStaffFull: (dept: Department, staff: Omit<Staff, 'id'>) => void;
  onUpdateStaff: (dept: Department, staffId: string, updatedFields: Partial<Staff>, newDept?: Department) => void;
  onRemoveStaff: (dept: Department, staffId: string) => void;
  onBulkImportStaff: (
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
  ) => Promise<{ created: number; updated: number; skipped: number }>;
}

interface ParsedExcelStaffRow {
  rowIndex: number;
  stt: string;
  employeeCode: string;
  name: string;
  major: string;
  position: string;
  department: string;
  phone: string;
  statusRaw: string;
  status: 'ACTIVE' | 'INACTIVE';
  gender: 'Nam' | 'Nữ';
  errors: string[];
  isDuplicate: boolean;
  duplicateReason?: string;
}

const VALID_PHONE_RE = /^(\+?84|0)[0-9]{8,10}$/;

export default function DepartmentStaffManagement({
  currentUser,
  currentRole,
  departments,
  staffList,
  departmentSchedules,
  onCreateDepartment,
  onUpdateDepartment,
  onToggleDepartmentStatus,
  onDeleteDepartment,
  onAddStaffFull,
  onUpdateStaff,
  onRemoveStaff,
  onBulkImportStaff
}: DepartmentStaffManagementProps) {
  const canDeptAdmin = canManageDepartments(currentUser, currentRole);
  const canDeleteDept = canDeleteDepartment(currentUser, currentRole);
  const canEditStaff = canEditStaffDirect(currentUser, currentRole);
  const canImportExcel = canImportStaffExcel(currentUser, currentRole);

  const [subTab, setSubTab] = useState<'DEPTS' | 'STAFF' | 'IMPORT'>(() =>
    canDeptAdmin ? 'DEPTS' : 'STAFF'
  );

  // Department CRUD modal/form states
  const [deptSearch, setDeptSearch] = useState('');
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentRecord | null>(null);
  const [deptNameInput, setDeptNameInput] = useState('');
  const [deptCodeInput, setDeptCodeInput] = useState('');
  const [deptDescInput, setDeptDescInput] = useState('');
  const [deptIsNursingOffice, setDeptIsNursingOffice] = useState(false);
  const [deptFormError, setDeptFormError] = useState<string | null>(null);

  const [deptToDelete, setDeptToDelete] = useState<DepartmentRecord | null>(null);
  const [preserveHistoryOnDelete, setPreserveHistoryOnDelete] = useState(true);

  // Staff list filters & pagination
  const [staffSearch, setStaffSearch] = useState('');
  const [staffDeptFilter, setStaffDeptFilter] = useState<string>('ALL');
  const [staffStatusFilter, setStaffStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [staffPage, setStaffPage] = useState(1);
  const PAGE_SIZE = 15;

  // Staff Add / Edit modal states
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editingStaffCtx, setEditingStaffCtx] = useState<{ staff: Staff; dept: Department } | null>(null);
  const [stEmployeeCode, setStEmployeeCode] = useState('');
  const [stName, setStName] = useState('');
  const [stGender, setStGender] = useState<'Nam' | 'Nữ'>('Nữ');
  const [stMajor, setStMajor] = useState('CNĐĐ');
  const [stPosition, setStPosition] = useState('Điều dưỡng viên');
  const [stDept, setStDept] = useState<Department>(() => departments[0]?.name || 'Nội - Nhi');
  const [stPhone, setStPhone] = useState('');
  const [stStatus, setStStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [stIsChief, setStIsChief] = useState(false);
  const [staffFormError, setStaffFormError] = useState<string | null>(null);
  const [staffToDelete, setStaffToDelete] = useState<{ dept: Department; staff: Staff } | null>(null);

  // Excel Staff Import states
  const [importRows, setImportRows] = useState<ParsedExcelStaffRow[] | null>(null);
  const [importFileName, setImportFileName] = useState<string>('');
  const [duplicateStrategy, setDuplicateStrategy] = useState<'SKIP' | 'UPDATE'>('SKIP');
  const [importProcessing, setImportProcessing] = useState(false);
  const [importResultMsg, setImportResultMsg] = useState<string | null>(null);
  const [importErrorMsg, setImportErrorMsg] = useState<string | null>(null);

  const allDeptNames = useMemo<string[]>(() => {
    const set = new Set<string>();
    departments.forEach((d) => set.add(d.name));
    Object.keys(staffList).forEach((k) => set.add(k));
    return Array.from(set);
  }, [departments, staffList]);

  const isNursingOfficeDept = (deptName: string) => {
    const rec = departments.find((d) => d.name === deptName);
    return !!rec?.isNursingOffice || normalizeDeptAccountId(deptName) === 'phongdieuduong';
  };

  const flattenedStaff = useMemo(() => {
    const list: { dept: Department; staff: Staff }[] = [];
    Object.entries(staffList).forEach(([dept, arr]) => {
      if (Array.isArray(arr)) {
        arr.forEach((staff) => list.push({ dept, staff }));
      }
    });
    return list;
  }, [staffList]);

  const filteredDepts = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    return departments.filter(
      (d) =>
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
    );
  }, [departments, deptSearch]);

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return flattenedStaff.filter(({ dept, staff }) => {
      if (staffDeptFilter !== 'ALL' && dept !== staffDeptFilter) return false;
      const stStatusVal = staff.status || 'ACTIVE';
      if (staffStatusFilter !== 'ALL' && stStatusVal !== staffStatusFilter) return false;
      if (!q) return true;
      return (
        staff.name.toLowerCase().includes(q) ||
        (staff.employeeCode || '').toLowerCase().includes(q) ||
        staff.major.toLowerCase().includes(q) ||
        (staff.position || '').toLowerCase().includes(q) ||
        (staff.phone || '').toLowerCase().includes(q) ||
        dept.toLowerCase().includes(q)
      );
    });
  }, [flattenedStaff, staffDeptFilter, staffStatusFilter, staffSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / PAGE_SIZE));
  const pagedStaff = useMemo(() => {
    const safePage = Math.min(staffPage, totalPages);
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStaff.slice(start, start + PAGE_SIZE);
  }, [filteredStaff, staffPage, totalPages]);

  const openCreateDeptModal = () => {
    setEditingDept(null);
    setDeptNameInput('');
    setDeptCodeInput('');
    setDeptDescInput('');
    setDeptIsNursingOffice(false);
    setDeptFormError(null);
    setShowDeptModal(true);
  };

  const openEditDeptModal = (dept: DepartmentRecord) => {
    setEditingDept(dept);
    setDeptNameInput(dept.name);
    setDeptCodeInput(dept.code);
    setDeptDescInput(dept.description || '');
    setDeptIsNursingOffice(!!dept.isNursingOffice);
    setDeptFormError(null);
    setShowDeptModal(true);
  };

  const handleSaveDept = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = deptNameInput.trim();
    const trimmedCode = deptCodeInput.trim().toUpperCase();
    if (!trimmedName) {
      setDeptFormError('Vui lòng nhập tên phòng/khoa.');
      return;
    }
    const duplicate = departments.find(
      (d) => d.name.toLowerCase() === trimmedName.toLowerCase() && d.id !== editingDept?.id
    );
    if (duplicate) {
      setDeptFormError(`Tên phòng/khoa "${trimmedName}" đã tồn tại.`);
      return;
    }

    if (editingDept) {
      onUpdateDepartment(editingDept.id, {
        name: trimmedName,
        code: trimmedCode || editingDept.code,
        description: deptDescInput.trim()
      });
    } else {
      onCreateDepartment({
        name: trimmedName,
        code:
          trimmedCode ||
          trimmedName
            .split(/\s+/)
            .map((w) => w[0])
            .join('')
            .toUpperCase()
            .slice(0, 6),
        description: deptDescInput.trim(),
        isNursingOffice: deptIsNursingOffice
      });
    }
    setShowDeptModal(false);
  };

  const openAddStaffModal = () => {
    setEditingStaffCtx(null);
    setStEmployeeCode('');
    setStName('');
    setStGender('Nữ');
    setStMajor('CNĐĐ');
    setStPosition('Điều dưỡng viên');
    setStDept(staffDeptFilter !== 'ALL' ? staffDeptFilter : allDeptNames[0] || 'Nội - Nhi');
    setStPhone('');
    setStStatus('ACTIVE');
    setStIsChief(false);
    setStaffFormError(null);
    setShowStaffModal(true);
  };

  const openEditStaffModal = (dept: Department, staff: Staff) => {
    setEditingStaffCtx({ dept, staff });
    setStEmployeeCode(staff.employeeCode || '');
    setStName(staff.name);
    setStGender(staff.gender || 'Nữ');
    setStMajor(staff.major || 'CNĐĐ');
    setStPosition(
      staff.position ||
        (staff.isChief
          ? isNursingOfficeDept(dept)
            ? 'Trưởng phòng'
            : 'Điều dưỡng Trưởng'
          : 'Điều dưỡng viên')
    );
    setStDept(dept);
    setStPhone(staff.phone || '');
    setStStatus(staff.status || 'ACTIVE');
    setStIsChief(!!staff.isChief);
    setStaffFormError(null);
    setShowStaffModal(true);
  };

  const handleSaveStaffModal = (e: React.FormEvent) => {
    e.preventDefault();
    setStaffFormError(null);
    const trimmedName = stName.trim();
    const trimmedCode = stEmployeeCode.trim();
    const trimmedPhone = stPhone.trim().replace(/\s+/g, '');

    if (!trimmedName) {
      setStaffFormError('Vui lòng nhập họ tên nhân sự.');
      return;
    }
    if (trimmedPhone && !VALID_PHONE_RE.test(trimmedPhone)) {
      setStaffFormError('Số điện thoại không hợp lệ (VD: 0912345678).');
      return;
    }
    if (trimmedCode) {
      const codeDup = flattenedStaff.find(
        ({ staff }) =>
          (staff.employeeCode || '').toLowerCase() === trimmedCode.toLowerCase() &&
          staff.id !== editingStaffCtx?.staff.id
      );
      if (codeDup) {
        setStaffFormError(`Mã nhân viên "${trimmedCode}" đã tồn tại (${codeDup.staff.name}).`);
        return;
      }
    }

    if (editingStaffCtx) {
      onUpdateStaff(
        editingStaffCtx.dept,
        editingStaffCtx.staff.id,
        {
          employeeCode: trimmedCode || undefined,
          name: trimmedName,
          gender: stGender,
          major: stMajor.trim() || 'CNĐĐ',
          position: stPosition.trim() || undefined,
          phone: trimmedPhone || undefined,
          status: stStatus,
          isChief: stIsChief,
          updatedAt: new Date().toISOString()
        },
        stDept
      );
    } else {
      onAddStaffFull(stDept, {
        employeeCode: trimmedCode || undefined,
        name: trimmedName,
        gender: stGender,
        major: stMajor.trim() || 'CNĐĐ',
        position: stPosition.trim() || undefined,
        phone: trimmedPhone || undefined,
        status: stStatus,
        isChief: stIsChief,
        updatedAt: new Date().toISOString()
      });
    }
    setShowStaffModal(false);
  };

  // ============================================================================
  // EXCEL STAFF IMPORT (.xlsx) TEMPLATE & PARSER
  // ============================================================================
  const handleDownloadStaffTemplate = () => {
    const wb = XLSX.utils.book_new();
    const headers = [
      'STT',
      'Mã nhân viên',
      'Họ và tên',
      'Giới tính',
      'Chức danh',
      'Chức vụ',
      'Phòng/khoa công tác',
      'Số điện thoại',
      'Trạng thái hoạt động'
    ];
    const sampleRows = [
      [1, 'NV001', 'Nguyễn Thị Minh', 'Nữ', 'CNĐĐ', 'Điều dưỡng viên', allDeptNames[0] || 'Nội - Nhi', '0912345678', 'Đang hoạt động'],
      [2, 'NV002', 'Trần Văn Hùng', 'Nam', 'CĐĐĐ', 'Điều dưỡng Trưởng', allDeptNames[1] || 'Ngoại', '0987654321', 'Đang hoạt động']
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 15 },
      { wch: 24 },
      { wch: 11 },
      { wch: 16 },
      { wch: 20 },
      { wch: 24 },
      { wch: 16 },
      { wch: 20 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Mau_Nhap_Nhan_Su');
    XLSX.writeFile(wb, 'Mau_Nhap_Nhan_Su_SongThuong.xlsx');
  };

  const handleUploadStaffExcel = (file: File) => {
    setImportErrorMsg(null);
    setImportResultMsg(null);
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const buf = ev.target?.result;
        if (!buf) throw new Error('Không thể đọc dữ liệu file.');
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        if (!sheet) throw new Error('Tệp Excel không có trang tính (sheet).');
        const aoa = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][];
        if (aoa.length < 2) {
          throw new Error('File Excel không có dòng dữ liệu nhân sự nào.');
        }

        // Detect header row & column mapping (supports both 9-col with Giới tính and legacy 8-col)
        let headerRowIdx = -1;
        for (let r = 0; r < Math.min(5, aoa.length); r++) {
          const joined = (aoa[r] || []).map((c) => String(c || '').toLowerCase()).join('|');
          if (joined.includes('họ') || joined.includes('tên') || joined.includes('mã nhân viên')) {
            headerRowIdx = r;
            break;
          }
        }
        const startRowIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 1;
        const headerCells = (headerRowIdx >= 0 ? aoa[headerRowIdx] : aoa[0] || []).map((c) =>
          String(c || '').trim().toLowerCase()
        );
        const findCol = (keywords: string[], fallback: number) => {
          const idx = headerCells.findIndex((h) => keywords.some((kw) => h.includes(kw)));
          return idx >= 0 ? idx : fallback;
        };
        const genderColIdx = headerCells.findIndex((h) => h.includes('giới tính') || h === 'gioi tinh');
        const hasGenderCol = genderColIdx >= 0;

        const colIdx = {
          stt: findCol(['stt'], 0),
          employeeCode: findCol(['mã nhân viên', 'mã nv'], 1),
          name: findCol(['họ và tên', 'họ tên'], 2),
          gender: hasGenderCol ? genderColIdx : -1,
          major: findCol(['chức danh', 'chuyên môn'], hasGenderCol ? 4 : 3),
          position: findCol(['chức vụ'], hasGenderCol ? 5 : 4),
          dept: findCol(['phòng', 'khoa'], hasGenderCol ? 6 : 5),
          phone: findCol(['điện thoại', 'sđt'], hasGenderCol ? 7 : 6),
          status: findCol(['trạng thái'], hasGenderCol ? 8 : 7)
        };

        const existingCodes = new Set(
          flattenedStaff
            .map(({ staff }) => (staff.employeeCode || '').trim().toLowerCase())
            .filter(Boolean)
        );
        const existingNamesByDept = new Set(
          flattenedStaff.map(
            ({ dept, staff }) => `${dept.toLowerCase()}::${staff.name.trim().toLowerCase()}`
          )
        );
        const seenInFileCodes = new Set<string>();
        const deptNameMap = new Map<string, string>(
          allDeptNames.map((d) => [d.toLowerCase().trim(), d])
        );

        const parsed: ParsedExcelStaffRow[] = [];
        for (let i = startRowIdx; i < aoa.length; i++) {
          const row = aoa[i];
          if (!row || row.every((cell) => String(cell ?? '').trim() === '')) continue;

          // If header lacked "giới tính" explicitly but row has 9+ columns, assume 9-col layout
          const rowHas9Cols = !hasGenderCol && row.length >= 9;
          const stt = String(row[colIdx.stt] ?? '').trim();
          const employeeCode = String(row[colIdx.employeeCode] ?? '').trim();
          const name = String(row[colIdx.name] ?? '').trim();
          const genderRaw = hasGenderCol
            ? String(row[colIdx.gender] ?? '').trim()
            : rowHas9Cols
              ? String(row[3] ?? '').trim()
              : '';
          const major = String(row[rowHas9Cols ? 4 : colIdx.major] ?? '').trim() || 'CNĐĐ';
          const position = String(row[rowHas9Cols ? 5 : colIdx.position] ?? '').trim() || 'Điều dưỡng viên';
          const rawDept = String(row[rowHas9Cols ? 6 : colIdx.dept] ?? '').trim();
          const phone = String(row[rowHas9Cols ? 7 : colIdx.phone] ?? '').trim().replace(/\s+/g, '');
          const statusRaw = String(row[rowHas9Cols ? 8 : colIdx.status] ?? 'Đang hoạt động').trim();

          const errors: string[] = [];
          if (!name) errors.push('Thiếu Họ và tên');

          const genderNorm = genderRaw.toLowerCase();
          let gender: 'Nam' | 'Nữ' = 'Nữ';
          if (genderNorm === 'nam' || genderNorm === 'male' || genderNorm === 'm') {
            gender = 'Nam';
          } else if (!genderNorm || genderNorm === 'nữ' || genderNorm === 'nu' || genderNorm === 'female' || genderNorm === 'f') {
            gender = 'Nữ';
          } else {
            errors.push(`Giới tính "${genderRaw}" không hợp lệ (nhập Nam hoặc Nữ)`);
          }

          if (!rawDept) {
            errors.push('Thiếu Phòng/khoa công tác');
          }
          const matchedDept = deptNameMap.get(rawDept.toLowerCase());
          if (rawDept && !matchedDept) {
            errors.push(`Khoa/Phòng "${rawDept}" không tồn tại trong hệ thống`);
          }
          if (phone && !VALID_PHONE_RE.test(phone)) {
            errors.push(`SĐT "${phone}" không hợp lệ`);
          }
          if (employeeCode) {
            const lowerCode = employeeCode.toLowerCase();
            if (seenInFileCodes.has(lowerCode)) {
              errors.push(`Trùng mã NV "${employeeCode}" trong file`);
            }
            seenInFileCodes.add(lowerCode);
          }

          const statusLower = statusRaw.toLowerCase();
          const status: 'ACTIVE' | 'INACTIVE' =
            statusLower.includes('ngừng') || statusLower.includes('nghi') || statusLower === 'inactive'
              ? 'INACTIVE'
              : 'ACTIVE';

          const targetDeptName = matchedDept || rawDept;
          const dupByCode = !!employeeCode && existingCodes.has(employeeCode.toLowerCase());
          const dupByName =
            !!name &&
            !!matchedDept &&
            existingNamesByDept.has(`${matchedDept.toLowerCase()}::${name.toLowerCase()}`);

          const isDuplicate = dupByCode || dupByName;
          const duplicateReason = dupByCode
            ? `Trùng mã nhân viên (${employeeCode})`
            : dupByName
              ? `Đã có nhân sự "${name}" tại ${matchedDept}`
              : undefined;

          parsed.push({
            rowIndex: i + 1,
            stt,
            employeeCode,
            name,
            major,
            position,
            department: targetDeptName,
            phone,
            statusRaw,
            status,
            gender,
            errors,
            isDuplicate,
            duplicateReason
          });
        }

        if (parsed.length === 0) {
          throw new Error('Không tìm thấy dòng dữ liệu hợp lệ nào trong file.');
        }
        setImportRows(parsed);
      } catch (err: any) {
        setImportErrorMsg(err?.message || 'Lỗi đọc file Excel.');
        setImportRows(null);
      }
    };
    reader.onerror = () => setImportErrorMsg('Không thể đọc tệp đã chọn.');
    reader.readAsArrayBuffer(file);
  };

  const handleDownloadImportErrorReport = () => {
    if (!importRows) return;
    const errorRows = importRows.filter((r) => r.errors.length > 0);
    if (errorRows.length === 0) return;

    const wb = XLSX.utils.book_new();
    const aoa: any[][] = [
      [
        'Dòng Excel',
        'Mã nhân viên',
        'Họ và tên',
        'Giới tính',
        'Chức danh',
        'Chức vụ',
        'Phòng/khoa công tác',
        'Số điện thoại',
        'Trạng thái',
        'Chi tiết lỗi cần sửa'
      ],
      ...errorRows.map((r) => [
        r.rowIndex,
        r.employeeCode,
        r.name,
        r.gender,
        r.major,
        r.position,
        r.department,
        r.phone,
        r.statusRaw,
        r.errors.join('; ')
      ])
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 10 },
      { wch: 14 },
      { wch: 24 },
      { wch: 10 },
      { wch: 14 },
      { wch: 18 },
      { wch: 22 },
      { wch: 15 },
      { wch: 18 },
      { wch: 42 }
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Bao_Cao_Loi');
    XLSX.writeFile(wb, `Bao_Cao_Loi_Nhap_Nhan_Su_${Date.now()}.xlsx`);
  };

  const handleCommitImport = async () => {
    if (!importRows || !canImportExcel) return;
    const validRows = importRows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0) {
      setImportErrorMsg('Không có dòng hợp lệ nào để nhập vào hệ thống.');
      return;
    }
    setImportProcessing(true);
    setImportErrorMsg(null);
    try {
      const summary = await onBulkImportStaff(
        validRows.map((r) => ({
          employeeCode: r.employeeCode,
          name: r.name,
          major: r.major,
          position: r.position,
          department: r.department,
          phone: r.phone,
          status: r.status,
          gender: r.gender
        })),
        duplicateStrategy
      );
      setImportResultMsg(
        `Hoàn tất nhập nhân sự: Thêm mới ${summary.created}, Cập nhật ${summary.updated}, Bỏ qua ${summary.skipped}. Hệ thống đã tự động tạo bản sao lưu trước khi ghi dữ liệu.`
      );
      setImportRows(null);
      setImportFileName('');
    } catch (err: any) {
      setImportErrorMsg(err?.message || 'Lỗi khi lưu danh sách nhân sự.');
    } finally {
      setImportProcessing(false);
    }
  };

  const validImportCount = importRows ? importRows.filter((r) => r.errors.length === 0).length : 0;
  const errorImportCount = importRows ? importRows.filter((r) => r.errors.length > 0).length : 0;
  const dupImportCount = importRows ? importRows.filter((r) => r.errors.length === 0 && r.isDuplicate).length : 0;

  return (
    <div className="his-card overflow-hidden">
      {/* Header Banner */}
      <div className="bg-[#172B4D] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#0F213E]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1677FF] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold uppercase tracking-wide">
              Quản Lý Phòng Ban &amp; Nhân Sự Toàn Viện
            </h2>
            <p className="text-[11px] text-[#CBD5E1] font-medium">
              {canDeptAdmin
                ? 'Toàn quyền quản trị Phòng/Khoa (bao gồm Phòng Điều Dưỡng), hồ sơ nhân sự & nhập danh sách Excel (.xlsx)'
                : 'Quản lý danh sách nhân sự và điều chuyển nhân lực trực thuộc bệnh viện'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-[#0F213E] p-1 rounded-lg border border-[#334155]">
          {canDeptAdmin && (
            <button
              type="button"
              onClick={() => setSubTab('DEPTS')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                subTab === 'DEPTS' ? 'bg-[#1677FF] text-white' : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Phòng / Khoa ({departments.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubTab('STAFF')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
              subTab === 'STAFF' ? 'bg-[#1677FF] text-white' : 'text-[#CBD5E1] hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Nhân sự ({flattenedStaff.length})</span>
          </button>
          {canImportExcel && (
            <button
              type="button"
              onClick={() => setSubTab('IMPORT')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                subTab === 'IMPORT' ? 'bg-[#00A6A6] text-white' : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Nhập nhân sự từ Excel</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-5 bg-[#F4F7FB] space-y-4">
        {/* TAB 1: QUẢN LÝ PHÒNG BAN */}
        {subTab === 'DEPTS' && canDeptAdmin && (
          <div className="space-y-3">
            <div className="bg-white border border-[#DCE4EE] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={deptSearch}
                  onChange={(e) => setDeptSearch(e.target.value)}
                  placeholder="Tìm kiếm tên khoa, mã phòng..."
                  className="his-input w-full pl-9 pr-3 py-2 text-xs font-medium"
                />
              </div>
              <button
                type="button"
                onClick={openCreateDeptModal}
                className="his-btn his-btn-primary px-4 py-2 text-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm phòng / khoa mới</span>
              </button>
            </div>

            <div className="bg-white border border-[#DCE4EE] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#172B4D] text-white text-[11px] uppercase tracking-wider">
                      <th className="py-2.5 px-3">Mã</th>
                      <th className="py-2.5 px-3">Tên phòng / khoa</th>
                      <th className="py-2.5 px-3">Mô tả</th>
                      <th className="py-2.5 px-3 text-center">Nhân sự</th>
                      <th className="py-2.5 px-3 text-center">Trạng thái</th>
                      <th className="py-2.5 px-3 text-right">Thao tác quản trị</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE4EE]">
                    {filteredDepts.map((dept) => {
                      const staffCount = (staffList[dept.name] || []).length;
                      const isPaused = dept.status === 'PAUSED';
                      return (
                        <tr key={dept.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2.5 px-3 font-mono font-bold text-[#1677FF]">{dept.code}</td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-[#172B4D]">{dept.name}</span>
                              {dept.isNursingOffice && (
                                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                                  Phòng Điều Dưỡng
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[#475569] max-w-xs truncate">
                            {dept.description || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                            <button
                              type="button"
                              onClick={() => {
                                setStaffDeptFilter(dept.name);
                                setSubTab('STAFF');
                              }}
                              className="px-2.5 py-1 rounded bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] hover:bg-[#DBEAFE] cursor-pointer"
                              title="Xem danh sách nhân sự trực thuộc"
                            >
                              {staffCount} người
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {isPaused ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] font-bold text-[10.5px]">
                                <PauseCircle className="w-3 h-3" /> Tạm ngưng
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] font-bold text-[10.5px]">
                                <CheckCircle2 className="w-3 h-3" /> Hoạt động
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditDeptModal(dept)}
                                className="his-btn his-btn-secondary px-2.5 py-1 text-[11px]"
                                title="Sửa tên & thông tin phòng/khoa"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-[#1677FF]" />
                                <span>Sửa</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleDepartmentStatus(dept.id)}
                                className={`his-btn px-2.5 py-1 text-[11px] border ${
                                  isPaused
                                    ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0] hover:bg-[#DCFCE7]'
                                    : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A] hover:bg-[#FEF3C7]'
                                }`}
                                title={isPaused ? 'Kích hoạt lại phòng/khoa' : 'Tạm ngưng hoạt động phòng/khoa'}
                              >
                                {isPaused ? (
                                  <>
                                    <PlayCircle className="w-3.5 h-3.5" />
                                    <span>Kích hoạt</span>
                                  </>
                                ) : (
                                  <>
                                    <PauseCircle className="w-3.5 h-3.5" />
                                    <span>Tạm ngưng</span>
                                  </>
                                )}
                              </button>
                              {canDeleteDept && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreserveHistoryOnDelete(true);
                                    setDeptToDelete(dept);
                                  }}
                                  className="his-btn bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] px-2.5 py-1 text-[11px]"
                                  title="Xóa phòng/khoa (bao gồm cả Phòng Điều Dưỡng)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Xóa</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: QUẢN LÝ NHÂN SỰ */}
        {subTab === 'STAFF' && (
          <div className="space-y-3">
            <div className="bg-white border border-[#DCE4EE] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative min-w-[210px] flex-1 max-w-xs">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={staffSearch}
                    onChange={(e) => {
                      setStaffSearch(e.target.value);
                      setStaffPage(1);
                    }}
                    placeholder="Tìm mã NV, họ tên, chức danh, SĐT..."
                    className="his-input w-full pl-9 pr-3 py-2 text-xs font-medium"
                  />
                </div>

                <select
                  value={staffDeptFilter}
                  onChange={(e) => {
                    setStaffDeptFilter(e.target.value);
                    setStaffPage(1);
                  }}
                  className="his-select px-3 py-2 text-xs font-bold bg-white"
                >
                  <option value="ALL">Tất cả phòng / khoa ({allDeptNames.length})</option>
                  {allDeptNames.map((d) => (
                    <option key={d} value={d}>
                      {d} ({(staffList[d] || []).length})
                    </option>
                  ))}
                </select>

                <select
                  value={staffStatusFilter}
                  onChange={(e) => {
                    setStaffStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE');
                    setStaffPage(1);
                  }}
                  className="his-select px-3 py-2 text-xs font-bold bg-white"
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  <option value="ACTIVE">Đang hoạt động</option>
                  <option value="INACTIVE">Ngừng hoạt động</option>
                </select>
              </div>

              {canEditStaff && (
                <button
                  type="button"
                  onClick={openAddStaffModal}
                  className="his-btn his-btn-primary px-4 py-2 text-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm nhân sự mới</span>
                </button>
              )}
            </div>

            <div className="bg-white border border-[#DCE4EE] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#172B4D] text-white text-[11px] uppercase tracking-wider">
                      <th className="py-2.5 px-3">STT</th>
                      <th className="py-2.5 px-3">Mã NV</th>
                      <th className="py-2.5 px-3">Họ và tên</th>
                      <th className="py-2.5 px-3">Chức danh / CM</th>
                      <th className="py-2.5 px-3">Chức vụ</th>
                      <th className="py-2.5 px-3">Phòng / Khoa</th>
                      <th className="py-2.5 px-3">SĐT</th>
                      <th className="py-2.5 px-3 text-center">Trạng thái</th>
                      {canEditStaff && <th className="py-2.5 px-3 text-right">Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE4EE]">
                    {pagedStaff.length === 0 ? (
                      <tr>
                        <td colSpan={canEditStaff ? 9 : 8} className="p-8 text-center text-[#64748B]">
                          Không tìm thấy nhân sự phù hợp bộ lọc.
                        </td>
                      </tr>
                    ) : (
                      pagedStaff.map(({ dept, staff }, idx) => {
                        const isInactive = staff.status === 'INACTIVE';
                        return (
                          <tr key={`${dept}-${staff.id}`} className={`hover:bg-[#F8FAFC] ${isInactive ? 'bg-[#F8FAFC] opacity-80' : ''}`}>
                            <td className="py-2 px-3 font-mono text-[#64748B] tabular-nums">
                              {(staffPage - 1) * PAGE_SIZE + idx + 1}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-[#334155]">
                              {staff.employeeCode || '—'}
                            </td>
                            <td className="py-2 px-3">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`font-bold ${staff.isChief ? 'text-[#9F1239]' : 'text-[#172B4D]'}`}>
                                  {staff.name}
                                </span>
                                {staff.isChief && (
                                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-[#FFE4E6] text-[#9F1239] border border-[#FECDD3]">
                                    Trưởng
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-semibold text-[#334155]" title={staff.major}>
                              {getShortMajor(staff.major)}
                            </td>
                            <td className="py-2 px-3 text-[#475569]">
                              {staff.position ||
                                (staff.isChief
                                  ? isNursingOfficeDept(dept)
                                    ? 'Trưởng phòng'
                                    : 'Điều dưỡng Trưởng'
                                  : 'Điều dưỡng / NVYT')}
                            </td>
                            <td className="py-2 px-3 font-bold text-[#1D4ED8]">{dept}</td>
                            <td className="py-2 px-3 font-mono text-[#334155]">{staff.phone || '—'}</td>
                            <td className="py-2 px-3 text-center">
                              {isInactive ? (
                                <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1] font-bold text-[10.5px]">
                                  Ngừng hoạt động
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] font-bold text-[10.5px]">
                                  Đang hoạt động
                                </span>
                              )}
                            </td>
                            {canEditStaff && (
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditStaffModal(dept, staff)}
                                    className="his-btn his-btn-secondary px-2 py-1 text-[11px]"
                                    title="Chỉnh sửa hoặc điều chuyển phòng/khoa"
                                  >
                                    <Edit3 className="w-3.5 h-3.5 text-[#1677FF]" />
                                    <span>Sửa / Chuyển</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateStaff(dept, staff.id, {
                                        status: isInactive ? 'ACTIVE' : 'INACTIVE',
                                        updatedAt: new Date().toISOString()
                                      })
                                    }
                                    className="his-btn his-btn-secondary px-2 py-1 text-[11px]"
                                    title={isInactive ? 'Kích hoạt lại nhân sự' : 'Tạm ngừng hoạt động nhân sự'}
                                  >
                                    {isInactive ? (
                                      <PlayCircle className="w-3.5 h-3.5 text-[#16A34A]" />
                                    ) : (
                                      <PauseCircle className="w-3.5 h-3.5 text-[#D97706]" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setStaffToDelete({ dept, staff })}
                                    className="his-btn bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA] px-2 py-1 text-[11px]"
                                    title="Xóa nhân sự khỏi danh sách"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="px-4 py-2.5 bg-[#F8FAFC] border-t border-[#DCE4EE] flex items-center justify-between text-xs">
                  <span className="text-[#64748B] font-medium tabular-nums">
                    Hiển thị {pagedStaff.length} / {filteredStaff.length} nhân sự (Trang {staffPage}/{totalPages})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={staffPage <= 1}
                      onClick={() => setStaffPage((p) => Math.max(1, p - 1))}
                      className="his-btn his-btn-secondary px-2.5 py-1 text-xs disabled:opacity-50"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={staffPage >= totalPages}
                      onClick={() => setStaffPage((p) => Math.min(totalPages, p + 1))}
                      className="his-btn his-btn-secondary px-2.5 py-1 text-xs disabled:opacity-50"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: NHẬP NHÂN SỰ TỪ EXCEL (.xlsx) */}
        {subTab === 'IMPORT' && canImportExcel && (
          <div className="space-y-4">
            <div className="bg-white border border-[#DCE4EE] rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE4EE] pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-[#172B4D] uppercase">
                    Nhập danh sách nhân sự hàng loạt từ Excel (.xlsx)
                  </h3>
                  <p className="text-xs text-[#64748B] mt-1">
                    Chuẩn 9 cột: <strong>STT | Mã nhân viên | Họ và tên | Giới tính | Chức danh | Chức vụ | Phòng/khoa công tác | Số điện thoại | Trạng thái hoạt động</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadStaffTemplate}
                  className="his-btn his-btn-outline-primary px-3.5 py-2 text-xs"
                >
                  <Download className="w-4 h-4" />
                  <span>Tải file mẫu Excel chuẩn (.xlsx)</span>
                </button>
              </div>

              <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#93C5FD] bg-[#F8FAFC] hover:bg-[#EFF6FF] rounded-xl p-6 cursor-pointer transition-colors">
                <Upload className="w-8 h-8 text-[#1677FF] mb-2" />
                <span className="text-xs font-bold text-[#172B4D]">
                  {importFileName ? `Đã chọn: ${importFileName}` : 'Bấm để chọn file Excel nhân sự (.xlsx, .xls)'}
                </span>
                <span className="text-[11px] text-[#64748B] mt-1">
                  Hệ thống tự động sao lưu toàn bộ dữ liệu trước khi thực hiện nhập mới hàng loạt
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadStaffExcel(f);
                    e.target.value = '';
                  }}
                />
              </label>

              {importErrorMsg && (
                <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs text-[#B91C1C] font-semibold flex items-center gap-2">
                  <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                  <span>{importErrorMsg}</span>
                </div>
              )}

              {importResultMsg && (
                <div className="p-3 bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg text-xs text-[#15803D] font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                  <span>{importResultMsg}</span>
                </div>
              )}

              {importRows && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg p-3 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="px-2.5 py-1 rounded bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] font-bold">
                        Hợp lệ: {validImportCount} dòng
                      </span>
                      <span className="px-2.5 py-1 rounded bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] font-bold">
                        Lỗi: {errorImportCount} dòng
                      </span>
                      {dupImportCount > 0 && (
                        <span className="px-2.5 py-1 rounded bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] font-bold">
                          Trùng lặp: {dupImportCount} dòng
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {dupImportCount > 0 && (
                        <select
                          value={duplicateStrategy}
                          onChange={(e) => setDuplicateStrategy(e.target.value as 'SKIP' | 'UPDATE')}
                          className="his-select px-2.5 py-1.5 text-xs font-bold bg-white"
                        >
                          <option value="SKIP">Khi trùng: Bỏ qua nhân sự đã có</option>
                          <option value="UPDATE">Khi trùng: Cập nhật thông tin mới</option>
                        </select>
                      )}
                      {errorImportCount > 0 && (
                        <button
                          type="button"
                          onClick={handleDownloadImportErrorReport}
                          className="his-btn his-btn-danger px-3 py-1.5 text-xs"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Tải file báo cáo lỗi (.xlsx)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={validImportCount === 0 || importProcessing}
                        onClick={handleCommitImport}
                        className="his-btn his-btn-success px-4 py-1.5 text-xs disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{importProcessing ? 'Đang lưu...' : `Xác nhận nhập ${validImportCount} dòng hợp lệ`}</span>
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto max-h-80 border border-[#DCE4EE] rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-[#172B4D] text-white text-[10.5px] uppercase">
                        <tr>
                          <th className="py-2 px-2.5">Dòng</th>
                          <th className="py-2 px-2.5">Mã NV</th>
                          <th className="py-2 px-2.5">Họ và tên</th>
                          <th className="py-2 px-2.5">Giới tính</th>
                          <th className="py-2 px-2.5">Chức danh</th>
                          <th className="py-2 px-2.5">Chức vụ</th>
                          <th className="py-2 px-2.5">Khoa/Phòng</th>
                          <th className="py-2 px-2.5">SĐT</th>
                          <th className="py-2 px-2.5">Kiểm tra dữ liệu</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {importRows.map((r) => (
                          <tr
                            key={r.rowIndex}
                            className={
                              r.errors.length > 0
                                ? 'bg-[#FEF2F2]'
                                : r.isDuplicate
                                  ? 'bg-[#FFFBEB]'
                                  : 'bg-white'
                            }
                          >
                            <td className="py-1.5 px-2.5 font-mono">{r.rowIndex}</td>
                            <td className="py-1.5 px-2.5 font-mono font-bold">{r.employeeCode || '—'}</td>
                            <td className="py-1.5 px-2.5 font-bold">{r.name || '—'}</td>
                            <td className="py-1.5 px-2.5 font-semibold">{r.gender}</td>
                            <td className="py-1.5 px-2.5">{r.major}</td>
                            <td className="py-1.5 px-2.5">{r.position}</td>
                            <td className="py-1.5 px-2.5 font-semibold">{r.department || '—'}</td>
                            <td className="py-1.5 px-2.5 font-mono">{r.phone || '—'}</td>
                            <td className="py-1.5 px-2.5">
                              {r.errors.length > 0 ? (
                                <span className="text-[#DC2626] font-bold">{r.errors.join('; ')}</span>
                              ) : r.isDuplicate ? (
                                <span className="text-[#B45309] font-semibold">{r.duplicateReason}</span>
                              ) : (
                                <span className="text-[#15803D] font-bold">Hợp lệ</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal Add / Edit Department */}
      {showDeptModal && (
        <div className="his-modal-backdrop fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white flex items-center justify-between border-b border-[#0F213E]">
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                {editingDept ? `Chỉnh sửa phòng/khoa: ${editingDept.name}` : 'Thêm phòng / khoa mới'}
              </h3>
              <button type="button" onClick={() => setShowDeptModal(false)} className="text-[#CBD5E1] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveDept} className="p-5 space-y-3.5 text-xs bg-white">
              <div>
                <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">
                  Tên phòng / khoa <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={deptNameInput}
                  onChange={(e) => setDeptNameInput(e.target.value)}
                  placeholder="VD: Khoa Cấp cứu / Phòng Điều Dưỡng"
                  className="his-input w-full px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Mã viết tắt</label>
                <input
                  type="text"
                  value={deptCodeInput}
                  onChange={(e) => setDeptCodeInput(e.target.value)}
                  placeholder="VD: CC, PDD..."
                  className="his-input w-full px-3 py-2 text-xs font-mono font-bold uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Thông tin / Mô tả</label>
                <textarea
                  rows={2}
                  value={deptDescInput}
                  onChange={(e) => setDeptDescInput(e.target.value)}
                  placeholder="Chức năng nhiệm vụ hoặc vị trí khoa phòng..."
                  className="his-input w-full p-2.5 text-xs"
                />
              </div>
              {!editingDept && (
                <label className="flex items-center gap-2 text-xs font-semibold text-[#172B4D] bg-[#F8FAFC] p-2.5 rounded-lg border border-[#DCE4EE] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deptIsNursingOffice}
                    onChange={(e) => setDeptIsNursingOffice(e.target.checked)}
                    className="w-4 h-4 accent-[#1677FF]"
                  />
                  <span>Đánh dấu là Phòng Điều Dưỡng (cơ quan điều phối)</span>
                </label>
              )}
              {deptFormError && (
                <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-[11px] text-[#B91C1C] font-semibold">
                  {deptFormError}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-[#DCE4EE]">
                <button type="button" onClick={() => setShowDeptModal(false)} className="his-btn his-btn-secondary px-4 py-2 text-xs">
                  Hủy
                </button>
                <button type="submit" className="his-btn his-btn-primary px-4 py-2 text-xs">
                  {editingDept ? 'Lưu thay đổi' : 'Tạo phòng/khoa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Department Modal */}
      {deptToDelete && (
        <div className="his-modal-backdrop fixed inset-0 z-[130] flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white flex items-center gap-2 border-b border-[#0F213E]">
              <ShieldAlert className="w-4 h-4 text-[#F87171]" />
              <h3 className="text-xs font-extrabold uppercase">Xác nhận xóa phòng / khoa</h3>
            </div>
            <div className="p-5 space-y-3 text-xs bg-white">
              <p className="text-[#172B4D] font-semibold">
                Bạn đang yêu cầu xóa: <strong className="text-[#DC2626]">{deptToDelete.name}</strong>
              </p>
              {((staffList[deptToDelete.name] || []).length > 0 ||
                departmentSchedules.some((s) => s.department === deptToDelete.name)) && (
                <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-[#92400E] space-y-1.5">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                    Cảnh báo phát hiện dữ liệu liên quan:
                  </p>
                  <p>
                    Phòng/khoa này đang có <strong>{(staffList[deptToDelete.name] || []).length} nhân sự</strong> và{' '}
                    <strong>{departmentSchedules.filter((s) => s.department === deptToDelete.name).length} bảng lịch</strong>.
                  </p>
                </div>
              )}
              <label className="flex items-start gap-2 bg-[#F8FAFC] p-3 rounded-lg border border-[#DCE4EE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveHistoryOnDelete}
                  onChange={(e) => setPreserveHistoryOnDelete(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#1677FF]"
                />
                <span>
                  <strong>Bảo toàn dữ liệu lịch cũ &amp; hồ sơ nhân sự</strong> (Khuyến nghị: xóa phòng khỏi danh mục hoạt động nhưng lưu trữ an toàn lịch sử trực đã lập).
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#DCE4EE]">
                <button type="button" onClick={() => setDeptToDelete(null)} className="his-btn his-btn-secondary px-4 py-2 text-xs">
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteDepartment(deptToDelete.id, preserveHistoryOnDelete);
                    setDeptToDelete(null);
                  }}
                  className="his-btn his-btn-danger px-4 py-2 text-xs"
                >
                  Xác nhận xóa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Staff Modal */}
      {showStaffModal && (
        <div className="his-modal-backdrop fixed inset-0 z-[120] flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white flex items-center justify-between border-b border-[#0F213E]">
              <h3 className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-[#38BDF8]" />
                <span>{editingStaffCtx ? 'Chỉnh sửa & Điều chuyển nhân sự' : 'Thêm nhân sự mới'}</span>
              </h3>
              <button type="button" onClick={() => setShowStaffModal(false)} className="text-[#CBD5E1] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStaffModal} className="p-5 space-y-3 text-xs bg-white">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Mã nhân viên</label>
                  <input
                    type="text"
                    value={stEmployeeCode}
                    onChange={(e) => setStEmployeeCode(e.target.value)}
                    placeholder="NV001..."
                    className="his-input w-full px-3 py-2 text-xs font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">
                    Họ và tên <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={stName}
                    onChange={(e) => setStName(e.target.value)}
                    placeholder="Nguyễn Thị Lan..."
                    className="his-input w-full px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Giới tính</label>
                  <select
                    value={stGender}
                    onChange={(e) => setStGender(e.target.value as 'Nam' | 'Nữ')}
                    className="his-select w-full px-3 py-2 text-xs font-semibold bg-white"
                  >
                    <option value="Nữ">Nữ</option>
                    <option value="Nam">Nam</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Chức danh / CM</label>
                  <input
                    type="text"
                    value={stMajor}
                    onChange={(e) => setStMajor(e.target.value)}
                    placeholder="CNĐĐ, CĐĐĐ..."
                    className="his-input w-full px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Chức vụ</label>
                  <input
                    type="text"
                    value={stPosition}
                    onChange={(e) => setStPosition(e.target.value)}
                    placeholder="Điều dưỡng viên..."
                    className="his-input w-full px-3 py-2 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Phòng / khoa công tác</label>
                  <select
                    value={stDept}
                    onChange={(e) => setStDept(e.target.value)}
                    className="his-select w-full px-3 py-2 text-xs font-bold bg-white"
                  >
                    {allDeptNames.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Số điện thoại</label>
                  <input
                    type="text"
                    value={stPhone}
                    onChange={(e) => setStPhone(e.target.value)}
                    placeholder="09..."
                    className="his-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Trạng thái làm việc</label>
                  <select
                    value={stStatus}
                    onChange={(e) => setStStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                    className="his-select w-full px-3 py-2 text-xs font-bold bg-white"
                  >
                    <option value="ACTIVE">Đang hoạt động</option>
                    <option value="INACTIVE">Ngừng hoạt động</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 bg-[#FFF1F2] border border-[#FECDD3] rounded-lg px-3 py-2 cursor-pointer mt-4 sm:mt-5">
                  <input
                    type="checkbox"
                    checked={stIsChief}
                    onChange={(e) => setStIsChief(e.target.checked)}
                    className="w-4 h-4 accent-[#DB2777]"
                  />
                  <span className="font-bold text-[#9F1239]">
                    {isNursingOfficeDept(stDept) ? 'Trưởng phòng' : 'Điều dưỡng Trưởng khoa'}
                  </span>
                </label>
              </div>

              {staffFormError && (
                <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-[11px] text-[#B91C1C] font-semibold">
                  {staffFormError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#DCE4EE]">
                <button type="button" onClick={() => setShowStaffModal(false)} className="his-btn his-btn-secondary px-4 py-2 text-xs">
                  Hủy
                </button>
                <button type="submit" className="his-btn his-btn-primary px-4 py-2 text-xs">
                  {editingStaffCtx ? 'Lưu cập nhật' : 'Thêm nhân sự'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Staff Modal */}
      {staffToDelete && (
        <div className="his-modal-backdrop fixed inset-0 z-[130] flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-sm w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#F87171]" />
              <h3 className="text-xs font-extrabold uppercase">Xác nhận xóa nhân sự</h3>
            </div>
            <div className="p-5 space-y-3 text-xs bg-white">
              <p className="text-[#475569]">
                Xác nhận xóa nhân sự <strong className="text-[#172B4D]">{staffToDelete.staff.name}</strong> khỏi{' '}
                <strong>{staffToDelete.dept}</strong>? Mẹo: Nếu chỉ nghỉ việc/nghỉ dài hạn, bạn có thể chuyển sang trạng thái{' '}
                <em>Ngừng hoạt động</em> để giữ lịch cũ.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setStaffToDelete(null)} className="his-btn his-btn-secondary px-3 py-1.5 text-xs">
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRemoveStaff(staffToDelete.dept, staffToDelete.staff.id);
                    setStaffToDelete(null);
                  }}
                  className="his-btn his-btn-danger px-3.5 py-1.5 text-xs"
                >
                  Xóa khỏi danh sách
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
