import React from 'react';
import { Role, Department, AppNotification, AuthUser, GlobalUISettings, DepartmentRecord } from '../types';
import { normalizeDeptAccountId } from '../lib/rbac';
import {
  Shield,
  Users,
  Building,
  FileSpreadsheet,
  Sparkles,
  Bell,
  BellOff,
  Trash,
  LogOut,
  KeyRound,
  Palette,
  HeartPulse,
  Activity,
  Stethoscope,
  Settings,
  Upload,
  Keyboard,
  List,
  Info,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  RotateCcw
} from 'lucide-react';

interface HeaderProps {
  currentUser: AuthUser;
  onLogout: () => void;
  onOpenPasswordModal: () => void;
  currentRole: Role;
  onChangeRole: (role: Role) => void;
  selectedDepartment: Department;
  onChangeDepartment: (dept: Department) => void;
  onResetData: () => void;
  onTriggerAI: () => void;
  isAiLoading: boolean;
  notifications: AppNotification[];
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: (role: Role, department?: Department) => void;
  onClearNotifications: (role: Role, department?: Department) => void;
  enableCellDropdown: boolean;
  onChangeEnableCellDropdown: (val: boolean) => void;
  enableBottomKeypad: boolean;
  onChangeEnableBottomKeypad: (val: boolean) => void;
  departments?: Department[];
  departmentRecords?: DepartmentRecord[];
  uiSettings: GlobalUISettings;
  onUpdateUISettings: (patch: Partial<GlobalUISettings>, immediate?: boolean) => void;
  onResetUISettings?: () => void;
  uiSyncStatus?: 'idle' | 'saving' | 'saved' | 'error';
}

function compressLogoFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      if (!rawDataUrl) {
        reject(new Error('Dữ liệu ảnh trống.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        const MAX_SIZE = 256;
        let { width, height } = img;
        if (width > MAX_SIZE || height > MAX_SIZE) {
          if (width > height) {
            height = Math.round((height * MAX_SIZE) / width);
            width = MAX_SIZE;
          } else {
            width = Math.round((width * MAX_SIZE) / height);
            height = MAX_SIZE;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const pngDataUrl = canvas.toDataURL('image/png');
        if (pngDataUrl.length < 300000) {
          resolve(pngDataUrl);
        } else {
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default function Header({
  currentUser,
  onLogout,
  onOpenPasswordModal,
  currentRole,
  onChangeRole,
  selectedDepartment,
  onChangeDepartment,
  onResetData,
  onTriggerAI,
  isAiLoading,
  notifications,
  onMarkAsRead,
  onMarkAllAsRead,
  onClearNotifications,
  enableCellDropdown,
  onChangeEnableCellDropdown,
  enableBottomKeypad,
  onChangeEnableBottomKeypad,
  departments: departmentsProp,
  departmentRecords = [],
  uiSettings,
  onUpdateUISettings,
  onResetUISettings,
  uiSyncStatus = 'idle'
}: HeaderProps) {
  const [isOpenNotif, setIsOpenNotif] = React.useState(false);
  const notifRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsOpenNotif(false);
      }
    }
    if (isOpenNotif) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpenNotif]);

  const departments: Department[] = departmentsProp || ['Nội - Nhi', 'Ngoại', 'YHCT - PHCN', 'LCK'];

  const {
    bgType,
    bgColorClass,
    bgGradientClass,
    bgImageUrl,
    bgOpacity,
    bgBlur,
    logoType,
    customLogoUrl,
    hospitalName,
    appTitle,
    appSubtitle
  } = uiSettings;

  const [isConfirmingDelete, setIsConfirmingDelete] = React.useState(false);
  const [isOpenThemePanel, setIsOpenThemePanel] = React.useState(false);

  const handleSelectBgOpacity = (val: number) => {
    onUpdateUISettings({ bgOpacity: val }, false);
  };

  const handleSelectBgBlur = (val: number) => {
    onUpdateUISettings({ bgBlur: val }, false);
  };

  const handleUpdateHospitalName = (val: string) => {
    onUpdateUISettings({ hospitalName: val }, false);
  };

  const handleUpdateAppTitle = (val: string) => {
    onUpdateUISettings({ appTitle: val }, false);
  };

  const handleUpdateAppSubtitle = (val: string) => {
    onUpdateUISettings({ appSubtitle: val }, false);
  };

  const PRESET_COLORS = [
    { label: 'Trắng Y Tế Chuẩn', class: 'bg-white border-b border-[#DCE4EE] text-[#172B4D]', preview: 'bg-white border border-slate-300' },
    { label: 'Xanh Bệnh Viện', class: 'bg-[#F0F9FF] border-b border-[#BAE6FD] text-[#172B4D]', preview: 'bg-sky-100 border border-sky-300' },
    { label: 'Xanh Ngọc Y Tế', class: 'bg-[#F0FDFA] border-b border-[#99F6E4] text-[#172B4D]', preview: 'bg-teal-100 border border-teal-300' },
    { label: 'Lá Kháng Khuẩn', class: 'bg-[#ECFDF5] border-b border-[#BBF7D0] text-[#172B4D]', preview: 'bg-emerald-100 border border-emerald-300' },
    { label: 'Hồng Chăm Sóc', class: 'bg-[#FFF1F2] border-b border-[#FECDD3] text-[#172B4D]', preview: 'bg-rose-100 border border-rose-300' },
    { label: 'Xám Phòng Sạch', class: 'bg-[#F8FAFC] border-b border-[#CBD5E1] text-[#172B4D]', preview: 'bg-slate-200 border border-slate-300' },
  ];

  const PRESET_GRADIENTS = [
    { label: 'Bình Minh Sông Thương', class: 'bg-gradient-to-r from-[#EFF6FF] via-[#F0FDFA] to-[#ECFDF5] border-b border-[#BFDBFE] text-[#172B4D]', preview: 'bg-gradient-to-r from-blue-100 via-teal-100 to-emerald-100' },
    { label: 'Sắc Xuân Y Khoa', class: 'bg-gradient-to-r from-[#ECFDF5] to-[#F0FDFA] border-b border-[#99F6E4] text-[#172B4D]', preview: 'bg-gradient-to-r from-emerald-100 to-teal-100' },
    { label: 'Xanh Lâm Sàng', class: 'bg-gradient-to-r from-[#F0F9FF] via-[#EFF6FF] to-[#EEF2FF] border-b border-[#BFDBFE] text-[#172B4D]', preview: 'bg-gradient-to-r from-sky-100 via-blue-100 to-indigo-100' },
    { label: 'Ấm Áp Tình Thương', class: 'bg-gradient-to-r from-[#FFF1F2] to-[#FFFBEB] border-b border-[#FECDD3] text-[#172B4D]', preview: 'bg-gradient-to-r from-rose-100 to-amber-100' },
  ];

  const PRESET_IMAGES = [
    { label: 'Không gian Y khoa Thư thái', url: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&q=80&w=1200' },
    { label: 'Phòng thực nghiệm hiện đại', url: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&q=80&w=1200' },
    { label: 'Sóng Sinh Học Mềm Mại', url: 'https://images.unsplash.com/photo-1557683316-973673baf926?auto=format&fit=crop&q=80&w=1200' },
    { label: 'Bình minh Bắc Giang nhạt', url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&q=80&w=1200' },
  ];

  const PRESET_LOGOS = [
    { type: 'spreadsheet', label: 'Bảng xếp lịch', icon: <FileSpreadsheet className="w-4 h-4 text-[#1677FF]" /> },
    { type: 'heart-pulse', label: 'Nhịp tim y khoa', icon: <HeartPulse className="w-4 h-4 text-[#DC2626]" /> },
    { type: 'activity', label: 'Sóng tâm đồ', icon: <Activity className="w-4 h-4 text-[#00A6A6]" /> },
    { type: 'stethoscope', label: 'Ống nghe lâm sàng', icon: <Stethoscope className="w-4 h-4 text-[#1D4ED8]" /> },
    { type: 'shield', label: 'Khiên bảo vệ', icon: <Shield className="w-4 h-4 text-[#0284C7]" /> },
    { type: 'building', label: 'Tòa nhà bệnh viện', icon: <Building className="w-4 h-4 text-[#D97706]" /> },
  ];

  const handleSelectBgType = (type: 'color' | 'gradient' | 'image') => {
    onUpdateUISettings({ bgType: type }, true);
  };

  const handleSelectColor = (colorClass: string) => {
    onUpdateUISettings({ bgColorClass: colorClass }, true);
  };

  const handleSelectGradient = (gradClass: string) => {
    onUpdateUISettings({ bgGradientClass: gradClass }, true);
  };

  const handleSelectImage = (url: string, immediate = true) => {
    onUpdateUISettings({ bgImageUrl: url }, immediate);
  };

  const handleSelectLogo = (logo: string) => {
    onUpdateUISettings({ logoType: logo }, true);
  };

  const renderLogoIcon = () => {
    if (logoType === 'custom') {
      if (customLogoUrl) {
        return <img src={customLogoUrl} alt="Hospital Logo" className="w-full h-full object-contain rounded-lg" referrerPolicy="no-referrer" />;
      }
      return <Upload className="w-6 h-6 sm:w-7 sm:h-7 text-white" />;
    }
    switch (logoType) {
      case 'heart-pulse':
        return <HeartPulse className="w-6 h-6 sm:w-7 sm:h-7 text-white" />;
      case 'activity':
        return <Activity className="w-6 h-6 sm:w-7 sm:h-7 text-white" />;
      case 'stethoscope':
        return <Stethoscope className="w-6 h-6 sm:w-7 sm:h-7 text-white" />;
      case 'shield':
        return <Shield className="w-6 h-6 sm:w-7 sm:h-7 text-white" />;
      case 'building':
        return <Building className="w-6 h-6 sm:w-7 sm:h-7 text-white" />;
      case 'spreadsheet':
      default:
        return <FileSpreadsheet className="w-6 h-6 sm:w-7 sm:h-7 text-white" />;
    }
  };

  const activeNotifications = (notifications || []).filter(n => {
    if (currentRole === 'CHIEF_NURSE') {
      return n.targetRole === 'CHIEF_NURSE' && (!n.targetDepartment || n.targetDepartment === selectedDepartment);
    }
    if (currentRole === 'HEAD_OF_NURSING') {
      return n.targetRole === 'HEAD_OF_NURSING';
    }
    return n.targetRole === 'ADMIN' || n.targetRole === 'CHIEF_NURSE' || n.targetRole === 'HEAD_OF_NURSING';
  });

  const unreadCount = activeNotifications.filter(n => !n.isRead).length;

  const roleLabels = {
    CHIEF_NURSE: {
      label: 'Điều dưỡng Trưởng khoa',
      icon: <Users className="w-3.5 h-3.5" />,
      color: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
    },
    HEAD_OF_NURSING: {
      label: 'Trưởng phòng Điều dưỡng',
      icon: <Shield className="w-3.5 h-3.5" />,
      color: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
    },
    ADMIN: {
      label: 'Quản trị hệ thống (Admin)',
      icon: <Settings className="w-3.5 h-3.5" />,
      color: 'bg-[#F1F5F9] text-[#172B4D] border-[#CBD5E1]'
    }
  };

  let headerBgClass = "";
  let headerStyle: React.CSSProperties = {};

  if (bgType === 'color') {
    headerBgClass = bgColorClass;
  } else if (bgType === 'gradient') {
    headerBgClass = bgGradientClass;
  } else {
    headerBgClass = "border-b border-[#DCE4EE] text-[#172B4D]";
    headerStyle = {
      backgroundImage: `url(${bgImageUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }

  const overlayStyle: React.CSSProperties = bgType === 'image' ? {
    backgroundColor: `rgba(255, 255, 255, ${bgOpacity / 100})`,
    backdropFilter: `blur(${bgBlur}px)`,
    WebkitBackdropFilter: `blur(${bgBlur}px)`,
  } : {};

  const getDisplayUserInfo = () => {
    let liveNames: Record<string, string> = {};
    try {
      const cachedNames = localStorage.getItem('song_thuong_account_names_v3');
      if (cachedNames) {
        liveNames = JSON.parse(cachedNames);
      }
    } catch (e) {
      console.error(e);
    }

    if (currentUser.role === 'ADMIN') {
      const customName = liveNames['admin'] || currentUser.fullName;
      return {
        fullName: customName && !customName.includes('Quản trị viên') ? customName : 'Quản trị viên Hệ thống',
        title: 'Hệ thống Admin'
      };
    }

    if (currentUser.role === 'HEAD_OF_NURSING') {
      return {
        fullName: liveNames['phongdieuduong'] || 'Nguyễn Thanh Hương',
        title: 'Trưởng phòng Điều dưỡng'
      };
    }

    const dept = currentUser.department || 'Nội - Nhi';
    const userKey = normalizeDeptAccountId(dept);

    let fullName = userKey ? liveNames[userKey] : '';
    if (!fullName) {
      fullName = currentUser.fullName;
    }

    if (!fullName || fullName.startsWith('Điều dưỡng Trưởng Khoa')) {
      try {
        const cached = localStorage.getItem('song_thuong_staff_list_v1');
        if (cached) {
          const staffList = JSON.parse(cached);
          const staffs = staffList[dept];
          if (Array.isArray(staffs)) {
            const chief = staffs.find((s: any) => s.isChief);
            if (chief) fullName = chief.name;
          }
        }
      } catch (e) {
        console.error(e);
      }

      if (!fullName || fullName.startsWith('Điều dưỡng Trưởng Khoa')) {
        const fallbacks: Record<string, string> = {
          'Nội - Nhi': 'Phạm Thị Cánh',
          'Ngoại': 'Trương Thị Ngân',
          'YHCT - PHCN': 'Phạm Thị Hiền',
          'LCK': 'Trần Hoài Thương'
        };
        fullName = fallbacks[dept] || 'Điều dưỡng Trưởng';
      }
    }

    return {
      fullName,
      title: `Điều dưỡng trưởng khoa ${dept}`
    };
  };

  const displayUser = getDisplayUserInfo();

  return (
    <header
      className={`relative z-40 shadow-xs transition-colors duration-200 ${headerBgClass}`}
      style={headerStyle}
    >
      <div className="w-full h-full" style={overlayStyle}>
        {/* Main top bar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-row items-center justify-between py-3 sm:py-3.5 gap-3">
            {/* Brand Logo & Name */}
            <div className="flex items-center gap-3 min-w-0 flex-1 md:flex-initial">
              <div
                className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                  logoType === 'custom' && customLogoUrl ? 'bg-white border border-[#DCE4EE] p-1' : 'bg-[#1677FF] text-white'
                }`}
              >
                {renderLogoIcon()}
              </div>
              <div className="min-w-0 flex-1">
                {/* Row 1: Hospital Name & Version */}
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap mb-1">
                  <span className="text-[10px] sm:text-[11px] font-bold tracking-wide text-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 rounded border border-[#BFDBFE] uppercase truncate max-w-[220px] sm:max-w-none">
                    {hospitalName}
                  </span>
                  <span className="text-[#475569] text-[10px] font-mono font-semibold bg-[#F1F5F9] border border-[#CBD5E1] px-1.5 py-0.5 rounded shrink-0">
                    v1.2.0
                  </span>
                </div>
                {/* Row 2: Title and Subtitle */}
                {(() => {
                  const isDarkOrImageBanner = bgType === 'image' && bgOpacity < 75;
                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 min-w-0">
                      <h1 className="text-sm sm:text-base md:text-lg font-bold text-[#172B4D] tracking-tight uppercase leading-snug truncate">
                        {appTitle}
                      </h1>
                      <span
                        className="hidden sm:inline-block w-px h-4 shrink-0"
                        style={{ backgroundColor: isDarkOrImageBanner ? 'rgba(255, 255, 255, 0.55)' : '#94A3B8' }}
                      />
                      <span
                        className={`text-[11px] sm:text-xs font-semibold truncate inline-block max-w-full ${
                          isDarkOrImageBanner
                            ? 'text-white px-2.5 py-0.5 rounded-md'
                            : 'text-[#1E293B]'
                        }`}
                        style={
                          isDarkOrImageBanner
                            ? {
                                backgroundColor: 'rgba(15, 33, 62, 0.58)',
                                border: '1px solid rgba(255, 255, 255, 0.3)',
                              }
                            : undefined
                        }
                      >
                        {appSubtitle}
                      </span>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Right Action Side: Roles & Settings */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Role Switcher based on security permissions */}
              {currentUser.role === 'ADMIN' && (
                <div className="flex items-center gap-1.5 border-l border-[#DCE4EE] pl-2 shrink-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] hidden xl:inline">
                    Giả lập:
                  </span>
                  <div className="inline-flex rounded-lg border border-[#DCE4EE] p-0.5 bg-[#F1F5F9]">
                    {(Object.keys(roleLabels) as Role[]).map((role) => (
                      <button
                        key={role}
                        id={`role-btn-${role}`}
                        onClick={() => onChangeRole(role)}
                        className={`flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                          currentRole === role
                            ? 'bg-white text-[#1677FF] border border-[#CBD5E1] shadow-xs'
                            : 'text-[#475569] hover:text-[#172B4D] hover:bg-[#E2E8F0]'
                        }`}
                        title={`Chuyển sang vai trò: ${roleLabels[role].label}`}
                      >
                        <span className={`shrink-0 ${currentRole === role ? 'text-[#1677FF]' : 'text-[#64748B]'}`}>
                          {roleLabels[role].icon}
                        </span>
                        <span className="hidden xl:inline">
                          {roleLabels[role].label.replace(' hệ thống', '').replace('Điều dưỡng ', 'ĐĐ ').replace('Trưởng phòng ', 'TP ')}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* User Session Widget & Log out */}
              <div className="flex items-center gap-1.5 sm:gap-2 border-l border-[#DCE4EE] pl-2 shrink-0">
                <div className="flex items-center gap-2 bg-white border border-[#DCE4EE] rounded-lg px-2 py-1 shrink-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 bg-[#EFF6FF] border border-[#BFDBFE] rounded-full flex items-center justify-center font-bold text-[#1D4ED8] text-xs shrink-0 select-none">
                    {displayUser.fullName ? displayUser.fullName.split(' ').pop()?.charAt(0) : 'U'}
                  </div>
                  <div className="hidden md:flex flex-col text-left leading-tight min-w-0">
                    <span className="text-xs font-bold text-[#172B4D] whitespace-nowrap">
                      {displayUser.fullName}
                    </span>
                    <span className="text-[10px] font-semibold text-[#1677FF] tracking-wide uppercase whitespace-nowrap">
                      {displayUser.title}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    id="btn-open-password-config"
                    onClick={onOpenPasswordModal}
                    className="his-btn his-btn-secondary px-2 py-1.5 text-[11px] font-semibold"
                    title={currentUser.role === 'ADMIN' || currentUser.role === 'HEAD_OF_NURSING' ? 'Quản lý mật khẩu toàn bộ phòng/khoa' : 'Thay đổi mật khẩu tài khoản của bạn'}
                    type="button"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#1677FF]" />
                    <span className="hidden xl:inline">Mật khẩu</span>
                  </button>
                  <button
                    id="btn-logout"
                    onClick={onLogout}
                    className="his-btn px-2 py-1.5 text-[11px] font-semibold bg-white border border-[#CBD5E1] text-[#475569] hover:text-[#DC2626] hover:bg-[#FEF2F2] hover:border-[#FECACA]"
                    title="Đăng xuất khỏi hệ thống"
                    type="button"
                  >
                    <LogOut className="w-3.5 h-3.5 text-[#DC2626]" />
                    <span className="hidden xl:inline">Thoát</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sub-bar for roles & workflows */}
        <div className="border-t border-[#DCE4EE] bg-[#F8FAFC] py-2">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-row items-center justify-between gap-3 text-xs">
            {/* Controls for current active Chief Nurse */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {currentRole === 'CHIEF_NURSE' && (
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[#64748B] font-bold uppercase tracking-wider text-[10px] shrink-0 hidden sm:inline">
                    Khoa điều hành:
                  </span>
                  {currentUser.role === 'CHIEF_NURSE' ? (
                    <div className="px-2.5 py-1 bg-[#ECFDF5] text-[#15803D] rounded-md text-xs font-semibold border border-[#BBF7D0] flex items-center gap-1.5 shrink-0">
                      <span className="w-2 h-2 rounded-full bg-[#16A34A] shrink-0" />
                      <span className="truncate">Khoa {currentUser.department} (Hệ chính thức)</span>
                      {departmentRecords.find(d => d.name === currentUser.department)?.status === 'PAUSED' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] text-[10px] font-bold">
                          Đang tạm ngưng
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="inline-flex rounded-lg border border-[#DCE4EE] p-0.5 bg-[#F1F5F9] overflow-x-auto max-w-full shrink-0">
                      {departments.map((dept) => {
                        const isPaused = departmentRecords.find(d => d.name === dept)?.status === 'PAUSED';
                        return (
                          <button
                            key={dept}
                            id={`dept-tab-${dept.replace(/\s+/g, '')}`}
                            onClick={() => onChangeDepartment(dept)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                              selectedDepartment === dept
                                ? 'bg-white text-[#1677FF] border border-[#CBD5E1] shadow-xs'
                                : 'text-[#475569] hover:text-[#172B4D]'
                            }`}
                          >
                            <span>{dept}</span>
                            {isPaused && <span className="text-[9px] text-[#DC2626] font-extrabold">(Tạm ngưng)</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {currentRole === 'HEAD_OF_NURSING' && (
                <div className="flex items-center gap-1.5 text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-1 rounded-md text-xs font-medium min-w-0">
                  <Shield className="w-3.5 h-3.5 text-[#1677FF] shrink-0" />
                  <span className="truncate">
                    <strong>Trưởng phòng:</strong> Xem xét &amp; phê duyệt lịch của các khoa.
                  </span>
                </div>
              )}

              {currentRole === 'ADMIN' && (
                <div className="flex items-center gap-1.5 text-[#172B4D] bg-[#EFF6FF] border border-[#BFDBFE] px-2.5 py-1 rounded-md text-xs font-medium min-w-0">
                  <Settings className="w-3.5 h-3.5 text-[#1677FF] shrink-0" />
                  <span className="truncate">
                    <strong>Admin:</strong> Cấu hình hệ thống.
                  </span>
                </div>
              )}
            </div>

            {/* Action buttons (Right-side container) */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Notification Center Popover */}
              <div className="relative" ref={notifRef}>
                <button
                  id="btn-bell-notification"
                  onClick={() => setIsOpenNotif(!isOpenNotif)}
                  className={`relative p-1.5 sm:p-2 rounded-lg transition-colors border flex items-center justify-center cursor-pointer ${
                    isOpenNotif
                      ? 'bg-[#EFF6FF] text-[#1677FF] border-[#BFDBFE]'
                      : 'bg-white text-[#475569] border-[#CBD5E1] hover:text-[#172B4D] hover:bg-[#F1F5F9]'
                  }`}
                  title="Thông báo tự động"
                  type="button"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-[#DC2626] text-[10px] font-bold text-white tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {isOpenNotif && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#DCE4EE] rounded-xl shadow-xl z-50 text-[#172B4D] overflow-hidden animate-fade-in">
                    {/* Dropdown Header */}
                    <div className="bg-[#172B4D] text-white px-3.5 py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs tracking-wide uppercase tabular-nums">
                          Thông báo ({unreadCount})
                        </span>
                      </div>
                      <div className="flex gap-2.5">
                        {unreadCount > 0 && (
                          <button
                            onClick={() => onMarkAllAsRead(currentRole, selectedDepartment)}
                            className="text-[11px] text-[#93C5FD] hover:text-white font-semibold cursor-pointer"
                            type="button"
                          >
                            Đọc hết
                          </button>
                        )}
                        {activeNotifications.length > 0 && (
                          <button
                            onClick={() => onClearNotifications(currentRole, selectedDepartment)}
                            className="text-[11px] text-[#CBD5E1] hover:text-white font-semibold cursor-pointer"
                            type="button"
                          >
                            Xóa hết
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dropdown List */}
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#DCE4EE]">
                      {activeNotifications.length === 0 ? (
                        <div className="p-8 text-center text-[#64748B] text-xs flex flex-col items-center gap-1.5">
                          <BellOff className="w-6 h-6 text-[#94A3B8]" />
                          <p className="font-semibold text-[#475569] text-xs">Không có thông báo mới</p>
                          <p className="text-[11px] text-[#94A3B8]">Hệ thống sẵn sàng cập nhật theo thời gian thực</p>
                        </div>
                      ) : (
                        activeNotifications.map((notif, idx) => {
                          let badgeColor = 'bg-[#1677FF]';
                          if (notif.type === 'REMINDER') badgeColor = 'bg-[#D97706]';
                          else if (notif.type === 'APPROVED') badgeColor = 'bg-[#16A34A]';
                          else if (notif.type === 'REJECTED') badgeColor = 'bg-[#DC2626]';
                          else if (notif.type === 'CHANGE') badgeColor = 'bg-[#00A6A6]';

                          return (
                            <div
                              key={`${notif.id}-${idx}`}
                              onClick={() => {
                                onMarkAsRead(notif.id);
                              }}
                              className={`p-3 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer flex gap-2.5 items-start ${
                                !notif.isRead ? 'bg-[#EFF6FF]' : 'bg-white'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                                  !notif.isRead ? badgeColor : 'bg-[#CBD5E1]'
                                }`}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-xs text-[#172B4D] block truncate">{notif.title}</span>
                                  <span className="text-[10px] text-[#64748B] shrink-0 font-mono tabular-nums">
                                    {new Date(notif.timestamp).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                                <p className="text-[#475569] text-[11px] leading-relaxed mt-0.5 break-words">{notif.message}</p>
                                {notif.targetDepartment && (
                                  <span className="inline-block mt-1 px-1.5 py-0.5 bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] rounded text-[10px] font-semibold">
                                    Khoa: {notif.targetDepartment}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="bg-[#F8FAFC] px-3 py-2 border-t border-[#DCE4EE] text-[11px] text-center text-[#64748B] font-medium">
                      Hỗ trợ Điều Dưỡng Trưởng Sông Thương
                    </div>
                  </div>
                )}
              </div>

              {/* AI Advise Button */}
              <button
                id="btn-ai-advise"
                onClick={onTriggerAI}
                disabled={isAiLoading}
                className="his-btn his-btn-teal px-2.5 py-1.5 text-[11px] font-semibold shrink-0 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xs:inline whitespace-nowrap">{isAiLoading ? 'Đang phân tích...' : 'Cố vấn chuyên gia AI'}</span>
                <span className="xs:hidden whitespace-nowrap">{isAiLoading ? 'AI...' : 'Cố vấn AI'}</span>
              </button>

              {currentUser.role === 'ADMIN' && (
                <button
                  id="btn-seed-data"
                  onClick={onResetData}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-[#DC2626] hover:text-white hover:bg-[#DC2626] rounded-lg transition-colors cursor-pointer border border-[#FECACA] bg-[#FEF2F2] text-[11px] font-semibold shrink-0"
                  title="Xóa toàn bộ dữ liệu lịch làm việc hiện tại để xếp dữ liệu mới"
                >
                  <Trash className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline whitespace-nowrap">Xóa toàn bộ dữ liệu</span>
                  <span className="md:hidden hidden sm:inline whitespace-nowrap">Xóa dữ liệu</span>
                </button>
              )}

              {/* Theme Settings Button — Only shown to Admin */}
              {currentUser.role === 'ADMIN' && (
                <button
                  id="btn-theme-config"
                  onClick={() => setIsOpenThemePanel(!isOpenThemePanel)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer border text-[11px] font-semibold shrink-0 ${
                    isOpenThemePanel
                      ? 'bg-[#1677FF] border-[#1677FF] text-white'
                      : 'bg-white border-[#CBD5E1] text-[#172B4D] hover:bg-[#F1F5F9]'
                  }`}
                  title="Thay đổi màu, chọn logo hoặc hình ảnh banner cho Header (Dành riêng cho Admin)"
                  type="button"
                >
                  <Palette className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden xs:inline whitespace-nowrap">Giao diện</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Collapsible theme customizer panel */}
        {isOpenThemePanel && currentUser.role === 'ADMIN' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-3">
            <div className="mt-2 text-left p-4 bg-white border border-[#DCE4EE] rounded-xl shadow-md animate-fade-in text-xs text-[#172B4D]">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#DCE4EE] mb-3.5">
                <div className="flex items-center gap-2 font-bold text-[#172B4D] text-sm">
                  <Settings className="w-4 h-4 text-[#1677FF]" />
                  <span>Bảng Tùy Biến Giao Diện &amp; Cấu Hình Hệ Thống (Áp Dụng Mọi Thiết Bị)</span>
                </div>
                <div className="flex items-center gap-2">
                  {uiSyncStatus === 'saving' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      <span>Đang đồng bộ...</span>
                    </span>
                  )}
                  {uiSyncStatus === 'saved' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Đã đồng bộ mọi trình duyệt</span>
                    </span>
                  )}
                  {uiSyncStatus === 'error' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]">
                      <AlertCircle className="w-3 h-3" />
                      <span>Lỗi đồng bộ máy chủ</span>
                    </span>
                  )}
                  {onResetUISettings && (
                    <button
                      onClick={onResetUISettings}
                      className="inline-flex items-center gap-1 text-[#475569] hover:text-[#172B4D] font-semibold px-2 py-1 hover:bg-[#F1F5F9] border border-[#DCE4EE] rounded-md cursor-pointer text-[11px]"
                      title="Khôi phục giao diện mặc định cho toàn bộ hệ thống"
                      type="button"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Mặc định</span>
                    </button>
                  )}
                  <button
                    onClick={() => setIsOpenThemePanel(false)}
                    className="text-[#64748B] hover:text-[#172B4D] font-semibold px-2 py-1 hover:bg-[#F1F5F9] rounded-md cursor-pointer"
                    type="button"
                  >
                    Đóng ×
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                {/* Left Column: Logo Option selection */}
                <div className="md:col-span-4 md:border-r md:border-[#DCE4EE] pr-0 md:pr-4">
                  <p className="font-bold text-[#172B4D] mb-2 uppercase tracking-wide text-[11px]">
                    1. Chọn biểu tượng Logo chính:
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PRESET_LOGOS.map((lg) => (
                      <button
                        key={lg.type}
                        onClick={() => handleSelectLogo(lg.type)}
                        className={`flex items-center gap-2 p-2 border rounded-lg text-left transition-colors cursor-pointer ${
                          logoType === lg.type
                            ? 'border-[#1677FF] bg-[#EFF6FF] font-bold text-[#1D4ED8]'
                            : 'border-[#DCE4EE] text-[#475569] hover:border-[#94A3B8] hover:bg-[#F8FAFC]'
                        }`}
                        type="button"
                      >
                        <div className="p-1 bg-white rounded border border-[#DCE4EE]">
                          {lg.icon}
                        </div>
                        <span className="text-[11px] leading-tight truncate">{lg.label}</span>
                      </button>
                    ))}

                    {/* Custom upload representation option button */}
                    {customLogoUrl && (
                      <button
                        onClick={() => handleSelectLogo('custom')}
                        className={`flex items-center gap-1.5 p-2 border rounded-lg text-left transition-colors cursor-pointer ${
                          logoType === 'custom'
                            ? 'border-[#1677FF] bg-[#EFF6FF] font-bold text-[#1D4ED8]'
                            : 'border-[#DCE4EE] text-[#475569] hover:border-[#94A3B8]'
                        }`}
                        type="button"
                      >
                        <div className="p-1 bg-white rounded border border-[#DCE4EE] flex items-center justify-center shrink-0 w-6 h-6">
                          <img src={customLogoUrl} alt="Logo tải lên" className="w-4 h-4 object-contain rounded" referrerPolicy="no-referrer" />
                        </div>
                        <span className="text-[11px] leading-tight truncate">Logo Tải Lên</span>
                      </button>
                    )}
                  </div>

                  {/* Upload Logo area */}
                  <div className="mt-3 pt-3 border-t border-[#DCE4EE]">
                    <p className="font-bold text-[#172B4D] mb-1.5 uppercase tracking-wide text-[11px]">
                      Tải file logo bệnh viện mới:
                    </p>

                    <div className="flex flex-col gap-2 p-2.5 bg-[#F8FAFC] rounded-lg border border-[#DCE4EE]">
                      {customLogoUrl ? (
                        <div className="flex items-center justify-between gap-1.5 bg-white p-2 rounded-lg border border-[#DCE4EE]">
                          <div className="flex items-center gap-2 min-w-0">
                            <img src={customLogoUrl} alt="Logo bệnh viện" className="w-7 h-7 object-contain rounded border border-[#DCE4EE] bg-[#F8FAFC]" />
                            <div className="min-w-0">
                              <p className="text-[10px] text-[#15803D] font-bold uppercase tracking-wide">Đã có logo riêng</p>
                              <button
                                onClick={() => handleSelectLogo('custom')}
                                className={`text-[11px] font-semibold block text-left truncate leading-none cursor-pointer mt-0.5 ${
                                  logoType === 'custom' ? 'text-[#1677FF]' : 'text-[#64748B] hover:text-[#172B4D] underline'
                                }`}
                              >
                                {logoType === 'custom' ? 'Đang kích hoạt' : 'Sử dụng logo này'}
                              </button>
                            </div>
                          </div>
                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1 shrink-0 bg-[#FEF2F2] p-1 rounded border border-[#FECACA]">
                              <span className="text-[10px] font-bold text-[#DC2626]">Xóa?</span>
                              <button
                                onClick={() => {
                                  onUpdateUISettings(
                                    {
                                      customLogoUrl: '',
                                      logoType: logoType === 'custom' ? 'spreadsheet' : logoType
                                    },
                                    true
                                  );
                                  setIsConfirmingDelete(false);
                                }}
                                className="bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[10px] font-bold px-1.5 py-0.5 rounded cursor-pointer"
                                type="button"
                              >
                                Xóa
                              </button>
                              <button
                                onClick={() => setIsConfirmingDelete(false)}
                                className="text-[#475569] hover:text-[#172B4D] hover:bg-[#F1F5F9] text-[10px] font-bold px-1.5 py-0.5 rounded cursor-pointer"
                                type="button"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setIsConfirmingDelete(true)}
                              className="text-[#DC2626] hover:bg-[#FEF2F2] p-1.5 rounded cursor-pointer transition-colors shrink-0"
                              title="Xóa logo hiện tại"
                              type="button"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center border border-dashed border-[#CBD5E1] rounded-lg p-2.5 bg-white hover:bg-[#F8FAFC] hover:border-[#1677FF] cursor-pointer transition-colors">
                          <Upload className="w-4 h-4 text-[#64748B] mb-1" />
                          <span className="text-[11px] text-[#475569] font-medium">Bấm để tải ảnh từ thiết bị</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                try {
                                  const compressed = await compressLogoFileToDataUrl(file);
                                  if (compressed) {
                                    onUpdateUISettings({ customLogoUrl: compressed, logoType: 'custom' }, true);
                                  }
                                } catch (err) {
                                  console.error('Error processing logo file:', err);
                                }
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </div>

                {/* Middle Column: Background choice selection */}
                <div className="md:col-span-4 md:border-r md:border-[#DCE4EE] md:pr-4 flex flex-col gap-3 pb-3 md:pb-0">
                  <div>
                    <p className="font-bold text-[#172B4D] mb-2 uppercase tracking-wide text-[11px]">
                      2. Chọn phong cách Nền (Banner):
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => handleSelectBgType('color')}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors flex-1 text-center ${
                          bgType === 'color'
                            ? 'bg-[#1677FF] border-[#1677FF] text-white'
                            : 'bg-white border-[#CBD5E1] text-[#475569] hover:bg-[#F8FAFC]'
                        }`}
                        type="button"
                      >
                        Màu Sáng
                      </button>
                      <button
                        onClick={() => handleSelectBgType('gradient')}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors flex-1 text-center ${
                          bgType === 'gradient'
                            ? 'bg-[#1677FF] border-[#1677FF] text-white'
                            : 'bg-white border-[#CBD5E1] text-[#475569] hover:bg-[#F8FAFC]'
                        }`}
                        type="button"
                      >
                        Gradient
                      </button>
                      <button
                        onClick={() => handleSelectBgType('image')}
                        className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors flex-1 text-center ${
                          bgType === 'image'
                            ? 'bg-[#1677FF] border-[#1677FF] text-white'
                            : 'bg-white border-[#CBD5E1] text-[#475569] hover:bg-[#F8FAFC]'
                        }`}
                        type="button"
                      >
                        Hình Ảnh
                      </button>
                    </div>
                  </div>

                  {/* Sub-selectors for selected Background Type */}
                  <div className="bg-[#F8FAFC] p-2.5 rounded-lg border border-[#DCE4EE] flex-1">
                    {bgType === 'color' && (
                      <div>
                        <p className="font-semibold text-[#475569] mb-2 text-[11px]">Lựa chọn màu đơn sắc nhẹ:</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {PRESET_COLORS.map((c, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleSelectColor(c.class)}
                              className={`flex items-center gap-1.5 p-1.5 border rounded-md cursor-pointer text-left transition-colors hover:bg-white ${
                                bgColorClass === c.class
                                  ? 'border-[#1677FF] bg-white font-bold text-[#1D4ED8]'
                                  : 'border-[#DCE4EE] bg-transparent text-[#475569]'
                              }`}
                              type="button"
                            >
                              <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${c.preview}`} />
                              <span className="text-[11px] truncate">{c.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {bgType === 'gradient' && (
                      <div>
                        <p className="font-semibold text-[#475569] mb-2 text-[11px]">Lựa chọn phối màu gradient:</p>
                        <div className="grid grid-cols-1 gap-1.5">
                          {PRESET_GRADIENTS.map((g, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleSelectGradient(g.class)}
                              className={`flex items-center gap-2 p-1.5 border rounded-md cursor-pointer text-left transition-colors hover:bg-white ${
                                bgGradientClass === g.class
                                  ? 'border-[#1677FF] bg-white font-bold text-[#1D4ED8]'
                                  : 'border-[#DCE4EE] bg-transparent text-[#475569]'
                              }`}
                              type="button"
                            >
                              <span className={`w-8 h-3.5 rounded shrink-0 ${g.preview}`} />
                              <span className="text-[11px] truncate">{g.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {bgType === 'image' && (
                      <div className="flex flex-col gap-2">
                        <p className="font-semibold text-[#475569] mb-1 text-[11px]">Chọn ảnh nền có sẵn hoặc dán link:</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {PRESET_IMAGES.slice(0, 4).map((img, idx) => (
                            <button
                              key={idx}
                              onClick={() => {
                                handleSelectImage(img.url, true);
                              }}
                              className={`flex flex-col border rounded-md overflow-hidden cursor-pointer text-left transition-opacity hover:opacity-90 ${
                                bgImageUrl === img.url
                                  ? 'border-[#1677FF] ring-2 ring-[#BFDBFE]'
                                  : 'border-[#DCE4EE]'
                              }`}
                              type="button"
                            >
                              <img src={img.url} alt={img.label} referrerPolicy="no-referrer" className="w-full h-8 object-cover" />
                              <span className="text-[10px] p-1 truncate block font-medium w-full text-center bg-white text-[#475569]">
                                {img.label}
                              </span>
                            </button>
                          ))}
                        </div>

                        {/* Custom input URL form */}
                        <div className="border-t border-[#DCE4EE] pt-2 flex flex-col gap-1 mt-1">
                          <label className="text-[10px] font-bold text-[#475569] uppercase tracking-wide shrink-0">
                            Dán URL ảnh tùy chọn:
                          </label>
                          <input
                            type="url"
                            placeholder="Link ảnh .jpg"
                            value={bgImageUrl}
                            onChange={(e) => {
                              handleSelectImage(e.target.value, false);
                            }}
                            className="his-input w-full text-[11px] px-2 py-1"
                          />
                        </div>

                        {/* Opacity and Blur controllers */}
                        <div className="border-t border-[#DCE4EE] pt-2 flex flex-col gap-2 mt-1 bg-white p-2.5 rounded-lg border border-[#DCE4EE]">
                          <div className="flex flex-col gap-0.5">
                            <div className="flex justify-between items-center text-[10px] font-bold text-[#475569] uppercase tracking-wide">
                              <span>Độ mờ lớp phủ trắng:</span>
                              <span className="text-[#1677FF] font-bold font-mono text-[11px] tabular-nums">{bgOpacity}%</span>
                            </div>
                            <p className="text-[10px] text-[#64748B] leading-tight mb-1">
                              Giảm độ mờ để ảnh nền hiển thị rõ nét hơn.
                            </p>
                            <input
                              type="range"
                              min="10"
                              max="90"
                              step="5"
                              value={bgOpacity}
                              onChange={(e) => handleSelectBgOpacity(parseInt(e.target.value, 10))}
                              className="w-full h-1.5 bg-[#E2E8F0] rounded-lg appearance-none cursor-pointer accent-[#1677FF]"
                            />
                          </div>

                          <div className="flex flex-col gap-0.5">
                            <div className="flex justify-between items-center text-[10px] font-bold text-[#475569] uppercase tracking-wide">
                              <span>Độ nhòe hình nền (Blur):</span>
                              <span className="text-[#1677FF] font-bold font-mono text-[11px] tabular-nums">{bgBlur}px</span>
                            </div>
                            <p className="text-[10px] text-[#64748B] leading-tight mb-1">
                              Thiết lập 0px để giữ hình ảnh sắc nét nhất.
                            </p>
                            <input
                              type="range"
                              min="0"
                              max="10"
                              step="1"
                              value={bgBlur}
                              onChange={(e) => handleSelectBgBlur(parseInt(e.target.value, 10))}
                              className="w-full h-1.5 bg-[#E2E8F0] rounded-lg appearance-none cursor-pointer accent-[#1677FF]"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: Input Mode Settings */}
                <div className="md:col-span-4 flex flex-col gap-3">
                  <div>
                    <p className="font-bold text-[#172B4D] mb-1 uppercase tracking-wide text-[11px]">
                      3. Cấu hình chế độ nhập liệu toàn hệ thống:
                    </p>
                    <p className="text-[11px] text-[#64748B] leading-normal">
                      Lựa chọn phương thức nhập được áp dụng đồng bộ cho tất cả tài khoản khi chỉnh sửa lịch.
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    {/* Option 1: Cell dropdown */}
                    <label
                      className={`flex items-start gap-2.5 p-2.5 border rounded-lg cursor-pointer transition-colors select-none ${
                        enableCellDropdown
                          ? 'border-[#1677FF] bg-[#EFF6FF]'
                          : 'border-[#DCE4EE] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-[#1677FF] h-4 w-4 rounded cursor-pointer shrink-0"
                        checked={enableCellDropdown}
                        onChange={(e) => onChangeEnableCellDropdown(e.target.checked)}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 text-xs text-[#172B4D] font-bold mb-0.5">
                          <List className="w-3.5 h-3.5 text-[#1677FF] shrink-0" />
                          <span>Danh sách thả xuống (Dropdown)</span>
                        </div>
                        <p className="text-[11px] font-normal text-[#64748B] leading-normal">
                          Mở ô thả xuống trực tiếp tại ô lịch được chọn để gán nhanh ca trực bằng chuột.
                        </p>
                      </div>
                    </label>

                    {/* Option 2: Bottom character bar */}
                    <label
                      className={`flex items-start gap-2.5 p-2.5 border rounded-lg cursor-pointer transition-colors select-none ${
                        enableBottomKeypad
                          ? 'border-[#1677FF] bg-[#EFF6FF]'
                          : 'border-[#DCE4EE] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-[#1677FF] h-4 w-4 rounded cursor-pointer shrink-0"
                        checked={enableBottomKeypad}
                        onChange={(e) => onChangeEnableBottomKeypad(e.target.checked)}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 text-xs text-[#172B4D] font-bold mb-0.5">
                          <Keyboard className="w-3.5 h-3.5 text-[#00A6A6] shrink-0" />
                          <span>Thanh ký tự/phím bấm cuối trang</span>
                        </div>
                        <p className="text-[11px] font-normal text-[#64748B] leading-normal">
                          Ghim thanh bảng phím bấm ở cuối màn hình để nhập nhanh trên máy tính và tablet.
                        </p>
                      </div>
                    </label>
                  </div>

                  <div className="p-2.5 bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg text-[11px] text-[#475569] leading-normal flex items-start gap-2">
                    <Info className="w-3.5 h-3.5 text-[#1677FF] shrink-0 mt-0.5" />
                    <span>Bật đồng thời cả hai giúp thao tác trực quan trên cả màn hình lớn và máy tính bảng.</span>
                  </div>

                  {/* Section 4: Chỉnh sửa thông tin hiển thị */}
                  <div className="border-t border-[#DCE4EE] pt-3 flex flex-col gap-2">
                    <p className="font-bold text-[#172B4D] uppercase tracking-wide text-[11px]">
                      4. Chỉnh sửa thông tin hiển thị:
                    </p>

                    <div className="flex flex-col gap-2 bg-[#F8FAFC] p-2.5 rounded-lg border border-[#DCE4EE]">
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-[#475569] uppercase tracking-wide">
                          Tên bệnh viện / Đơn vị:
                        </label>
                        <input
                          type="text"
                          value={hospitalName}
                          onChange={(e) => handleUpdateHospitalName(e.target.value)}
                          placeholder="Nhập tên bệnh viện..."
                          className="his-input w-full text-xs px-2.5 py-1.5 font-semibold text-[#172B4D]"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-[#475569] uppercase tracking-wide">
                          Tiêu đề hệ thống:
                        </label>
                        <input
                          type="text"
                          value={appTitle}
                          onChange={(e) => handleUpdateAppTitle(e.target.value)}
                          placeholder="Nhập tiêu đề ứng dụng..."
                          className="his-input w-full text-xs px-2.5 py-1.5 font-bold text-[#172B4D]"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-[#475569] uppercase tracking-wide">
                          Phụ đề hệ thống:
                        </label>
                        <input
                          type="text"
                          value={appSubtitle}
                          onChange={(e) => handleUpdateAppSubtitle(e.target.value)}
                          placeholder="Nhập phụ đề ứng dụng..."
                          className="his-input w-full text-xs px-2.5 py-1.5 text-[#475569]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
