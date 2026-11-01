import React, { useState, useEffect, useMemo, useRef } from 'react';
import { DepartmentSchedule, Staff, ScheduleCode, DaySchedule, Department, Role } from '../types';
import { 
  X, FileText, Download, Save, RotateCcw, Copy, Check, Eye, Edit3, 
  Settings2, Sparkles, Printer, Calendar, Building2, UserCheck, Shield
} from 'lucide-react';
import { 
  Document, 
  Packer, 
  Paragraph, 
  TextRun, 
  Table, 
  TableRow, 
  TableCell, 
  WidthType, 
  AlignmentType, 
  BorderStyle, 
  HeadingLevel, 
  ShadingType,
  VerticalAlign,
  Header,
  Footer,
  PageNumber
} from 'docx';
import { saveAs } from 'file-saver';

interface WordReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  departmentSchedules: DepartmentSchedule[];
  staffList: Record<string, Staff[]>;
  selectedMonth: string;
  selectedWeek: number | 'ALL';
  filteredDays: any[];
  selectedDepartment: Department;
  currentRole: Role;
}

export interface WordReportConfig {
  hospitalName: string;
  departmentName: string;
  reportCode: string;
  reportLocationDate: string;
  reportTitle: string;
  reportSubtitle: string;
  introContent: string;
  staffStatsContent: string;
  evaluationContent: string;
  tableMode: 'DETAIL' | 'SUMMARY';
  scopeDept: 'ALL' | string;
  conclusionContent: string;
  creatorTitle: string;
  creatorSubtitle: string;
  creatorName: string;
  reviewerTitle: string;
  reviewerSubtitle: string;
  reviewerName: string;
  approverTitle: string;
  approverSubtitle: string;
  approverName: string;
  recipients: string;
}

const STORAGE_KEY = 'song_thuong_word_report_custom_config_v1';

