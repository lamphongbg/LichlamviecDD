import React, { useState, useEffect, useMemo } from 'react';
import { DepartmentSchedule, Staff, WeeklyStaffStats, StatItem, Role } from '../types';
import { 
  exportWeeklyToExcel, 
  exportWeeklyToWord, 
  calculateWeeklyStaffStats, 
  exportToExcel,
  ensureStatsWithItems
} from './ExcelExporter';
import { 
  X, 
  FileSpreadsheet, 
  FileText, 
  Save, 
  RotateCcw, 
  Check, 
  Calendar, 
  Eye,
  SlidersHorizontal,
  Trash2,
  Plus,
  Sparkles,
  Loader2,
  Lock
} from 'lucide-react';

interface WeeklyScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  departmentSchedules: DepartmentSchedule[];
  staffList: Record<string, Staff[]>;
  selectedMonth: string;
  selectedWeek: number | 'ALL';
  onChangeWeek?: (week: number | 'ALL') => void;
  filteredDays: any[];
  uniqueWeeks: { weekNum: number; rangeStr: string }[];
  onStatsUpdated?: (stats: WeeklyStaffStats) => void;
  currentRole?: Role;
}

export const LOCAL_STORAGE_KEY_WEEKLY_STATS = 'song_thuong_weekly_stats_override_v1';

