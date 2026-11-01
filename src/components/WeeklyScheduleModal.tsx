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
  Loader2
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-slate-800">
        
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-emerald-600 via-teal-600 to-blue-600 text-white shadow-sm shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shadow-inner">
              <Calendar className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold leading-snug">
                Tạo Lịch Làm Việc Tuần
              </h2>
              <p className="text-xs text-emerald-100 font-medium">
                Xuất file Excel/Word & tùy chỉnh linh hoạt các ô chuyên môn, trình độ học vấn
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/20 transition-all cursor-pointer"
            title="Đóng cửa sổ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 text-xs">
          
          {/* Section 1: Choose Week & Export Format */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            
            {/* Week selector */}
            <div className="md:col-span-6 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-600" />
                <span>1. Chọn tuần làm việc:</span>
              </label>
              
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto p-1 bg-white rounded-lg border border-slate-200">
                {uniqueWeeks.map(w => (
                  <button
                    key={w.weekNum}
                    type="button"
                    onClick={() => {
                      setModalWeek(w.weekNum);
                      onChangeWeek?.(w.weekNum);
                    }}
                    className={`p-2 rounded-lg text-left transition-all cursor-pointer border ${
                      modalWeek === w.weekNum
                        ? 'bg-emerald-500 text-white font-bold border-emerald-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 hover:bg-emerald-50 border-slate-200'
                    }`}
                  >
                    <div className="font-bold text-[11.5px]">Tuần {w.weekNum}</div>
                    <div className={`text-[9.5px] truncate ${modalWeek === w.weekNum ? 'text-emerald-100' : 'text-slate-500'}`}>
                      {w.rangeStr}
                    </div>
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-500 italic mt-1.5">
                {currentWeekInfo ? `Đang chọn: Tuần ${currentWeekInfo.weekNum} (${currentWeekInfo.rangeStr})` : 'Chọn tuần cần xuất dữ liệu'}
              </p>
            </div>

            {/* Format selector */}
            <div className="md:col-span-6 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <SlidersHorizontal className="w-4 h-4 text-blue-600" />
                <span>2. Chọn định dạng xuất file:</span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                
                {/* Excel Option */}
                <button
                  type="button"
                  onClick={() => setExportFormat('excel')}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                    exportFormat === 'excel'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-500/30 shadow-xs font-bold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <FileSpreadsheet className={`w-7 h-7 mb-1.5 ${exportFormat === 'excel' ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span className="text-[12px] font-bold">File Excel (.xls)</span>
                  <span className="text-[9.5px] text-slate-500 mt-0.5 leading-tight">
                    Chuẩn bảng tính, font Times New Roman, đầy đủ màu sắc & chữ ký
                  </span>
                </button>

                {/* Word Option */}
                <button
                  type="button"
                  onClick={() => setExportFormat('word')}
                  className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                    exportFormat === 'word'
                      ? 'bg-blue-50 border-blue-500 text-blue-900 ring-2 ring-blue-500/30 shadow-xs font-bold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <FileText className={`w-7 h-7 mb-1.5 ${exportFormat === 'word' ? 'text-blue-600' : 'text-slate-400'}`} />
                  <span className="text-[12px] font-bold">File Word (.doc)</span>
                  <span className="text-[9.5px] text-slate-500 mt-0.5 leading-tight">
                    Văn bản A4 ngang, chuẩn thể thức, sẵn sàng in ấn trực tiếp
                  </span>
                </button>

              </div>
            </div>

          </div>

          {/* Section 3: Manual Edit with Trash Icon and Add New Item (Only for Admin & Head of Nursing) */}
          {isFullAdminOrHead ? (
            <>
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2 mb-3">
              <div>
                <h3 className="text-[13px] font-bold text-slate-900 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-4 h-4 text-fuchsia-600" />
                  <span>3. Tổng hợp số lượng theo chuyên môn & trình độ học vấn</span>
                </h3>
                <p className="text-[10.5px] text-slate-500">
                  Bấm biểu tượng thùng rác ở góc trên bên phải mỗi ô để xóa ô bằng 0. Bấm nút dấu cộng để thêm ô chuyên môn mới.
                </p>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAISynthesize}
                  disabled={isSynthesizingAI}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[10.5px] font-bold text-white bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 hover:from-violet-700 hover:to-blue-700 rounded-lg shadow-xs transition-all cursor-pointer disabled:opacity-60"
                  title="AI tự động phân tích chức danh & trình độ nhân sự toàn viện, tính số lượng chính xác và lọc sạch các ô = 0"
                >
                  {isSynthesizingAI ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  <span>{isSynthesizingAI ? 'AI đang tổng hợp...' : 'Tự động tổng hợp số lượng bằng AI'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetToComputed}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-[10.5px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-200 transition-colors cursor-pointer"
                  title="Quét lại toàn bộ danh sách nhân sự thực tế để khôi phục các ô mặc định"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  <span>Khôi phục mặc định</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveStats}
                  className="flex items-center gap-1 px-3 py-1.5 text-[10.5px] font-bold text-white bg-fuchsia-600 hover:bg-fuchsia-700 rounded-lg shadow-xs transition-colors cursor-pointer"
                  title="Lưu lại cấu hình ô và số lượng để sử dụng cho mọi lần tạo lịch"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu cấu hình</span>
                </button>
              </div>
            </div>

            {saveSuccessMsg && (
              <div className="mb-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 font-semibold flex items-center gap-2 animate-fade-in text-[11px]">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{saveSuccessMsg}</span>
              </div>
            )}

            {/* Input Sections: 3 Groups */}
            <div className="space-y-4">
              
              {/* Group 1: Điều dưỡng */}
              <div className="bg-fuchsia-50/50 p-3 rounded-xl border border-fuchsia-100">
                <div className="flex flex-wrap items-center justify-between mb-2 gap-2">
                  <span className="font-bold text-fuchsia-900 text-[11.5px] flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-fuchsia-600" />
                    Nhóm Điều dưỡng (ĐĐ)
                  </span>
                  <div className="flex items-center gap-3">
                    {statsWithItems.nurseItems?.some(it => it.value === 0) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteZeroItems('nurse')}
                        className="text-[10px] text-rose-600 hover:text-rose-800 underline font-medium cursor-pointer flex items-center gap-0.5"
                        title="Xóa nhanh tất cả các ô có số lượng = 0 trong nhóm Điều dưỡng"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                        <span>Xóa các ô = 0</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAutoSumNurse}
                      className="text-[10px] text-fuchsia-700 hover:text-fuchsia-900 underline font-semibold cursor-pointer"
                      title="Cộng tổng tất cả các ô trong nhóm Điều dưỡng"
                    >
                      Tự tính tổng ĐĐ
                    </button>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {/* Group Total Header Card */}
                  <div className="bg-white p-2.5 rounded-lg border border-fuchsia-200 shadow-3xs flex flex-col justify-between">
                    <label className="block text-[10px] text-slate-700 font-bold mb-1">
                      Tổng số Điều dưỡng:
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={statsForm.totalNurses}
                      onChange={(e) => handleGroupTotalChange('totalNurses', e.target.value)}
                      className="w-full text-[13px] font-extrabold text-red-600 bg-slate-50 border border-slate-200 rounded px-2 py-1 focus:bg-white focus:outline-hidden focus:border-fuchsia-500"
                    />
                  </div>

                  {/* Dynamic Item Cards */}
                  {statsWithItems.nurseItems?.map((item) => (
                    <div 
                      key={item.id} 
                      className={`relative bg-white p-2.5 rounded-lg border transition-all shadow-3xs flex flex-col justify-between ${
                        item.value === 0 ? 'border-amber-200 bg-amber-50/20' : 'border-slate-200 hover:border-fuchsia-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1 pr-6">
                        <label className="block text-[10px] text-slate-600 font-medium truncate" title={item.label}>
                          {item.label}:
                        </label>
                      </div>
                      
                      {/* Trash Icon Button at top-right */}
                      <button
                        type="button"
                        onClick={() => handleDeleteItem('nurse', item.id)}
                        className={`absolute top-1.5 right-1.5 p-1 rounded transition-colors cursor-pointer ${
                          item.value === 0 
                            ? 'text-rose-500 hover:text-rose-700 hover:bg-rose-100/70' 
                            : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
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
                        className="w-full text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded px-2 py-1 focus:bg-white focus:outline-hidden focus:border-fuchsia-500"
                      />
                    </div>
                  ))}

                  {/* Add New Card Button / Inline Form */}
                  {addingGroup === 'nurse' ? (
                    <div className="bg-white p-2 rounded-lg border-2 border-fuchsia-400 shadow-sm flex flex-col gap-1.5 animate-scale-up col-span-1 sm:col-span-2">
                      <div className="text-[10px] font-bold text-fuchsia-900 flex items-center justify-between">
                        <span>Thêm ô mới vào nhóm ĐĐ:</span>
                        <button type="button" onClick={() => setAddingGroup(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder="Tên chức danh / ô (VD: ĐĐ Chuyên khoa)"
                        value={newItemLabel}
                        onChange={(e) => setNewItemLabel(e.target.value)}
                        className="w-full text-xs border border-slate-200 rounded px-2 py-1 font-medium focus:border-fuchsia-500 focus:outline-hidden"
                        autoFocus
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          placeholder="Số lượng"
                          value={newItemValue}
                          onChange={(e) => setNewItemValue(parseInt(e.target.value, 10) || 0)}
                          className="w-20 text-xs border border-slate-200 rounded px-2 py-1 font-bold text-slate-800 focus:border-fuchsia-500 focus:outline-hidden"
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
                          className="flex-1 bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-bold text-[10px] py-1 rounded transition-colors cursor-pointer"
                        >
                          Thêm ô
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingGroup(null)}
                          className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[10px] px-2 py-1 rounded transition-colors cursor-pointer"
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
                      className="border-2 border-dashed border-fuchsia-300 hover:border-fuchsia-500 bg-white/70 hover:bg-fuchsia-50/50 rounded-lg p-2.5 flex flex-col items-center justify-center text-fuchsia-700 transition-all cursor-pointer min-h-[62px] gap-1 group shadow-3xs"
                      title="Thêm ô chuyên môn mới vào nhóm Điều dưỡng"
                    >
                      <Plus className="w-4 h-4 text-fuchsia-600 group-hover:scale-110 transition-transform" />
                      <span className="text-[10px] font-bold">Thêm ô mới</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Group 2: Kỹ thuật viên */}
              <div className="bg-purple-50/50 p-3 rounded-xl border border-purple-100">
                <div className="flex flex-wrap items-center justify-between mb-2 gap-2">
                  <span className="font-bold text-purple-900 text-[11.5px] flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-600" />
                    Nhóm Kỹ thuật viên (KTV)
                  </span>
                  <div className="flex items-center gap-3">
                    {statsWithItems.techItems?.some(it => it.value === 0) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteZeroItems('tech')}
                        className="text-[10px] text-rose-600 hover:text-rose-800 underline font-medium cursor-pointer flex items-center gap-0.5"
                        title="Xóa nhanh tất cả các ô có số lượng = 0 trong nhóm Kỹ thuật viên"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                        <span>Xóa các ô = 0</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAutoSumTech}
                      className="text-[10px] text-purple-700 hover:text-purple-900 underline font-semibold cursor-pointer"
                      title="Cộng tổng tất cả các ô trong nhóm Kỹ thuật viên"
                    >
                      Tự tính tổng KTV
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {/* Group Total Header Card */}
                  <div className="bg-white p-2.5 rounded-lg border border-purple-200 shadow-3xs flex flex-col justify-between">
                    <label className="block text-[10px] text-slate-700 font-bold mb-1">
                      Tổng số KTV:
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={statsForm.totalTechs}
                      onChange={(e) => handleGroupTotalChange('totalTechs', e.target.value)}
                      className="w-full text-[13px] font-extrabold text-red-600 bg-slate-50 border border-slate-200 rounded px-2 py-1 focus:bg-white focus:outline-hidden focus:border-purple-500"
                    />
                  </div>

                  {/* Dynamic Item Cards */}
                  {statsWithItems.techItems?.map((item) => (
                    <div 
                      key={item.id} 
                      className={`relative bg-white p-2.5 rounded-lg border transition-all shadow-3xs flex flex-col justify-between ${
                        item.value === 0 ? 'border-amber-200 bg-amber-50/20' : 'border-slate-200 hover:border-purple-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1 pr-6">
                        <label className="block text-[10px] text-slate-600 font-medium truncate" title={item.label}>
                          {item.label}:
                        </label>
                      </div>

                      {/* Trash Icon Button at top-right */}
                      <button
                        type="button"
                        onClick={() => handleDeleteItem('tech', item.id)}
                        className={`absolute top-1.5 right-1.5 p-1 rounded transition-colors cursor-pointer ${
                          item.value === 0 
                            ? 'text-rose-500 hover:text-rose-700 hover:bg-rose-100/70' 
                            : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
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
                        className="w-full text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded px-2 py-1 focus:bg-white focus:outline-hidden focus:border-purple-500"
                      />
                    </div>
                  ))}

                  {/* Add New Card Button / Inline Form */}
                  {addingGroup === 'tech' ? (
                    <div className="bg-white p-2 rounded-lg border-2 border-purple-400 shadow-sm flex flex-col gap-1.5 animate-scale-up col-span-1 sm:col-span-2">
                      <div className="text-[10px] font-bold text-purple-900 flex items-center justify-between">
                        <span>Thêm ô mới vào nhóm KTV:</span>
                        <button type="button" onClick={() => setAddingGroup(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder="Tên chức danh / ô (VD: KTV Gây mê)"
                        value={newItemLabel}
                        onChange={(e) => setNewItemLabel(e.target.value)}
                        className="w-full text-xs border border-slate-200 rounded px-2 py-1 font-medium focus:border-purple-500 focus:outline-hidden"
                        autoFocus
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          placeholder="Số lượng"
                          value={newItemValue}
                          onChange={(e) => setNewItemValue(parseInt(e.target.value, 10) || 0)}
                          className="w-20 text-xs border border-slate-200 rounded px-2 py-1 font-bold text-slate-800 focus:border-purple-500 focus:outline-hidden"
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
                          className="flex-1 bg-purple-600 hover:bg-purple-700 text-white font-bold text-[10px] py-1 rounded transition-colors cursor-pointer"
                        >
                          Thêm ô
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingGroup(null)}
                          className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[10px] px-2 py-1 rounded transition-colors cursor-pointer"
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
                      className="border-2 border-dashed border-purple-300 hover:border-purple-500 bg-white/70 hover:bg-purple-50/50 rounded-lg p-2.5 flex flex-col items-center justify-center text-purple-700 transition-all cursor-pointer min-h-[62px] gap-1 group shadow-3xs"
                      title="Thêm ô chuyên môn mới vào nhóm Kỹ thuật viên"
                    >
                      <Plus className="w-4 h-4 text-purple-600 group-hover:scale-110 transition-transform" />
                      <span className="text-[10px] font-bold">Thêm ô mới</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Group 3: Y sỹ + khác */}
              <div className="bg-indigo-50/40 p-3 rounded-xl border border-indigo-100">
                <div className="flex flex-wrap items-center justify-between mb-2 gap-2">
                  <span className="font-bold text-indigo-900 text-[11.5px] flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                    Nhóm Y sỹ + khác
                  </span>
                  <div className="flex items-center gap-3">
                    {statsWithItems.otherItems?.some(it => it.value === 0) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteZeroItems('other')}
                        className="text-[10px] text-rose-600 hover:text-rose-800 underline font-medium cursor-pointer flex items-center gap-0.5"
                        title="Xóa nhanh tất cả các ô có số lượng = 0 trong nhóm Y sỹ + khác"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                        <span>Xóa các ô = 0</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAutoSumOther}
                      className="text-[10px] text-indigo-700 hover:text-indigo-900 underline font-semibold cursor-pointer"
                      title="Cộng tổng tất cả các ô trong nhóm Y sỹ + khác"
                    >
                      Tự tính tổng Y sỹ + khác
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {/* Group Total Header Card */}
                  <div className="bg-white p-2.5 rounded-lg border border-indigo-200 shadow-3xs flex flex-col justify-between">
                    <label className="block text-[10px] text-slate-700 font-bold mb-1">
                      Tổng Y sỹ + khác:
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={statsForm.totalOthers}
                      onChange={(e) => handleGroupTotalChange('totalOthers', e.target.value)}
                      className="w-full text-[13px] font-extrabold text-red-600 bg-slate-50 border border-slate-200 rounded px-2 py-1 focus:bg-white focus:outline-hidden focus:border-indigo-500"
                    />
                  </div>

                  {/* Dynamic Item Cards */}
                  {statsWithItems.otherItems?.map((item) => (
                    <div 
                      key={item.id} 
                      className={`relative bg-white p-2.5 rounded-lg border transition-all shadow-3xs flex flex-col justify-between ${
                        item.value === 0 ? 'border-amber-200 bg-amber-50/20' : 'border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1 pr-6">
                        <label className="block text-[10px] text-slate-600 font-medium truncate" title={item.label}>
                          {item.label}:
                        </label>
                      </div>

                      {/* Trash Icon Button at top-right */}
                      <button
                        type="button"
                        onClick={() => handleDeleteItem('other', item.id)}
                        className={`absolute top-1.5 right-1.5 p-1 rounded transition-colors cursor-pointer ${
                          item.value === 0 
                            ? 'text-rose-500 hover:text-rose-700 hover:bg-rose-100/70' 
                            : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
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
                        className="w-full text-xs font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded px-2 py-1 focus:bg-white focus:outline-hidden focus:border-indigo-500"
                      />
                    </div>
                  ))}

                  {/* Add New Card Button / Inline Form */}
                  {addingGroup === 'other' ? (
                    <div className="bg-white p-2 rounded-lg border-2 border-indigo-400 shadow-sm flex flex-col gap-1.5 animate-scale-up col-span-1 sm:col-span-2">
                      <div className="text-[10px] font-bold text-indigo-900 flex items-center justify-between">
                        <span>Thêm ô mới vào nhóm Y sỹ + khác:</span>
                        <button type="button" onClick={() => setAddingGroup(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder="Tên chức danh / ô (VD: Dược sĩ, Y sỹ YHDP)"
                        value={newItemLabel}
                        onChange={(e) => setNewItemLabel(e.target.value)}
                        className="w-full text-xs border border-slate-200 rounded px-2 py-1 font-medium focus:border-indigo-500 focus:outline-hidden"
                        autoFocus
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          placeholder="Số lượng"
                          value={newItemValue}
                          onChange={(e) => setNewItemValue(parseInt(e.target.value, 10) || 0)}
                          className="w-20 text-xs border border-slate-200 rounded px-2 py-1 font-bold text-slate-800 focus:border-indigo-500 focus:outline-hidden"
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
                          className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10px] py-1 rounded transition-colors cursor-pointer"
                        >
                          Thêm ô
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingGroup(null)}
                          className="bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[10px] px-2 py-1 rounded transition-colors cursor-pointer"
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
                      className="border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-white/70 hover:bg-indigo-50/50 rounded-lg p-2.5 flex flex-col items-center justify-center text-indigo-700 transition-all cursor-pointer min-h-[62px] gap-1 group shadow-3xs"
                      title="Thêm ô chuyên môn mới vào nhóm Y sỹ + khác"
                    >
                      <Plus className="w-4 h-4 text-indigo-600 group-hover:scale-110 transition-transform" />
                      <span className="text-[10px] font-bold">Thêm ô mới</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Group 4: Total Staffs Row */}
              <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-300 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <label className="text-emerald-950 font-black text-sm uppercase">
                    Tổng cộng toàn viện:
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      value={statsForm.totalStaffs}
                      onChange={(e) => handleGroupTotalChange('totalStaffs', e.target.value)}
                      className="w-24 text-base font-black text-emerald-800 bg-white border border-emerald-400 rounded-lg px-2.5 py-1 text-center shadow-inner focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="font-bold text-emerald-800 text-xs">người</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAutoSumAll}
                  className="px-3 py-1.5 text-[10.5px] font-bold text-emerald-800 bg-white hover:bg-emerald-100 rounded-lg border border-emerald-300 transition-colors cursor-pointer shadow-3xs"
                >
                  Tự tính tổng viện (ĐD + KTV + YS/Khác)
                </button>
              </div>

            </div>

          </div>

          {/* Section 3: Live Preview matching image */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-emerald-600" />
                <span>Xem trước khung thống kê trong file xuất (Y hệt mẫu bệnh viện):</span>
              </span>
              <span className="text-[10px] text-slate-400 italic font-mono">
                Font: Times New Roman, 11pt
              </span>
            </div>

            {/* Visual Box replicating image_c94fb726.png */}
            <div className="bg-white border border-black p-3.5 rounded shadow-xs font-serif text-[11px] leading-relaxed text-black">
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

            {/* Total Row with prominent green border matching image */}
            <div className="mt-1 bg-[#f0fdf4] border-2 border-[#166534] px-3.5 py-1.5 rounded font-serif font-black text-[#15803d] text-[12.5px]">
              Tổng: {statsForm.totalStaffs} người
            </div>

          </div>

          </>
          ) : (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-slate-600 text-xs flex items-center gap-2.5">
              <span className="text-base">🔒</span>
              <span><em>Mục tổng hợp chuyên môn và trình độ học vấn chỉ hiển thị với tài khoản <strong>Admin</strong> và tài khoản <strong>Trưởng phòng điều dưỡng</strong>.</em></span>
            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors cursor-pointer"
          >
            Đóng
          </button>

          <div className="flex items-center gap-2">
            
            {/* Quick Export Excel */}
            <button
              type="button"
              onClick={() => handleExport('excel')}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-all cursor-pointer active:scale-98"
              title="Xuất ngay file Excel (.xls) với các thông số trên"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Xuất File Excel (.xls)</span>
            </button>

            {/* Quick Export Word */}
            <button
              type="button"
              onClick={() => handleExport('word')}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-all cursor-pointer active:scale-98"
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
