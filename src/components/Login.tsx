import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import { Lock, Building, ShieldCheck, AlertCircle, Eye, EyeOff, Activity, ChevronDown, User, CheckCircle2 } from 'lucide-react';
import { Role, Department, AuthUser, Staff, GlobalUISettings, DepartmentRecord, DepartmentAccountRecord } from '../types';
import { INITIAL_STAFF } from '../initialData';
import { normalizeDeptAccountId } from '../lib/rbac';

interface LoginProps {
  onLoginSuccess: (user: AuthUser) => void;
  uiSettings?: GlobalUISettings;
  departments?: DepartmentRecord[];
  staffList?: Record<string, Staff[]>;
  departmentAccounts?: DepartmentAccountRecord[];
}

type LoginOption = string;

export default function Login({ onLoginSuccess, uiSettings, departments: departmentsProp, staffList: staffListProp, departmentAccounts }: LoginProps) {
  const [selectedOption, setSelectedOption] = useState<LoginOption>('noinhi');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Staff Selection States
  const [staffDept, setStaffDept] = useState<string>('Nội - Nhi');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');

  // Load staff list from prop, localstorage or fallback to INITIAL_STAFF
  const [localStaffList, setLocalStaffList] = useState<Record<string, Staff[]>>(() => {
    try {
      const cached = localStorage.getItem('song_thuong_staff_list_v1');
      if (cached) return JSON.parse(cached);
    } catch (e) {
      console.error(e);
    }
    return INITIAL_STAFF;
  });

  const staffList = staffListProp && Object.keys(staffListProp).length > 0 ? staffListProp : localStaffList;

  const [storedPasswords, setStoredPasswords] = useState<Record<string, string>>({
    admin: '',
    phongdieuduong: '',
    noinhi: '',
    ngoai: '',
    yhct: '',
    lck: '',
    staff: ''
  });

  // Load latest passwords from localStorage & synced departmentAccounts
  useEffect(() => {
    const cached = localStorage.getItem('song_thuong_auth_passwords_v3');
    let parsed: Record<string, string> = {};
    if (cached) {
      try {
        parsed = JSON.parse(cached) || {};
      } catch (e) {
        console.error("Error loading cached passwords", e);
      }
    }
    const merged: Record<string, string> = {
      admin: parsed.admin ?? '',
      phongdieuduong: parsed.phongdieuduong ?? '',
      noinhi: parsed.noinhi ?? '',
      ngoai: parsed.ngoai ?? '',
      yhct: parsed.yhct ?? '',
      lck: parsed.lck ?? '',
      ...parsed,
      staff: ''
    };
    if (Array.isArray(departmentAccounts)) {
      departmentAccounts.forEach((acc) => {
        if (acc.accountId && acc.password !== undefined) {
          merged[acc.accountId] = acc.password;
        }
      });
    }
    if (!cached) {
      localStorage.setItem('song_thuong_auth_passwords_v3', JSON.stringify(merged));
    }
    setStoredPasswords(merged);
  }, [departmentAccounts]);

  // Update selected staff id when department changes
  useEffect(() => {
    const list = staffList[staffDept] || [];
    if (list.length > 0) {
      setSelectedStaffId(list[0].id);
    } else {
      setSelectedStaffId('');
    }
  }, [staffDept, staffList]);

  // Dynamic list of authorized divisions/departments for selection
  const loginOptions = useMemo(() => {
    const deptNames = new Set<string>();
    if (departmentsProp && departmentsProp.length > 0) {
      departmentsProp.forEach((d) => {
        if (!d.isNursingOffice && d.name !== 'Phòng Điều Dưỡng') {
          deptNames.add(d.name);
        }
      });
    } else {
      Object.keys(staffList).forEach((name) => {
        if (name !== 'Phòng Điều Dưỡng') deptNames.add(name);
      });
    }

    const deptOpts = Array.from(deptNames).map((deptName) => {
      const accountId = normalizeDeptAccountId(deptName);
      const deptRec = departmentsProp?.find((d) => d.name === deptName);
      const isPaused = deptRec?.status === 'PAUSED';
      return {
        value: accountId,
        label: `${deptName.startsWith('Khoa ') || deptName.startsWith('Liên ') ? deptName : `Khoa ${deptName}`} (Điều dưỡng Trưởng)${isPaused ? ' [Tạm ngưng]' : ''}`,
        role: 'CHIEF_NURSE' as Role,
        dept: deptName as Department,
        isPaused
      };
    });

    return [
      ...deptOpts,
      { value: 'phongdieuduong', label: 'Phòng Điều dưỡng (Trưởng phòng)', role: 'HEAD_OF_NURSING' as Role, dept: undefined, isPaused: false },
      { value: 'admin', label: 'Tài khoản Admin (Hệ thống)', role: 'ADMIN' as Role, dept: undefined, isPaused: false },
      { value: 'staff', label: 'Tra cứu lịch cá nhân (Nhân viên y tế)', role: 'STAFF' as Role, dept: undefined, isPaused: false },
    ];
  }, [departmentsProp, staffList]);

  useEffect(() => {
    if (!loginOptions.some((o) => o.value === selectedOption) && loginOptions.length > 0) {
      setSelectedOption(loginOptions[0].value);
    }
  }, [loginOptions, selectedOption]);

  // Handle local form submission
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (selectedOption === 'staff') {
      if (!selectedStaffId) {
        setError('Vui lòng chọn nhân viên y tế cần tra cứu.');
        return;
      }
      setIsLoading(true);
      setTimeout(() => {
        const list = staffList[staffDept] || [];
        const staffObj = list.find(s => s.id === selectedStaffId);
        if (staffObj) {
          onLoginSuccess({
            username: staffObj.id,
            role: 'STAFF',
            department: staffDept,
            fullName: staffObj.name
          });
        } else {
          setError('Không tìm thấy nhân viên đã chọn.');
        }
        setIsLoading(false);
      }, 400);
      return;
    }

    const expectedPassword = storedPasswords[selectedOption] ?? '';

    if (expectedPassword !== '' && !password) {
      setError('Vui lòng nhập mật khẩu xác thực để đăng nhập khoa của bạn.');
      return;
    }

    setIsLoading(true);

    setTimeout(() => {
      if (password === expectedPassword) {
        let customNames: Record<string, string> = {};
        try {
          const cachedNames = localStorage.getItem('song_thuong_account_names_v3');
          if (cachedNames) customNames = JSON.parse(cachedNames);
        } catch (e) {
          console.error(e);
        }
        if (Array.isArray(departmentAccounts)) {
          departmentAccounts.forEach((acc) => {
            if (acc.displayName) customNames[acc.accountId] = acc.displayName;
          });
        }

        if (selectedOption === 'admin') {
          onLoginSuccess({
            username: 'admin',
            role: 'ADMIN',
            fullName: customNames['admin'] || 'Quản trị viên Hệ thống (Admin)'
          });
        } else if (selectedOption === 'phongdieuduong') {
          onLoginSuccess({
            username: 'phongdieuduong',
            role: 'HEAD_OF_NURSING',
            fullName: customNames['phongdieuduong'] || 'Nguyễn Thanh Hương'
          });
        } else {
          const config = loginOptions.find(o => o.value === selectedOption);
          const dept = config?.dept || 'Nội - Nhi';

          let fullName = customNames[selectedOption] || '';

          if (!fullName) {
            const staffs = staffList[dept];
            if (Array.isArray(staffs)) {
              const chief = staffs.find((s) => s.isChief);
              if (chief) fullName = chief.name;
            }
          }

          if (!fullName) {
            const fallbacks: Record<string, string> = {
              'Nội - Nhi': 'Phạm Thị Cánh',
              'Ngoại': 'Trương Thị Ngân',
              'YHCT - PHCN': 'Phạm Thị Hiền',
              'LCK': 'Trần Hoài Thương'
            };
            fullName = fallbacks[dept] || `Điều dưỡng Trưởng ${dept}`;
          }

          onLoginSuccess({
            username: selectedOption,
            role: 'CHIEF_NURSE',
            department: dept,
            fullName
          });
        }
        setIsLoading(false);
      } else {
        setError(`Mật khẩu không chính xác. Vui lòng nhập đúng hoặc liên hệ Trưởng phòng Điều dưỡng để được đặt lại.`);
        setIsLoading(false);
      }
    }, 400);
  };

  const getPasswordStatusText = (option: LoginOption) => {
    if (option === 'staff') return "Tra cứu tự do";
    const rawPass = storedPasswords[option];
    if (rawPass === "" || rawPass === undefined) return "Không mật khẩu (Đăng nhập trực tiếp)";
    return "Đã thiết lập khóa bảo mật";
  };

  const isCurrentPasswordless = selectedOption === 'staff' || (storedPasswords[selectedOption] ?? '') === '';

  return (
    <div id="login-container" className="min-h-screen bg-[#F4F7FB] flex flex-col justify-between">
      {/* Top Clinical HIS Institutional Strip */}
      <div className="w-full bg-[#172B4D] border-b border-[#0F213E] px-4 py-2.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between text-xs text-white">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#00A6A6] inline-block" />
            <span className="font-bold tracking-wide uppercase">
              {uiSettings?.hospitalName || 'BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG'}
            </span>
          </div>
          <span className="text-[#CBD5E1] font-medium hidden sm:inline">
            {uiSettings?.appTitle || 'Hệ thống Quản lý Điều dưỡng HIS'}
          </span>
        </div>
      </div>

      {/* Centered Login Card Container */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        <motion.div
          id="login-card"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="w-full max-w-md bg-white border border-[#DCE4EE] rounded-xl overflow-hidden shadow-lg"
        >
          {/* Top Accent Bar */}
          <div className="h-1.5 w-full bg-[#1677FF]" />

          <div className="p-6 sm:p-8">
            {/* Portal Header */}
            <div className="flex flex-col items-center text-center mb-6">
              {uiSettings?.logoType === 'custom' && uiSettings.customLogoUrl ? (
                <div className="w-14 h-14 bg-white border border-[#DCE4EE] rounded-xl flex items-center justify-center p-1.5 shadow-sm mb-3.5">
                  <img
                    src={uiSettings.customLogoUrl}
                    alt="Logo Bệnh viện"
                    className="w-full h-full object-contain rounded-lg"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className="w-12 h-12 bg-[#1677FF] rounded-xl flex items-center justify-center text-white shadow-sm mb-3.5">
                  <Activity className="w-6 h-6" />
                </div>
              )}
              <span className="text-[11px] font-bold uppercase tracking-wider bg-[#EFF6FF] text-[#1D4ED8] px-3 py-1 rounded-md border border-[#BFDBFE] mb-2">
                {uiSettings?.hospitalName || 'BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG'}
              </span>
              <h2 className="text-xl font-bold text-[#172B4D] tracking-tight">CỔNG ỦY QUYỀN SỐ HÓA</h2>
              <p className="text-xs text-[#64748B] mt-1 font-medium">
                Hệ Thống Phân Công Lịch Trực &amp; Thẩm Định Nhân Lực Điều Dưỡng
              </p>
            </div>

            {/* Action Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Department / Division Select Dropdown */}
              <div className="space-y-1.5">
                <label htmlFor="dept-select-option" className="flex items-center gap-1.5 text-xs font-bold text-[#172B4D] uppercase tracking-wide">
                  <Building className="w-3.5 h-3.5 text-[#1677FF]" />
                  <span>Chọn Bộ phận đăng nhập</span>
                </label>
                <div className="relative">
                  <select
                    id="dept-select-option"
                    value={selectedOption}
                    onChange={(e) => {
                      setSelectedOption(e.target.value as LoginOption);
                      setError(null);
                      setPassword(''); // Clear fields on change
                    }}
                    className="his-select w-full pl-3.5 pr-10 py-2.5 text-sm font-semibold text-[#172B4D] bg-white border border-[#CBD5E1] hover:border-[#94A3B8] rounded-lg cursor-pointer appearance-none"
                  >
                    {loginOptions.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-white text-[#172B4D] py-2">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[#64748B]">
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </div>
              </div>

              {selectedOption === 'staff' && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="space-y-3.5 pt-1"
                >
                  {/* Staff Department Selection */}
                  <div className="space-y-1.5">
                    <label htmlFor="staff-dept-select" className="flex items-center gap-1.5 text-xs font-bold text-[#172B4D] uppercase tracking-wide">
                      <Building className="w-3.5 h-3.5 text-[#1677FF]" />
                      <span>Chọn Khoa / Phòng làm việc</span>
                    </label>
                    <div className="relative">
                      <select
                        id="staff-dept-select"
                        value={staffDept}
                        onChange={(e) => {
                          setStaffDept(e.target.value);
                          setError(null);
                        }}
                        className="his-select w-full pl-3.5 pr-10 py-2.5 text-sm font-semibold text-[#172B4D] bg-white border border-[#CBD5E1] hover:border-[#94A3B8] rounded-lg cursor-pointer appearance-none"
                      >
                        {Object.keys(staffList).map((dept) => (
                          <option key={dept} value={dept} className="bg-white text-[#172B4D] py-2">
                            {dept}
                          </option>
                        ))}
                      </select>
                      <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[#64748B]">
                        <ChevronDown className="w-4 h-4" />
                      </div>
                    </div>
                  </div>

                  {/* Staff Name Selection */}
                  <div className="space-y-1.5">
                    <label htmlFor="staff-name-select" className="flex items-center gap-1.5 text-xs font-bold text-[#172B4D] uppercase tracking-wide">
                      <User className="w-3.5 h-3.5 text-[#00A6A6]" />
                      <span>Họ và tên của bạn</span>
                    </label>
                    <div className="relative">
                      <select
                        id="staff-name-select"
                        value={selectedStaffId}
                        onChange={(e) => {
                          setSelectedStaffId(e.target.value);
                          setError(null);
                        }}
                        className="his-select w-full pl-3.5 pr-10 py-2.5 text-sm font-semibold text-[#172B4D] bg-white border border-[#CBD5E1] hover:border-[#94A3B8] rounded-lg cursor-pointer appearance-none"
                      >
                        {(staffList[staffDept] || []).map((staff) => (
                          <option key={staff.id} value={staff.id} className="bg-white text-[#172B4D] py-2">
                            {staff.name} ({staff.major})
                          </option>
                        ))}
                      </select>
                      <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-[#64748B]">
                        <ChevronDown className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* Password Input (Hidden or styled as optional when passwordless) */}
              {selectedOption !== 'staff' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label htmlFor="password-input" className="block text-xs font-bold text-[#172B4D] uppercase tracking-wide">
                      Mật khẩu xác minh
                    </label>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                        isCurrentPasswordless
                          ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                          : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      }`}
                    >
                      {getPasswordStatusText(selectedOption)}
                    </span>
                  </div>

                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#64748B]">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      id="password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={isCurrentPasswordless ? 'Không cần mật khẩu — nhấn Đăng nhập' : 'Nhập mật khẩu riêng đã tạo để đăng nhập'}
                      disabled={isCurrentPasswordless}
                      className={`w-full pl-10 pr-10 py-2.5 border rounded-lg text-sm font-medium focus:outline-none transition-colors ${
                        isCurrentPasswordless
                          ? 'bg-[#F8FAFC] border-[#BBF7D0] text-[#475569] placeholder-[#64748B] cursor-not-allowed'
                          : 'bg-white border-[#CBD5E1] text-[#172B4D] placeholder-[#94A3B8] focus:border-[#1677FF]'
                      }`}
                    />
                    {!isCurrentPasswordless && (
                      <button
                        id="toggle-pass-visibility-btn"
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#64748B] hover:text-[#172B4D] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    )}
                  </div>

                  {isCurrentPasswordless ? (
                    <p className="text-[11px] text-[#15803D] font-medium flex items-start gap-1.5 leading-relaxed bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg px-2.5 py-2">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#16A34A]" />
                      <span>
                        Tài khoản này hiện tại chưa đặt mật khẩu khoa học. Mọi thành viên có quyền truy cập trực tiếp và có thể thiết lập mật khẩu bảo mật riêng từ menu sau khi đăng nhập.
                      </span>
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#64748B] leading-relaxed">
                      Tài khoản này đã được đặt mật khẩu khóa riêng. Nhập mật khẩu để tiếp tục.
                    </p>
                  )}
                </div>
              )}

              {/* Feedback alerts */}
              {error && (
                <motion.div
                  id="login-error-alert"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-lg flex items-start gap-2.5 text-xs font-medium text-[#B91C1C]"
                >
                  <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <span>{error}</span>
                </motion.div>
              )}

              {/* Submit Action Button */}
              <button
                id="login-submit-btn"
                type="submit"
                disabled={isLoading}
                className="his-btn his-btn-primary w-full py-2.5 px-4 text-xs font-bold uppercase tracking-wider rounded-lg"
              >
                {isLoading ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-1.5 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    <span>Xác nhận danh tính khoa trực...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Bắt đầu Đăng nhập</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </motion.div>
      </div>

      {/* Hospital Footer signature */}
      <div className="pb-6 px-4 text-center text-[11px] text-[#64748B] font-medium">
        <p>© 2026 BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG BẮC GIANG</p>
        <p className="text-[#94A3B8] mt-0.5">Đường Lê Lợi, Phường Hoàng Văn Thụ, Thành phố Bắc Giang</p>
      </div>
    </div>
  );
}
