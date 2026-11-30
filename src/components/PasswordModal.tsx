import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { X, Lock, KeyRound, ShieldAlert, CheckCircle2, RefreshCw, UserCheck, Eye, EyeOff, AlertTriangle, ShieldCheck, Trash } from 'lucide-react';
import { AuthUser, DepartmentAccountRecord, DepartmentRecord, Staff } from '../types';
import { normalizeDeptAccountId, resolveAuthorizedUserName } from '../lib/rbac';

interface PasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser;
  departments?: DepartmentRecord[];
  departmentAccounts?: DepartmentAccountRecord[];
  staffList?: Record<string, Staff[]>;
  onSaveDepartmentAccount?: (acc: DepartmentAccountRecord) => void;
}

type AccountKey = string;

const BASE_ACCOUNT_LABELS: Record<string, string> = {
  admin: 'Tài khoản Admin (Hệ thống)',
  phongdieuduong: 'Phòng Điều dưỡng (Trưởng phòng)',
  noinhi: 'Khoa Nội - Nhi',
  ngoai: 'Khoa Ngoại',
  yhct: 'Khoa YHCT - PHCN',
  lck: 'Liên Chuyên Khoa'
};

const DEFAULT_PASSWORDS: Record<string, string> = {
  admin: '',
  phongdieuduong: '',
  noinhi: '',
  ngoai: '',
  yhct: '',
  lck: ''
};

const DEFAULT_ACCOUNT_NAMES: Record<string, string> = {
  admin: 'Quản trị viên Hệ thống (Admin)',
  phongdieuduong: 'Nguyễn Thanh Hương',
  noinhi: 'Phạm Thị Cánh',
  ngoai: 'Trương Thị Ngân',
  yhct: 'Phạm Thị Hiền',
  lck: 'Trần Hoài Thương'
};