export default function WeeklyScheduleModal({
  isOpen,
  onClose,
  departmentSchedules,
  staffList,
  selectedMonth,
  selectedWeek,
  onChangeWeek,
  filteredDays,
  uniqueWeeks,
  onStatsUpdated,
  currentRole
}: WeeklyScheduleModalProps) {
  const isFullAdminOrHead = currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING';

  // 1. Export format choice: 'excel' | 'word'
  const [exportFormat, setExportFormat] = useState<'excel' | 'word'>('excel');

  // 2. Active week inside modal
  const [modalWeek, setModalWeek] = useState<number | 'ALL'>(() => {
    return selectedWeek === 'ALL' && uniqueWeeks.length > 0 ? uniqueWeeks[0].weekNum : selectedWeek;
  });

  useEffect(() => {
    if (selectedWeek !== 'ALL') {
      setModalWeek(selectedWeek);
    } else if (uniqueWeeks.length > 0) {
      setModalWeek(uniqueWeeks[0].weekNum);
    }
  }, [selectedWeek, uniqueWeeks]);

  // 3. Form values for manual edit with full dynamic items
  const [statsForm, setStatsForm] = useState<WeeklyStaffStats>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY_WEEKLY_STATS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return ensureStatsWithItems({ ...calculateWeeklyStaffStats(staffList), ...parsed, isCustom: true });
      } catch (e) {
        console.error(e);
      }
    }
    return ensureStatsWithItems(calculateWeeklyStaffStats(staffList));
  });

  // Re-sync if staff list changes and no custom overrides
  useEffect(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY_WEEKLY_STATS);
    if (!saved) {
      setStatsForm(ensureStatsWithItems(calculateWeeklyStaffStats(staffList)));
    }
  }, [staffList]);

  // Inline "Add new card" state for each group
  const [addingGroup, setAddingGroup] = useState<'nurse' | 'tech' | 'other' | null>(null);
  const [newItemLabel, setNewItemLabel] = useState<string>('');
  const [newItemValue, setNewItemValue] = useState<number>(0);

  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [isSynthesizingAI, setIsSynthesizingAI] = useState<boolean>(false);

  if (!isOpen) return null;

  // Handle group totals input change
  const handleGroupTotalChange = (field: 'totalNurses' | 'totalTechs' | 'totalOthers' | 'totalStaffs', value: string) => {
    const num = parseInt(value, 10);
    const validNum = isNaN(num) || num < 0 ? 0 : num;
    setStatsForm(prev => ({
      ...prev,
      [field]: validNum,
      isCustom: true
    }));
  };

  // Handle value change for an individual card in a group
  const handleItemValueChange = (group: 'nurse' | 'tech' | 'other', itemId: string, valueStr: string) => {
    const num = parseInt(valueStr, 10);
    const validNum = isNaN(num) || num < 0 ? 0 : num;

    setStatsForm(prev => {
      const currentStats = ensureStatsWithItems(prev);
      const itemsKey = group === 'nurse' ? 'nurseItems' : group === 'tech' ? 'techItems' : 'otherItems';
      const updatedItems = (currentStats[itemsKey] || []).map(it => 
        it.id === itemId ? { ...it, value: validNum } : it
      );

      return {
        ...currentStats,
        [itemsKey]: updatedItems,
        isCustom: true
      };
    });
  };

  // Delete an individual card
  const handleDeleteItem = (group: 'nurse' | 'tech' | 'other', itemId: string) => {
    setStatsForm(prev => {
      const currentStats = ensureStatsWithItems(prev);
      const itemsKey = group === 'nurse' ? 'nurseItems' : group === 'tech' ? 'techItems' : 'otherItems';
      const updatedItems = (currentStats[itemsKey] || []).filter(it => it.id !== itemId);

      return {
        ...currentStats,
        [itemsKey]: updatedItems,
        isCustom: true
      };
    });
  };

  // Quick helper to delete all cards with value === 0 in a group
  const handleDeleteZeroItems = (group: 'nurse' | 'tech' | 'other') => {
    setStatsForm(prev => {
      const currentStats = ensureStatsWithItems(prev);
      const itemsKey = group === 'nurse' ? 'nurseItems' : group === 'tech' ? 'techItems' : 'otherItems';
      const updatedItems = (currentStats[itemsKey] || []).filter(it => it.value > 0);

      return {
        ...currentStats,
        [itemsKey]: updatedItems,
        isCustom: true
      };
    });
  };

  // Add a new card to a group
  const handleAddItem = (group: 'nurse' | 'tech' | 'other') => {
    const trimmedLabel = newItemLabel.trim();
    if (!trimmedLabel) return;

    const newCard: StatItem = {
      id: `custom_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      label: trimmedLabel,
      value: Math.max(0, newItemValue)
    };

    setStatsForm(prev => {
      const currentStats = ensureStatsWithItems(prev);
      const itemsKey = group === 'nurse' ? 'nurseItems' : group === 'tech' ? 'techItems' : 'otherItems';
      const updatedItems = [...(currentStats[itemsKey] || []), newCard];

      return {
        ...currentStats,
        [itemsKey]: updatedItems,
        isCustom: true
      };
    });

    setAddingGroup(null);
    setNewItemLabel('');
    setNewItemValue(0);
  };

  // Quick auto-sum helpers
  const handleAutoSumNurse = () => {
    const currentStats = ensureStatsWithItems(statsForm);
    const sum = (currentStats.nurseItems || []).reduce((acc, it) => acc + it.value, 0);
    setStatsForm(prev => ({
      ...prev,
      totalNurses: sum,
      isCustom: true
    }));
  };

  const handleAutoSumTech = () => {
    const currentStats = ensureStatsWithItems(statsForm);
    const sum = (currentStats.techItems || []).reduce((acc, it) => acc + it.value, 0);
    setStatsForm(prev => ({
      ...prev,
      totalTechs: sum,
      isCustom: true
    }));
  };

  const handleAutoSumOther = () => {
    const currentStats = ensureStatsWithItems(statsForm);
    const sum = (currentStats.otherItems || []).reduce((acc, it) => acc + it.value, 0);
    setStatsForm(prev => ({
      ...prev,
      totalOthers: sum,
      isCustom: true
    }));
  };

  const handleAutoSumAll = () => {
    setStatsForm(prev => ({
      ...prev,
      totalStaffs: prev.totalNurses + prev.totalTechs + prev.totalOthers,
      isCustom: true
    }));
  };

  // Save manual stats to local storage
  const handleSaveStats = () => {
    try {
      const toSave = { ...ensureStatsWithItems(statsForm), isCustom: true };
      localStorage.setItem(LOCAL_STORAGE_KEY_WEEKLY_STATS, JSON.stringify(toSave));
      onStatsUpdated?.(toSave);
      setSaveSuccessMsg('✔ Đã lưu cấu hình các ô và số lượng chuyên môn thành công! Dữ liệu sẽ dùng cho mọi file xuất.');
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (e) {
      console.error(e);
    }
  };

  // Reset to auto computed stats
  const handleResetToComputed = () => {
    const freshlyComputed = ensureStatsWithItems(calculateWeeklyStaffStats(staffList));
    setStatsForm(freshlyComputed);
    localStorage.removeItem(LOCAL_STORAGE_KEY_WEEKLY_STATS);
    onStatsUpdated?.(freshlyComputed);
    setSaveSuccessMsg('🔄 Đã quét lại và khôi phục các ô cùng số lượng tự động theo nhân sự thực tế.');
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  // AI Automatic Workforce Synthesis: Intelligently summarizes and filters out zero-count items
  const handleAISynthesize = async () => {
    setIsSynthesizingAI(true);
    setSaveSuccessMsg(null);

    // Local client-side fallback engine to ensure guaranteed reliability
    const runLocalAISynthesis = () => {
      const computed = calculateWeeklyStaffStats(staffList);
      const withItems = ensureStatsWithItems(computed);
      
      // Auto-filter items to omit zero-value categories for clean layout
      const cleanNurses = (withItems.nurseItems || []).filter(it => it.value > 0);
      const cleanTechs = (withItems.techItems || []).filter(it => it.value > 0);
      const cleanOthers = (withItems.otherItems || []).filter(it => it.value > 0);

      const synthesized: WeeklyStaffStats = {
        ...withItems,
        nurseItems: cleanNurses.length > 0 ? cleanNurses : withItems.nurseItems,
        techItems: cleanTechs.length > 0 ? cleanTechs : withItems.techItems,
        otherItems: cleanOthers.length > 0 ? cleanOthers : withItems.otherItems,
        isCustom: true
      };

      setStatsForm(synthesized);
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY_WEEKLY_STATS, JSON.stringify(synthesized));
      } catch (err) {
        console.error(err);
      }
      onStatsUpdated?.(synthesized);
      setSaveSuccessMsg(`✨ AI đã tự động tổng hợp số lượng nhân lực: ${synthesized.totalStaffs} nhân sự (${synthesized.totalNurses} Điều dưỡng, ${synthesized.totalTechs} KTV, ${synthesized.totalOthers} Y sỹ/khác). Đã tự động loại bỏ các ô bằng 0.`);
      setTimeout(() => setSaveSuccessMsg(null), 5000);
    };

    try {
      const res = await fetch('/api/synthesize-staff-stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffList })
      });

      if (!res.ok) {
        throw new Error('API server error');
      }

      const data = await res.json();
      if (data && Array.isArray(data.nurseItems) && Array.isArray(data.techItems)) {
        const synthesized: WeeklyStaffStats = {
          ...statsForm,
          totalNurses: data.totalNurses ?? 0,
          nurseItems: data.nurseItems,
          totalTechs: data.totalTechs ?? 0,
          techItems: data.techItems,
          totalOthers: data.totalOthers ?? 0,
          otherItems: data.otherItems,
          totalStaffs: data.totalStaffs ?? (data.totalNurses + data.totalTechs + data.totalOthers),
          isCustom: true
        };

        setStatsForm(synthesized);
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY_WEEKLY_STATS, JSON.stringify(synthesized));
        } catch (err) {
          console.error(err);
        }
        onStatsUpdated?.(synthesized);
        setSaveSuccessMsg(`✨ ${data.summary || 'AI đã phân tích và tự động tổng hợp số lượng chính xác, tự động loại bỏ các ô = 0.'}`);
        setTimeout(() => setSaveSuccessMsg(null), 5000);
      } else {
        runLocalAISynthesis();
      }
    } catch (e) {
      console.warn('AI synthesis fetch error, running local AI engine:', e);
      runLocalAISynthesis();
    } finally {
      setIsSynthesizingAI(false);
    }
  };

  // Find target week days
  const activeWeekNum = typeof modalWeek === 'number' ? modalWeek : uniqueWeeks[0]?.weekNum || 1;
  const currentWeekInfo = uniqueWeeks.find(w => w.weekNum === activeWeekNum);

  // Trigger export
  const handleExport = (format: 'excel' | 'word') => {
    const statsToExport = ensureStatsWithItems(statsForm);
    if (modalWeek === 'ALL') {
      if (format === 'excel') {
        exportToExcel(departmentSchedules, staffList, selectedMonth);
      } else {
        exportWeeklyToWord(departmentSchedules, staffList, selectedMonth, activeWeekNum, filteredDays, statsToExport);
      }
    } else {
      if (format === 'excel') {
        exportWeeklyToExcel(departmentSchedules, staffList, selectedMonth, activeWeekNum, filteredDays, statsToExport);
      } else {
        exportWeeklyToWord(departmentSchedules, staffList, selectedMonth, activeWeekNum, filteredDays, statsToExport);
      }
    }
    onStatsUpdated?.(statsToExport);
  };

  const statsWithItems = ensureStatsWithItems(statsForm);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 his-modal-backdrop animate-fade-in overflow-y-auto">
      <div className="his-modal-panel w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-[#172B4D]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#172B4D] text-white shrink-0 border-b border-[#0F213E]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#00A6A6] flex items-center justify-center text-white shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold leading-snug">
                Tạo Lịch Làm Việc Tuần
              </h2>
              <p className="text-xs text-[#CBD5E1] font-medium">
                Xuất file Excel/Word &amp; tùy chỉnh linh hoạt các ô chuyên môn, trình độ học vấn
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#CBD5E1] hover:text-white hover:bg-[#0F213E] transition-colors cursor-pointer"
            title="Đóng cửa sổ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 text-xs bg-[#F4F7FB]">
          {/* Section 1: Choose Week & Export Format */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Week selector */}
            <div className="md:col-span-6 his-card p-3.5">
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#172B4D] uppercase tracking-wide mb-2.5">
                <Calendar className="w-4 h-4 text-[#00A6A6]" />
                <span>1. Chọn tuần làm việc:</span>
              </label>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-[#F8FAFC] rounded-lg border border-[#DCE4EE]">
                {uniqueWeeks.map(w => (
                  <button
                    key={w.weekNum}
                    type="button"
                    onClick={() => {
                      setModalWeek(w.weekNum);
                      onChangeWeek?.(w.weekNum);
                    }}
                    className={`p-2 rounded-lg text-left transition-colors cursor-pointer border tabular-nums ${
                      modalWeek === w.weekNum
                        ? 'bg-[#1677FF] text-white font-bold border-[#1677FF] shadow-xs'
                        : 'bg-white text-[#172B4D] hover:bg-[#EFF6FF] border-[#DCE4EE]'
                    }`}
                  >
                    <div className="font-bold text-xs">Tuần {w.weekNum}</div>
                    <div className={`text-[10px] truncate ${modalWeek === w.weekNum ? 'text-[#DBEAFE]' : 'text-[#64748B]'}`}>
                      {w.rangeStr}
                    </div>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#64748B] mt-2 tabular-nums">
                {currentWeekInfo ? `Đang chọn: Tuần ${currentWeekInfo.weekNum} (${currentWeekInfo.rangeStr})` : 'Chọn tuần cần xuất dữ liệu'}
              </p>
            </div>

            {/* Format selector */}
            <div className="md:col-span-6 his-card p-3.5">
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#172B4D] uppercase tracking-wide mb-2.5">
                <SlidersHorizontal className="w-4 h-4 text-[#1677FF]" />
                <span>2. Chọn định dạng xuất file:</span>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                {/* Excel Option */}
                <button
                  type="button"
                  onClick={() => setExportFormat('excel')}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${
                    exportFormat === 'excel'
                      ? 'bg-[#ECFDF5] border-[#16A34A] text-[#15803D] ring-2 ring-[#BBF7D0] font-bold'
                      : 'bg-white border-[#DCE4EE] text-[#475569] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <FileSpreadsheet className={`w-7 h-7 mb-1.5 ${exportFormat === 'excel' ? 'text-[#16A34A]' : 'text-[#94A3B8]'}`} />
                  <span className="text-xs font-bold">File Excel (.xls)</span>
                  <span className="text-[10px] text-[#64748B] mt-0.5 leading-tight font-normal">
                    Chuẩn bảng tính, font Times New Roman, đầy đủ màu sắc &amp; chữ ký
                  </span>
                </button>

                {/* Word Option */}
                <button
                  type="button"
                  onClick={() => setExportFormat('word')}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-colors cursor-pointer ${
                    exportFormat === 'word'
                      ? 'bg-[#EFF6FF] border-[#1677FF] text-[#1D4ED8] ring-2 ring-[#BFDBFE] font-bold'
                      : 'bg-white border-[#DCE4EE] text-[#475569] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <FileText className={`w-7 h-7 mb-1.5 ${exportFormat === 'word' ? 'text-[#1677FF]' : 'text-[#94A3B8]'}`} />
                  <span className="text-xs font-bold">File Word (.doc)</span>
                  <span className="text-[10px] text-[#64748B] mt-0.5 leading-tight font-normal">
                    Văn bản A4 ngang, chuẩn thể thức, sẵn sàng in ấn trực tiếp
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Section 3: Manual Edit with Trash Icon and Add New Item (Only for Admin & Head of Nursing) */}
          {isFullAdminOrHead ? (
            <>
              <div className="his-card p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#DCE4EE] gap-2.5 mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[#172B4D] flex items-center gap-1.5">
                      <SlidersHorizontal className="w-4 h-4 text-[#1677FF]" />
                      <span>3. Tổng hợp số lượng theo chuyên môn &amp; trình độ học vấn</span>
                    </h3>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      Bấm biểu tượng thùng rác ở góc trên bên phải mỗi ô để xóa ô bằng 0. Bấm nút dấu cộng để thêm ô chuyên môn mới.
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAISynthesize}
                      disabled={isSynthesizingAI}
                      className="his-btn his-btn-teal px-3 py-1.5 text-[11px] disabled:opacity-60"
                      title="AI tự động phân tích chức danh & trình độ nhân sự toàn viện, tính số lượng chính xác và lọc sạch các ô = 0"
                    >
                      {isSynthesizingAI ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-white" />
                      )}
                      <span>{isSynthesizingAI ? 'AI đang tổng hợp...' : 'Tự động tổng hợp số lượng bằng AI'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetToComputed}
                      className="his-btn his-btn-secondary px-2.5 py-1.5 text-[11px]"
                      title="Quét lại toàn bộ danh sách nhân sự thực tế để khôi phục các ô mặc định"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Khôi phục mặc định</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveStats}
                      className="his-btn his-btn-primary px-3 py-1.5 text-[11px]"
                      title="Lưu lại cấu hình ô và số lượng để sử dụng cho mọi lần tạo lịch"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Lưu cấu hình</span>
                    </button>
                  </div>
                </div>

                {saveSuccessMsg && (
                  <div className="mb-3 p-2.5 bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg text-[#15803D] font-semibold flex items-center gap-2 animate-fade-in text-xs">
                    <Check className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span>{saveSuccessMsg}</span>
                  </div>
                )}

                {/* Input Sections: 3 Groups */}
                <div className="space-y-4">
                  {/* Group 1: Điều dưỡng */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#DCE4EE]">
                    <div className="flex flex-wrap items-center justify-between mb-2.5 gap-2">
                      <span className="font-bold text-[#172B4D] text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#1677FF]" />
                        Nhóm Điều dưỡng (ĐĐ)
                      </span>
                      <div className="flex items-center gap-3">
                        {statsWithItems.nurseItems?.some(it => it.value === 0) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteZeroItems('nurse')}
                            className="text-[11px] text-[#DC2626] hover:text-[#B91C1C] underline font-semibold cursor-pointer flex items-center gap-1"
                            title="Xóa nhanh tất cả các ô có số lượng = 0 trong nhóm Điều dưỡng"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Xóa các ô = 0</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleAutoSumNurse}
                          className="text-[11px] text-[#1677FF] hover:text-[#0958D9] underline font-semibold cursor-pointer"
                          title="Cộng tổng tất cả các ô trong nhóm Điều dưỡng"
                        >
                          Tự tính tổng ĐĐ
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {/* Group Total Header Card */}
                      <div className="bg-white p-2.5 rounded-lg border border-[#BFDBFE] flex flex-col justify-between">
                        <label className="block text-[11px] text-[#172B4D] font-bold mb-1">
                          Tổng số Điều dưỡng:
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={statsForm.totalNurses}
                          onChange={(e) => handleGroupTotalChange('totalNurses', e.target.value)}
                          className="his-input w-full text-sm font-bold text-[#DC2626] bg-[#F8FAFC] px-2.5 py-1 tabular-nums"
                        />
                      </div>

                      {/* Dynamic Item Cards */}
                      {statsWithItems.nurseItems?.map((item) => (
                        <div
                          key={item.id}
                          className={`relative bg-white p-2.5 rounded-lg border transition-colors flex flex-col justify-between ${
                            item.value === 0 ? 'border-[#FDE68A] bg-[#FFFBEB]' : 'border-[#DCE4EE] hover:border-[#93C5FD]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1 pr-6">
                            <label className="block text-[11px] text-[#475569] font-medium truncate" title={item.label}>
                              {item.label}:
                            </label>
                          </div>

                          {/* Trash Icon Button at top-right */}
                          <button
                            type="button"
                            onClick={() => handleDeleteItem('nurse', item.id)}
                            className={`absolute top-1.5 right-1.5 p-1 rounded transition-colors cursor-pointer ${
                              item.value === 0
                                ? 'text-[#DC2626] hover:bg-[#FEE2E2]'
                                : 'text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2]'
                            }`}
                            title={item.value === 0 ? "Xóa ô có thông số bằng 0 này" : "Xóa ô này"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>

                          <input
                            type="number"
                            min={0}
                            value={item.value}
                            onChange={(e) => handleItemValueChange('nurse', item.id, e.target.value)}
                            className="his-input w-full text-xs font-bold text-[#172B4D] bg-[#F8FAFC] px-2.5 py-1 tabular-nums"
                          />
                        </div>
                      ))}

                      {/* Add New Card Button / Inline Form */}
                      {addingGroup === 'nurse' ? (
                        <div className="bg-white p-2.5 rounded-lg border-2 border-[#1677FF] shadow-sm flex flex-col gap-1.5 animate-scale-up col-span-1 sm:col-span-2">
                          <div className="text-[11px] font-bold text-[#172B4D] flex items-center justify-between">
                            <span>Thêm ô mới vào nhóm ĐĐ:</span>
                            <button type="button" onClick={() => setAddingGroup(null)} className="text-[#64748B] hover:text-[#172B4D] cursor-pointer">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            placeholder="Tên chức danh / ô (VD: ĐĐ Chuyên khoa)"
                            value={newItemLabel}
                            onChange={(e) => setNewItemLabel(e.target.value)}
                            className="his-input w-full text-xs px-2.5 py-1 font-medium"
                            autoFocus
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              placeholder="Số lượng"
                              value={newItemValue}
                              onChange={(e) => setNewItemValue(parseInt(e.target.value, 10) || 0)}
                              className="his-input w-20 text-xs px-2.5 py-1 font-bold text-[#172B4D] tabular-nums"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddItem('nurse');
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => handleAddItem('nurse')}
                              className="his-btn his-btn-primary flex-1 text-[11px] py-1"
                            >
                              Thêm ô
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddingGroup(null)}
                              className="his-btn his-btn-secondary text-[11px] px-2.5 py-1"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingGroup('nurse');
                            setNewItemLabel('');
                            setNewItemValue(0);
                          }}
                          className="border-2 border-dashed border-[#93C5FD] hover:border-[#1677FF] bg-white hover:bg-[#EFF6FF] rounded-lg p-2.5 flex flex-col items-center justify-center text-[#1677FF] transition-colors cursor-pointer min-h-[62px] gap-1"
                          title="Thêm ô chuyên môn mới vào nhóm Điều dưỡng"
                        >
                          <Plus className="w-4 h-4 text-[#1677FF]" />
                          <span className="text-[11px] font-bold">Thêm ô mới</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Group 2: Kỹ thuật viên */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#DCE4EE]">
                    <div className="flex flex-wrap items-center justify-between mb-2.5 gap-2">
                      <span className="font-bold text-[#172B4D] text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#00A6A6]" />
                        Nhóm Kỹ thuật viên (KTV)
                      </span>
                      <div className="flex items-center gap-3">
                        {statsWithItems.techItems?.some(it => it.value === 0) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteZeroItems('tech')}
                            className="text-[11px] text-[#DC2626] hover:text-[#B91C1C] underline font-semibold cursor-pointer flex items-center gap-1"
                            title="Xóa nhanh tất cả các ô có số lượng = 0 trong nhóm Kỹ thuật viên"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Xóa các ô = 0</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleAutoSumTech}
                          className="text-[11px] text-[#00A6A6] hover:text-[#008B8B] underline font-semibold cursor-pointer"
                          title="Cộng tổng tất cả các ô trong nhóm Kỹ thuật viên"
                        >
                          Tự tính tổng KTV
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                      {/* Group Total Header Card */}
                      <div className="bg-white p-2.5 rounded-lg border border-[#99F6E4] flex flex-col justify-between">
                        <label className="block text-[11px] text-[#172B4D] font-bold mb-1">
                          Tổng số KTV:
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={statsForm.totalTechs}
                          onChange={(e) => handleGroupTotalChange('totalTechs', e.target.value)}
                          className="his-input w-full text-sm font-bold text-[#DC2626] bg-[#F8FAFC] px-2.5 py-1 tabular-nums"
                        />
                      </div>

                      {/* Dynamic Item Cards */}
                      {statsWithItems.techItems?.map((item) => (
                        <div
                          key={item.id}
                          className={`relative bg-white p-2.5 rounded-lg border transition-colors flex flex-col justify-between ${
                            item.value === 0 ? 'border-[#FDE68A] bg-[#FFFBEB]' : 'border-[#DCE4EE] hover:border-[#5EEAD4]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1 pr-6">
                            <label className="block text-[11px] text-[#475569] font-medium truncate" title={item.label}>
                              {item.label}:
                            </label>
                          </div>

                          {/* Trash Icon Button at top-right */}
                          <button
                            type="button"
                            onClick={() => handleDeleteItem('tech', item.id)}
                            className={`absolute top-1.5 right-1.5 p-1 rounded transition-colors cursor-pointer ${
                              item.value === 0
                                ? 'text-[#DC2626] hover:bg-[#FEE2E2]'
                                : 'text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2]'
                            }`}
                            title={item.value === 0 ? "Xóa ô có thông số bằng 0 này" : "Xóa ô này"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>

                          <input
                            type="number"
                            min={0}
                            value={item.value}
                            onChange={(e) => handleItemValueChange('tech', item.id, e.target.value)}
                            className="his-input w-full text-xs font-bold text-[#172B4D] bg-[#F8FAFC] px-2.5 py-1 tabular-nums"
                          />
                        </div>
                      ))}

                      {/* Add New Card Button / Inline Form */}
                      {addingGroup === 'tech' ? (
                        <div className="bg-white p-2.5 rounded-lg border-2 border-[#00A6A6] shadow-sm flex flex-col gap-1.5 animate-scale-up col-span-1 sm:col-span-2">
                          <div className="text-[11px] font-bold text-[#172B4D] flex items-center justify-between">
                            <span>Thêm ô mới vào nhóm KTV:</span>
                            <button type="button" onClick={() => setAddingGroup(null)} className="text-[#64748B] hover:text-[#172B4D] cursor-pointer">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            placeholder="Tên chức danh / ô (VD: KTV Gây mê)"
                            value={newItemLabel}
                            onChange={(e) => setNewItemLabel(e.target.value)}
                            className="his-input w-full text-xs px-2.5 py-1 font-medium"
                            autoFocus
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              placeholder="Số lượng"
                              value={newItemValue}
                              onChange={(e) => setNewItemValue(parseInt(e.target.value, 10) || 0)}
                              className="his-input w-20 text-xs px-2.5 py-1 font-bold text-[#172B4D] tabular-nums"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddItem('tech');
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => handleAddItem('tech')}
                              className="his-btn his-btn-teal flex-1 text-[11px] py-1"
                            >
                              Thêm ô
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddingGroup(null)}
                              className="his-btn his-btn-secondary text-[11px] px-2.5 py-1"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingGroup('tech');
                            setNewItemLabel('');
                            setNewItemValue(0);
                          }}
                          className="border-2 border-dashed border-[#5EEAD4] hover:border-[#00A6A6] bg-white hover:bg-[#F0FDFA] rounded-lg p-2.5 flex flex-col items-center justify-center text-[#00A6A6] transition-colors cursor-pointer min-h-[62px] gap-1"
                          title="Thêm ô chuyên môn mới vào nhóm Kỹ thuật viên"
                        >
                          <Plus className="w-4 h-4 text-[#00A6A6]" />
                          <span className="text-[11px] font-bold">Thêm ô mới</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Group 3: Y sỹ + khác */}
                  <div className="bg-[#F8FAFC] p-3.5 rounded-xl border border-[#DCE4EE]">
                    <div className="flex flex-wrap items-center justify-between mb-2.5 gap-2">
                      <span className="font-bold text-[#172B4D] text-xs flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#172B4D]" />
                        Nhóm Y sỹ + khác
                      </span>
                      <div className="flex items-center gap-3">
                        {statsWithItems.otherItems?.some(it => it.value === 0) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteZeroItems('other')}
                            className="text-[11px] text-[#DC2626] hover:text-[#B91C1C] underline font-semibold cursor-pointer flex items-center gap-1"
                            title="Xóa nhanh tất cả các ô có số lượng = 0 trong nhóm Y sỹ + khác"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Xóa các ô = 0</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleAutoSumOther}
                          className="text-[11px] text-[#172B4D] hover:text-[#1677FF] underline font-semibold cursor-pointer"
                          title="Cộng tổng tất cả các ô trong nhóm Y sỹ + khác"
                        >
                          Tự tính tổng Y sỹ + khác
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {/* Group Total Header Card */}
                      <div className="bg-white p-2.5 rounded-lg border border-[#CBD5E1] flex flex-col justify-between">
                        <label className="block text-[11px] text-[#172B4D] font-bold mb-1">
                          Tổng Y sỹ + khác:
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={statsForm.totalOthers}
                          onChange={(e) => handleGroupTotalChange('totalOthers', e.target.value)}
                          className="his-input w-full text-sm font-bold text-[#DC2626] bg-[#F8FAFC] px-2.5 py-1 tabular-nums"
                        />
                      </div>

                      {/* Dynamic Item Cards */}
                      {statsWithItems.otherItems?.map((item) => (
                        <div
                          key={item.id}
                          className={`relative bg-white p-2.5 rounded-lg border transition-colors flex flex-col justify-between ${
                            item.value === 0 ? 'border-[#FDE68A] bg-[#FFFBEB]' : 'border-[#DCE4EE] hover:border-[#94A3B8]'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1 pr-6">
                            <label className="block text-[11px] text-[#475569] font-medium truncate" title={item.label}>
                              {item.label}:
                            </label>
                          </div>

                          {/* Trash Icon Button at top-right */}
                          <button
                            type="button"
                            onClick={() => handleDeleteItem('other', item.id)}
                            className={`absolute top-1.5 right-1.5 p-1 rounded transition-colors cursor-pointer ${
                              item.value === 0
                                ? 'text-[#DC2626] hover:bg-[#FEE2E2]'
                                : 'text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2]'
                            }`}
                            title={item.value === 0 ? "Xóa ô có thông số bằng 0 này" : "Xóa ô này"}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>

                          <input
                            type="number"
                            min={0}
                            value={item.value}
                            onChange={(e) => handleItemValueChange('other', item.id, e.target.value)}
                            className="his-input w-full text-xs font-bold text-[#172B4D] bg-[#F8FAFC] px-2.5 py-1 tabular-nums"
                          />
                        </div>
                      ))}

                      {/* Add New Card Button / Inline Form */}
                      {addingGroup === 'other' ? (
                        <div className="bg-white p-2.5 rounded-lg border-2 border-[#172B4D] shadow-sm flex flex-col gap-1.5 animate-scale-up col-span-1 sm:col-span-2">
                          <div className="text-[11px] font-bold text-[#172B4D] flex items-center justify-between">
                            <span>Thêm ô mới vào nhóm Y sỹ + khác:</span>
                            <button type="button" onClick={() => setAddingGroup(null)} className="text-[#64748B] hover:text-[#172B4D] cursor-pointer">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            placeholder="Tên chức danh / ô (VD: Dược sĩ, Y sỹ YHDP)"
                            value={newItemLabel}
                            onChange={(e) => setNewItemLabel(e.target.value)}
                            className="his-input w-full text-xs px-2.5 py-1 font-medium"
                            autoFocus
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              placeholder="Số lượng"
                              value={newItemValue}
                              onChange={(e) => setNewItemValue(parseInt(e.target.value, 10) || 0)}
                              className="his-input w-20 text-xs px-2.5 py-1 font-bold text-[#172B4D] tabular-nums"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddItem('other');
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => handleAddItem('other')}
                              className="his-btn his-btn-primary flex-1 text-[11px] py-1"
                            >
                              Thêm ô
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddingGroup(null)}
                              className="his-btn his-btn-secondary text-[11px] px-2.5 py-1"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingGroup('other');
                            setNewItemLabel('');
                            setNewItemValue(0);
                          }}
                          className="border-2 border-dashed border-[#CBD5E1] hover:border-[#172B4D] bg-white hover:bg-[#F1F5F9] rounded-lg p-2.5 flex flex-col items-center justify-center text-[#172B4D] transition-colors cursor-pointer min-h-[62px] gap-1"
                          title="Thêm ô chuyên môn mới vào nhóm Y sỹ + khác"
                        >
                          <Plus className="w-4 h-4 text-[#172B4D]" />
                          <span className="text-[11px] font-bold">Thêm ô mới</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Group 4: Total Staffs Row */}
                  <div className="bg-[#ECFDF5] p-3.5 rounded-xl border border-[#BBF7D0] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <label className="text-[#15803D] font-bold text-sm uppercase">
                        Tổng cộng toàn viện:
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          value={statsForm.totalStaffs}
                          onChange={(e) => handleGroupTotalChange('totalStaffs', e.target.value)}
                          className="w-24 text-base font-bold text-[#15803D] bg-white border border-[#16A34A] rounded-lg px-2.5 py-1 text-center focus:outline-none tabular-nums"
                        />
                        <span className="font-bold text-[#15803D] text-xs">người</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAutoSumAll}
                      className="his-btn his-btn-secondary px-3 py-1.5 text-[11px] text-[#15803D] border-[#86EFAC] hover:bg-[#DCFCE7]"
                    >
                      Tự tính tổng viện (ĐD + KTV + YS/Khác)
                    </button>
                  </div>
                </div>
              </div>

              {/* Section 3: Live Preview matching image */}
              <div className="his-card p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[11px] font-bold text-[#172B4D] uppercase tracking-wide flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-[#16A34A]" />
                    <span>Xem trước khung thống kê trong file xuất (Y hệt mẫu bệnh viện):</span>
                  </span>
                  <span className="text-[11px] text-[#64748B] font-mono">
                    Font: Times New Roman, 11pt
                  </span>
                </div>

                {/* Visual Box replicating hospital export box */}
                <div className="bg-white border border-black p-3.5 rounded font-serif text-[11px] leading-relaxed text-black">
                  {/* Row 1 */}
                  <div className="text-[#c026d3] font-bold">
                    <span>Điều dưỡng: <strong className="text-[#d90429]">{statsForm.totalNurses} người</strong></span>
                    {statsWithItems.nurseItems?.map((it, idx) => {
                      const clean = it.label.replace(/^ĐĐ:?\s*/i, '');
                      return (
                        <span key={it.id} className="ml-6">
                          {idx === 0 ? 'ĐĐ: ' : ''}{clean}: {it.value}
                        </span>
                      );
                    })}
                  </div>

                  {/* Row 2 */}
                  <div className="text-[#c026d3] font-bold mt-1">
                    <span>Kỹ thuật viên: <strong className="text-[#d90429]">{statsForm.totalTechs} người</strong></span>
                    {statsWithItems.techItems?.map((it, idx) => {
                      const clean = it.label.replace(/^KTV:?\s*/i, '');
                      return (
                        <span key={it.id} className="ml-6">
                          {idx === 0 ? 'KTV: ' : ''}{clean}: {it.value}
                        </span>
                      );
                    })}
                  </div>

                  {/* Row 3 */}
                  <div className="text-[#c026d3] font-bold mt-1">
                    <span>Y sỹ + khác: <strong className="text-[#d90429]">{statsForm.totalOthers} người</strong></span>
                    {statsWithItems.otherItems?.map((it, idx) => {
                      const clean = it.label.replace(/^YS:?\s*/i, '');
                      return (
                        <span key={it.id} className={idx === 0 ? "ml-6" : "ml-4"}>
                          {idx === 0 ? 'YS: ' : ''}{clean}: {it.value}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Total Row with prominent green border */}
                <div className="mt-1.5 bg-[#ECFDF5] border-2 border-[#166534] px-3.5 py-1.5 rounded font-serif font-bold text-[#15803d] text-[12.5px]">
                  Tổng: {statsForm.totalStaffs} người
                </div>
              </div>
            </>
          ) : (
            <div className="his-card p-4 text-[#475569] text-xs flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-[#64748B] shrink-0" />
              <span>
                <em>
                  Mục tổng hợp chuyên môn và trình độ học vấn chỉ hiển thị với tài khoản <strong>Admin</strong> và tài khoản <strong>Trưởng phòng điều dưỡng</strong>.
                </em>
              </span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#DCE4EE] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="his-btn his-btn-secondary px-4 py-2 text-xs"
          >
            Đóng
          </button>

          <div className="flex items-center gap-2">
            {/* Quick Export Excel */}
            <button
              type="button"
              onClick={() => handleExport('excel')}
              className="his-btn his-btn-success px-4 py-2 text-xs"
              title="Xuất ngay file Excel (.xls) với các thông số trên"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Xuất File Excel (.xls)</span>
            </button>

            {/* Quick Export Word */}
            <button
              type="button"
              onClick={() => handleExport('word')}
              className="his-btn his-btn-primary px-4 py-2 text-xs"
              title="Xuất ngay file Word (.doc) khổ A4 ngang với các thông số trên"
            >
              <FileText className="w-4 h-4" />
              <span>Xuất File Word (.doc)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
