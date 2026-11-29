import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Calendar } from 'lucide-react';

interface MonthSelectorProps {
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
}

export default function MonthSelector({ selectedMonth, onChangeMonth }: MonthSelectorProps) {
  const [isOpenMonthDropdown, setIsOpenMonthDropdown] = useState(false);

  const handleShiftMonth = (direction: 'prev' | 'next') => {
    const [yearStr, monthStr] = selectedMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10); // 1-12

    let nextYear = year;
    let nextMonth = month;
    if (direction === 'prev') {
      nextMonth = month - 1;
      if (nextMonth < 1) {
        nextMonth = 12;
        nextYear = year - 1;
      }
    } else {
      nextMonth = month + 1;
      if (nextMonth > 12) {
        nextMonth = 1;
        nextYear = year + 1;
      }
    }

    const nextMonthStr = `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
    onChangeMonth(nextMonthStr);
  };

  return (
    <div className="relative inline-flex items-center h-9 bg-white border border-[#CBD5E1] rounded-lg px-0.5 shadow-xs">
      {/* Previous Month button */}
      <button
        onClick={() => handleShiftMonth('prev')}
        className="h-7 w-7 inline-flex items-center justify-center text-[#475569] hover:text-[#1677FF] hover:bg-[#EFF6FF] rounded-md transition-colors cursor-pointer"
        title="Bấm để chuyển về tháng trước"
        type="button"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      {/* Middle clickable Month Trigger */}
      <div className="relative flex items-center px-0.5">
        <button
          onClick={() => setIsOpenMonthDropdown(!isOpenMonthDropdown)}
          className="h-7 flex items-center gap-1.5 px-2.5 text-xs font-bold text-[#172B4D] hover:text-[#1677FF] hover:bg-[#F8FAFC] rounded-md transition-colors uppercase cursor-pointer tracking-wide shrink-0 tabular-nums"
          type="button"
          title="Chọn nhanh tháng bằng danh sách"
        >
          <Calendar className="w-4 h-4 text-[#1677FF] shrink-0" />
          <span>
            Tháng {selectedMonth.split('-')[1]}/{selectedMonth.split('-')[0]}
          </span>
        </button>
      </div>

      {/* Next Month button */}
      <button
        onClick={() => handleShiftMonth('next')}
        className="h-7 w-7 inline-flex items-center justify-center text-[#475569] hover:text-[#1677FF] hover:bg-[#EFF6FF] rounded-md transition-colors cursor-pointer"
        title="Bấm để sang tháng tiếp theo"
        type="button"
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      {/* Quick Months dropdown menu */}
      {isOpenMonthDropdown && (
        <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 bg-white border border-[#DCE4EE] rounded-xl shadow-xl p-3.5 z-40 w-72 text-left animate-fade-in">
          <div className="flex items-center justify-between pb-2 border-b border-[#DCE4EE] mb-2.5">
            <span className="text-[11px] uppercase font-bold text-[#64748B] tracking-wide">
              Chọn nhanh tháng làm việc:
            </span>
            <button
              onClick={() => setIsOpenMonthDropdown(false)}
              className="text-[#64748B] hover:text-[#172B4D] text-sm font-bold px-1.5 py-0.5 hover:bg-[#F1F5F9] rounded cursor-pointer leading-none"
              type="button"
            >
              ×
            </button>
          </div>

          {/* Select Year helper */}
          <div className="grid grid-cols-3 gap-1.5 mb-2.5 border-b border-[#DCE4EE] pb-2.5">
            {['2025', '2026', '2027'].map((yr) => {
              const isSelectedYear = selectedMonth.startsWith(yr);
              return (
                <button
                  key={yr}
                  onClick={() => {
                    const curMonthPart = selectedMonth.split('-')[1] || '03';
                    onChangeMonth(`${yr}-${curMonthPart}`);
                  }}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-bold text-center cursor-pointer transition-colors tabular-nums ${
                    isSelectedYear
                      ? 'bg-[#1677FF] text-white'
                      : 'bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#475569]'
                  }`}
                  type="button"
                >
                  Năm {yr}
                </button>
              );
            })}
          </div>

          {/* Grid of 12 months */}
          <div className="grid grid-cols-4 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => {
              const mIndex = i + 1;
              const monthVal = String(mIndex).padStart(2, '0');
              const currentYear = selectedMonth.split('-')[0] || '2026';
              const targetValue = `${currentYear}-${monthVal}`;
              const isCurrentSelected = selectedMonth === targetValue;

              return (
                <button
                  key={mIndex}
                  onClick={() => {
                    onChangeMonth(targetValue);
                    setIsOpenMonthDropdown(false);
                  }}
                  className={`py-1.5 rounded-md text-[11px] font-bold text-center cursor-pointer transition-colors border tabular-nums ${
                    isCurrentSelected
                      ? 'bg-[#EFF6FF] border-[#1677FF] text-[#1D4ED8]'
                      : 'bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:border-[#BFDBFE] border-[#DCE4EE] text-[#475569] hover:text-[#1D4ED8]'
                  }`}
                  type="button"
                >
                  T{mIndex}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2 border-t border-[#DCE4EE] flex items-center justify-between">
            <button
              onClick={() => {
                onChangeMonth('2026-03');
                setIsOpenMonthDropdown(false);
              }}
              className="text-[11px] font-bold text-[#1677FF] hover:text-[#0958D9] uppercase tracking-wide cursor-pointer"
              type="button"
            >
              Mặc định (03/2026)
            </button>
            <span className="text-[10px] font-mono font-semibold text-[#64748B]">
              BV ĐA KHOA SÔNG THƯƠNG
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