export default function PasswordModal({
  isOpen,
  onClose,
  currentUser,
  departments = [],
  departmentAccounts = [],
  staffList,
  onSaveDepartmentAccount
}: PasswordModalProps) {
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showPass, setShowPass] = useState<Record<string, boolean>>({});

  // Custom confirmation dialog state to bypass sandbox restriction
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

  // Dynamic loaded passwords for all accounts
  const [accounts, setAccounts] = useState<Record<string, string>>({
    ...DEFAULT_PASSWORDS
  });

  // Dynamic loaded full names for all accounts
  const [accountNames, setAccountNames] = useState<Record<string, string>>(DEFAULT_ACCOUNT_NAMES);

  const ACCOUNT_LABELS = useMemo(() => {
    const labels: Record<string, string> = { ...BASE_ACCOUNT_LABELS };
    departments.forEach((d) => {
      if (!d.isNursingOffice && d.name !== 'Phòng Điều Dưỡng') {
        const key = normalizeDeptAccountId(d.name);
        labels[key] = d.name.startsWith('Khoa ') || d.name.startsWith('Liên ') ? d.name : `Khoa ${d.name}`;
      }
    });
    return labels;
  }, [departments]);

  // Load passwords and names on mount or when modal opens
  useEffect(() => {
    if (isOpen) {
      let mergedPass: Record<string, string> = { ...DEFAULT_PASSWORDS };
      const cached = localStorage.getItem('song_thuong_auth_passwords_v3');
      if (cached) {
        try {
          mergedPass = { ...mergedPass, ...JSON.parse(cached) };
        } catch (e) {
          console.error("Error loading cached passwords", e);
        }
      }
      departmentAccounts.forEach((acc) => {
        mergedPass[acc.accountId] = acc.password ?? '';
      });
      setAccounts(mergedPass);
      
      let mergedNames: Record<string, string> = { ...DEFAULT_ACCOUNT_NAMES };
      const cachedNames = localStorage.getItem('song_thuong_account_names_v3');
      if (cachedNames) {
        try {
          mergedNames = { ...mergedNames, ...JSON.parse(cachedNames) };
        } catch (e) {
          console.error("Error loading cached account names", e);
        }
      }
      departmentAccounts.forEach((acc) => {
        if (acc.displayName) mergedNames[acc.accountId] = acc.displayName;
      });

      if (staffList && Object.keys(staffList).length > 0) {
        mergedNames.phongdieuduong = resolveAuthorizedUserName({
          role: 'HEAD_OF_NURSING',
          staffList,
          departmentRecords: departments,
          departmentAccounts,
          accountNames: mergedNames
        });
        Object.keys(staffList).forEach((deptName) => {
          const key = normalizeDeptAccountId(deptName);
          if (key !== 'phongdieuduong') {
            mergedNames[key] = resolveAuthorizedUserName({
              role: 'CHIEF_NURSE',
              department: deptName,
              staffList,
              departmentRecords: departments,
              departmentAccounts,
              accountNames: mergedNames
            });
          }
        });
      }
      setAccountNames(mergedNames);

      // Reset forms
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [isOpen, departmentAccounts, staffList, departments]);

  if (!isOpen) return null;

  const syncAccountToFirestore = (key: string, pwd: string, displayName: string) => {
    if (!onSaveDepartmentAccount) return;
    const deptName = ACCOUNT_LABELS[key] || key;
    onSaveDepartmentAccount({
      accountId: key,
      departmentName: deptName,
      role: key === 'admin' ? 'ADMIN' : key === 'phongdieuduong' ? 'HEAD_OF_NURSING' : 'CHIEF_NURSE',
      displayName,
      password: pwd,
      status: 'ACTIVE',
      updatedAt: new Date().toISOString()
    });
  };

  // Save current accounts state back to LocalStorage
  const savePasswords = (newAccounts: Record<AccountKey, string>) => {
    localStorage.setItem('song_thuong_auth_passwords_v3', JSON.stringify(newAccounts));
    setAccounts(newAccounts);
    Object.entries(newAccounts).forEach(([k, pwd]) => {
      syncAccountToFirestore(k, pwd, accountNames[k] || DEFAULT_ACCOUNT_NAMES[k] || ACCOUNT_LABELS[k] || k);
    });
  };

  const saveAccountNames = (newNames: Record<AccountKey, string>) => {
    localStorage.setItem('song_thuong_account_names_v3', JSON.stringify(newNames));
    setAccountNames(newNames);
    Object.entries(newNames).forEach(([k, name]) => {
      syncAccountToFirestore(k, accounts[k] ?? '', name);
    });
  };

  // Toggle dynamic visibility
  const toggleVisibility = (key: string) => {
    setShowPass(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // Determine current user key in accounts dictionary
  let userKey: AccountKey = 'admin';
  if (currentUser.role === 'CHIEF_NURSE') {
    userKey = normalizeDeptAccountId(currentUser.department || 'Nội - Nhi');
  } else if (currentUser.role === 'HEAD_OF_NURSING') {
    userKey = 'phongdieuduong';
  } else if (currentUser.role === 'ADMIN') {
    userKey = 'admin';
  }

  const activeUserPassword = accounts[userKey] || "";
  const isPasswordless = activeUserPassword === "";

  // Profile-level self password change/creation
  const handleUserChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (activeUserPassword !== "" && !currentPasswordInput) {
      setErrorMsg('Vui lòng nhập "Mật khẩu hiện tại" để xác thực quyền thay đổi.');
      return;
    }

    if (activeUserPassword !== "" && currentPasswordInput !== activeUserPassword) {
      setErrorMsg('Mật khẩu hiện tại không khớp dữ liệu hệ thống.');
      return;
    }

    if (!newPasswordInput) {
      setErrorMsg('Vui lòng nhập mật khẩu mới.');
      return;
    }

    if (newPasswordInput.length < 4) {
      setErrorMsg('Mật khẩu quá ngắn! Mật khẩu mới phải từ 4 kí tự trở lên để bảo mật.');
      return;
    }

    if (newPasswordInput !== confirmPasswordInput) {
      setErrorMsg('Mật khẩu xác nhận không trùng khớp.');
      return;
    }

    // Execute password update
    const updated = {
      ...accounts,
      [userKey]: newPasswordInput
    };

    savePasswords(updated);
    setSuccessMsg('Tuyệt vời! Bạn đã tạo/thay đổi mật khẩu riêng tư thành công.');
    
    // Clear forms
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
  };

  // Profile-level self password deletion
  const handleUserDeletePassword = () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (activeUserPassword !== "" && !currentPasswordInput) {
      setErrorMsg('Vui lòng nhập "Mật khẩu hiện tại" trước khi thực hiện xóa mật khẩu.');
      return;
    }

    if (activeUserPassword !== "" && currentPasswordInput !== activeUserPassword) {
      setErrorMsg('Mật khẩu hiện tại không khớp.');
      return;
    }

    confirmAction(
      "Xác nhận xóa mật khẩu",
      "Bạn có chắc chắn muốn XÓA mật khẩu của tài khoản này? Sau khi xóa, bất kỳ ai cũng có thể đăng nhập vào tài khoản này bằng cách để trống mật khẩu.",
      () => {
        const updated = {
          ...accounts,
          [userKey]: ""
        };
        savePasswords(updated);
        setSuccessMsg('Đã xóa mật khẩu thành công! Tài khoản này hiện không có mật khẩu bảo mật (đăng nhập không cần mật khẩu).');
        setCurrentPasswordInput('');
        setNewPasswordInput('');
        setConfirmPasswordInput('');
      }
    );
  };

  // Admin resets a specific account's password to default state
  const handleAdminResetPassword = (targetKey: AccountKey) => {
    const defaultPass = DEFAULT_PASSWORDS[targetKey];
    const updated = {
      ...accounts,
      [targetKey]: defaultPass
    };
    savePasswords(updated);
    setErrorMsg(null);
    setSuccessMsg(`Đã khôi phục mật khẩu của "${ACCOUNT_LABELS[targetKey]}" về mặc định thành công ("${defaultPass}").`);
  };

  // Admin resets all accounts back to raw system defaults
  const handleAdminResetAllPasswords = () => {
    confirmAction(
      "Đặt lại tất cả mật khẩu",
      "Bạn có chắc chắn muốn đặt lại mật khẩu của TOÀN BỘ tài khoản về ban đầu của bệnh viện?",
      () => {
        savePasswords(DEFAULT_PASSWORDS);
        setErrorMsg(null);
        setSuccessMsg('Đã khôi phục toàn bộ mật khẩu trên hệ thống về mặc định!');
      }
    );
  };

  const isAdmin = currentUser.role === 'ADMIN';

  return (
    <div className="his-modal-backdrop p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        className="his-modal-panel w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Modal Header */}
        <div className="bg-[#172B4D] text-white px-6 py-4 flex items-center justify-between border-b border-[#0F213E]">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-[#0F213E] text-[#60A5FA]">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm tracking-tight text-white uppercase">Cấu hình khóa &amp; mật khẩu đăng nhập</h3>
              <p className="text-[11px] text-[#CBD5E1] font-medium">Bảo vệ quyền truy cập phòng/khoa của bạn</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-[#0F213E] rounded-lg transition-colors cursor-pointer text-[#CBD5E1] hover:text-white"
            title="Đóng bảng cấu hình"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body Container with customized scroll */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 bg-[#F4F7FB]">
          
          {/* Active Status Header */}
          <div className="bg-white border border-[#DCE4EE] rounded-lg p-4 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#1677FF] shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#1D4ED8] px-2 py-0.5 rounded bg-[#EFF6FF] border border-[#BFDBFE]">Tài khoản hiện tại</span>
                <p className="text-xs font-bold text-[#172B4D] mt-1">{currentUser.fullName}</p>
                <p className="text-[11px] font-medium text-[#64748B]">Người đại diện: {currentUser.role === 'ADMIN' ? 'Hệ thống Quản trị (Admin)' : currentUser.role === 'HEAD_OF_NURSING' ? 'Phòng Điều dưỡng' : `Điều dưỡng trưởng khoa ${currentUser.department}`}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[#64748B]">Mật khẩu hiện tại:</span>
              {isPasswordless ? (
                <span className="px-2.5 py-1 select-none font-bold text-[#B45309] bg-[#FFFBEB] rounded-md border border-[#FDE68A] flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#D97706]" />
                  Chưa cài mật khẩu
                </span>
              ) : (
                <span className="px-2.5 py-1 select-none font-bold text-[#15803D] bg-[#ECFDF5] rounded-md border border-[#BBF7D0] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                  Đã cài khóa riêng tư
                </span>
              )}
            </div>
          </div>

          {/* User change password form */}
          <div className="bg-white border border-[#DCE4EE] rounded-lg p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#DCE4EE] pb-2.5">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#172B4D]" />
                <h4 className="font-bold text-xs text-[#172B4D] uppercase tracking-tight">Cá nhân: Tự thiết lập, Thay mới hoặc Xóa mật khẩu</h4>
              </div>
              <span className="text-[11px] text-[#64748B]">Có thể để trống để đăng nhập không khóa</span>
            </div>

            <form onSubmit={handleUserChangePassword} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                
                {/* Current password */}
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="block text-[11px] font-bold text-[#334155] uppercase">Mật khẩu hiện hành</label>
                    {isPasswordless && <span className="text-[10px] text-[#D97706] font-bold">(Được để trống)</span>}
                  </div>
                  <div className="relative">
                    <input
                      type={showPass['selfCurrent'] ? 'text' : 'password'}
                      value={currentPasswordInput}
                      onChange={(e) => setCurrentPasswordInput(e.target.value)}
                      placeholder={isPasswordless ? "Không cần nhập" : "Nhập MK hiện tại"}
                      disabled={isPasswordless}
                      className="his-input pl-3 pr-8 py-1.5 text-xs font-semibold disabled:bg-[#F1F5F9] disabled:text-[#94A3B8] disabled:cursor-not-allowed"
                    />
                    {!isPasswordless && (
                      <button
                        type="button"
                        onClick={() => toggleVisibility('selfCurrent')}
                        className="absolute right-2 top-2 text-[#64748B] hover:text-[#172B4D]"
                      >
                        {showPass['selfCurrent'] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                {/* New password */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#334155] uppercase">Khởi tạo mật khẩu mới</label>
                  <div className="relative">
                    <input
                      type={showPass['selfNew'] ? 'text' : 'password'}
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      placeholder="Mật khẩu mới (min 4 ký tự)"
                      className="his-input pl-3 pr-8 py-1.5 text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => toggleVisibility('selfNew')}
                      className="absolute right-2 top-2 text-[#64748B] hover:text-[#172B4D]"
                    >
                      {showPass['selfNew'] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Confirm new password */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#334155] uppercase">Xác thực nhập lại khóa mới</label>
                  <div className="relative">
                    <input
                      type={showPass['selfConfirm'] ? 'text' : 'password'}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                      className="his-input pl-3 pr-8 py-1.5 text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => toggleVisibility('selfConfirm')}
                      className="absolute right-2 top-2 text-[#64748B] hover:text-[#172B4D]"
                    >
                      {showPass['selfConfirm'] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

              </div>

              <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t border-[#DCE4EE]">
                {/* Delete current password button (Making it empty) */}
                <button
                  type="button"
                  onClick={handleUserDeletePassword}
                  disabled={isPasswordless}
                  className={`his-btn px-3 py-2 text-xs ${
                    isPasswordless
                      ? 'bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed border border-[#DCE4EE]'
                      : 'bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]'
                  }`}
                  title="Xóa bỏ mật khẩu của tài khoản để đăng nhập không cần mật khẩu"
                >
                  <Trash className="w-3.5 h-3.5" />
                  Xóa bỏ mật khẩu của tôi (Đăng nhập không khóa)
                </button>

                <button
                  type="submit"
                  className="his-btn his-btn-primary px-4 py-2 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Lưu &amp; Áp dụng mật khẩu
                </button>
              </div>
            </form>
          </div>

          {/* Error and success messages */}
          {(errorMsg || successMsg) && (
            <div className="space-y-2">
              {errorMsg && (
                <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg flex items-start gap-2 text-xs text-[#B91C1C] font-semibold">
                  <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
              {successMsg && (
                <div className="p-3 bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg flex items-start gap-2 text-xs text-[#15803D] font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}
            </div>
          )}

          {/* Administrator view: reset passwords for all accounts */}
          {isAdmin && (
            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FDE68A] pb-2.5">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#D97706]" />
                  <div>
                    <h4 className="font-bold text-xs text-[#92400E] uppercase tracking-tight">Quyền hạn Admin: Quản lý mật khẩu toàn viện</h4>
                    <p className="text-[11px] text-[#92400E] font-medium">Bạn có đặc quyền đổi trực tiếp, đặt trống hoặc reset nhanh quản lý các khoa</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAdminResetAllPasswords}
                  className="his-btn his-btn-danger px-2.5 py-1.5 text-[11px]"
                >
                  Xóa &amp; Khôi phục tất cả về mặc định
                </button>
              </div>

              {/* Grid or table listing all accounts */}
              <div className="grid grid-cols-1 gap-2">
                {(Object.keys(ACCOUNT_LABELS) as AccountKey[]).map((key) => {
                  const label = ACCOUNT_LABELS[key];
                  const currentPassword = accounts[key] ?? "";
                  const isDefaultValue = currentPassword === DEFAULT_PASSWORDS[key];
                  const isDeptPasswordless = currentPassword === "";

                  return (
                    <div
                      key={key}
                      id={`admin-pwd-${key}`}
                      className="bg-white border border-[#DCE4EE] rounded-lg p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3"
                    >
                      <div className="flex flex-col flex-1 min-w-[200px]">
                        <span className="text-xs font-bold text-[#172B4D]">{label}</span>
                        {/* Editable full name field for Admin */}
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className="text-[11px] text-[#64748B] shrink-0 font-medium">Họ tên đại diện:</span>
                          <input
                            type="text"
                            value={accountNames[key] ?? ""}
                            onChange={(e) => {
                              const updatedNames = {
                                ...accountNames,
                                [key]: e.target.value
                              };
                              saveAccountNames(updatedNames);
                            }}
                            className="his-input px-2 py-0.5 text-xs font-bold flex-1 max-w-[200px]"
                            placeholder="Nhập tên đại diện..."
                          />
                        </div>
                        <div className="flex items-center gap-2 mt-1.5 text-[11px] text-[#64748B]">
                          <span className="font-mono">Account ID: <strong className="text-[#172B4D]">{key}</strong></span>
                          <span>•</span>
                          {isDeptPasswordless ? (
                            <span className="px-2 py-0.5 rounded font-bold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] text-[10px]">
                              Để trống (Không mật khẩu)
                            </span>
                          ) : (
                            <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${isDefaultValue ? 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]' : 'bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0]'}`}>
                              {isDefaultValue ? 'Mật khẩu mặc định' : 'Mật khẩu riêng tư'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 justify-between sm:justify-end mt-1 sm:mt-0 flex-wrap">
                        {/* Display the active password for ease of maintenance */}
                        <div className="relative">
                          <input
                            type={showPass[key] ? 'text' : 'password'}
                            value={currentPassword}
                            onChange={(e) => {
                              const updated = {
                                ...accounts,
                                [key]: e.target.value
                              };
                              savePasswords(updated);
                              setErrorMsg(null);
                            }}
                            className="his-input pl-2 pr-7 py-1 text-xs font-mono font-bold w-36"
                            placeholder="Để trống mật khẩu"
                            title="Xóa trắng để cho phép đăng nhập không mật khẩu, hoặc đổi trực tiếp"
                          />
                          <button
                            type="button"
                            onClick={() => toggleVisibility(key)}
                            className="absolute right-1.5 top-1.5 text-[#64748B] hover:text-[#172B4D]"
                          >
                            {showPass[key] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>

                        {/* Reset button or Clear direct button */}
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const updated = {
                                ...accounts,
                                [key]: ""
                              };
                              savePasswords(updated);
                              setErrorMsg(null);
                              setSuccessMsg(`Đã xóa bỏ mật khẩu của "${ACCOUNT_LABELS[key]}" thành công.`);
                            }}
                            disabled={isDeptPasswordless}
                            className={`px-2 py-1 text-[10.5px] font-bold rounded ${
                              isDeptPasswordless
                                ? 'bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed border border-[#DCE4EE]'
                                : 'bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA] cursor-pointer'
                            }`}
                            title="Đặt mật khẩu về trạng thái trống"
                          >
                            Xóa trắng
                          </button>
                          
                          <button
                            type="button"
                            onClick={() => handleAdminResetPassword(key)}
                            className={`px-2 py-1 text-[10.5px] font-bold rounded select-none cursor-pointer ${
                              isDefaultValue
                                ? 'bg-[#F1F5F9] text-[#94A3B8] cursor-default border border-[#CBD5E1] border-dashed'
                                : 'bg-[#D97706] hover:bg-[#B45309] text-white'
                            }`}
                            title={`Click để phục hồi về "${DEFAULT_PASSWORDS[key]}"`}
                          >
                            Khôi phục mặc định
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="bg-white px-6 py-3.5 border-t border-[#DCE4EE] flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="his-btn his-btn-secondary px-4 py-2 text-xs"
          >
            Đóng cấu hình
          </button>
        </div>
        {/* Custom confirmation overlay modal */}
        {customConfirm && (
          <div className="his-modal-backdrop z-[110] p-4">
            <div className="his-modal-panel max-w-sm w-full overflow-hidden text-left">
              <div className="p-5">
                <h3 className="text-sm font-bold text-[#172B4D] border-b border-[#DCE4EE] pb-2.5 uppercase tracking-wide flex items-center gap-2">
                  <AlertTriangle className="text-[#D97706] w-4 h-4 shrink-0" />
                  {customConfirm.title}
                </h3>
                <p className="text-xs text-[#475569] mt-3 font-medium leading-relaxed">
                  {customConfirm.message}
                </p>
                
                <div className="flex items-center justify-end gap-2 mt-5">
                  <button
                    type="button"
                    onClick={() => setCustomConfirm(null)}
                    className="his-btn his-btn-secondary px-3 py-1.5 text-xs"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      customConfirm.onConfirm();
                    }}
                    className="his-btn his-btn-danger px-3.5 py-1.5 text-xs"
                  >
                    Xác nhận
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

      </motion.div>
    </div>
  );
}
