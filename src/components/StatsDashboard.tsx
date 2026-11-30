import React, { useState } from 'react';
import { DepartmentSchedule, Staff, DaySchedule, Department, Role } from '../types';
import { getMarch2026Days } from '../initialData';
import { 
  Shield, Users, Calendar, AlertTriangle, TrendingUp, Award, Clock, 
  FileText, Printer, Download, Sparkles, Activity, FileSpreadsheet, 
  Layers, CheckCircle, ChevronRight, RefreshCw, Moon, Search, X, HelpCircle, Check, Globe
} from 'lucide-react';
import MonthSelector from './MonthSelector';
import { exportToExcel, getShortMajor } from './ExcelExporter';
import WordReportModal from './WordReportModal';

interface StatsDashboardProps {
  departmentSchedules: DepartmentSchedule[];
  staffList: Record<string, Staff[]>;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  aiReport?: string | null;
  aiLoading?: boolean;
  onTriggerAI?: () => void;
  currentRole: Role;
}

// Compact and incredibly reliable client-side Markdown to Styled HTML parser
function parseMarkdownToHtml(markdown: string | null): string {
  if (!markdown) return '';
  
  // Escape HTML characters
  let escaped = markdown
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
    
  // Convert Bold
  escaped = escaped.replace(/\*\*(.*?)\*\*/g, '<strong class="font-extrabold text-slate-950 font-sans">$1</strong>');
  escaped = escaped.replace(/\*(.*?)\*/g, '<em class="italic text-gray-800">$1</em>');
  
  // Convert Code Blocks
  escaped = escaped.replace(/```([\s\S]*?)```/g, '<pre class="bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs font-mono text-gray-800 my-2 overflow-x-auto">$1</pre>');
  escaped = escaped.replace(/`(.*?)`/g, '<code class="bg-gray-100 px-1 py-0.5 rounded text-xs font-mono text-rose-600">$1</code>');
  
  // Convert Blockquotes
  escaped = escaped.replace(/^>\s*(.*?)$/gm, '<blockquote class="border-l-4 border-amber-500 pl-4 py-1 italic my-2 text-gray-600">$1</blockquote>');
  
  // Convert Headers (h4, h3, h2)
  escaped = escaped.replace(/^### (.*?)$/gm, '<h4 class="text-xs font-bold text-blue-950 mt-4 mb-2 flex items-center gap-1.5 border-l-2 border-blue-600 pl-2">$1</h4>');
  escaped = escaped.replace(/^## (.*?)$/gm, '<h3 class="text-sm font-extrabold text-blue-900 border-b border-blue-100 pb-2 mt-5 mb-3 uppercase tracking-wide">$1</h3>');
  escaped = escaped.replace(/^# (.*?)$/gm, '<h2 class="text-base font-black text-slate-900 border-b-2 border-gray-200 pb-2 mt-6 mb-4 uppercase tracking-tight">$1</h2>');
  
  // Convert Bullet points
  escaped = escaped.replace(/^\s*[-*]\s*(.*?)$/gm, '<li class="text-xs text-gray-700 leading-relaxed mb-1.5 list-disc ml-5">$1</li>');
  
  // Convert Numbered Lists
  escaped = escaped.replace(/^\s*(\d+)\.\s*(.*?)$/gm, '<li class="text-xs text-gray-700 leading-relaxed mb-1.5 list-decimal ml-5">$2</li>');
  
  // Convert line breaks to paragraphs/spacers
  escaped = escaped.replace(/^\s*$/gm, '<div class="h-2"></div>');
  
  return escaped;
}

export default function StatsDashboard({
  departmentSchedules,
  staffList,
  selectedMonth,
  onChangeMonth,
  aiReport,
  aiLoading = false,
  onTriggerAI,
  currentRole
}: StatsDashboardProps) {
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
      });
    }
    return displayDays;
  }, [selectedMonth]);

  const [selectedDeptFilter, setSelectedDeptFilter] = useState<'All' | Department>('All');
  const [dashboardTab, setDashboardTab] = useState<'VISUAL' | 'ANALYTICS' | 'REPORT'>('VISUAL');
  const [showWordReportModal, setShowWordReportModal] = useState(false);

  // Search, filter, sorting states for advanced HR analytics
  const [analyticsSearchQuery, setAnalyticsSearchQuery] = useState('');
  const [analyticsDeptFilter, setAnalyticsDeptFilter] = useState<'All' | Department>('All');
  const [analyticsSortBy, setAnalyticsSortBy] = useState<'night' | 'work' | 'leaves' | 'yearly'>('night');
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printStatusMsg, setPrintStatusMsg] = useState<string | null>(null);

  // --- ADVANCED HR ANALYTICS COMPUTATIONS ---
  const hrAnalyticsData = React.useMemo(() => {
    // 1. Get all staff across all departments
    const allStaff: (Staff & { department: Department })[] = [];
    Object.entries(staffList).forEach(([dept, list]) => {
      list.forEach(s => {
        allStaff.push({ ...s, department: dept as Department });
      });
    });

    const [currentYear] = selectedMonth.split('-');

    // Find current month's department schedule mapping
    const currentSchedulesMap = new Map<string, DaySchedule>();
    departmentSchedules
      .filter(s => s.month === selectedMonth)
      .forEach(deptSched => {
        deptSched.schedules.forEach(ss => {
          currentSchedulesMap.set(ss.staffId, ss.schedule);
        });
      });

    // Find all schedules in the current year for leave calculations
    const yearlySchedulesList = departmentSchedules.filter(s => s.month.startsWith(currentYear));

    // Calculate metrics for each staff
    const staffMetrics = allStaff.map(staff => {
      // Current Month Stats
      const curSchedule = currentSchedulesMap.get(staff.id) || {};
      let curWorkdays = 0;
      let curNightShifts = 0;
      let cur24hShifts = 0;
      let curLeaves = 0;

      Object.entries(curSchedule).forEach(([dayKey, code]) => {
        if (dayKey.length === 2) {
          if (code === 'X') curWorkdays += 1.0;
          else if (code === 'Đ') {
            curWorkdays += 1.0;
            curNightShifts += 1;
          } else if (code === 'T') {
            curWorkdays += 1.0;
            cur24hShifts += 1;
          } else if (code === 'X/2' || code === 'S' || code === 'C') {
            curWorkdays += 0.5;
          } else if (code === 'P') {
            curLeaves += 1;
          }
        }
      });

      // Yearly Leaves ('P' code)
      let yearlyLeavesUsed = 0;
      yearlySchedulesList.forEach(monthSched => {
        const staffSched = monthSched.schedules.find(ss => ss.staffId === staff.id);
        if (staffSched) {
          Object.entries(staffSched.schedule).forEach(([dayKey, code]) => {
            if (dayKey.length === 2 && code === 'P') {
              yearlyLeavesUsed += 1;
            }
          });
        }
      });

      return {
        id: staff.id,
        name: staff.name,
        gender: staff.gender,
        major: staff.major || 'Chưa rõ',
        department: staff.department,
        isChief: !!staff.isChief,
        curWorkdays,
        curNightShifts,
        cur24hShifts,
        curLeaves,
        yearlyLeavesUsed,
      };
    });

    // 2. Group by Qualification (major)
    const qualificationStatsMap: Record<string, {
      major: string;
      staffCount: number;
      totalWorkdays: number;
      totalNightShifts: number;
      total24hShifts: number;
      totalLeaves: number;
      yearlyLeaves: number;
    }> = {};

    staffMetrics.forEach(sm => {
      const maj = sm.major;
      if (!qualificationStatsMap[maj]) {
        qualificationStatsMap[maj] = {
          major: maj,
          staffCount: 0,
          totalWorkdays: 0,
          totalNightShifts: 0,
          total24hShifts: 0,
          totalLeaves: 0,
          yearlyLeaves: 0,
        };
      }
      const q = qualificationStatsMap[maj];
      q.staffCount += 1;
      q.totalWorkdays += sm.curWorkdays;
      q.totalNightShifts += sm.curNightShifts;
      q.total24hShifts += sm.cur24hShifts;
      q.totalLeaves += sm.curLeaves;
      q.yearlyLeaves += sm.yearlyLeavesUsed;
    });

    const qualificationStats = Object.values(qualificationStatsMap);

    return {
      staffMetrics,
      qualificationStats,
    };
  }, [departmentSchedules, staffList, selectedMonth]);

  // Load custom account name for Head of Nursing
  const headOfNursingName = React.useMemo(() => {
    try {
      const cachedNames = localStorage.getItem('song_thuong_account_names_v3');
      if (cachedNames) {
        const parsed = JSON.parse(cachedNames);
        return parsed.phongdieuduong || 'Nguyễn Thanh Hương';
      }
    } catch (e) {
      console.error(e);
    }
    return 'Nguyễn Thanh Hương';
  }, []);

  // Dynamically filter staffs based on selected filter
  const filteredStaffs = selectedDeptFilter === 'All' 
    ? Object.values(staffList).flat() 
    : (staffList[selectedDeptFilter] || []);
  
  // Calculate total personnel counts
  const totalStaffCount = filteredStaffs.length;
  const chiefNursesCount = filteredStaffs.filter(s => s.isChief).length;

  // Calculate qualification demographics (CNĐĐ, CĐĐĐ, ĐDTC, YSĐK, etc.)
  const qualifications: Record<string, number> = {};
  filteredStaffs.forEach(s => {
    qualifications[s.major] = (qualifications[s.major] || 0) + 1;
  });

  // Calculate average daily attendance (Where schedule code is X, X/2, S, C)
  const dailyAttendance: number[] = Array(days.length).fill(0);
  const dailyTotalPotential: number[] = Array(days.length).fill(0);

  // Leave tallies
  let totalPApplied = 0;
  let totalKLApplied = 0;
  let totalTSApplied = 0;
  let totalHApplied = 0;

  departmentSchedules.forEach(deptSche => {
    // Only process schedules for the selected month!
    if (deptSche.month !== selectedMonth) {
      return;
    }

    // Check if department matches selected filter
    if (selectedDeptFilter !== 'All' && deptSche.department !== selectedDeptFilter) {
      return;
    }

    deptSche.schedules.forEach(staffSche => {
      Object.entries(staffSche.schedule).forEach(([dateStr, code]) => {
        const dayIdx = parseInt(dateStr, 10) - 1;
        
        if (dayIdx >= 0 && dayIdx < days.length) {
          if (code === 'X') {
            dailyAttendance[dayIdx] += 1.0;
          } else if (code === 'X/2' || code === 'S' || code === 'C') {
            dailyAttendance[dayIdx] += 0.5;
          }

          dailyTotalPotential[dayIdx] += 1.0;
        }

        if (code === 'P') totalPApplied++;
        else if (code === 'KL') totalKLApplied++;
        else if (code === 'TS') totalTSApplied++;
        else if (code === 'H') totalHApplied++;
      });
    });
  });

  // Calculate daily active metrics
  const avgAttendance = dailyAttendance.reduce((a, b) => a + b, 0) / (days.length || 1);
  const activeRatio = totalStaffCount > 0 ? (avgAttendance / totalStaffCount) * 100 : 0;

  // Identify Understaffing warnings (Daily active staff < 3 for YHCT / LCK or < 1 for Nội-Nhi / Ngoại)
  const warnings: { date: string; dayName: string; department: Department; count: number; limit: number }[] = [];
  
  days.forEach(d => {
    departmentSchedules.forEach(deptSche => {
      // Only check schedules of selected month
      if (deptSche.month !== selectedMonth) {
        return;
      }

      let deptActive = 0;
      deptSche.schedules.forEach(s => {
        const code = s.schedule[d.dateStr];
        if (code === 'X') deptActive += 1.0;
        else if (code === 'X/2' || code === 'S' || code === 'C') deptActive += 0.5;
      });

      // Strict minimum staffing limits per department on any giving date:
      const limit = deptSche.department === 'YHCT - PHCN' || deptSche.department === 'LCK' ? 3 : 1;
      if (deptActive < limit) {
        warnings.push({
          date: d.dateStr,
          dayName: d.dayName,
          department: deptSche.department,
          count: deptActive,
          limit
        });
      }
    });
  });

  // Calculate department breakdowns for the table report
  const departmentBreakdowns = Object.keys(staffList).map(deptName => {
    const staffs = staffList[deptName] || [];
    const staffCount = staffs.length;
    
    // Get schedule for this department for selectedMonth
    const deptSche = departmentSchedules.find(s => s.department === deptName && s.month === selectedMonth);
    const status = deptSche ? deptSche.status : 'DRAFT';
    
    let deptAttendanceSum = 0;
    let deptPCount = 0;
    let deptKLCount = 0;
    let deptTSCount = 0;
    let deptHCount = 0;
    
    if (deptSche) {
      deptSche.schedules.forEach(staffSche => {
        Object.entries(staffSche.schedule).forEach(([dateStr, code]) => {
          const dayIdx = parseInt(dateStr, 10) - 1;
          if (dayIdx >= 0 && dayIdx < days.length) {
            if (code === 'X') {
              deptAttendanceSum += 1.0;
            } else if (code === 'X/2' || code === 'S' || code === 'C') {
              deptAttendanceSum += 0.5;
            }
          }
          
          if (code === 'P') deptPCount++;
          else if (code === 'KL') deptKLCount++;
          else if (code === 'TS') deptTSCount++;
          else if (code === 'H') deptHCount++;
        });
      });
    }
    
    const avgDeptAttendance = deptAttendanceSum / (days.length || 1);
    const deptActiveRatio = staffCount > 0 ? (avgDeptAttendance / staffCount) * 100 : 0;
    
    return {
      department: deptName,
      staffCount,
      avgAttendance: avgDeptAttendance,
      activeRatio: deptActiveRatio,
      totalShifts: deptAttendanceSum,
      leaves: deptPCount,
      unpaidLeaves: deptKLCount,
      maternityLeaves: deptTSCount,
      studyLeaves: deptHCount,
      status
    };
  });

  // Custom colors for qualification chart
  const qualColors: Record<string, string> = {
    CNĐĐ: '#2563eb', // blue-600
    CĐĐĐ: '#10b981', // emerald-500
    ĐDTC: '#f59e0b', // amber-500
    YSĐK: '#8b5cf6', // violet-500
    TSCT: '#ec4899', // pink-500
    CĐPHCN: '#06b6d4' // cyan-500
  };

  const qualTotal = Object.values(qualifications).reduce((a, b) => a + b, 0);

  // SVG parameters for Qualification donut
  let lastAngle = 0;
  const donutsParts = Object.entries(qualifications).map(([name, val]) => {
    const pct = val / (qualTotal || 1);
    const angle = pct * 360;
    const startAngle = lastAngle;
    const endAngle = lastAngle + angle;
    lastAngle += angle;

    // Convert polar to cartesian
    const radian = (degree: number) => (degree - 90) * Math.PI / 180;
    const x1 = 100 + 70 * Math.cos(radian(startAngle));
    const y1 = 100 + 70 * Math.sin(radian(startAngle));
    const x2 = 100 + 70 * Math.cos(radian(endAngle));
    const y2 = 100 + 70 * Math.sin(radian(endAngle));
    const largeArc = angle > 180 ? 1 : 0;

    return {
      name,
      val,
      pct,
      path: `M ${x1} ${y1} A 70 70 0 ${largeArc} 1 ${x2} ${y2}`,
      color: qualColors[name] || '#6b7280'
    };
  });

  // Compute Clinical Compliance metrics (HR Analytics & Scorecard - Phase 2)
  const complianceScorecard = React.useMemo(() => {
    // Tiêu chí 1: Đảm bảo định mức nhân sự tối thiểu tại các điểm đón tiếp / cận lâm sàng giờ hành chính
    const isStaffingPassed = warnings.length === 0;

    // Tiêu chí 2: Kiểm soát ngày nghỉ Phép (P) trùng lặp vào các ngày cao điểm (Thứ 2 và Thứ 6 hàng tuần)
    let peakLeaveViolationsCount = 0;
    days.forEach(d => {
      if (d.dayName === 'T2' || d.dayName === 'T6') {
        departmentSchedules.forEach(deptSche => {
          if (deptSche.month === selectedMonth) {
            let deptPCount = 0;
            deptSche.schedules.forEach(s => {
              if (s.schedule[d.dateStr] === 'P') {
                deptPCount++;
              }
            });
            if (deptPCount >= 2) {
              peakLeaveViolationsCount++;
            }
          }
        });
      }
    });
    const isPeakLeavePassed = peakLeaveViolationsCount === 0;

    // Tiêu chí 3: Kiểm soát định mức giờ làm việc chuẩn theo Bộ Luật Lao động (22 - 26 ngày công hành chính)
    let laborStandardViolationsCount = 0;
    departmentSchedules.forEach(deptSche => {
      if (deptSche.month === selectedMonth) {
        deptSche.schedules.forEach(staffSche => {
          let workdays = 0;
          Object.values(staffSche.schedule).forEach(code => {
            if (code === 'X' || code === 'X/2' || code === 'S' || code === 'C') {
              workdays += (code === 'X' ? 1.0 : 0.5);
            }
          });
          if (workdays > 26 || workdays < 18) {
            laborStandardViolationsCount++;
          }
        });
      }
    });
    const isLaborStandardPassed = laborStandardViolationsCount === 0;

    // Tiêu chí 4: Lực lượng Cử nhân (CNĐĐ/KTV >= 25%) & Giám sát quản lý
    const totalCN = qualifications['CNĐĐ'] || 0;
    const pctCN = totalCN / (qualTotal || 1);
    const isCnPassed = pctCN >= 0.25;

    let hasSupervision = true;
    let checkedDeptsCount = 0;
    Object.keys(staffList).forEach(deptName => {
      const sched = departmentSchedules.find(s => s.department === deptName && s.month === selectedMonth);
      if (sched) {
        checkedDeptsCount++;
        const staffsOfDept = staffList[deptName] || [];
        const chief = staffsOfDept.find(s => s.isChief);
        if (chief) {
          const chiefSched = sched.schedules.find(s => s.staffId === chief.id);
          if (chiefSched) {
            let totalActive = 0;
            Object.values(chiefSched.schedule).forEach(code => {
              if (code === 'X' || code === 'X/2' || code === 'S' || code === 'C') {
                totalActive += (code === 'X' ? 1.0 : 0.5);
              }
            });
            if (totalActive < 10) {
              hasSupervision = false;
            }
          } else {
            hasSupervision = false;
          }
        } else {
          hasSupervision = false;
        }
      }
    });
    const isSupervisionPassed = (checkedDeptsCount > 0 ? hasSupervision : true) && isCnPassed;

    // Total score (25 points per criterion)
    let score = 0;
    if (isStaffingPassed) score += 25;
    if (isPeakLeavePassed) score += 25;
    if (isLaborStandardPassed) score += 25;
    if (isSupervisionPassed) score += 25;

    return {
      pctCN,
      isCnPassed,
      isStaffingPassed,
      isPeakLeavePassed,
      peakLeaveViolationsCount,
      isLaborStandardPassed,
      laborStandardViolationsCount,
      isSupervisionPassed,
      score,
      warningsCount: warnings.length
    };
  }, [qualifications, qualTotal, warnings, departmentSchedules, selectedMonth, staffList, days]);

  // SVG parameters for dynamic days attendance sheet trending line
  const maxAttendance = Math.max(...dailyAttendance, 1);
  const paddingX = 40;
  const paddingY = 20;
  const width = 600;
  const height = 180;
  const chartW = width - paddingX * 2;
  const chartH = height - paddingY * 2;

  // Calculate coordinates
  const linePoints = dailyAttendance.map((val, idx) => {
    const x = paddingX + (idx / (days.length - 1 || 1)) * chartW;
    const y = paddingY + chartH - (val / (totalStaffCount || 1)) * chartH;
    return { x, y, val, date: idx + 1 };
  });

  const pathD = linePoints.length > 0 
    ? `M ${linePoints[0].x} ${linePoints[0].y} ` + linePoints.slice(1).map(p => `L ${p.x} ${p.y}`).join(' ')
    : '';

  const areaD = linePoints.length > 0
    ? `${pathD} L ${linePoints[linePoints.length-1].x} ${paddingY + chartH} L ${linePoints[0].x} ${paddingY + chartH} Z`
    : '';

  const [yearStr, monthStr] = selectedMonth.split('-');

  // Function to print report - Open professional options modal to overcome iframe restrictions
  const handlePrintReport = () => {
    setShowPrintModal(true);
    setPrintStatusMsg(null);
  };

  const handleOpenPrintWindow = () => {
    const reportElem = document.getElementById('printable-report-area');
    if (!reportElem) {
      setPrintStatusMsg("❌ Không tìm thấy vùng dữ liệu báo cáo để in.");
      return;
    }

    const htmlContent = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>In Báo Cáo Hành Chính - Bệnh viện Đa khoa Sông Thương</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    @media print {
      body { background: white !important; color: black !important; padding: 0 !important; margin: 0 !important; }
      .no-print { display: none !important; }
      @page { margin: 20mm 15mm 20mm 30mm; size: A4; }
    }
    body { font-family: 'Times New Roman', Times, serif; background: #f8fafc; color: #0f172a; padding: 2rem; }
    .report-container { max-width: 900px; margin: 0 auto; background: white; padding: 3rem; border-radius: 0.5rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
    table { width: 100%; border-collapse: collapse; margin-top: 1rem; margin-bottom: 1rem; }
    th, td { border: 1px solid #000; padding: 6px 10px; text-align: left; }
    th { background-color: #f1f5f9; font-weight: bold; text-align: center; }
  </style>
</head>
<body>
  <div class="max-w-4xl mx-auto mb-4 flex justify-between items-center no-print bg-blue-50 border border-blue-200 p-3.5 rounded-xl text-blue-900 text-sm font-bold shadow-sm">
    <div class="flex items-center gap-2">
      <span class="text-xl">🖨️</span>
      <span>Trang in báo cáo hành chính đã sẵn sàng. Hãy bấm nút "In Ngay" bên phải hoặc nhấn phím tổ hợp Ctrl + P.</span>
    </div>
    <button onclick="window.print()" class="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-lg shadow font-black cursor-pointer transition-all flex items-center gap-1.5 shrink-0">
      <span>In Ngay (Ctrl + P)</span>
    </button>
  </div>
  <div class="report-container">
    ${reportElem.innerHTML}
  </div>
  <script>
    window.onload = () => {
      setTimeout(() => {
        window.print();
      }, 500);
    };
  </script>
</body>
</html>`;

    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(htmlContent);
      printWin.document.close();
      setPrintStatusMsg("✔ Đã mở cửa sổ in báo cáo trong trang mới! Hộp thoại in của hệ thống sẽ tự động xuất hiện.");
    } else {
      // Fallback to downloading HTML file if popup blocked
      handleExportHtmlPrint();
    }
  };

  const handleExportHtmlPrint = () => {
    const reportElem = document.getElementById('printable-report-area');
    if (!reportElem) {
      setPrintStatusMsg("❌ Không tìm thấy vùng dữ liệu báo cáo để xuất.");
      return;
    }
    
    // Construct HTML with Tailwind CDN and Print Styles
    const htmlContent = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Báo cáo Nhân lực Lâm sàng - Tháng ${monthStr}/${yearStr}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    @media print {
      body { background: white !important; color: black !important; padding: 0 !important; margin: 0 !important; }
      .no-print { display: none !important; }
      @page { margin: 20mm 15mm 20mm 30mm; size: A4; }
    }
    body { font-family: 'Times New Roman', Times, serif, system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; padding: 2rem; }
    .report-container { max-width: 1000px; margin: 0 auto; background: white; padding: 2.5rem; border-radius: 0.5rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); }
    table { width: 100%; border-collapse: collapse; margin-top: 1rem; margin-bottom: 1rem; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 12px; text-align: left; }
    th { background-color: #f1f5f9; font-weight: bold; }
  </style>
</head>
<body>
  <div class="max-w-4xl mx-auto mb-4 flex justify-between items-center no-print bg-blue-50 border border-blue-200 p-3.5 rounded-xl text-blue-900 text-sm font-bold shadow-sm">
    <div class="flex items-center gap-2">
      <span class="text-xl">💡</span>
      <span>File báo cáo này đã được định dạng chuẩn 100%. Nếu hộp thoại in chưa tự động hiện, hãy bấm nút "In Ngay" hoặc nhấn Ctrl + P.</span>
    </div>
    <button onclick="window.print()" class="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-lg shadow font-black cursor-pointer transition-all flex items-center gap-1.5 shrink-0">
      <span>🖨️ In Ngay</span>
    </button>
  </div>
  <div class="report-container">
    ${reportElem.innerHTML}
  </div>
  <script>
    window.onload = () => {
      setTimeout(() => {
        window.print();
      }, 800);
    };
  </script>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bao_cao_nhan_luc_BV_Song_Thuong_Thang_${monthStr}_${yearStr}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    setPrintStatusMsg("✔ Đã tải file HTML định dạng In! Vui lòng nhấp vào file vừa tải ở thanh trình duyệt để mở hộp thoại in báo cáo.");
  };

  const handleExportWordDoc = () => {
    const reportElem = document.getElementById('printable-report-area');
    if (!reportElem) {
      setPrintStatusMsg("❌ Không tìm thấy vùng dữ liệu báo cáo để xuất.");
      return;
    }
    
    const now = new Date();
    const dayStr = String(now.getDate()).padStart(2, '0');
    const monthDateStr = String(now.getMonth() + 1).padStart(2, '0');
    const yearDateStr = now.getFullYear();

    const formatAiToWordHtml = (text?: string) => {
      if (!text || !text.trim()) return '<p class="indent"><em>Chưa tiến hành rà soát tự động bằng Trợ lý AI trong kỳ báo cáo này.</em></p>';
      return text
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .map(line => {
          if (line.startsWith('### ') || line.startsWith('#### ') || line.startsWith('## ')) {
            const title = line.replace(/^#+\s*/, '').replace(/\*\*/g, '');
            return `<p style="font-size: 13pt; font-weight: bold; color: #000000; margin-top: 14pt; margin-bottom: 4pt; text-indent: 0; text-align: left;">${title}</p>`;
          }
          if (line.startsWith('- ') || line.startsWith('* ')) {
            const item = line.substring(2).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
            return `<p style="margin: 0 0 6pt 36pt; text-indent: -18pt; text-align: justify; line-height: 1.4;">• ${item}</p>`;
          }
          const formatted = line.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
          return `<p class="indent" style="margin: 0 0 6pt 0; text-align: justify; line-height: 1.4;">${formatted}</p>`;
        })
        .join('\n');
    };

    const wordHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
<meta charset='utf-8'>
<title>Báo Cáo Lâm Sàng Tháng ${monthStr}/${yearStr}</title>
<style>
  @page Section1 {
    size: 210mm 297mm;
    margin: 20mm 15mm 20mm 30mm;
    mso-header-margin: 36pt;
    mso-footer-margin: 36pt;
    mso-paper-source: 0;
  }
  div.Section1 {
    page: Section1;
  }
  body {
    font-family: 'Times New Roman', Times, serif;
    font-size: 13pt;
    line-height: 1.4;
    color: #000000;
    background: #ffffff;
    margin: 0;
    padding: 0;
  }
  p {
    margin-top: 0pt;
    margin-bottom: 6pt;
    text-align: justify;
    line-height: 1.4;
  }
  p.indent {
    text-indent: 1.27cm;
  }
  h1, h2, h3, h4 {
    font-family: 'Times New Roman', Times, serif;
    color: #000000;
    page-break-after: avoid;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 10pt 0 14pt 0;
    font-size: 11pt;
  }
  th, td {
    border: 1pt solid #000000;
    padding: 6pt 8pt;
    vertical-align: middle;
    line-height: 1.3;
  }
  th {
    background-color: #f2f2f2;
    font-weight: bold;
    text-align: center;
  }
  .no-border, .no-border th, .no-border td {
    border: none !important;
    padding: 0;
  }
</style>
</head>
<body>
<div class="Section1">

  <!-- 1. QUỐC HIỆU - TIÊU NGỮ (CHUẨN THỂ THỨC NGHỊ ĐỊNH 30/2020/NĐ-CP) -->
  <table class="no-border" border="0" cellpadding="0" cellspacing="0" style="width: 100%; border: none; margin-bottom: 20pt;">
    <tr>
      <td style="width: 45%; text-align: center; vertical-align: top; border: none; padding: 0;">
        <p style="font-size: 12pt; text-transform: uppercase; margin: 0; text-align: center;">SỞ Y TẾ TỈNH BẮC GIANG</p>
        <p style="font-size: 13pt; font-weight: bold; text-transform: uppercase; margin: 2pt 0 0 0; text-align: center;">BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG</p>
        <p style="text-align: center; margin: 2pt 0 6pt 0;"><span style="display: inline-block; border-bottom: 1.5pt solid #000000; width: 140px;">&nbsp;</span></p>
        <p style="font-size: 13pt; margin: 4pt 0 0 0; text-align: center;">Số: 142/BC-BVĐKST</p>
      </td>
      <td style="width: 55%; text-align: center; vertical-align: top; border: none; padding: 0;">
        <p style="font-size: 12pt; font-weight: bold; text-transform: uppercase; margin: 0; text-align: center;">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
        <p style="font-size: 13pt; font-weight: bold; margin: 2pt 0 0 0; text-align: center;">Độc lập - Tự do - Hạnh phúc</p>
        <p style="text-align: center; margin: 2pt 0 6pt 0;"><span style="display: inline-block; border-bottom: 1.5pt solid #000000; width: 200px;">&nbsp;</span></p>
        <p style="font-size: 13pt; font-style: italic; margin: 4pt 0 0 0; text-align: center;">Bắc Giang, ngày ${dayStr} tháng ${monthDateStr} năm ${yearDateStr}</p>
      </td>
    </tr>
  </table>

  <!-- 2. TÊN LOẠI & TRÍCH YẾU NỘI DUNG VĂN BẢN -->
  <div style="text-align: center; margin-top: 24pt; margin-bottom: 18pt;">
    <h1 style="font-size: 16pt; font-weight: bold; text-transform: uppercase; margin: 0 0 6pt 0; text-align: center;">BÁO CÁO</h1>
    <p style="font-size: 14pt; font-weight: bold; text-transform: uppercase; margin: 0 0 6pt 0; text-align: center;">VỀ CÔNG TÁC QUẢN LÝ VÀ ĐIỀU PHỐI LỊCH LÀM VIỆC HÀNH CHÍNH<br/>THÁNG ${monthStr} NĂM ${yearStr}</p>
    <p style="font-size: 13pt; font-style: italic; margin: 0; text-align: center;">(Đối tượng rà soát: Toàn bộ Điều dưỡng, Hộ sinh, Kỹ thuật viên)</p>
  </div>

  <!-- 3. PHẦN I: TỔNG QUAN CHỈ SỐ NHÂN LỰC VÀ HIỆU SUẤT LÀM VIỆC HÀNH CHÍNH -->
  <p style="font-size: 14pt; font-weight: bold; text-transform: uppercase; margin-top: 18pt; margin-bottom: 12pt; text-align: left;">I. TỔNG QUAN CHỈ SỐ NHÂN LỰC VÀ HIỆU SUẤT LÀM VIỆC HÀNH CHÍNH</p>
  <p class="indent">Trong tháng ${monthStr}/${yearStr}, Phòng Điều dưỡng Bệnh viện Đa khoa Sông Thương đã phối hợp chặt chẽ với các khoa, phòng, bộ phận tiến hành rà soát, kiểm tra và điều phối nhân lực hành chính toàn diện theo đúng quy định. Tổng biên chế điều dưỡng, hộ sinh và kỹ thuật viên thuộc diện quản lý là <strong>${totalStaffCount} nhân sự</strong>. Trung bình mỗi ngày có <strong>~${avgAttendance.toFixed(1)} nhân sự</strong> hiện diện làm việc hành chính thực tế tại viện. Tỷ lệ phủ kín nhân lực trung bình toàn viện đạt <strong>${activeRatio.toFixed(1)}%</strong>, bảo đảm duy trì công tác tiếp đón, phục vụ hành chính và hỗ trợ chuyên môn diễn ra liên tục, đúng giờ và chất lượng cao.</p>
  
  <table>
    <thead>
      <tr>
        <th style="width: 35%;">Chỉ số theo dõi cốt lõi</th>
        <th style="width: 20%;">Kết quả đạt được</th>
        <th style="width: 15%;">Đơn vị tính</th>
        <th style="width: 30%;">Ý nghĩa / Ghi chú quản lý</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Tổng nhân sự quản lý</td>
        <td style="text-align: center; font-weight: bold;">${totalStaffCount}</td>
        <td style="text-align: center;">Biên chế</td>
        <td>Toàn bộ Điều dưỡng, Hộ sinh, Kỹ thuật viên</td>
      </tr>
      <tr>
        <td>Nhân lực hiện diện TB/ngày</td>
        <td style="text-align: center; font-weight: bold;">~${avgAttendance.toFixed(1)}</td>
        <td style="text-align: center;">Nhân sự làm việc/ngày</td>
        <td>Số lượng nhân sự hiện diện làm việc hành chính TB/ngày</td>
      </tr>
      <tr>
        <td>Tỷ lệ phủ kín nhân lực</td>
        <td style="text-align: center; font-weight: bold;">${activeRatio.toFixed(1)}%</td>
        <td style="text-align: center;">Tỷ lệ %</td>
        <td>Hiệu suất huy động nhân lực hành chính</td>
      </tr>
      <tr>
        <td>Phép lũy kế đã duyệt</td>
        <td style="text-align: center; font-weight: bold;">${totalPApplied}</td>
        <td style="text-align: center;">Ngày công</td>
        <td>Tổng quỹ phép nghỉ hợp lệ trong tháng</td>
      </tr>
    </tbody>
  </table>

  <!-- 4. PHẦN II: CHI TIẾT PHÂN BỔ NHÂN LỰC HOẠT ĐỘNG TỪNG KHOA PHÒNG -->
  <p style="font-size: 14pt; font-weight: bold; text-transform: uppercase; margin-top: 18pt; margin-bottom: 12pt; text-align: left;">II. CHI TIẾT PHÂN BỔ NHÂN LỰC HOẠT ĐỘNG TỪNG KHOA PHÒNG</p>
  <p class="indent">Bảng số liệu dưới đây tổng hợp chi tiết tình hình phân bổ nhân sự, hiệu suất đi làm trung bình và việc sử dụng các quỹ nghỉ (nghỉ phép, nghỉ không lương, nghỉ thai sản, nghỉ học tập) tại từng khoa phòng trong tháng ${monthStr}/${yearStr}:</p>
  
  <table>
    <thead>
      <tr>
        <th style="width: 18%;">Khoa phòng</th>
        <th style="width: 10%;">Tổng NS</th>
        <th style="width: 12%;">HĐ TB/ngày</th>
        <th style="width: 12%;">Tỷ lệ đi làm</th>
        <th style="width: 10%;">Nghỉ [P]</th>
        <th style="width: 10%;">Nghỉ [KL]</th>
        <th style="width: 10%;">Nghỉ [TS]</th>
        <th style="width: 9%;">Nghỉ [H]</th>
        <th style="width: 9%;">Trạng thái</th>
      </tr>
    </thead>
    <tbody>
      ${departmentBreakdowns.map(dept => `
      <tr>
        <td style="font-weight: bold;">${dept.department}</td>
        <td style="text-align: center;">${dept.staffCount}</td>
        <td style="text-align: center;">${dept.avgAttendance.toFixed(1)}</td>
        <td style="text-align: center; font-weight: bold;">${dept.activeRatio.toFixed(1)}%</td>
        <td style="text-align: center;">${dept.leaves}</td>
        <td style="text-align: center;">${dept.unpaidLeaves}</td>
        <td style="text-align: center;">${dept.maternityLeaves}</td>
        <td style="text-align: center;">${dept.studyLeaves}</td>
        <td style="text-align: center;">${dept.status === 'APPROVED' ? 'Đã duyệt' : dept.status === 'SUBMITTED' ? 'Chờ duyệt' : 'Bản nháp'}</td>
      </tr>`).join('')}
      <tr style="background-color: #f2f2f2; font-weight: bold;">
        <td>TỔNG TOÀN VIỆN</td>
        <td style="text-align: center;">${departmentBreakdowns.reduce((sum, d) => sum + d.staffCount, 0)}</td>
        <td style="text-align: center;">${avgAttendance.toFixed(1)}</td>
        <td style="text-align: center;">${activeRatio.toFixed(1)}%</td>
        <td style="text-align: center;">${totalPApplied}</td>
        <td style="text-align: center;">${totalKLApplied}</td>
        <td style="text-align: center;">${totalTSApplied}</td>
        <td style="text-align: center;">${totalHApplied}</td>
        <td style="text-align: center;">HỆ THỐNG</td>
      </tr>
    </tbody>
  </table>

  <!-- 5. PHẦN III: THẨM ĐỊNH QUY CHUẨN VẬN HÀNH HÀNH CHÍNH & CHUYÊN CẦN -->
  <p style="font-size: 14pt; font-weight: bold; text-transform: uppercase; margin-top: 18pt; margin-bottom: 12pt; text-align: left;">III. THẨM ĐỊNH QUY CHUẨN VẬN HÀNH HÀNH CHÍNH & CHUYÊN CẦN</p>
  <p class="indent">Công tác thẩm định tuân thủ quy chuẩn vận hành hành chính & chuyên cần tháng ${monthStr}/${yearStr} đạt điểm tổng hợp <strong>${complianceScorecard.score}/100 điểm</strong> (${complianceScorecard.score >= 75 ? 'Đạt quy chuẩn vận hành hành chính tối ưu' : 'Cần điều chỉnh một số ca làm việc theo đề xuất'}). Đánh giá chi tiết theo 4 tiêu chí cốt lõi như sau:</p>
  
  <table>
    <thead>
      <tr>
        <th style="width: 28%;">Tiêu chí thẩm định</th>
        <th style="width: 22%;">Kết quả thực tế</th>
        <th style="width: 16%;">Đánh giá</th>
        <th style="width: 34%;">Yêu cầu quy chuẩn y tế</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="font-weight: bold;">1. Tỷ lệ Cử nhân Điều dưỡng/KTV</td>
        <td style="text-align: center;">${(complianceScorecard.pctCN * 100).toFixed(1)}%</td>
        <td style="text-align: center; font-weight: bold; color: ${complianceScorecard.isCnPassed ? '#006600' : '#cc0000'};">${complianceScorecard.isCnPassed ? 'ĐẠT' : 'CẦN CHỈNH'}</td>
        <td>Yêu cầu tối thiểu &gt;= 25% tổng biên chế để bảo đảm chất lượng chuyên môn hành chính</td>
      </tr>
      <tr>
        <td style="font-weight: bold;">2. Định mức hiện diện hành chính tối thiểu</td>
        <td style="text-align: center;">${complianceScorecard.isStaffingPassed ? 'Không thiếu hụt' : `${complianceScorecard.warningsCount} ngày thiếu`}</td>
        <td style="text-align: center; font-weight: bold; color: ${complianceScorecard.isStaffingPassed ? '#006600' : '#cc0000'};">${complianceScorecard.isStaffingPassed ? 'ĐẠT' : 'CÓ VI PHẠM'}</td>
        <td>Các ca làm việc hành chính bắt buộc có đủ nhân sự hiện diện tùy quy định từng khoa phòng</td>
      </tr>
      <tr>
        <td style="font-weight: bold;">3. Định mức ngày công tối đa (Chống quá tải)</td>
        <td style="text-align: center;">${complianceScorecard.isOverloadPassed ? 'Đi làm tối đa &lt;= 24 công' : 'Có nhân sự &gt; 24 công'}</td>
        <td style="text-align: center; font-weight: bold; color: ${complianceScorecard.isOverloadPassed ? '#006600' : '#cc9900'};">${complianceScorecard.isOverloadPassed ? 'AN TOÀN' : 'CẢNH BÁO'}</td>
        <td>Định mức giới hạn số ngày đi làm hành chính tối đa trong tháng để bảo vệ sức khỏe nhân sự</td>
      </tr>
      <tr>
        <td style="font-weight: bold;">4. Tỷ lệ đi làm của Điều dưỡng trưởng/KTV Trưởng</td>
        <td style="text-align: center;">${complianceScorecard.isSupervisionPassed ? 'ĐD/KTV Trưởng hiện diện tốt' : 'ĐD/KTV Trưởng đi làm ít'}</td>
        <td style="text-align: center; font-weight: bold; color: ${complianceScorecard.isSupervisionPassed ? '#006600' : '#cc0000'};">${complianceScorecard.isSupervisionPassed ? 'ĐỦ GIÁM SÁT' : 'THIẾU CHỈ ĐẠO'}</td>
        <td>Bảo đảm vai trò quản lý điều hành chính của Trưởng khoa/phòng hoạt động đều trong tháng</td>
      </tr>
    </tbody>
  </table>

  <!-- 6. PHẦN IV: CƠ CẤU CHUYÊN NGÀNH VÀ CẢNH BÁO RỦI RO VẬN HÀNH -->
  <p style="font-size: 14pt; font-weight: bold; text-transform: uppercase; margin-top: 18pt; margin-bottom: 12pt; text-align: left;">IV. CƠ CẤU CHUYÊN NGÀNH VÀ CẢNH BÁO RỦI RO VẬN HÀNH HÀNH CHÍNH</p>
  <p class="indent">Về cơ cấu trình độ chuyên môn đào tạo của đội ngũ điều dưỡng, hộ sinh và kỹ thuật viên toàn viện công tác trong tháng ${monthStr}/${yearStr}:</p>
  
  <table style="width: 85%; margin: 10pt auto 14pt auto;">
    <thead>
      <tr>
        <th style="width: 45%;">Trình độ chuyên môn đào tạo</th>
        <th style="width: 25%;">Số lượng nhân sự</th>
        <th style="width: 30%;">Tỷ lệ % cơ cấu</th>
      </tr>
    </thead>
    <tbody>
      ${donutsParts.map(pt => `
      <tr>
        <td style="font-weight: bold;">${pt.name}</td>
        <td style="text-align: center;">${pt.val} người</td>
        <td style="text-align: center; font-weight: bold;">${(pt.pct * 100).toFixed(1)}%</td>
      </tr>`).join('')}
    </tbody>
  </table>

  <p style="font-size: 13pt; font-weight: bold; margin-top: 14pt; margin-bottom: 6pt; text-align: left;">1. Danh sách cảnh báo rủi ro vận hành hành chính:</p>
  ${warnings.length === 0 ? `
  <p class="indent" style="color: #006600; font-weight: bold;">Hệ thống rà soát tự động không phát hiện rủi ro thiếu hụt nhân sự cục bộ nào trong tháng.</p>
  ` : `
  <p class="indent">Qua kiểm tra tự động trên hệ thống lịch làm việc hành chính, phát hiện <strong>${warnings.length} điểm cần lưu ý</strong> về định mức hiện diện hành chính tối thiểu tại các khoa phòng như sau:</p>
  <ul style="margin-top: 4pt; margin-bottom: 12pt;">
    ${warnings.slice(0, 15).map(warn => `
    <li style="margin-bottom: 4pt; text-align: justify; line-height: 1.4;">Ngày <strong>${warn.date}</strong>: Khoa <strong>${warn.department}</strong> chỉ có <strong>${warn.count} nhân sự</strong> đi làm (Ngưỡng hiện diện hành chính tối thiểu &gt;=${warn.limit}).</li>`).join('')}
  </ul>
  ${warnings.length > 15 ? `<p class="indent" style="font-style: italic; color: #666666;">(...và ${warnings.length - 15} cảnh báo an toàn khác đã được tổng hợp chi tiết trong hồ sơ theo dõi của Phòng Điều dưỡng).</p>` : ''}
  `}

  <!-- 7. PHẦN V: KẾT QUẢ RÀ SOÁT CHUYÊN SÂU BẰNG TRÍ TUỆ NHÂN TẠO (AI AUDIT) -->
  <p style="font-size: 14pt; font-weight: bold; text-transform: uppercase; margin-top: 18pt; margin-bottom: 12pt; text-align: left;">V. KẾT QUẢ RÀ SOÁT CHUYÊN SÂU BẰNG TRÍ TUỆ NHÂN TẠO (AI AUDIT)</p>
  ${formatAiToWordHtml(aiReport || '')}

  <!-- 8. PHẦN VI: ĐỀ XUẤT VÀ KIẾN NGHỊ -->
  <p style="font-size: 14pt; font-weight: bold; text-transform: uppercase; margin-top: 18pt; margin-bottom: 12pt; text-align: left;">VI. ĐỀ XUẤT VÀ KIẾN NGHỊ</p>
  <p class="indent">Để bảo đảm kỷ luật lao động và tiếp tục nâng cao hiệu suất vận hành hành chính trong các tháng tiếp theo, Phòng Điều dưỡng kính đề nghị Ban Giám đốc xem xét, chỉ đạo một số nội dung sau:</p>
  <p style="margin: 0 0 6pt 36pt; text-indent: -18pt; text-align: justify; line-height: 1.4;">• <strong>Đối với các khoa phòng:</strong> Đề nghị Điều dưỡng trưởng/Kỹ thuật viên trưởng các khoa khẩn trương rà soát, điều chỉnh các ca làm việc vi phạm định mức hiện diện hoặc nhân sự quá công định mức; chủ động phân công hỗ trợ chéo trong các ngày cao điểm.</p>
  <p style="margin: 0 0 6pt 36pt; text-indent: -18pt; text-align: justify; line-height: 1.4;">• <strong>Đối với Phòng Tổ chức Cán bộ:</strong> Ưu tiên xem xét kế hoạch tuyển dụng bổ sung điều dưỡng/KTV trình độ Cử nhân cho các khối trọng điểm để bảo đảm tỷ lệ chuẩn hóa trình độ chuyên môn theo quy định.</p>
  <p style="margin: 0 0 6pt 36pt; text-indent: -18pt; text-align: justify; line-height: 1.4;">• <strong>Về công tác đào tạo:</strong> Tiếp tục duy trì và tạo điều kiện về quỹ thời gian cho các cán bộ đang theo học các khóa đào tạo chuyên sâu, nâng cao trình độ nghiệp vụ hành chính và quản lý chuyên môn.</p>

  <!-- 9. PHẦN KÝ TÊN & NƠI NHẬN (SẮP XẾP CHUẨN NGHỊ ĐỊNH 30/2020/NĐ-CP) -->
  <table class="no-border" border="0" cellpadding="0" cellspacing="0" style="width: 100%; border: none; margin-top: 28pt; page-break-inside: avoid;">
    <tr>
      <td style="width: 40%; text-align: left; vertical-align: top; border: none; padding: 0;">
        <p style="font-size: 11pt; font-weight: bold; font-style: italic; margin: 0 0 4pt 0;">Nơi nhận:</p>
        <p style="font-size: 10pt; margin: 0 0 2pt 0; line-height: 1.3;">- Ban Giám đốc (để b/c);</p>
        <p style="font-size: 10pt; margin: 0 0 2pt 0; line-height: 1.3;">- Trưởng các Khoa/Phòng;</p>
        <p style="font-size: 10pt; margin: 0 0 2pt 0; line-height: 1.3;">- Lưu: VT, P.ĐĐ (02 bản).</p>
      </td>
      <td style="width: 60%; text-align: center; vertical-align: top; border: none; padding: 0;">
        <table class="no-border" border="0" cellpadding="0" cellspacing="0" style="width: 100%; border: none;">
          <tr>
            <td style="width: 50%; text-align: center; vertical-align: top; border: none; padding: 0;">
              <p style="font-size: 12pt; font-weight: bold; text-transform: uppercase; margin: 0; text-align: center;">NGƯỜI LẬP BÁO CÁO</p>
              <p style="font-size: 11pt; font-style: italic; margin: 2pt 0 0 0; text-align: center;">(Ký, ghi rõ họ tên)</p>
              <div style="height: 70px;"></div>
              <p style="font-size: 12pt; font-weight: bold; margin: 0; text-align: center;">Phòng Điều dưỡng</p>
            </td>
            <td style="width: 50%; text-align: center; vertical-align: top; border: none; padding: 0;">
              <p style="font-size: 12pt; font-weight: bold; text-transform: uppercase; margin: 0; text-align: center;">TRƯỞNG PHÒNG ĐIỀU DƯỠNG</p>
              <p style="font-size: 11pt; font-style: italic; margin: 2pt 0 0 0; text-align: center;">(Ký, đóng dấu / ghi rõ họ tên)</p>
              <div style="height: 70px;"></div>
              <p style="font-size: 12pt; font-weight: bold; margin: 0; text-align: center;">${headOfNursingName || '..............................'}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

</div>
</body>
</html>`;

    const blob = new Blob(['\ufeff', wordHtml], {
      type: 'application/msword'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bao_cao_nhan_luc_BV_Song_Thuong_Thang_${monthStr}_${yearStr}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setPrintStatusMsg("✔ Đã tải xuống file Word (.doc) chuẩn Thể thức Văn bản Hành chính (Nghị định 30/2020/NĐ-CP)!");
  };

  const handleDirectBrowserPrint = () => {
    setPrintStatusMsg("⏳ Đang gửi lệnh in tới trình duyệt...");
    try {
      window.print();
      setTimeout(() => {
        setPrintStatusMsg("💡 Nếu không thấy hộp thoại In hiện lên do chế độ bảo mật iframe của AI Studio, vui lòng bấm nút Tải Báo cáo HTML hoặc Word bên trên.");
      }, 1000);
    } catch (err) {
      setPrintStatusMsg("⚠ Trình duyệt chặn lệnh in từ iframe. Vui lòng sử dụng tính năng Tải file HTML để in.");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <style>{`
        @media print {
          body {
            background: white !important;
            color: black !important;
          }
          header, nav, footer, button, select, .no-print {
            display: none !important;
          }
          #printable-report-area {
            visibility: visible !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border: none !important;
          }
          #printable-report-area * {
            visibility: visible !important;
          }
          .print-page-break {
            page-break-before: always;
          }
        }
      `}</style>

      {/* Top Filter and Month selection Bar */}
      <div className="his-card p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-3">
          <Calendar className="w-5 h-5 text-[#1677FF] shrink-0" />
          <h2 className="text-xs font-bold text-[#172B4D] uppercase tracking-wider hidden sm:inline">Lọc theo tháng thống kê:</h2>
          <MonthSelector selectedMonth={selectedMonth} onChangeMonth={onChangeMonth} />
        </div>
        
        {/* Unified Department filter */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#475569] uppercase tracking-wider">Khoa phòng:</span>
            <select
              value={selectedDeptFilter}
              onChange={(e) => setSelectedDeptFilter(e.target.value as any)}
              className="his-select px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <option value="All">Tất cả khoa phòng</option>
              {Object.keys(staffList).map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap justify-between items-center gap-3 border-b border-[#DCE4EE] pb-2 no-print">
        <div className="bg-white border border-[#DCE4EE] p-1 rounded-lg flex flex-wrap items-center gap-1">
          <button
            onClick={() => setDashboardTab('VISUAL')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
              dashboardTab === 'VISUAL'
                ? 'bg-[#172B4D] text-white'
                : 'text-[#475569] hover:text-[#172B4D] hover:bg-[#F4F7FB]'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span>Biểu đồ trực quan</span>
          </button>
          <button
            onClick={() => setDashboardTab('ANALYTICS')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
              dashboardTab === 'ANALYTICS'
                ? 'bg-[#172B4D] text-white'
                : 'text-[#475569] hover:text-[#172B4D] hover:bg-[#F4F7FB]'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>Phân tích HR &amp; Công phép</span>
          </button>
          <button
            onClick={() => setDashboardTab('REPORT')}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
              dashboardTab === 'REPORT'
                ? 'bg-[#172B4D] text-white'
                : 'text-[#475569] hover:text-[#172B4D] hover:bg-[#F4F7FB]'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Báo cáo Chi tiết &amp; Rà soát AI</span>
          </button>
        </div>

        {dashboardTab === 'REPORT' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handlePrintReport}
              className="his-btn his-btn-secondary text-xs px-3 py-1.5"
            >
              <Printer className="w-3.5 h-3.5 text-[#1677FF]" />
              <span>In Báo Cáo</span>
            </button>
            {(currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING' || currentRole === 'CHIEF_NURSE') && (
              <>
                <button
                  onClick={() => exportToExcel(departmentSchedules, staffList, selectedMonth)}
                  className="his-btn his-btn-success text-xs px-3 py-1.5"
                  title="Tải về file Excel"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Xuất Excel</span>
                </button>
                <button
                  onClick={() => setShowWordReportModal(true)}
                  className="his-btn his-btn-primary text-xs px-3 py-1.5"
                  title="Tùy chỉnh nội dung và tạo báo cáo Word (.docx)"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Tạo báo cáo</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {dashboardTab === 'VISUAL' ? (
        <>
          {/* Primary KPI Indicator Bento Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 no-print tabular-nums">
            
            <div className="his-card p-5 flex items-center gap-4">
              <div className="bg-[#EFF6FF] text-[#1677FF] border border-[#BFDBFE] p-3 rounded-lg shrink-0">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-[#64748B] tracking-wider">Tổng điều dưỡng viên</span>
                <h4 className="text-2xl font-bold text-[#172B4D] leading-tight">{totalStaffCount} <span className="text-xs text-[#64748B] font-medium">Nhân sự</span></h4>
                <p className="text-xs text-[#1D4ED8] font-semibold flex items-center gap-1.5 mt-0.5">
                  <span>Có {chiefNursesCount} điều dưỡng trưởng</span>
                </p>
              </div>
            </div>

            <div className="his-card p-5 flex items-center gap-4">
              <div className="bg-[#ECFDF5] text-[#16A34A] border border-[#BBF7D0] p-3 rounded-lg shrink-0">
                <TrendingUp className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-[#64748B] tracking-wider">Tỷ lệ Nhân lực đi làm</span>
                <h4 className="text-2xl font-bold text-[#172B4D] leading-tight">
                  {activeRatio.toFixed(1)}%
                </h4>
                <p className="text-xs text-[#64748B] font-medium mt-0.5">~{avgAttendance.toFixed(1)} nhân sự hoạt động hàng ngày</p>
              </div>
            </div>

            <div className="his-card p-5 flex items-center gap-4">
              <div className="bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] p-3 rounded-lg shrink-0">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-[#64748B] tracking-wider">Quỹ Nghỉ phép Lũy Kế</span>
                <h4 className="text-2xl font-bold text-[#172B4D] leading-tight">{totalPApplied} <span className="text-xs text-[#64748B] font-medium">Ngày P</span></h4>
                <p className="text-xs text-[#B91C1C] font-semibold mt-0.5">Và {totalKLApplied} ngày KL (Không lương)</p>
              </div>
            </div>

            <div className="his-card p-5 flex items-center gap-4">
              <div className="bg-[#F0FDFA] text-[#00A6A6] border border-[#99F6E4] p-3 rounded-lg shrink-0">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[11px] uppercase font-bold text-[#64748B] tracking-wider">Chế độ đào tạo &amp; thai sản</span>
                <h4 className="text-2xl font-bold text-[#172B4D] leading-tight">{totalHApplied + totalTSApplied} <span className="text-xs text-[#64748B] font-medium">Lượt nghỉ</span></h4>
                <p className="text-xs text-[#0F766E] font-semibold mt-0.5">Học tập: {totalHApplied} | Thai sản: {totalTSApplied}</p>
              </div>
            </div>

          </div>

          {/* Charts Grid: Qualifications & Month Trends */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 no-print">
            
            {/* Line Chart: Daily Presence */}
            <div className="his-card p-5 lg:col-span-2 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE4EE] pb-3">
                  <h3 className="text-sm font-bold text-[#172B4D] uppercase tracking-wide flex items-center gap-2">
                    <Calendar className="text-[#1677FF] w-4 h-4" />
                    Biểu đồ Phủ kín Nhân lực Làm việc ({days.length} Ngày)
                  </h3>
                  
                  {/* Department filtering switcher for stats */}
                  <div className="flex flex-wrap items-center gap-1 bg-[#F1F5F9] p-1 rounded-lg border border-[#DCE4EE]">
                    <button
                      id="stats-filter-all"
                      onClick={() => setSelectedDeptFilter('All')}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded cursor-pointer ${selectedDeptFilter === 'All' ? 'bg-white text-[#172B4D] shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'}`}
                    >
                      Tất cả
                    </button>
                    {Object.keys(staffList).map(dept => (
                      <button
                        key={dept}
                        id={`stats-filter-${dept.replace(/\s+/g, '')}`}
                        onClick={() => setSelectedDeptFilter(dept)}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded cursor-pointer ${selectedDeptFilter === dept ? 'bg-white text-[#172B4D] shadow-xs' : 'text-[#64748B] hover:text-[#172B4D]'}`}
                      >
                        {dept.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-[#64748B] mt-2">Đường biểu diễn dao động quân số hoạt động thực tế (X, X/2, S, C) trong tháng đối chiếu mức tối đa.</p>
              </div>

              <div className="w-full mt-4 bg-[#F8FAFC] p-3 rounded-lg border border-[#DCE4EE]">
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
                  <defs>
                    <linearGradient id="gradient-area" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1677FF" stopOpacity="0.25" />
                      <stop offset="100%" stopColor="#1677FF" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {/* Y Axis Grid lines */}
                  {Array(5).fill(0).map((_, i) => {
                    const yVal = paddingY + chartH - (i / 4) * chartH;
                    const gridLabel = (i / 4) * totalStaffCount;
                    return (
                      <g key={i}>
                        <line x1={paddingX} y1={yVal} x2={width - paddingX} y2={yVal} stroke="#CBD5E1" strokeDasharray="3 3" />
                        <text x={paddingX - 10} y={yVal + 3} className="text-[9px] font-mono fill-[#64748B] text-right" textAnchor="end">
                          {gridLabel.toFixed(0)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Area path */}
                  <path d={areaD} fill="url(#gradient-area)" />

                  {/* Line path */}
                  <path d={pathD} fill="none" stroke="#1677FF" strokeWidth="2.5" strokeLinecap="round" />

                  {/* Circle Data Points */}
                  {linePoints.map((p, i) => {
                    const sund = (p.date - 1) % 7 === 0;
                    return (
                      <g key={i} className="group/dot cursor-pointer">
                        <circle 
                          cx={p.x} 
                          cy={p.y} 
                          r={sund ? 3.5 : 2.5} 
                          fill={sund ? '#DC2626' : '#1677FF'} 
                          stroke="#ffffff" 
                          strokeWidth="1" 
                        />
                        <title>{`Ngày ${p.date}: ${p.val.toFixed(1)} nhân sự làm việc`}</title>
                        <text 
                          x={p.x} 
                          y={p.y - 8} 
                          className="text-[9px] font-bold fill-[#172B4D] opacity-0 group-hover/dot:opacity-100 transition-opacity"
                          textAnchor="middle"
                        >
                          {p.val}
                        </text>
                      </g>
                    );
                  })}

                  {/* X Axis Labels */}
                  {linePoints.filter((_, idx) => idx % 3 === 0 || idx === linePoints.length - 1).map((p, idx) => (
                    <text key={idx} x={p.x} y={height - 2} className="text-[9px] font-mono fill-[#64748B]" textAnchor="middle">
                      N{p.date}
                    </text>
                  ))}
                </svg>
              </div>
            </div>

            {/* Donut Chart: Qualification Demographics */}
            <div className="his-card p-5 flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#172B4D] uppercase tracking-wide flex items-center gap-2 border-b border-[#DCE4EE] pb-3">
                  <Award className="text-[#00A6A6] w-4 h-4" />
                  Chất lượng &amp; Trình độ Điều dưỡng
                </h3>
                <p className="text-xs text-[#64748B] mt-2">Phân loại nhân lực điều dưỡng toàn viện dựa trên trình độ chuyên môn kỹ thuật.</p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4 mt-4">
                <div className="relative w-36 h-36 flex-none">
                  <svg viewBox="0 0 200 200" className="w-full h-full transform -rotate-90">
                    <circle cx={100} cy={100} r={70} fill="none" stroke="#E2E8F0" strokeWidth="20" />
                    {donutsParts.map((pt, i) => (
                      <path
                        key={i}
                        d={pt.path}
                        fill="none"
                        stroke={pt.color}
                        strokeWidth="20"
                        strokeLinecap="butt"
                        className="hover:opacity-85 cursor-pointer transition-opacity"
                        title={`${pt.name}: ${pt.val} người (${(pt.pct * 100).toFixed(0)}%)`}
                      />
                    ))}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
                    <span className="text-xl font-bold text-[#172B4D] leading-none">{qualTotal}</span>
                    <span className="text-[10px] text-[#64748B] font-bold uppercase tracking-wider block mt-1">Đội ngũ</span>
                  </div>
                </div>

                <div className="flex flex-col gap-2 w-full text-xs tabular-nums">
                  {donutsParts.map((pt, idx) => (
                    <div key={idx} className="flex items-center justify-between font-medium">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full inline-block shrink-0" style={{ backgroundColor: pt.color }} />
                        <span className="text-[#334155] font-bold">{pt.name}</span>
                      </div>
                      <span className="text-[#475569] font-semibold font-mono text-[11px]">
                        {pt.val} người ({(pt.pct * 100).toFixed(0)}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

          </div>

          {/* Critical Alert Warnings Section */}
          <div className="his-card p-5 no-print">
            <h3 className="text-sm font-bold text-[#991B1B] uppercase tracking-wide flex items-center gap-2 border-b border-[#FECACA] pb-3">
              <AlertTriangle className="text-[#DC2626] w-5 h-5" />
              Cảnh báo Đảm bảo Nhân lực Làm việc Tối thiểu (Ngưỡng Vận hành An Toàn)
            </h3>
            
            {warnings.length === 0 ? (
              <div className="p-4 mt-3 bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] rounded-lg text-xs font-semibold flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-[#16A34A] shrink-0" />
                <span>Tất cả các ngày trong tháng đều đảm bảo mức nhân lực tối thiểu làm việc tại khoa phòng! Không có hiện tượng bỏ trống không ai đi làm.</span>
              </div>
            ) : (
              <div className="mt-3 flex flex-col gap-2 max-h-48 overflow-y-auto">
                {warnings.map((warn, index) => (
                  <div 
                    key={index} 
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[#FEF2F2] border border-[#FECACA] text-[#7F1D1D] font-semibold rounded-lg text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#FECACA] text-[#991B1B] text-[10.5px] font-bold font-mono">Cảnh báo</span>
                      <span>
                        Ngày <strong>{warn.date} ({warn.dayName})</strong>: Khoa <strong>{warn.department}</strong> chỉ có{' '}
                        <strong className="text-[#B91C1C] underline">{warn.count} điều dưỡng</strong> làm việc.
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B] italic">
                      Định mức an toàn cần &gt;= {warn.limit} người đi làm
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : dashboardTab === 'ANALYTICS' ? (
        <div className="space-y-6">
          {/* Advanced HR Analytics Panel */}
          <div className="bg-[#172B4D] p-6 rounded-lg border border-[#0F213E] text-white relative overflow-hidden">
            <div className="absolute right-0 top-0 opacity-10">
              <Activity className="w-64 h-64 text-[#60A5FA]" />
            </div>
            <div className="relative space-y-2 max-w-2xl">
              <span className="inline-block px-2.5 py-1 bg-[#0F213E] border border-[#334155] text-[#93C5FD] rounded text-[11px] font-bold uppercase tracking-wider">
                Advanced HR Analytics
              </span>
              <h2 className="text-xl font-bold tracking-tight uppercase">
                Phân tích chuyên sâu Hiệu suất &amp; Công lao động
              </h2>
              <p className="text-xs text-[#CBD5E1] leading-relaxed font-medium">
                Biểu đồ phân tích trực quan nâng cao giúp Phòng Điều dưỡng có cái nhìn tổng quan về tỷ lệ phân ca, tần suất ngày công, tổng phép đã nghỉ và cơ cấu nhân sự để điều phối hiệu quả giữa các khoa phòng khi có tình trạng quá tải cục bộ.
              </p>
            </div>
          </div>

          {/* Bento Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* 1. Qualification Shift Distribution & Workload Balance */}
            <div className="lg:col-span-5 his-card p-5 flex flex-col gap-4">
              <div className="flex items-center gap-2.5 border-b border-[#DCE4EE] pb-3">
                <div className="p-2 bg-[#EFF6FF] text-[#1677FF] border border-[#BFDBFE] rounded-lg">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#172B4D] uppercase tracking-wide">
                    Phân phối ca theo Trình độ
                  </h3>
                  <p className="text-[11px] text-[#64748B] font-medium">Phân phối ca làm việc (CNĐD/KTV, CĐĐĐ/KTV, ĐDTC...)</p>
                </div>
              </div>

              <p className="text-xs text-[#475569] font-medium leading-relaxed">
                So sánh định mức lao động trung bình của từng chức danh trình độ đào tạo trong tháng {selectedMonth}. Giúp cân bằng khối lượng công việc chuyên môn.
              </p>

              <div className="space-y-3 flex-1 tabular-nums">
                {hrAnalyticsData.qualificationStats.map((stat, idx) => {
                  const avgWorkdays = stat.staffCount > 0 ? (stat.totalWorkdays / stat.staffCount).toFixed(1) : '0';
                  const maxExpectedWorkdays = 22;
                  const progressPercent = Math.min(100, (parseFloat(avgWorkdays) / maxExpectedWorkdays) * 100);

                  return (
                    <div key={idx} className="p-3.5 bg-[#F8FAFC] rounded-lg border border-[#DCE4EE] space-y-2.5">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold bg-[#EFF6FF] text-[#1D4ED8] px-2.5 py-0.5 rounded border border-[#BFDBFE]">
                          {stat.major}
                        </span>
                        <span className="text-[11px] text-[#475569] font-bold">
                          {stat.staffCount} nhân sự
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[#475569] font-bold">Số công TB / người:</span>
                          <span className="font-bold text-[#172B4D]">{avgWorkdays} / 22 công</span>
                        </div>
                        <div className="w-full bg-[#E2E8F0] h-2 rounded-full overflow-hidden">
                          <div 
                            className={`h-full rounded-full transition-all duration-500 ${
                              parseFloat(avgWorkdays) > 24 
                                ? 'bg-[#DC2626]' 
                                : parseFloat(avgWorkdays) >= 18 
                                ? 'bg-[#16A34A]' 
                                : 'bg-[#1677FF]'
                            }`}
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center pt-1.5 border-t border-dashed border-[#CBD5E1]">
                        <div className="leading-tight">
                          <span className="text-[10px] text-[#64748B] block font-bold">Tổng Công</span>
                          <span className="text-xs font-bold text-[#172B4D] font-mono">{stat.totalWorkdays}</span>
                        </div>
                        <div className="leading-tight">
                          <span className="text-[10px] text-[#64748B] block font-bold">Trực Đêm</span>
                          <span className="text-xs font-bold text-[#1677FF] font-mono">{stat.totalNightShifts}</span>
                        </div>
                        <div className="leading-tight">
                          <span className="text-[10px] text-[#64748B] block font-bold">Nghỉ Phép</span>
                          <span className="text-xs font-bold text-[#16A34A] font-mono">{stat.totalLeaves}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Interactive Staff Ranks (Night Shifts & Yearly Leaves) */}
            <div className="lg:col-span-7 his-card p-5 flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#DCE4EE] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-[#F0FDFA] text-[#00A6A6] border border-[#99F6E4] rounded-lg">
                    <Moon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#172B4D] uppercase tracking-wide">
                      Tần suất Trực &amp; Phép chi tiết
                    </h3>
                    <p className="text-[11px] text-[#64748B] font-medium">Bảng xếp hạng khối lượng lao động từng người</p>
                  </div>
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={analyticsSortBy}
                    onChange={(e) => setAnalyticsSortBy(e.target.value as any)}
                    className="his-select px-2.5 py-1.5 text-[11px] font-bold"
                  >
                    <option value="night">Trực đêm nhiều nhất</option>
                    <option value="work">Tổng công cao nhất</option>
                    <option value="leaves">Phép trong tháng</option>
                    <option value="yearly">Phép lũy kế năm</option>
                  </select>
                </div>
              </div>

              {/* Search & Dept Filter Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-[#64748B]" />
                  <input
                    type="text"
                    value={analyticsSearchQuery}
                    onChange={(e) => setAnalyticsSearchQuery(e.target.value)}
                    placeholder="Tìm tên nhân viên..."
                    className="his-input pl-8 pr-3 py-1.5 text-xs font-medium"
                  />
                </div>
                <div>
                  <select
                    value={analyticsDeptFilter}
                    onChange={(e) => setAnalyticsDeptFilter(e.target.value as any)}
                    className="his-select w-full px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="All">Tất cả khoa phòng</option>
                    {Object.keys(staffList).map((dept) => (
                      <option key={dept} value={dept}>{dept}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Staff Table / List */}
              <div className="flex-1 max-h-[380px] overflow-y-auto border border-[#DCE4EE] rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#172B4D] text-[10.5px] text-white uppercase font-bold tracking-wider sticky top-0 z-10">
                      <th className="p-2.5 pl-3.5">Họ tên / Khoa</th>
                      <th className="p-2.5 text-center">Trình độ</th>
                      <th className="p-2.5 text-center">Ca Đêm (Đ)</th>
                      <th className="p-2.5 text-center">Trực 24h (T)</th>
                      <th className="p-2.5 text-center">Công Tháng</th>
                      <th className="p-2.5 pr-3.5 text-right">Phép năm lũy kế</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE4EE] text-xs tabular-nums">
                    {(() => {
                      const filtered = hrAnalyticsData.staffMetrics
                        .filter(sm => {
                          const matchesSearch = sm.name.toLowerCase().includes(analyticsSearchQuery.toLowerCase());
                          const matchesDept = analyticsDeptFilter === 'All' || sm.department === analyticsDeptFilter;
                          return matchesSearch && matchesDept;
                        })
                        .sort((a, b) => {
                          if (analyticsSortBy === 'night') return b.curNightShifts - a.curNightShifts;
                          if (analyticsSortBy === 'work') return b.curWorkdays - a.curWorkdays;
                          if (analyticsSortBy === 'leaves') return b.curLeaves - a.curLeaves;
                          if (analyticsSortBy === 'yearly') return b.yearlyLeavesUsed - a.yearlyLeavesUsed;
                          return 0;
                        });

                      if (filtered.length === 0) {
                        return (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-xs font-medium italic text-[#64748B]">
                              Không tìm thấy nhân viên phù hợp bộ lọc.
                            </td>
                          </tr>
                        );
                      }

                      return filtered.map((staff, i) => (
                        <tr key={i} className="hover:bg-[#F8FAFC] transition-colors">
                          <td className="p-2.5 pl-3.5">
                            <span className="font-bold text-[#172B4D] block leading-tight">{staff.name}</span>
                            <span className="text-[10.5px] text-[#64748B] font-medium block mt-0.5">{staff.department}</span>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="text-[10.5px] bg-[#F1F5F9] text-[#334155] px-2 py-0.5 rounded font-bold border border-[#CBD5E1]" title={staff.major}>
                              {getShortMajor(staff.major)}
                            </span>
                          </td>
                          <td className="p-2.5 text-center">
                            <span className={`text-xs font-bold ${staff.curNightShifts > 4 ? 'text-[#B91C1C] bg-[#FEF2F2] px-2 py-0.5 rounded border border-[#FECACA]' : 'text-[#1677FF]'}`}>
                              {staff.curNightShifts}
                            </span>
                          </td>
                          <td className="p-2.5 text-center font-bold text-[#6D28D9]">
                            {staff.cur24hShifts}
                          </td>
                          <td className="p-2.5 text-center font-bold text-[#172B4D] font-mono">
                            {staff.curWorkdays}
                          </td>
                          <td className="p-2.5 pr-3.5 text-right font-bold text-[#15803D] font-mono">
                            {staff.yearlyLeavesUsed} <span className="text-[10px] text-[#64748B] font-medium font-sans">ngày</span>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

          </div>

          {/* 3. Operational Highlights & Alert Dashboard */}
          <div className="bg-[#FFFBEB] border border-[#FDE68A] p-5 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-[#FEF3C7] border border-[#FDE68A] text-[#D97706] rounded-lg mt-0.5 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-[#92400E] uppercase tracking-wide">
                  Đề xuất điều phối lịch làm việc &amp; Chống quá tải (Anti-Overload Insight)
                </h4>
                <p className="text-xs text-[#92400E] leading-relaxed font-medium">
                  {(() => {
                    const overloads = hrAnalyticsData.staffMetrics.filter(sm => sm.curNightShifts > 4 || sm.curWorkdays > 24);
                    if (overloads.length > 0) {
                      return `Hệ thống phân tích phát hiện có ${overloads.length} nhân viên (như ${overloads.slice(0, 2).map(o => o.name).join(', ')}${overloads.length > 2 ? '...' : ''}) đang có số ngày đi làm vượt định mức tối đa (>24 công) trong tháng. Khuyến nghị điều phối nhân sự giữa các bộ phận để hỗ trợ chéo, tránh quá tải sức lao động hành chính.`;
                    }
                    return 'Hiện tại phân bổ ca làm việc hành chính của các nhân viên đang nằm trong ngưỡng an toàn lao động, không phát hiện rủi ro quá tải dồn công.';
                  })()}
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Detailed Medical/Operational Report & AI Audit Tab */
        <div id="printable-report-area" className="his-card p-6 sm:p-8 flex flex-col gap-8">
          
          {/* 1. Official Letterhead */}
          <div className="flex justify-between items-start border-b border-[#CBD5E1] pb-4">
            <div className="text-center font-serif">
              <p className="text-[10px] sm:text-xs font-bold text-[#1E293B] uppercase tracking-tight">SỞ Y TẾ TỈNH BẮC GIANG</p>
              <div className="inline-block border-b-2 border-[#0F172A] pb-0.5 mb-1">
                <p className="text-[11px] sm:text-sm font-black text-[#0F172A] uppercase tracking-tight">BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG</p>
              </div>
              <p className="text-[9px] sm:text-[10px] text-[#475569] font-normal mt-0.5">Số: 142/BC-BVĐKST</p>
            </div>
            <div className="text-center font-serif">
              <p className="text-[10px] sm:text-xs font-black text-[#0F172A] uppercase tracking-tight">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
              <div className="inline-block border-b-2 border-[#0F172A] pb-0.5 mb-1">
                <p className="text-[11px] sm:text-xs font-bold text-[#0F172A] tracking-normal">Độc lập - Tự do - Hạnh phúc</p>
              </div>
              <p className="text-[9px] sm:text-[10px] text-[#64748B] italic mt-0.5">Bắc Giang, ngày {new Date().getDate()} tháng {new Date().getMonth() + 1} năm {new Date().getFullYear()}</p>
            </div>
          </div>

          {/* 2. Main Title */}
          <div className="text-center my-2 flex flex-col gap-1.5">
            <h1 className="text-base sm:text-xl font-black text-[#0F172A] uppercase tracking-wide">
              BÁO CÁO TOÀN DIỆN VỀ QUẢN LÝ LỊCH LÀM VIỆC HÀNH CHÍNH &amp; CHUYÊN CẦN
            </h1>
            <p className="text-xs sm:text-sm font-bold text-[#334155]">Tháng {monthStr} năm {yearStr}</p>
            <p className="text-[10px] text-[#64748B] uppercase tracking-widest font-mono">Đối tượng rà soát: Toàn bộ Điều dưỡng, Hộ sinh, Kỹ thuật viên</p>
          </div>

          {/* 3. Executive Metrics Highlights */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-[#F8FAFC] p-4 rounded-lg border border-[#DCE4EE]">
            <div className="text-center border-r border-[#DCE4EE] last:border-0">
              <span className="text-[10px] uppercase font-bold text-[#64748B] block tracking-wider">Nhân sự</span>
              <span className="text-lg sm:text-xl font-black text-[#172B4D] tabular-nums">{totalStaffCount}</span>
              <span className="text-[9px] text-[#64748B] block">Biên chế điều dưỡng &amp; KTV</span>
            </div>
            <div className="text-center border-r border-[#DCE4EE] last:border-0">
              <span className="text-[10px] uppercase font-bold text-[#64748B] block tracking-wider">Hiện diện TB</span>
              <span className="text-lg sm:text-xl font-black text-[#16A34A] tabular-nums">~{avgAttendance.toFixed(1)}</span>
              <span className="text-[9px] text-[#64748B] block">Nhân sự làm việc/ngày</span>
            </div>
            <div className="text-center border-r border-[#DCE4EE] last:border-0">
              <span className="text-[10px] uppercase font-bold text-[#64748B] block tracking-wider">Tỷ lệ Phủ kín</span>
              <span className="text-lg sm:text-xl font-black text-[#7C3AED] tabular-nums">{activeRatio.toFixed(1)}%</span>
              <span className="text-[9px] text-[#64748B] block">Hiệu suất sử dụng phép</span>
            </div>
            <div className="text-center last:border-0">
              <span className="text-[10px] uppercase font-bold text-[#64748B] block tracking-wider">Phép lũy kế</span>
              <span className="text-lg sm:text-xl font-black text-[#DB2777] tabular-nums">{totalPApplied} Ngày</span>
              <span className="text-[9px] text-[#64748B] block">Tổng quỹ phép đã duyệt</span>
            </div>
          </div>

          {/* 4. Table breakdown */}
          <div className="flex flex-col gap-3">
            <h3 className="text-xs sm:text-sm font-black text-[#172B4D] uppercase tracking-wide border-b border-[#E2E8F0] pb-2 flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-[#1677FF] shrink-0" />
              <span>1. Chi tiết phân bổ nhân lực hoạt động từng khoa phòng</span>
            </h3>
            <div className="overflow-x-auto border border-[#CBD5E1] rounded-lg">
              <table className="min-w-full divide-y divide-[#DCE4EE] text-left text-xs">
                <thead className="bg-[#172B4D] text-[10px] font-black uppercase text-white tracking-wider">
                  <tr>
                    <th className="px-3 py-2.5">Khoa phòng</th>
                    <th className="px-3 py-2.5 text-center">Tổng nhân sự</th>
                    <th className="px-3 py-2.5 text-center">Hoạt động TB/ngày</th>
                    <th className="px-3 py-2.5 text-center">Tỷ lệ đi làm</th>
                    <th className="px-3 py-2.5 text-center">Nghỉ phép [P]</th>
                    <th className="px-3 py-2.5 text-center">Không lương [KL]</th>
                    <th className="px-3 py-2.5 text-center">Thai sản [TS]</th>
                    <th className="px-3 py-2.5 text-center">Học tập [H]</th>
                    <th className="px-3 py-2.5 text-center">Trạng thái lịch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE4EE] font-medium bg-white">
                  {departmentBreakdowns.map((dept, i) => (
                    <tr key={i} className="hover:bg-[#F8FAFC]">
                      <td className="px-3 py-2.5 font-bold text-[#0F172A]">{dept.department}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-[#475569] tabular-nums">{dept.staffCount}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-[#16A34A] font-bold tabular-nums">{dept.avgAttendance.toFixed(1)}</td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-[#1677FF] tabular-nums">{dept.activeRatio.toFixed(1)}%</td>
                      <td className="px-3 py-2.5 text-center font-mono text-[#DC2626] font-semibold tabular-nums">{dept.leaves}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-[#64748B] tabular-nums">{dept.unpaidLeaves}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-[#7C3AED] tabular-nums">{dept.maternityLeaves}</td>
                      <td className="px-3 py-2.5 text-center font-mono text-[#D97706] tabular-nums">{dept.studyLeaves}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold ${
                          dept.status === 'APPROVED' ? 'his-badge-success' :
                          dept.status === 'SUBMITTED' ? 'his-badge-info' :
                          'his-badge-warning'
                        }`}>
                          {dept.status === 'APPROVED' ? 'Đã duyệt' :
                           dept.status === 'SUBMITTED' ? 'Chờ duyệt' : 'Bản nháp'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {/* Totals Row */}
                  <tr className="bg-[#F8FAFC] font-bold border-t-2 border-[#CBD5E1]">
                    <td className="px-3 py-2.5 text-[#0F172A]">TỔNG TOÀN VIỆN</td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums">{departmentBreakdowns.reduce((sum, d) => sum + d.staffCount, 0)}</td>
                    <td className="px-3 py-2.5 text-center font-mono text-[#15803D] tabular-nums">{avgAttendance.toFixed(1)}</td>
                    <td className="px-3 py-2.5 text-center font-mono text-[#1D4ED8] tabular-nums">{activeRatio.toFixed(1)}%</td>
                    <td className="px-3 py-2.5 text-center font-mono text-[#B91C1C] tabular-nums">{totalPApplied}</td>
                    <td className="px-3 py-2.5 text-center font-mono text-[#334155] tabular-nums">{totalKLApplied}</td>
                    <td className="px-3 py-2.5 text-center font-mono text-[#6D28D9] tabular-nums">{totalTSApplied}</td>
                    <td className="px-3 py-2.5 text-center font-mono text-[#B45309] tabular-nums">{totalHApplied}</td>
                    <td className="px-3 py-2.5 text-center text-[10px] text-[#64748B] font-mono">HỆ THỐNG</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Clinical Compliance Scorecard Component - Phase 2 Scorecard */}
          <div className="flex flex-col gap-3">
            <h3 className="text-xs sm:text-sm font-black text-[#172B4D] uppercase tracking-wide border-b border-[#E2E8F0] pb-2 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-[#16A34A] shrink-0" />
                <span>2. Bộ Chỉ Số Đánh Giá &amp; Thẩm Định Vận Hành (Scorecard)</span>
              </div>
              <span className="his-badge-info text-[10px] font-extrabold px-2 py-0.5 rounded">
                HR Analytics &amp; AI Rules
              </span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              
              {/* Criterion 1: Định mức đón tiếp & cận lâm sàng */}
              <div className="p-3.5 rounded-lg border border-[#DCE4EE] bg-white hover:border-[#93C5FD] transition-colors flex flex-col justify-between gap-2">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[10px] font-extrabold text-[#64748B] uppercase tracking-wider">1. Đón tiếp &amp; Cận lâm sàng</span>
                  <span className={`px-1.5 py-0.5 rounded text-[8.5px] font-black uppercase ${
                    complianceScorecard.isStaffingPassed 
                      ? 'his-badge-success' 
                      : 'his-badge-danger'
                  }`}>
                    {complianceScorecard.isStaffingPassed ? 'ĐẠT ĐỊNH MỨC' : 'THIẾU CÔNG'}
                  </span>
                </div>
                <div className="leading-tight">
                  <span className="text-sm font-black text-[#0F172A] font-mono tabular-nums">
                    {complianceScorecard.isStaffingPassed ? 'Bảo đảm 100% điểm đón tiếp' : `${complianceScorecard.warningsCount} ngày thiếu hụt`}
                  </span>
                  <span className="text-[9.5px] text-[#64748B] block mt-0.5">Đảm bảo định mức nhân sự tối thiểu tại các điểm đón tiếp &amp; cận lâm sàng giờ hành chính.</span>
                </div>
              </div>

              {/* Criterion 2: Kiểm soát nghỉ phép trùng ngày cao điểm (T2, T6) */}
              <div className="p-3.5 rounded-lg border border-[#DCE4EE] bg-white hover:border-[#93C5FD] transition-colors flex flex-col justify-between gap-2">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[10px] font-extrabold text-[#64748B] uppercase tracking-wider">2. Phép [P] Cao điểm (T2, T6)</span>
                  <span className={`px-1.5 py-0.5 rounded text-[8.5px] font-black uppercase ${
                    complianceScorecard.isPeakLeavePassed 
                      ? 'his-badge-success' 
                      : 'his-badge-warning'
                  }`}>
                    {complianceScorecard.isPeakLeavePassed ? 'AN TOÀN' : 'CÓ TRÙNG LẬP'}
                  </span>
                </div>
                <div className="leading-tight">
                  <span className="text-sm font-black text-[#0F172A] font-mono tabular-nums">
                    {complianceScorecard.isPeakLeavePassed ? 'Không trùng phép T2/T6' : `${complianceScorecard.peakLeaveViolationsCount} đợt dồn phép`}
                  </span>
                  <span className="text-[9.5px] text-[#64748B] block mt-0.5">Kiểm soát ngày nghỉ Phép (P) trùng lặp vào các ngày cao điểm (Thứ 2 và Thứ 6 hàng tuần).</span>
                </div>
              </div>

              {/* Criterion 3: Định mức Bộ Luật Lao động (22 - 26 ngày công) */}
              <div className="p-3.5 rounded-lg border border-[#DCE4EE] bg-white hover:border-[#93C5FD] transition-colors flex flex-col justify-between gap-2">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[10px] font-extrabold text-[#64748B] uppercase tracking-wider">3. Định mức BLLĐ (22-26 công)</span>
                  <span className={`px-1.5 py-0.5 rounded text-[8.5px] font-black uppercase ${
                    complianceScorecard.isLaborStandardPassed 
                      ? 'his-badge-success' 
                      : 'his-badge-warning'
                  }`}>
                    {complianceScorecard.isLaborStandardPassed ? 'ĐÚNG ĐỊNH MỨC' : 'CẢNH BÁO CÔNG'}
                  </span>
                </div>
                <div className="leading-tight">
                  <span className="text-sm font-black text-[#0F172A] font-mono tabular-nums">
                    {complianceScorecard.isLaborStandardPassed ? 'Tuân thủ 22-26 ngày công' : `${complianceScorecard.laborStandardViolationsCount} nhân sự lệch công`}
                  </span>
                  <span className="text-[9.5px] text-[#64748B] block mt-0.5">Kiểm soát định mức giờ làm việc chuẩn theo Bộ Luật Lao động (tránh vượt quá 26 ngày công/tháng).</span>
                </div>
              </div>

              {/* Criterion 4: Chỉ đạo & Cơ cấu Cử nhân */}
              <div className="p-3.5 rounded-lg border border-[#DCE4EE] bg-white hover:border-[#93C5FD] transition-colors flex flex-col justify-between gap-2">
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[10px] font-extrabold text-[#64748B] uppercase tracking-wider">4. Cơ cấu &amp; Giám sát</span>
                  <span className={`px-1.5 py-0.5 rounded text-[8.5px] font-black uppercase ${
                    complianceScorecard.isSupervisionPassed 
                      ? 'his-badge-success' 
                      : 'his-badge-danger'
                  }`}>
                    {complianceScorecard.isSupervisionPassed ? 'ĐẠT CƠ CẤU' : 'CẦN TỐI ƯU'}
                  </span>
                </div>
                <div className="leading-tight">
                  <span className="text-sm font-black text-[#0F172A] font-mono tabular-nums">
                    {(complianceScorecard.pctCN * 100).toFixed(1)}% Cử nhân (CNĐĐ/KTV)
                  </span>
                  <span className="text-[9.5px] text-[#64748B] block mt-0.5">Tỷ lệ Cử nhân &gt;= 25% và ĐD/KTV Trưởng hiện diện chỉ đạo chuyên môn liên tục.</span>
                </div>
              </div>

            </div>

            {/* Score progress bar */}
            <div className="bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-extrabold text-[#64748B] uppercase tracking-wider">Điểm quy chuẩn vận hành hành chính:</span>
                <span className={`text-sm font-black tabular-nums ${
                  complianceScorecard.score >= 75 ? 'text-[#16A34A]' : 'text-[#D97706]'
                }`}>{complianceScorecard.score}/100</span>
              </div>
              <div className="flex-1 max-w-sm bg-[#E2E8F0] h-2 rounded-full overflow-hidden">
                <div 
                  className={`h-full rounded-full transition-all duration-500 ${
                    complianceScorecard.score >= 75 ? 'bg-[#16A34A]' : 'bg-[#D97706]'
                  }`} 
                  style={{ width: `${complianceScorecard.score}%` }} 
                />
              </div>
              <span className="text-[10px] text-[#64748B] font-bold italic">
                {complianceScorecard.score === 100 
                  ? '✔ Đạt quy chuẩn vận hành hành chính tối ưu' 
                  : 'Cần điều chỉnh một số ca làm việc đề xuất'}
              </span>
            </div>
          </div>

          {/* 5. Competency Structure and Demographics */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="flex flex-col gap-3">
              <h3 className="text-xs sm:text-sm font-black text-[#172B4D] uppercase tracking-wide border-b border-[#E2E8F0] pb-2 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[#7C3AED] shrink-0" />
                <span>3. Đánh giá trình độ &amp; cơ cấu chuyên ngành</span>
              </h3>
              <div className="p-4 bg-[#F5F3FF] rounded-lg border border-[#DDD6FE] flex flex-col gap-3">
                <p className="text-xs text-[#475569] leading-relaxed font-semibold">
                  Cơ cấu trình độ dựa trên bằng cấp đào tạo chuyên ngành của đội ngũ. Tỷ lệ điều dưỡng, hộ sinh, KTV trình độ Cử nhân (CNĐD/KTV) và Cao đẳng bảo đảm năng lực thực hiện nhiệm vụ hành chính và quản lý chuyên môn.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {donutsParts.map((pt, idx) => (
                    <div key={idx} className="bg-white p-2.5 rounded-lg border border-[#EDE9FE] flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: pt.color }} />
                      <div className="leading-tight">
                        <span className="text-[10px] text-[#64748B] font-bold block">{pt.name}</span>
                        <span className="text-xs font-black text-[#0F172A] tabular-nums">{pt.val} người ({ (pt.pct * 100).toFixed(0) }%)</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 6. Administrative Handover & Risk Review */}
            <div className="flex flex-col gap-3">
              <h3 className="text-xs sm:text-sm font-black text-[#172B4D] uppercase tracking-wide border-b border-[#E2E8F0] pb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0" />
                <span>4. Danh sách cảnh báo rủi ro vận hành hành chính</span>
              </h3>
              <div className="flex-1 p-4 bg-[#FEF2F2] rounded-lg border border-[#FECACA] flex flex-col gap-2.5 max-h-[170px] overflow-y-auto">
                {warnings.length === 0 ? (
                  <p className="text-xs text-[#15803D] font-semibold italic flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 text-[#16A34A]" />
                    <span>Hệ thống rà soát tự động không phát hiện rủi ro thiếu hụt nhân sự cục bộ trong tháng.</span>
                  </p>
                ) : (
                  warnings.slice(0, 10).map((warn, i) => (
                    <div key={i} className="text-xs font-semibold text-[#7F1D1D] flex items-start gap-1.5 leading-tight">
                      <span className="text-[#DC2626] text-[10px] uppercase font-black bg-[#FEE2E2] px-1.5 py-0.5 rounded shrink-0">Ngày {warn.date}</span>
                      <span>
                        Khoa <strong>{warn.department}</strong> có <strong>{warn.count} nhân sự</strong> đi làm (Ngưỡng hiện diện &gt;={warn.limit})
                      </span>
                    </div>
                  ))
                )}
                {warnings.length > 10 && (
                  <span className="text-[10px] text-[#B91C1C] font-bold italic mt-1">
                    ...và {warnings.length - 10} cảnh báo an toàn khác. Xem chi tiết trong biểu đồ hoặc tệp excel.
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 7. AI Administrative Review & Guidance */}
          <div className="flex flex-col gap-3">
            <h3 className="text-xs sm:text-sm font-black text-[#92400E] uppercase tracking-wide border-b border-[#FDE68A] pb-2 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>5. Kết quả rà soát chi tiết bằng trí tuệ nhân tạo (AI Audit Report)</span>
            </h3>

            {aiLoading ? (
              <div className="p-8 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg flex flex-col items-center justify-center gap-3">
                <div className="relative">
                  <div className="w-10 h-10 rounded-full border-4 border-[#FDE68A] border-t-[#D97706] animate-spin" />
                  <Sparkles className="absolute inset-0 m-auto text-[#D97706] w-4 h-4" />
                </div>
                <div className="text-center">
                  <h4 className="text-xs font-bold text-[#92400E]">Trợ lý AI đang rà soát chuyên sâu lịch làm việc...</h4>
                  <p className="text-[10px] text-[#B45309] mt-1 max-w-sm leading-relaxed font-medium">
                    Hệ thống đang tiến hành đối chiếu quy định lao động, rà soát trùng lịch làm việc, phát hiện quá công định mức, cảnh báo tỷ lệ Cử nhân và tính toán phương án điều phối chéo...
                  </p>
                </div>
              </div>
            ) : aiReport ? (
              <div className="p-5 sm:p-6 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg relative">
                <div className="absolute top-4 right-4 bg-[#D97706] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded">
                  AI Verified
                </div>
                
                {/* AI Markdown render */}
                <div 
                  className="prose prose-sm leading-relaxed text-[#1E293B]"
                  dangerouslySetInnerHTML={{ __html: parseMarkdownToHtml(aiReport) }}
                />

                {onTriggerAI && (
                  <button
                    onClick={onTriggerAI}
                    className="mt-4 flex items-center gap-1.5 text-xs text-[#B45309] font-bold hover:text-[#92400E] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Tải lại rà soát bằng AI</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="p-8 bg-[#F8FAFC] border border-[#DCE4EE] rounded-lg flex flex-col items-center justify-center gap-4 text-center">
                <div className="bg-[#FFFBEB] text-[#D97706] p-3 rounded-full border border-[#FDE68A]">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-xs font-extrabold text-[#0F172A] uppercase tracking-tight">Chưa tiến hành rà soát bằng AI</h4>
                  <p className="text-[10px] text-[#64748B] font-semibold max-w-sm mt-1 leading-relaxed">
                    Hãy bấm nút bên dưới để Trợ lý AI quét và đưa ra rà soát, đề xuất chuyên môn tối ưu hóa lịch làm việc hành chính cho Phòng Điều dưỡng.
                  </p>
                </div>
                {onTriggerAI && (
                  <button
                    onClick={onTriggerAI}
                    className="his-btn his-btn-warning text-xs px-4 py-2.5 cursor-pointer flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Bắt đầu rà soát bằng AI</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 8. Signature Block */}
          <div className="grid grid-cols-3 gap-6 text-center text-xs mt-12 font-serif">
            <div className="flex flex-col justify-between h-32">
              <div>
                <span className="font-black text-[#0F172A] uppercase tracking-wide block">NGƯỜI LẬP BÁO CÁO</span>
                <span className="text-[10px] text-[#64748B] italic block mt-0.5">(Ký, ghi rõ họ tên)</span>
              </div>
              <div className="h-14"></div>
              <span className="font-extrabold text-[#0F172A] text-sm block">Phòng Điều dưỡng</span>
            </div>
            <div className="flex flex-col justify-between h-32">
              <div>
                <span className="font-black text-[#0F172A] uppercase tracking-wide block">TRƯỞNG PHÒNG ĐIỀU DƯỠNG</span>
                <span className="text-[10px] text-[#64748B] italic block mt-0.5">(Ký, ghi rõ họ tên)</span>
              </div>
              <div className="h-14"></div>
              <span className="font-extrabold text-[#0F172A] text-sm block">{headOfNursingName}</span>
            </div>
            <div className="flex flex-col justify-between h-32">
              <div>
                <span className="font-black text-[#0F172A] uppercase tracking-wide block">GIÁM ĐỐC BỆNH VIỆN</span>
                <span className="text-[10px] text-[#64748B] italic block mt-0.5">(Ký tên, đóng dấu)</span>
              </div>
              <div className="h-14"></div>
              <span className="font-extrabold text-[#0F172A] text-sm block">Ban Giám Đốc</span>
            </div>
          </div>

        </div>
      )}

      {/* PRINT AND EXPORT REPORT MODAL */}
      {showPrintModal && (
        <div className="his-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
          <div className="his-modal-panel w-full max-w-xl overflow-hidden flex flex-col">
            
            {/* Header */}
            <div className="px-6 py-4 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-[#253B5E] text-[#38BDF8] rounded-md">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm sm:text-base uppercase tracking-wide">
                    Cửa Sổ In &amp; Xuất Báo Cáo Lâm Sàng
                  </h3>
                  <p className="text-[11px] text-[#CBD5E1] font-semibold mt-0.5">
                    Tháng {monthStr}/{yearStr} • Bệnh viện Đa khoa Sông Thương
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="text-[#CBD5E1] hover:text-white hover:bg-[#253B5E] p-1.5 rounded transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 flex flex-col gap-4">
              {/* Note about iframe browser limitations */}
              <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-lg p-3.5 flex items-start gap-3">
                <HelpCircle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
                <div className="text-[11.5px] text-[#92400E] leading-relaxed font-medium">
                  <strong>Lưu ý về trình duyệt:</strong> Trong môi trường xem trước trực tuyến (iframe), lệnh in trực tiếp của trình duyệt có thể bị hạn chế. Vui lòng chọn các phương thức tải về hoặc xuất file chuyên nghiệp dưới đây để bảo đảm 100% bố cục chuẩn xác:
                </div>
              </div>

              {/* Print Status Message if any */}
              {printStatusMsg && (
                <div className={`p-3 rounded-lg text-xs font-bold flex items-center gap-2 ${
                  printStatusMsg.startsWith('❌') || printStatusMsg.startsWith('⚠') 
                    ? 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
                    : printStatusMsg.startsWith('⏳')
                    ? 'bg-[#EFF6FF] text-[#1E3A8A] border border-[#BFDBFE]'
                    : 'bg-[#ECFDF5] text-[#065F46] border border-[#BBF7D0]'
                }`}>
                  <span className="flex-1">{printStatusMsg}</span>
                </div>
              )}

              {/* Options List */}
              <div className="grid grid-cols-1 gap-3 my-1">
                
                {/* Option 1: Open Direct Print Window */}
                <div 
                  onClick={handleOpenPrintWindow}
                  className="group border-2 border-[#1677FF] hover:border-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg p-3.5 transition-colors cursor-pointer flex items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-[#1677FF] text-white rounded-md shrink-0 mt-0.5">
                      <Printer className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-black text-[#0F172A] text-sm group-hover:text-[#1D4ED8] transition-colors">
                          1. In Báo Cáo Ngay (Mở Trang In Mới)
                        </h4>
                        <span className="bg-[#1677FF] text-white text-[9px] font-black px-2 py-0.5 rounded uppercase tracking-wider">
                          Nhanh Nhất
                        </span>
                      </div>
                      <p className="text-[11px] text-[#475569] mt-1 leading-relaxed font-medium">
                        Mở ngay báo cáo trong cửa sổ mới và tự động bật Hộp thoại In (Ctrl + P) của máy tính. Không bị ảnh hưởng bởi giới hạn của khung xem trước iframe.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#1677FF] shrink-0" />
                </div>

                {/* Option 2: HTML Download */}
                <div 
                  onClick={handleExportHtmlPrint}
                  className="group border border-[#DCE4EE] hover:border-[#1677FF] bg-white hover:bg-[#F8FAFC] rounded-lg p-3.5 transition-colors cursor-pointer flex items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-[#F1F5F9] text-[#334155] group-hover:bg-[#DBEAFE] group-hover:text-[#1D4ED8] rounded-md transition-colors shrink-0 mt-0.5">
                      <Printer className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-[#0F172A] text-sm group-hover:text-[#1D4ED8] transition-colors">
                        2. Tải File HTML In Ấn Chuyên Nghiệp
                      </h4>
                      <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed font-medium">
                        Tải file .html đã đóng gói hoàn chỉnh định dạng trang A4. Khi nhấp đúp mở file, trình duyệt tự động gọi lệnh in báo cáo.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#94A3B8] group-hover:text-[#1677FF] shrink-0" />
                </div>

                {/* Option 3: Word Doc export */}
                <div 
                  onClick={handleExportWordDoc}
                  className="group border border-[#DCE4EE] hover:border-[#4F46E5] bg-white hover:bg-[#EEF2FF] rounded-lg p-3.5 transition-colors cursor-pointer flex items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-[#EEF2FF] text-[#4F46E5] group-hover:bg-[#4F46E5] group-hover:text-white rounded-md transition-colors shrink-0 mt-0.5">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-extrabold text-[#0F172A] text-sm group-hover:text-[#4338CA] transition-colors">
                          3. Xuất Báo cáo sang file Word (.doc)
                        </h4>
                        <span className="bg-[#EEF2FF] text-[#4338CA] border border-[#C7D2FE] text-[9px] font-extrabold px-2 py-0.5 rounded uppercase tracking-wider">
                          Chuẩn Nghị Định 30
                        </span>
                      </div>
                      <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed font-medium">
                        Xuất văn bản hành chính với Quốc hiệu Tiêu ngữ, lề chuẩn (3-2-2-1.5cm), thụt đầu dòng 1.27cm và sơ đồ chữ ký chuẩn Nghị định 30/2020/NĐ-CP.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-[#94A3B8] group-hover:text-[#4F46E5] shrink-0" />
                </div>

                {/* Option 4: Excel export */}
                {(currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING') && (
                  <div 
                    onClick={() => {
                      exportToExcel(departmentSchedules, staffList, selectedMonth);
                      setPrintStatusMsg("✔ Đã xuất bảng dữ liệu chi tiết ra file Excel (.xlsx)!");
                    }}
                    className="group border border-[#DCE4EE] hover:border-[#16A34A] bg-white hover:bg-[#ECFDF5] rounded-lg p-3.5 transition-colors cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2 bg-[#ECFDF5] text-[#16A34A] group-hover:bg-[#16A34A] group-hover:text-white rounded-md transition-colors shrink-0 mt-0.5">
                        <FileSpreadsheet className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-extrabold text-[#0F172A] text-sm group-hover:text-[#15803D] transition-colors">
                          4. Xuất Bảng dữ liệu Excel (.xlsx)
                        </h4>
                        <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed font-medium">
                          Tải trọn bộ dữ liệu lịch công trực, phân bổ điều dưỡng viên và tỷ lệ đi làm của từng khoa phòng.
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-[#94A3B8] group-hover:text-[#16A34A] shrink-0" />
                  </div>
                )}

                {/* Option 5: Try Direct Print */}
                <div 
                  onClick={handleDirectBrowserPrint}
                  className="group border border-[#DCE4EE] hover:border-[#94A3B8] bg-[#F8FAFC] hover:bg-[#F1F5F9] rounded-lg p-3 transition-colors cursor-pointer flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-[#E2E8F0] text-[#334155] rounded-md shrink-0">
                      <Printer className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-[#1E293B] text-xs">
                        Thử lệnh In trực tiếp từ Trình duyệt (window.print)
                      </h4>
                      <p className="text-[10px] text-[#64748B] mt-0.5">
                        Dành cho khi ứng dụng được mở trong thẻ riêng biệt (New Tab) ngoài khung xem trước.
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold text-[#475569] group-hover:text-[#0F172A] transition-colors shrink-0">
                    Thử Ngay →
                  </span>
                </div>

              </div>

              {/* Footer */}
              <div className="flex justify-end pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setShowPrintModal(false)}
                  className="his-btn his-btn-secondary px-5 py-2 text-xs cursor-pointer"
                >
                  Đóng cửa sổ
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Word Report Customization & Generation Modal */}
      <WordReportModal
        isOpen={showWordReportModal}
        onClose={() => setShowWordReportModal(false)}
        departmentSchedules={departmentSchedules}
        staffList={staffList}
        selectedMonth={selectedMonth}
        selectedWeek="ALL"
        filteredDays={days}
        selectedDepartment={selectedDeptFilter === 'All' ? 'Nội - Nhi' : selectedDeptFilter}
        currentRole={currentRole}
      />

    </div>
  );
}