export default function WordReportModal({
  isOpen,
  onClose,
  departmentSchedules,
  staffList,
  selectedMonth,
  selectedWeek,
  filteredDays,
  selectedDepartment,
  currentRole
}: WordReportModalProps) {
  // Parse month and year
  const [yearStr, monthStr] = selectedMonth.split('-');
  const monthNum = parseInt(monthStr, 10);
  const yearNum = parseInt(yearStr, 10);
  const length = new Date(yearNum, monthNum, 0).getDate();

  // Days in month
  const monthDays = useMemo(() => {
    const arr = [];
    const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    for (let i = 1; i <= length; i++) {
      const dateStr = i < 10 ? `0${i}` : `${i}`;
      const d = new Date(yearNum, monthNum - 1, i);
      arr.push({
        dateStr,
        dayIndex: d.getDay(),
        dayLabel: dayNames[d.getDay()],
        isSunday: d.getDay() === 0
      });
    }
    return arr;
  }, [selectedMonth, length, yearNum, monthNum]);

  // Head of nursing name
  const defaultHeadOfNursing = useMemo(() => {
    try {
      const cachedNames = localStorage.getItem('song_thuong_account_names_v3');
      if (cachedNames) {
        const parsed = JSON.parse(cachedNames);
        if (parsed.phongdieuduong) return parsed.phongdieuduong;
      }
    } catch (e) {}
    return 'Nguyễn Thanh Hương';
  }, []);

  // Compute staff statistics
  const stats = useMemo(() => {
    const allStaff: Staff[] = [];
    const seenStaffIds = new Set<string>();
    Object.values(staffList).forEach(list => {
      if (Array.isArray(list)) {
        list.forEach(staff => {
          if (staff && staff.id && !seenStaffIds.has(staff.id)) {
            seenStaffIds.add(staff.id);
            allStaff.push(staff);
          }
        });
      }
    });

    let totalNurses = 0;
    let nurseUni = 0;
    let nurseCol = 0;
    let nurseTC = 0;

    let totalTechs = 0;
    let techCKI = 0;
    let techUni = 0;
    let techCol = 0;
    let techTC = 0;

    let totalOthers = 0;
    let ysdkCount = 0;
    let ysyhctCount = 0;
    let ysrteCount = 0;
    let cdDuocCount = 0;
    let cdNHSCount = 0;
    let holyCount = 0;
    let khacCount = 0;

    allStaff.forEach(s => {
      const m = (s.major || '').trim().toUpperCase();
      const isNurse = m.includes('ĐĐ') || m.includes('ĐD') || m.includes('DD') || m.includes('DĐ') || m.includes('ĐIỀU DƯỠNG') || m.includes('DIEU DUONG');
      const isTech = m.includes('KTV') || m.includes('KỸ THUẬT') || m.includes('KY THUAT') || m.includes('XN') || m.includes('HA') || m.includes('CHẨN ĐOÁN') || m.includes('CHAN DOAN') || m.includes('PHCN') || m.includes('PHỤC HỒI') || m.includes('PHUC HOI');

      if (isNurse) {
        totalNurses++;
        const isUni = m.includes('CN') || m.includes('ĐH') || m.includes('ĐẠI HỌC') || m.includes('DAI HOC') || m.includes('CỬ NHÂN') || m.includes('CU NHAN');
        const isCol = m.includes('CĐ') || m.includes('CAO ĐẲNG') || m.includes('CAO DANG');
        if (isUni) nurseUni++;
        else if (isCol) nurseCol++;
        else nurseTC++;
      } else if (isTech) {
        totalTechs++;
        const isCKI = m.includes('CKI') || m.includes('CK1') || m.includes('CHUYÊN KHOA I') || m.includes('CHUYEN KHOA I');
        const isTechUni = m.includes('CN') || m.includes('ĐH') || m.includes('ĐẠI HỌC') || m.includes('DAI HOC') || m.includes('CỬ NHÂN') || m.includes('CU NHAN');
        const isTechCol = m.includes('CĐ') || m.includes('CAO ĐẲNG') || m.includes('CAO DANG');
        if (isCKI) techCKI++;
        else if (isTechUni) techUni++;
        else if (isTechCol) techCol++;
        else techTC++;
      } else {
        totalOthers++;
        const isYsdk = m.includes('YSĐK') || m.includes('YS ĐK') || m.includes('ĐA KHOA') || m.includes('DA KHOA') || m.includes('Y SỸ ĐA KHOA') || m.includes('Y SY DA KHOA') || (m.startsWith('YS') && !m.includes('YHCT'));
        const isYsyhct = m.includes('YHCT') || m.includes('CỔ TRUYỀN') || m.includes('CO TRUYEN');
        const isYsrte = m.includes('RĂNG') || m.includes('RANG') || m.includes('TE');
        const isCdDuoc = m.includes('DƯỢC') || m.includes('DUOC');
        const isCdNhs = m.includes('HỘ SINH') || m.includes('HO SINH') || m.includes('NHS') || m === 'TSCT' || m.includes('NỮ HỘ SINH') || m.includes('NU HO SINH');
        const isHoly = m.includes('HỘ LÝ') || m.includes('HO LY') || m.includes('HL');

        if (isYsdk) ysdkCount++;
        else if (isYsyhct) ysyhctCount++;
        else if (isYsrte) ysrteCount++;
        else if (isCdDuoc) cdDuocCount++;
        else if (isCdNhs) cdNHSCount++;
        else if (isHoly) holyCount++;
        else khacCount++;
      }
    });

    return {
      totalStaffs: allStaff.length,
      totalNurses, nurseUni, nurseCol, nurseTC,
      totalTechs, techCKI, techUni, techCol, techTC,
      totalOthers, ysdkCount, ysyhctCount, ysrteCount, cdDuocCount, cdNHSCount, holyCount, khacCount
    };
  }, [staffList]);

  // Default subtitle generator
  const defaultSubtitle = useMemo(() => {
    if (selectedWeek === 'ALL') {
      return `Tháng ${monthStr} năm ${yearStr}`;
    }
    if (filteredDays && filteredDays.length > 0) {
      const start = filteredDays[0];
      const end = filteredDays[filteredDays.length - 1];
      const sDay = start.targetDayKey || start.dateStr;
      const eDay = end.targetDayKey || end.dateStr;
      const sMonth = start.targetMonth ? start.targetMonth.split('-')[1] : monthStr;
      const eMonth = end.targetMonth ? end.targetMonth.split('-')[1] : monthStr;
      const eYear = end.targetMonth ? end.targetMonth.split('-')[0] : yearStr;
      return `Tuần ${selectedWeek} (Từ ngày ${sDay}/${sMonth} đến ngày ${eDay}/${eMonth} năm ${eYear})`;
    }
    return `Tuần ${selectedWeek} năm ${yearStr}`;
  }, [selectedWeek, monthStr, yearStr, filteredDays]);

  // Generate default stats text
  const generateDefaultStatsText = () => {
    return `• Tổng số nhân lực: ${stats.totalStaffs} cán bộ, nhân viên y tế.\n` +
      `- Điều dưỡng: ${stats.totalNurses} người (Đại học: ${stats.nurseUni}; Cao đẳng: ${stats.nurseCol}; Trung cấp: ${stats.nurseTC}).\n` +
      `- Kỹ thuật viên: ${stats.totalTechs} người (CKI: ${stats.techCKI}; Đại học: ${stats.techUni}; Cao đẳng: ${stats.techCol}; Trung cấp: ${stats.techTC}).\n` +
      `- Y sỹ & Chức danh khác: ${stats.totalOthers} người (Y sỹ ĐK: ${stats.ysdkCount}; Y sỹ YHCT: ${stats.ysyhctCount}; Y sỹ Răng TE: ${stats.ysrteCount}; CĐ Dược: ${stats.cdDuocCount}; CĐ Nữ hộ sinh: ${stats.cdNHSCount}; Hộ lý: ${stats.holyCount}; Khác: ${stats.khacCount}).`;
  };

  // Default configuration
  const getDefaultConfig = (): WordReportConfig => {
    const today = new Date();
    const dayToday = today.getDate() < 10 ? `0${today.getDate()}` : `${today.getDate()}`;
    const monthToday = (today.getMonth() + 1) < 10 ? `0${today.getMonth() + 1}` : `${today.getMonth() + 1}`;
    const yearToday = today.getFullYear();

    return {
      hospitalName: 'BỆNH VIỆN ĐA KHOA SÔNG THƯƠNG BẮC GIANG',
      departmentName: 'PHÒNG ĐIỀU DƯỠNG',
      reportCode: `Số: ${monthStr}.${yearStr}/BC-PĐĐ`,
      reportLocationDate: `Bắc Giang, ngày ${dayToday} tháng ${monthToday} năm ${yearToday}`,
      reportTitle: selectedWeek === 'ALL' 
        ? 'BÁO CÁO TÌNH HÌNH & BẢNG THEO DÕI NHÂN LỰC ĐIỀU DƯỠNG, KTY, HỘ SINH'
        : 'BÁO CÁO LỊCH LÀM VIỆC TUẦN CỦA ĐIỀU DƯỠNG CÁC KHOA/PHÒNG',
      reportSubtitle: defaultSubtitle,
      introContent: 'Căn cứ Kế hoạch công tác chăm sóc người bệnh và tình hình hoạt động chuyên môn của Bệnh viện;\nPhòng Điều dưỡng kính báo cáo Ban Giám đốc và các đơn vị liên quan tình hình nhân lực, phân công ca kíp và theo dõi ngày công thực tế như sau:',
      staffStatsContent: generateDefaultStatsText(),
      evaluationContent: '1. Công tác bố trí ca kíp: 100% các khoa/phòng trực thuộc đã lập bảng theo dõi nhân lực và phân công ca trực đầy đủ 24/24 giờ, đảm bảo thường trực cấp cứu và điều trị nội trú, ngoại trú liên tục.\n2. Chấp hành kỷ luật & giờ giấc: Cán bộ nhân viên nghiêm túc thực hiện đúng lịch phân ca; các trường hợp đổi ca, nghỉ bù được quản lý và phê duyệt theo đúng quy định.\n3. Khái quát số liệu ngày công: Tổng số công tác thực hiện đạt định mức; tỷ lệ nghỉ phép (P) và nghỉ chế độ (TS) được sắp xếp luân phiên, không ảnh hưởng đến hoạt động khám chữa bệnh.',
      tableMode: selectedWeek === 'ALL' ? 'SUMMARY' : 'DETAIL',
      scopeDept: 'ALL',
      conclusionContent: '1. Phòng Điều dưỡng tiếp tục tăng cường kiểm tra, giám sát quy chế chuyên môn và chất lượng chăm sóc người bệnh tại tất cả các khoa.\n2. Kính đề nghị Ban Giám đốc phê duyệt lịch làm việc và tiếp tục quan tâm, chỉ đạo hỗ trợ công tác chuyên môn điều dưỡng toàn viện.',
      creatorTitle: 'Người lập báo cáo',
      creatorSubtitle: '(Ký và ghi rõ họ tên)',
      creatorName: 'Phòng Điều dưỡng',
      reviewerTitle: 'Trưởng phòng Điều dưỡng',
      reviewerSubtitle: '(Ký và ghi rõ họ tên)',
      reviewerName: defaultHeadOfNursing,
      approverTitle: 'Giám đốc Bệnh viện',
      approverSubtitle: '(Ký và đóng dấu)',
      approverName: 'Ban Giám Đốc',
      recipients: '- Ban Giám đốc (để báo cáo);\n- Các khoa/phòng trực thuộc (để thực hiện);\n- Lưu: VT, P.Điều dưỡng.'
    };
  };

  const [config, setConfig] = useState<WordReportConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Ensure all required fields exist
        return { ...getDefaultConfig(), ...parsed };
      }
    } catch (e) {
      console.error('Error loading saved report config', e);
    }
    return getDefaultConfig();
  });

  const [activeTab, setActiveTab] = useState<'EDIT' | 'PREVIEW'>('EDIT');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [copiedSuccess, setCopiedSuccess] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  // Sync subtitle if selectedWeek or month changes
  useEffect(() => {
    setConfig(prev => ({
      ...prev,
      reportSubtitle: defaultSubtitle
    }));
  }, [defaultSubtitle]);

  // Save config to localStorage
  const handleSaveConfig = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
      setSaveSuccessMsg('Đã lưu nội dung tùy chỉnh báo cáo thành công!');
      setTimeout(() => setSaveSuccessMsg(null), 3000);
    } catch (e) {
      alert('Không thể lưu tùy chỉnh vào trình duyệt: ' + e);
    }
  };

  // Reset config to defaults
  const handleResetToDefault = () => {
    if (window.confirm('Bạn có chắc chắn muốn khôi phục lại toàn bộ nội dung báo cáo về mẫu mặc định ban đầu không?')) {
      const def = getDefaultConfig();
      setConfig(def);
      localStorage.removeItem(STORAGE_KEY);
      setSaveSuccessMsg('Đã khôi phục về mẫu báo cáo mặc định!');
      setTimeout(() => setSaveSuccessMsg(null), 3000);
    }
  };

  // Re-generate statistics text in input
  const handleRegenerateStats = () => {
    setConfig(prev => ({
      ...prev,
      staffStatsContent: generateDefaultStatsText()
    }));
  };

  // Filtered schedules according to scopeDept
  const filteredSchedules = useMemo(() => {
    const list = departmentSchedules.filter(s => s.month === selectedMonth);
    if (config.scopeDept === 'ALL') return list;
    return list.filter(s => s.department === config.scopeDept);
  }, [departmentSchedules, selectedMonth, config.scopeDept]);

  // Days list to render in table
  const activeDays = useMemo(() => {
    if (selectedWeek === 'ALL') {
      return monthDays;
    }
    if (filteredDays && filteredDays.length > 0) {
      return filteredDays.map(d => ({
        dateStr: d.targetDayKey || d.dateStr,
        dayIndex: d.dayIndex,
        dayLabel: d.dayName === 'Chủ Nhật' ? 'CN' : (d.dayName || 'T' + (d.dayIndex + 1)),
        isSunday: d.dayName === 'Chủ Nhật' || d.dayIndex === 0,
        fullDayObj: d
      }));
    }
    return monthDays;
  }, [selectedWeek, monthDays, filteredDays]);

  // Calculate summary of staff member
  const calculateStaffSummary = (schedule: Record<string, ScheduleCode>) => {
    let workdays = 0;
    let leaves = 0;
    let nightShifts = 0;
    let specialLeaves = 0;

    Object.entries(schedule).forEach(([key, code]) => {
      if (key.length === 2) {
        if (code === 'X') workdays += 1.0;
        else if (code === 'X/2' || code === 'S' || code === 'C') workdays += 0.5;
        else if (code === 'P') leaves += 1.0;
        else if ((code as string) === 'Đ' || (code as string) === 'D') nightShifts += 1.0;
        else if (code === 'TS' || code === 'KL') specialLeaves += 1.0;
      }
    });

    return { workdays, leaves, nightShifts, specialLeaves };
  };

  // EXPORT TO NATIVE WORD .DOCX
  const handleExportDocx = async () => {
    setIsExporting(true);
    try {
      // Build docx elements
      const docChildren: any[] = [];

      // 1. Header Organization Table (2 columns: Hospital on left, Motto on right)
      const headerTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE },
          bottom: { style: BorderStyle.NONE },
          left: { style: BorderStyle.NONE },
          right: { style: BorderStyle.NONE },
          insideHorizontal: { style: BorderStyle.NONE },
          insideVertical: { style: BorderStyle.NONE }
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 45, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: config.hospitalName.toUpperCase(), bold: true, size: 20 })],
                    alignment: AlignmentType.CENTER
                  }),
                  new Paragraph({
                    children: [new TextRun({ text: config.departmentName.toUpperCase(), bold: true, size: 20 })],
                    alignment: AlignmentType.CENTER
                  }),
                  new Paragraph({
                    children: [new TextRun({ text: config.reportCode, size: 20, italics: true })],
                    alignment: AlignmentType.CENTER
                  })
                ]
              }),
              new TableCell({
                width: { size: 55, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', bold: true, size: 20 })],
                    alignment: AlignmentType.CENTER
                  }),
                  new Paragraph({
                    children: [new TextRun({ text: 'Độc lập - Tự do - Hạnh phúc', bold: true, size: 20, underline: {} })],
                    alignment: AlignmentType.CENTER
                  }),
                  new Paragraph({
                    children: [new TextRun({ text: config.reportLocationDate, italics: true, size: 20 })],
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 100 }
                  })
                ]
              })
            ]
          })
        ]
      });
      docChildren.push(headerTable);

      // Spacer
      docChildren.push(new Paragraph({ spacing: { before: 200, after: 100 } }));

      // 2. Report Title & Subtitle
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: config.reportTitle.toUpperCase(),
              bold: true,
              size: 26,
              color: '003366'
            })
          ],
          alignment: AlignmentType.CENTER,
          spacing: { before: 150, after: 80 }
        })
      );

      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: config.reportSubtitle,
              italics: true,
              bold: true,
              size: 22,
              color: '333333'
            })
          ],
          alignment: AlignmentType.CENTER,
          spacing: { after: 200 }
        })
      );

      // 3. Introductory paragraph
      config.introContent.split('\n').forEach(line => {
        if (line.trim()) {
          docChildren.push(
            new Paragraph({
              children: [new TextRun({ text: line, size: 22 })],
              spacing: { after: 100 },
              indent: { firstLine: 400 }
            })
          );
        }
      });

      // 4. Section I: Tình hình nhân lực & Thống kê
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: 'I. TÌNH HÌNH NHÂN LỰC & CƠ CẤU CHUYÊN MÔN',
              bold: true,
              size: 23,
              color: '003366'
            })
          ],
          spacing: { before: 150, after: 100 }
        })
      );

      config.staffStatsContent.split('\n').forEach(line => {
        if (line.trim()) {
          docChildren.push(
            new Paragraph({
              children: [new TextRun({ text: line, size: 22 })],
              spacing: { after: 80 },
              indent: { left: 300 }
            })
          );
        }
      });

      // 5. Section II: Bảng phân công & Theo dõi chi tiết
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: 'II. BẢNG TỔNG HỢP PHÂN CÔNG & THEO DÕI LỊCH LÀM VIỆC',
              bold: true,
              size: 23,
              color: '003366'
            })
          ],
          spacing: { before: 200, after: 100 }
        })
      );

      // Build Table based on tableMode
      if (config.tableMode === 'SUMMARY' || selectedWeek === 'ALL') {
        // SUMMARY TABLE (Compact and highly legible in Word)
        const tableRows: TableRow[] = [];

        // Header Row
        tableRows.push(
          new TableRow({
            tableHeader: true,
            children: [
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: 'STT', bold: true, size: 19 })], alignment: AlignmentType.CENTER })],
                width: { size: 6, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: 'Khoa / Phòng', bold: true, size: 19 })], alignment: AlignmentType.CENTER })],
                width: { size: 20, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: 'Họ và Tên', bold: true, size: 19 })], alignment: AlignmentType.CENTER })],
                width: { size: 26, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: 'Giới', bold: true, size: 19 })], alignment: AlignmentType.CENTER })],
                width: { size: 8, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: 'Chuyên môn', bold: true, size: 19 })], alignment: AlignmentType.CENTER })],
                width: { size: 14, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: 'Tổng công', bold: true, size: 19 })], alignment: AlignmentType.CENTER })],
                width: { size: 12, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: 'Nghỉ phép', bold: true, size: 19 })], alignment: AlignmentType.CENTER })],
                width: { size: 14, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
              })
            ]
          })
        );

        let stt = 1;
        filteredSchedules.forEach(deptSche => {
          const staffs = staffList[deptSche.department] || [];
          staffs.forEach(staff => {
            const staffSche = deptSche.schedules.find(s => s.staffId === staff.id);
            const { workdays, leaves } = staffSche ? calculateStaffSummary(staffSche.schedule) : { workdays: 0, leaves: 0 };

            tableRows.push(
              new TableRow({
                children: [
                  new TableCell({
                    children: [new Paragraph({ children: [new TextRun({ text: String(stt++), size: 19 })], alignment: AlignmentType.CENTER })]
                  }),
                  new TableCell({
                    children: [new Paragraph({ children: [new TextRun({ text: deptSche.department, size: 19 })] })]
                  }),
                  new TableCell({
                    children: [new Paragraph({ children: [new TextRun({ text: staff.name, bold: staff.isChief, size: 19 })] })]
                  }),
                  new TableCell({
                    children: [new Paragraph({ children: [new TextRun({ text: staff.gender, size: 19 })], alignment: AlignmentType.CENTER })]
                  }),
                  new TableCell({
                    children: [new Paragraph({ children: [new TextRun({ text: staff.major, size: 19 })], alignment: AlignmentType.CENTER })]
                  }),
                  new TableCell({
                    children: [new Paragraph({ children: [new TextRun({ text: String(workdays), bold: true, size: 19 })], alignment: AlignmentType.CENTER })]
                  }),
                  new TableCell({
                    children: [new Paragraph({ children: [new TextRun({ text: String(leaves), size: 19 })], alignment: AlignmentType.CENTER })]
                  })
                ]
              })
            );
          });
        });

        const mainTable = new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows
        });
        docChildren.push(mainTable);
      } else {
        // WEEKLY DETAIL TABLE (Days columns)
        const tableRows: TableRow[] = [];
        const headerCells = [
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: 'STT', bold: true, size: 17 })], alignment: AlignmentType.CENTER })],
            width: { size: 6, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: 'Khoa', bold: true, size: 17 })], alignment: AlignmentType.CENTER })],
            width: { size: 16, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: 'Họ và Tên', bold: true, size: 17 })], alignment: AlignmentType.CENTER })],
            width: { size: 24, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
          }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: 'Chuyên ngành', bold: true, size: 17 })], alignment: AlignmentType.CENTER })],
            width: { size: 14, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'EAEAEA' }
          })
        ];

        // Add columns for active days
        activeDays.forEach(d => {
          headerCells.push(
            new TableCell({
              children: [
                new Paragraph({ children: [new TextRun({ text: d.dayLabel, bold: true, size: 16 })], alignment: AlignmentType.CENTER }),
                new Paragraph({ children: [new TextRun({ text: d.dateStr, size: 14 })], alignment: AlignmentType.CENTER })
              ],
              shading: { type: ShadingType.CLEAR, fill: d.isSunday ? 'DCE5F1' : 'EAEAEA' }
            })
          );
        });

        tableRows.push(new TableRow({ tableHeader: true, children: headerCells }));

        let stt = 1;
        filteredSchedules.forEach(deptSche => {
          const staffs = staffList[deptSche.department] || [];
          staffs.forEach(staff => {
            const staffSche = deptSche.schedules.find(s => s.staffId === staff.id);

            const rowCells = [
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: String(stt++), size: 17 })], alignment: AlignmentType.CENTER })]
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: deptSche.department, size: 17 })] })]
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: staff.name, bold: staff.isChief, size: 17 })] })]
              }),
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: staff.major, size: 17 })], alignment: AlignmentType.CENTER })]
              })
            ];

            activeDays.forEach(d => {
              const code = staffSche?.schedule[d.dateStr] || '';
              rowCells.push(
                new TableCell({
                  children: [new Paragraph({ children: [new TextRun({ text: code, bold: code === 'X', size: 17 })], alignment: AlignmentType.CENTER })],
                  shading: code && code !== 'X' ? { type: ShadingType.CLEAR, fill: 'FFF2CC' } : undefined
                })
              );
            });

            tableRows.push(new TableRow({ children: rowCells }));
          });
        });

        const mainTable = new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows
        });
        docChildren.push(mainTable);
      }

      // Spacer
      docChildren.push(new Paragraph({ spacing: { before: 200 } }));

      // 6. Section III: Nhận xét & Đánh giá tình hình
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: 'III. ĐÁNH GIÁ TÌNH HÌNH THỰC HIỆN LỊCH TRỰC VÀ ĐIỀU HÀNH NHÂN LỰC',
              bold: true,
              size: 23,
              color: '003366'
            })
          ],
          spacing: { before: 150, after: 100 }
        })
      );

      config.evaluationContent.split('\n').forEach(line => {
        if (line.trim()) {
          docChildren.push(
            new Paragraph({
              children: [new TextRun({ text: line, size: 22 })],
              spacing: { after: 80 },
              indent: { firstLine: 400 }
            })
          );
        }
      });

      // 7. Section IV: Kết luận & Kiến nghị
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: 'IV. KẾT LUẬN VÀ ĐỀ XUẤT, KIẾN NGHỊ',
              bold: true,
              size: 23,
              color: '003366'
            })
          ],
          spacing: { before: 150, after: 100 }
        })
      );

      config.conclusionContent.split('\n').forEach(line => {
        if (line.trim()) {
          docChildren.push(
            new Paragraph({
              children: [new TextRun({ text: line, size: 22 })],
              spacing: { after: 80 },
              indent: { firstLine: 400 }
            })
          );
        }
      });

      // Spacer
      docChildren.push(new Paragraph({ spacing: { before: 300 } }));

      // 8. Signatures Block (3 columns)
      const signTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.NONE },
          bottom: { style: BorderStyle.NONE },
          left: { style: BorderStyle.NONE },
          right: { style: BorderStyle.NONE },
          insideHorizontal: { style: BorderStyle.NONE },
          insideVertical: { style: BorderStyle.NONE }
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 33, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({ children: [new TextRun({ text: config.creatorTitle.toUpperCase(), bold: true, size: 21 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ children: [new TextRun({ text: config.creatorSubtitle, italics: true, size: 19 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ spacing: { before: 800 } }),
                  new Paragraph({ children: [new TextRun({ text: config.creatorName, bold: true, size: 21 })], alignment: AlignmentType.CENTER })
                ]
              }),
              new TableCell({
                width: { size: 34, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({ children: [new TextRun({ text: config.reviewerTitle.toUpperCase(), bold: true, size: 21 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ children: [new TextRun({ text: config.reviewerSubtitle, italics: true, size: 19 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ spacing: { before: 800 } }),
                  new Paragraph({ children: [new TextRun({ text: config.reviewerName, bold: true, size: 21 })], alignment: AlignmentType.CENTER })
                ]
              }),
              new TableCell({
                width: { size: 33, type: WidthType.PERCENTAGE },
                children: [
                  new Paragraph({ children: [new TextRun({ text: config.approverTitle.toUpperCase(), bold: true, size: 21 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ children: [new TextRun({ text: config.approverSubtitle, italics: true, size: 19 })], alignment: AlignmentType.CENTER }),
                  new Paragraph({ spacing: { before: 800 } }),
                  new Paragraph({ children: [new TextRun({ text: config.approverName, bold: true, size: 21 })], alignment: AlignmentType.CENTER })
                ]
              })
            ]
          })
        ]
      });
      docChildren.push(signTable);

      // Spacer
      docChildren.push(new Paragraph({ spacing: { before: 200 } }));

      // 9. Recipients (Nơi nhận)
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({ text: 'Nơi nhận:\n', bold: true, size: 19, italics: true }),
            ...config.recipients.split('\n').map(r => new TextRun({ text: r + '\n', size: 18, italics: true }))
          ],
          spacing: { before: 150 }
        })
      );

      // Generate the Document instance
      const doc = new Document({
        sections: [
          {
            properties: {
              page: {
                margin: {
                  top: 1440, // 1 inch / 2.54 cm
                  bottom: 1440,
                  left: 1440,
                  right: 1440
                }
              }
            },
            children: docChildren
          }
        ]
      });

      // Pack and download .docx
      const blob = await Packer.toBlob(doc);
      const fileName = `Bao_Cao_Nhan_Luc_DD_${selectedWeek === 'ALL' ? `Thang_${monthStr}_${yearStr}` : `Tuan_${selectedWeek}_${monthStr}`}.docx`;
      saveAs(blob, fileName);

      setSaveSuccessMsg('Đã tạo và tải xuống file Word (.docx) thành công!');
      setTimeout(() => setSaveSuccessMsg(null), 3000);
    } catch (err: any) {
      console.error('Error generating docx', err);
      alert('Có lỗi khi tạo file Word: ' + (err.message || err));
    } finally {
      setIsExporting(false);
    }
  };

  // EXPORT TO OFFICE HTML WORD (.DOC)
  const handleExportDoc = () => {
    try {
      if (!previewRef.current) return;
      const htmlBody = previewRef.current.innerHTML;

      const fullHtml = `
        <html xmlns:o="urn:schemas-microsoft-com:office:office" 
              xmlns:w="urn:schemas-microsoft-com:office:word" 
              xmlns="http://www.w3.org/TR/REC-html40">
        <head>
          <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
          <title>${config.reportTitle}</title>
          <!--[if gte mso 9]>
          <xml>
            <w:WordDocument>
              <w:View>Print</w:View>
              <w:Zoom>100</w:Zoom>
              <w:DoNotOptimizeForBrowser/>
            </w:WordDocument>
          </xml>
          <![endif]-->
          <style>
            @page {
              size: A4;
              margin: 20mm 20mm 20mm 25mm;
            }
            body {
              font-family: 'Times New Roman', Times, serif;
              font-size: 13pt;
              line-height: 1.35;
              color: #000;
            }
            table {
              border-collapse: collapse;
              width: 100%;
              margin: 10px 0;
            }
            th, td {
              border: 0.5pt solid #000;
              padding: 5px;
              font-size: 11pt;
            }
            .no-border th, .no-border td {
              border: none !important;
            }
            .text-center { text-align: center; }
            .text-right { text-align: right; }
            .text-left { text-align: left; }
            .font-bold { font-weight: bold; }
            .italic { font-style: italic; }
            .uppercase { text-transform: uppercase; }
          </style>
        </head>
        <body>
          ${htmlBody}
        </body>
        </html>
      `;

      const blob = new Blob([fullHtml], { type: 'application/msword;charset=utf-8' });
      const fileName = `Bao_Cao_Nhan_Luc_DD_${selectedWeek === 'ALL' ? `Thang_${monthStr}_${yearStr}` : `Tuan_${selectedWeek}_${monthStr}`}.doc`;
      saveAs(blob, fileName);

      setSaveSuccessMsg('Đã tạo và tải xuống file Word (.doc) thành công!');
      setTimeout(() => setSaveSuccessMsg(null), 3000);
    } catch (e: any) {
      alert('Lỗi xuất file .doc: ' + e.message);
    }
  };

  // PRINT REPORT
  const handlePrint = () => {
    if (!previewRef.current) return;
    const printContents = previewRef.current.innerHTML;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }
    printWindow.document.write(`
      <html>
        <head>
          <title>${config.reportTitle}</title>
          <style>
            @page { size: A4; margin: 20mm 15mm 20mm 20mm; }
            body { font-family: "Times New Roman", Times, serif; font-size: 13pt; line-height: 1.35; color: #000; margin: 0; padding: 15px; }
            table { border-collapse: collapse; width: 100%; margin: 10px 0; }
            th, td { border: 1px solid #000; padding: 4px 6px; font-size: 11pt; }
            .no-border th, .no-border td { border: none !important; }
            .text-center { text-align: center; }
            .text-right { text-align: right; }
            .text-left { text-align: left; }
            .font-bold { font-weight: bold; }
            .italic { font-style: italic; }
            .uppercase { text-transform: uppercase; }
          </style>
        </head>
        <body>
          ${printContents}
          <script>
            window.onload = function() {
              window.focus();
              window.print();
              window.close();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // COPY RICH TEXT CONTENT
  const handleCopyText = async () => {
    try {
      if (previewRef.current) {
        const textToCopy = previewRef.current.innerText;
        await navigator.clipboard.writeText(textToCopy);
        setCopiedSuccess(true);
        setTimeout(() => setCopiedSuccess(false), 2500);
      }
    } catch (e) {
      alert('Không thể sao chép văn bản');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-6xl w-full h-[92vh] flex flex-col overflow-hidden transform transition-all animate-scale-up">
        
        {/* MODAL HEADER */}
        <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 text-white px-5 py-3.5 flex items-center justify-between shadow-xs shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/10 rounded-xl backdrop-blur-xs border border-white/20">
              <FileText className="w-5 h-5 text-blue-100" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight">Tạo & Tùy Chỉnh Báo Cáo Word (.docx)</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/40 text-blue-100 border border-blue-400/30">
                  {selectedWeek === 'ALL' ? `Tháng ${monthStr}/${yearStr}` : `Tuần ${selectedWeek}`}
                </span>
              </div>
              <p className="text-xs text-blue-100/80 font-normal">
                Chỉnh sửa các mục nội dung có sẵn, lưu mẫu và xuất văn bản chuẩn thể thức Word
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Tab switch for mobile / smaller screens */}
            <div className="flex items-center bg-blue-900/40 p-0.5 rounded-lg border border-white/15">
              <button
                type="button"
                onClick={() => setActiveTab('EDIT')}
                className={`flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  activeTab === 'EDIT'
                    ? 'bg-white text-blue-900 shadow-xs'
                    : 'text-blue-100 hover:text-white'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Chỉnh sửa</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('PREVIEW')}
                className={`flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  activeTab === 'PREVIEW'
                    ? 'bg-white text-blue-900 shadow-xs'
                    : 'text-blue-100 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Xem trước</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-blue-100 hover:text-white hover:bg-white/15 transition-all cursor-pointer"
              title="Đóng cửa sổ"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* FEEDBACK BANNER */}
        {saveSuccessMsg && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between animate-fade-in shrink-0">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>{saveSuccessMsg}</span>
            </div>
          </div>
        )}

        {/* MODAL MAIN CONTENT (2 COLUMNS ON DESKTOP) */}
        <div className="flex-1 flex overflow-hidden">
          
          {/* LEFT: EDITING FORM */}
          <div className={`w-full lg:w-1/2 flex flex-col border-r border-slate-200 bg-slate-50/70 overflow-y-auto ${activeTab === 'PREVIEW' ? 'hidden lg:flex' : 'flex'}`}>
            <div className="p-4 sm:p-5 space-y-5">
              
              {/* Quick actions top bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-white rounded-xl border border-slate-200/80 shadow-3xs">
                <div className="flex items-center gap-1.5 text-xs text-slate-700 font-semibold">
                  <Settings2 className="w-4 h-4 text-indigo-600" />
                  <span>Tùy chỉnh nội dung báo cáo:</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetToDefault}
                    className="flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 px-2.5 py-1 rounded-md transition-all cursor-pointer border border-transparent hover:border-rose-200"
                    title="Khôi phục lại toàn bộ nội dung mẫu ban đầu"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Mẫu mặc định</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveConfig}
                    className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] px-3 py-1 rounded-md transition-all shadow-3xs cursor-pointer"
                    title="Lưu lại toàn bộ nội dung đã sửa để sử dụng cho các lần sau"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu tùy chỉnh</span>
                  </button>
                </div>
              </div>

              {/* SECTION: THÔNG TIN HÀNH CHÍNH & TIÊU ĐỀ */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-3xs space-y-3">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">1. Thông tin Hành chính & Tiêu đề</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tên Bệnh viện / Cơ sở:</label>
                    <input
                      type="text"
                      value={config.hospitalName}
                      onChange={e => setConfig({ ...config, hospitalName: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Đơn vị / Phòng ban:</label>
                    <input
                      type="text"
                      value={config.departmentName}
                      onChange={e => setConfig({ ...config, departmentName: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Số hiệu văn bản:</label>
                    <input
                      type="text"
                      value={config.reportCode}
                      onChange={e => setConfig({ ...config, reportCode: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Địa danh & Ngày tháng:</label>
                    <input
                      type="text"
                      value={config.reportLocationDate}
                      onChange={e => setConfig({ ...config, reportLocationDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tiêu đề báo cáo (chữ hoa):</label>
                  <textarea
                    rows={2}
                    value={config.reportTitle}
                    onChange={e => setConfig({ ...config, reportTitle: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Phụ đề thời gian:</label>
                  <input
                    type="text"
                    value={config.reportSubtitle}
                    onChange={e => setConfig({ ...config, reportSubtitle: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 italic text-slate-700"
                  />
                </div>
              </div>

              {/* SECTION: PHẦN MỞ ĐẦU & CĂN CỨ */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-3xs space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">2. Phần Mở Đầu / Căn Cứ</h3>
                </div>
                <p className="text-[10.5px] text-slate-500">Nội dung dẫn dắt hoặc lý do, căn cứ lập báo cáo gửi Ban Giám đốc:</p>
                <textarea
                  rows={3}
                  value={config.introContent}
                  onChange={e => setConfig({ ...config, introContent: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 leading-relaxed font-sans"
                  placeholder="Nhập nội dung mở đầu..."
                />
              </div>

              {/* SECTION: TÌNH HÌNH NHÂN LỰC & CƠ CẤU CHUYÊN MÔN */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-3xs space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">3. Tình Hình Nhân Lực & Thống Kê</h3>
                  <button
                    type="button"
                    onClick={handleRegenerateStats}
                    className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                    title="Tự động tính lại số liệu theo danh sách nhân sự hiện tại"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Cập nhật số liệu</span>
                  </button>
                </div>
                <p className="text-[10.5px] text-slate-500">Bạn có thể chỉnh sửa tự do câu từ hoặc bổ sung ghi chú chuyên môn:</p>
                <textarea
                  rows={5}
                  value={config.staffStatsContent}
                  onChange={e => setConfig({ ...config, staffStatsContent: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 leading-relaxed font-sans"
                  placeholder="Thống kê nhân lực..."
                />
              </div>

              {/* SECTION: TÙY CHỌN BẢNG DỮ LIỆU */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-3xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">4. Cấu hình Bảng Số Liệu</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Chế độ hiển thị bảng:</label>
                    <select
                      value={config.tableMode}
                      onChange={e => setConfig({ ...config, tableMode: e.target.value as any })}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
                    >
                      <option value="SUMMARY">Bảng tổng hợp công & nghỉ phép (Gọn gàng, chuẩn A4)</option>
                      <option value="DETAIL">Bảng chi tiết ca kíp từng ngày (Đầy đủ ký hiệu X, P, Đ...)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Phạm vi khoa / phòng:</label>
                    <select
                      value={config.scopeDept}
                      onChange={e => setConfig({ ...config, scopeDept: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
                    >
                      <option value="ALL">Toàn viện (Tất cả các khoa/phòng)</option>
                      {Object.keys(staffList).map(dept => (
                        <option key={dept} value={dept}>Khoa: {dept}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* SECTION: ĐÁNH GIÁ & NHẬN XÉT */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-3xs space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">5. Nhận Xét & Đánh Giá Tình Hình Trực</h3>
                </div>
                <p className="text-[10.5px] text-slate-500">Chỉnh sửa nhận xét về việc chấp hành quy chế, ca kíp và trực cấp cứu:</p>
                <textarea
                  rows={4}
                  value={config.evaluationContent}
                  onChange={e => setConfig({ ...config, evaluationContent: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 leading-relaxed font-sans"
                  placeholder="Nhập nhận xét..."
                />
              </div>

              {/* SECTION: KẾT LUẬN & ĐỀ XUẤT */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-3xs space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">6. Kết Luận & Đề Xuất, Kiến Nghị</h3>
                </div>
                <textarea
                  rows={3}
                  value={config.conclusionContent}
                  onChange={e => setConfig({ ...config, conclusionContent: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 leading-relaxed font-sans"
                  placeholder="Nhập kết luận và đề xuất..."
                />
              </div>

              {/* SECTION: CHỮ KÝ VÀ NGƯỜI XÁC NHẬN */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-3xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">7. Chức Danh & Họ Tên Ký Duyệt</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Cột 1 */}
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 space-y-2">
                    <span className="text-[11px] font-bold text-slate-700 block">Cột 1: Người lập</span>
                    <input
                      type="text"
                      placeholder="Chức danh"
                      value={config.creatorTitle}
                      onChange={e => setConfig({ ...config, creatorTitle: e.target.value })}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-medium"
                    />
                    <input
                      type="text"
                      placeholder="Họ tên"
                      value={config.creatorName}
                      onChange={e => setConfig({ ...config, creatorName: e.target.value })}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-semibold"
                    />
                  </div>

                  {/* Cột 2 */}
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 space-y-2">
                    <span className="text-[11px] font-bold text-slate-700 block">Cột 2: Trưởng phòng ĐD</span>
                    <input
                      type="text"
                      placeholder="Chức danh"
                      value={config.reviewerTitle}
                      onChange={e => setConfig({ ...config, reviewerTitle: e.target.value })}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-medium"
                    />
                    <input
                      type="text"
                      placeholder="Họ tên"
                      value={config.reviewerName}
                      onChange={e => setConfig({ ...config, reviewerName: e.target.value })}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-semibold text-blue-900"
                    />
                  </div>

                  {/* Cột 3 */}
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200/80 space-y-2">
                    <span className="text-[11px] font-bold text-slate-700 block">Cột 3: Ban Giám Đốc</span>
                    <input
                      type="text"
                      placeholder="Chức danh"
                      value={config.approverTitle}
                      onChange={e => setConfig({ ...config, approverTitle: e.target.value })}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-medium"
                    />
                    <input
                      type="text"
                      placeholder="Họ tên / Đơn vị"
                      value={config.approverName}
                      onChange={e => setConfig({ ...config, approverName: e.target.value })}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nơi nhận:</label>
                  <textarea
                    rows={2}
                    value={config.recipients}
                    onChange={e => setConfig({ ...config, recipients: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono text-[11px]"
                  />
                </div>
              </div>

            </div>
          </div>

          {/* RIGHT: LIVE A4 WORD PREVIEW */}
          <div className={`w-full lg:w-1/2 flex flex-col bg-slate-200/90 overflow-hidden ${activeTab === 'EDIT' ? 'hidden lg:flex' : 'flex'}`}>
            
            {/* Preview Toolbar */}
            <div className="px-4 py-2 bg-slate-100 border-b border-slate-300 flex items-center justify-between text-xs text-slate-600 shrink-0">
              <span className="font-semibold flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-slate-500" />
                <span>Xem trước văn bản Word (Trang chuẩn A4)</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-slate-50 border border-slate-300 rounded shadow-3xs cursor-pointer text-slate-700"
                  title="Sao chép toàn bộ văn bản để dán vào Word"
                >
                  {copiedSuccess ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSuccess ? 'Đã sao chép!' : 'Sao chép'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-slate-50 border border-slate-300 rounded shadow-3xs cursor-pointer text-slate-700"
                  title="In trực tiếp trang tài liệu"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>In</span>
                </button>
              </div>
            </div>

            {/* Scrollable document canvas */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center">
              
              {/* Paper simulation */}
              <div 
                ref={previewRef}
                className="bg-white text-black shadow-2xl rounded-sm p-8 sm:p-12 w-full max-w-[210mm] min-h-[297mm] text-[13px] leading-relaxed font-serif select-text border border-slate-300/80"
                style={{ fontFamily: '"Times New Roman", Times, serif' }}
              >
                {/* Header Table */}
                <table className="w-full mb-6 border-none text-[12px] no-border" style={{ borderCollapse: 'collapse', border: 'none' }}>
                  <tbody>
                    <tr style={{ border: 'none' }}>
                      <td style={{ width: '45%', textAlign: 'center', verticalAlign: 'top', border: 'none', padding: '0 5px' }}>
                        <div className="font-bold text-[11.5px] uppercase">{config.hospitalName}</div>
                        <div className="font-bold text-[11.5px] uppercase">{config.departmentName}</div>
                        <div className="italic text-[11px] mt-0.5">{config.reportCode}</div>
                        <div className="w-20 mx-auto border-b border-black my-1.5"></div>
                      </td>
                      <td style={{ width: '55%', textAlign: 'center', verticalAlign: 'top', border: 'none', padding: '0 5px' }}>
                        <div className="font-bold text-[12px] uppercase">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                        <div className="font-bold text-[12px]">Độc lập - Tự do - Hạnh phúc</div>
                        <div className="w-28 mx-auto border-b border-black my-1.5"></div>
                        <div className="italic text-[11.5px] mt-1">{config.reportLocationDate}</div>
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Report Title */}
                <div className="text-center my-5">
                  <h1 className="text-[17px] font-bold text-slate-950 uppercase tracking-tight leading-snug">
                    {config.reportTitle}
                  </h1>
                  <p className="text-[13px] italic font-semibold text-slate-800 mt-1">
                    {config.reportSubtitle}
                  </p>
                </div>

                {/* Introductory Section */}
                <div className="my-4 text-justify space-y-2 text-[12.5px] leading-normal">
                  {config.introContent.split('\n').map((line, idx) => (
                    <p key={idx} className="indent-6">{line}</p>
                  ))}
                </div>

                {/* Section I */}
                <div className="mt-5 mb-3">
                  <h2 className="text-[13.5px] font-bold uppercase text-slate-900 mb-2">
                    I. Tình hình nhân lực & cơ cấu chuyên môn
                  </h2>
                  <div className="space-y-1 text-[12px] text-slate-800 pl-2 leading-relaxed">
                    {config.staffStatsContent.split('\n').map((line, idx) => (
                      <p key={idx}>{line}</p>
                    ))}
                  </div>
                </div>

                {/* Section II: Data Table */}
                <div className="mt-5 mb-4">
                  <h2 className="text-[13.5px] font-bold uppercase text-slate-900 mb-2">
                    II. Bảng tổng hợp theo dõi lịch làm việc
                  </h2>

                  {config.tableMode === 'SUMMARY' || selectedWeek === 'ALL' ? (
                    /* SUMMARY TABLE */
                    <table className="w-full border-collapse border border-black text-[11px] my-2" style={{ border: '1px solid black' }}>
                      <thead>
                        <tr className="bg-slate-100 font-bold text-center">
                          <th className="border border-black p-1.5 w-8">STT</th>
                          <th className="border border-black p-1.5 text-left w-28">Khoa/Phòng</th>
                          <th className="border border-black p-1.5 text-left w-36">Họ và Tên</th>
                          <th className="border border-black p-1.5 w-12">Giới</th>
                          <th className="border border-black p-1.5 w-20">Chuyên môn</th>
                          <th className="border border-black p-1.5 w-16">Tổng công</th>
                          <th className="border border-black p-1.5 w-16">Nghỉ phép</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          let counter = 1;
                          return filteredSchedules.map(deptSche => {
                            const staffs = staffList[deptSche.department] || [];
                            return staffs.map((staff, sIdx) => {
                              const staffSche = deptSche.schedules.find(s => s.staffId === staff.id);
                              const { workdays, leaves } = staffSche ? calculateStaffSummary(staffSche.schedule) : { workdays: 0, leaves: 0 };
                              return (
                                <tr key={staff.id} className="hover:bg-slate-50">
                                  <td className="border border-black p-1 text-center">{counter++}</td>
                                  <td className="border border-black p-1 font-medium">{sIdx === 0 ? deptSche.department : ''}</td>
                                  <td className={`border border-black p-1 ${staff.isChief ? 'font-bold underline' : ''}`}>{staff.name}</td>
                                  <td className="border border-black p-1 text-center">{staff.gender}</td>
                                  <td className="border border-black p-1 text-center">{staff.major}</td>
                                  <td className="border border-black p-1 text-center font-bold">{workdays}</td>
                                  <td className="border border-black p-1 text-center">{leaves}</td>
                                </tr>
                              );
                            });
                          });
                        })()}
                      </tbody>
                    </table>
                  ) : (
                    /* WEEKLY DETAIL TABLE */
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse border border-black text-[10px] my-2" style={{ border: '1px solid black' }}>
                        <thead>
                          <tr className="bg-slate-100 font-bold text-center">
                            <th className="border border-black p-1 w-6">TT</th>
                            <th className="border border-black p-1 text-left w-20">Khoa</th>
                            <th className="border border-black p-1 text-left w-28">Họ và Tên</th>
                            <th className="border border-black p-1 w-14">CN</th>
                            {activeDays.map(d => (
                              <th key={d.dateStr} className={`border border-black p-1 w-8 ${d.isSunday ? 'bg-blue-100 text-red-600' : ''}`}>
                                <div>{d.dayLabel}</div>
                                <div className="text-[9px] font-normal">{d.dateStr}</div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            let counter = 1;
                            return filteredSchedules.map(deptSche => {
                              const staffs = staffList[deptSche.department] || [];
                              return staffs.map((staff, sIdx) => {
                                const staffSche = deptSche.schedules.find(s => s.staffId === staff.id);
                                return (
                                  <tr key={staff.id}>
                                    <td className="border border-black p-0.5 text-center">{counter++}</td>
                                    <td className="border border-black p-0.5 font-medium">{sIdx === 0 ? deptSche.department : ''}</td>
                                    <td className={`border border-black p-0.5 ${staff.isChief ? 'font-bold' : ''}`}>{staff.name}</td>
                                    <td className="border border-black p-0.5 text-center">{staff.major}</td>
                                    {activeDays.map(d => {
                                      const code = staffSche?.schedule[d.dateStr] || '';
                                      return (
                                        <td key={d.dateStr} className={`border border-black p-0.5 text-center ${code && code !== 'X' ? 'bg-amber-100 font-bold' : ''}`}>
                                          {code}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              });
                            });
                          })()}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Section III: Nhận xét đánh giá */}
                <div className="mt-5 mb-3">
                  <h2 className="text-[13.5px] font-bold uppercase text-slate-900 mb-2">
                    III. Đánh giá tình hình thực hiện lịch trực và điều hành nhân lực
                  </h2>
                  <div className="space-y-1.5 text-[12.5px] text-justify leading-relaxed">
                    {config.evaluationContent.split('\n').map((line, idx) => (
                      <p key={idx} className="indent-6">{line}</p>
                    ))}
                  </div>
                </div>

                {/* Section IV: Kết luận */}
                <div className="mt-5 mb-6">
                  <h2 className="text-[13.5px] font-bold uppercase text-slate-900 mb-2">
                    IV. Kết luận và đề xuất, kiến nghị
                  </h2>
                  <div className="space-y-1.5 text-[12.5px] text-justify leading-relaxed">
                    {config.conclusionContent.split('\n').map((line, idx) => (
                      <p key={idx} className="indent-6">{line}</p>
                    ))}
                  </div>
                </div>

                {/* Signatures Table */}
                <table className="w-full mt-8 mb-6 border-none no-border text-[12px]" style={{ borderCollapse: 'collapse', border: 'none' }}>
                  <tbody>
                    <tr style={{ border: 'none' }}>
                      <td style={{ width: '33%', textAlign: 'center', verticalAlign: 'top', border: 'none' }}>
                        <div className="font-bold uppercase">{config.creatorTitle}</div>
                        <div className="italic text-[11px]">{config.creatorSubtitle}</div>
                        <div className="h-16"></div>
                        <div className="font-bold">{config.creatorName}</div>
                      </td>
                      <td style={{ width: '34%', textAlign: 'center', verticalAlign: 'top', border: 'none' }}>
                        <div className="font-bold uppercase">{config.reviewerTitle}</div>
                        <div className="italic text-[11px]">{config.reviewerSubtitle}</div>
                        <div className="h-16"></div>
                        <div className="font-bold">{config.reviewerName}</div>
                      </td>
                      <td style={{ width: '33%', textAlign: 'center', verticalAlign: 'top', border: 'none' }}>
                        <div className="font-bold uppercase">{config.approverTitle}</div>
                        <div className="italic text-[11px]">{config.approverSubtitle}</div>
                        <div className="h-16"></div>
                        <div className="font-bold">{config.approverName}</div>
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Recipients */}
                <div className="mt-6 text-[11px] italic">
                  <div className="font-bold not-italic">Nơi nhận:</div>
                  {config.recipients.split('\n').map((r, idx) => (
                    <div key={idx}>{r}</div>
                  ))}
                </div>

              </div>
            </div>

          </div>

        </div>

        {/* MODAL FOOTER WITH EXPORT BUTTONS */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveConfig}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg shadow-3xs transition-all cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-slate-500" />
              <span>Lưu tùy chỉnh</span>
            </button>
            <button
              type="button"
              onClick={handleResetToDefault}
              className="text-xs text-slate-500 hover:text-rose-600 px-2 py-1.5 transition-all cursor-pointer"
            >
              Khôi phục mặc định
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-lg transition-all cursor-pointer"
            >
              Đóng
            </button>

            {/* Export .doc (Office HTML) */}
            <button
              type="button"
              onClick={handleExportDoc}
              className="flex items-center gap-1.5 border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold text-xs px-3.5 py-1.5 rounded-lg transition-all shadow-3xs cursor-pointer"
              title="Tải về file Word định dạng .doc tương thích cao"
            >
              <Download className="w-3.5 h-3.5 text-sky-600" />
              <span>Tải file Word (.doc)</span>
            </button>

            {/* Export .docx (Native OpenXML) */}
            <button
              type="button"
              onClick={handleExportDocx}
              disabled={isExporting}
              className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs px-4 py-1.5 rounded-lg transition-all shadow-md cursor-pointer disabled:opacity-50"
              title="Tải về file Word (.docx) chuẩn Microsoft Word OpenXML"
            >
              <FileText className="w-4 h-4 text-white" />
              <span>{isExporting ? 'Đang tạo file Word...' : 'Tải file Word (.docx)'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
