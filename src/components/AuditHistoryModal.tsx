import React, { useMemo, useState } from 'react';
import {
  AuditLogEntry,
  AuthUser,
  DataBackupSnapshot,
  Role
} from '../types';
import { canManageBackups, canViewAllAuditLogs } from '../lib/rbac';
import {
  History,
  Database,
  RotateCcw,
  Save,
  Search,
  AlertTriangle,
  CheckCircle2,
  Eye,
  X
} from 'lucide-react';

interface AuditHistoryModalProps {
  currentUser: AuthUser;
  currentRole: Role;
  auditLogs: AuditLogEntry[];
  backups: DataBackupSnapshot[];
  onCreateBackup: (reason: string) => Promise<void>;
  onRestoreBackup: (snapshotId: string) => Promise<void>;
}

export default function AuditHistoryModal({
  currentUser,
  currentRole,
  auditLogs,
  backups,
  onCreateBackup,
  onRestoreBackup
}: AuditHistoryModalProps) {
  const canViewAll = canViewAllAuditLogs(currentUser, currentRole);
  const isBackupAdmin = canManageBackups(currentUser) && currentRole === 'ADMIN';

  const [subTab, setSubTab] = useState<'LOGS' | 'BACKUPS'>('LOGS');
  const [search, setSearch] = useState('');
  const [targetTypeFilter, setTargetTypeFilter] = useState<string>('ALL');
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [backupReason, setBackupReason] = useState('');
  const [confirmRestore, setConfirmRestore] = useState<DataBackupSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const visibleLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (!canViewAll && currentUser.department) {
        if (entry.department && entry.department !== currentUser.department) return false;
      }
      if (targetTypeFilter !== 'ALL' && entry.targetType !== targetTypeFilter) return false;
      if (!q) return true;
      return (
        entry.actionLabel.toLowerCase().includes(q) ||
        entry.actorName.toLowerCase().includes(q) ||
        entry.targetLabel.toLowerCase().includes(q) ||
        (entry.reason || '').toLowerCase().includes(q) ||
        (entry.department || '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, canViewAll, currentUser.department, targetTypeFilter, search]);

  const handleManualBackup = async () => {
    setBusy(true);
    try {
      await onCreateBackup(backupReason.trim() || 'Sao lưu thủ công bởi Admin');
      setBackupReason('');
      setStatusMsg('Đã tạo bản sao lưu dữ liệu an toàn thành công.');
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteRestore = async () => {
    if (!confirmRestore) return;
    setBusy(true);
    try {
      await onRestoreBackup(confirmRestore.id);
      setStatusMsg(`Đã khôi phục dữ liệu từ bản sao lưu lúc ${new Date(confirmRestore.createdAt).toLocaleString('vi-VN')}.`);
      setConfirmRestore(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="his-card overflow-hidden">
      <div className="bg-[#172B4D] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#0F213E]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1677FF] flex items-center justify-center shrink-0">
            <History className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold uppercase tracking-wide">
              Lịch Sử Hoạt Động &amp; Sao Lưu Dữ Liệu
            </h2>
            <p className="text-[11px] text-[#CBD5E1] font-medium">
              Nhật ký bất biến toàn bộ thao tác phòng ban, nhân sự, gửi/duyệt/mở khóa lịch tuần và khôi phục dữ liệu
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-[#0F213E] p-1 rounded-lg border border-[#334155]">
          <button
            type="button"
            onClick={() => setSubTab('LOGS')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
              subTab === 'LOGS' ? 'bg-[#1677FF] text-white' : 'text-[#CBD5E1] hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Nhật ký hệ thống ({visibleLogs.length})</span>
          </button>
          {isBackupAdmin && (
            <button
              type="button"
              onClick={() => setSubTab('BACKUPS')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer flex items-center gap-1.5 ${
                subTab === 'BACKUPS' ? 'bg-[#00A6A6] text-white' : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Sao lưu &amp; Khôi phục ({backups.length})</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-5 bg-[#F4F7FB] space-y-4">
        {statusMsg && (
          <div className="p-2.5 bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg text-xs text-[#15803D] font-semibold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {statusMsg}
            </span>
            <button type="button" onClick={() => setStatusMsg(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {subTab === 'LOGS' && (
          <div className="space-y-3">
            <div className="bg-white border border-[#DCE4EE] rounded-xl p-3.5 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm theo người thực hiện, khoa, hành động, lý do..."
                  className="his-input w-full pl-9 pr-3 py-2 text-xs font-medium"
                />
              </div>

              <select
                value={targetTypeFilter}
                onChange={(e) => setTargetTypeFilter(e.target.value)}
                className="his-select px-3 py-2 text-xs font-bold bg-white"
              >
                <option value="ALL">Tất cả phân hệ</option>
                <option value="DEPARTMENT">Quản lý Phòng/Khoa</option>
                <option value="STAFF">Quản lý Nhân sự &amp; Excel</option>
                <option value="WORKFORCE_REQUEST">Đề xuất thêm/giảm nhân lực</option>
                <option value="WEEKLY_SCHEDULE">Gửi / Duyệt / Mở khóa Lịch tuần</option>
                <option value="SYSTEM">Sao lưu / Khôi phục / Hệ thống</option>
              </select>
            </div>

            <div className="bg-white border border-[#DCE4EE] rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#172B4D] text-white text-[11px] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Thời gian</th>
                      <th className="py-2.5 px-3">Người thực hiện</th>
                      <th className="py-2.5 px-3">Hành động</th>
                      <th className="py-2.5 px-3">Đối tượng / Khoa</th>
                      <th className="py-2.5 px-3">Lý do / Chi tiết</th>
                      <th className="py-2.5 px-3 text-right">Dữ liệu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE4EE]">
                    {visibleLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-[#64748B]">
                          Chưa có nhật ký hoạt động nào trong bộ lọc.
                        </td>
                      </tr>
                    ) : (
                      visibleLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2 px-3 font-mono text-[11px] text-[#475569] whitespace-nowrap tabular-nums">
                            {new Date(log.timestamp).toLocaleString('vi-VN')}
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-bold text-[#172B4D]">{log.actorName}</div>
                            <div className="text-[10px] text-[#64748B] font-semibold">{log.actorRole}</div>
                          </td>
                          <td className="py-2 px-3 font-bold text-[#1D4ED8] whitespace-nowrap">
                            {log.actionLabel}
                          </td>
                          <td className="py-2 px-3 font-semibold text-[#334155]">
                            {log.targetLabel}
                          </td>
                          <td className="py-2 px-3 text-[#475569] max-w-xs truncate">
                            {log.reason || '—'}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            {(log.beforeData || log.afterData) && (
                              <button
                                type="button"
                                onClick={() => setSelectedLog(log)}
                                className="his-btn his-btn-secondary px-2 py-1 text-[11px]"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#1677FF]" />
                                <span>Xem</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {subTab === 'BACKUPS' && isBackupAdmin && (
          <div className="space-y-3">
            <div className="bg-white border border-[#DCE4EE] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[240px]">
                <h3 className="text-xs font-extrabold text-[#172B4D] uppercase mb-1">
                  Tạo điểm sao lưu toàn hệ thống
                </h3>
                <input
                  type="text"
                  value={backupReason}
                  onChange={(e) => setBackupReason(e.target.value)}
                  placeholder="Ghi chú lý do sao lưu (VD: Trước kỳ phân ca tháng 12)..."
                  className="his-input w-full px-3 py-2 text-xs"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleManualBackup}
                className="his-btn his-btn-primary px-4 py-2 text-xs disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{busy ? 'Đang sao lưu...' : 'Tạo bản sao lưu ngay'}</span>
              </button>
            </div>

            <div className="bg-white border border-[#DCE4EE] rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#172B4D] text-white text-[11px] uppercase">
                    <th className="py-2.5 px-3">Thời gian tạo</th>
                    <th className="py-2.5 px-3">Người tạo</th>
                    <th className="py-2.5 px-3">Lý do / Mốc sao lưu</th>
                    <th className="py-2.5 px-3 text-center">Quy mô dữ liệu</th>
                    <th className="py-2.5 px-3 text-right">Khôi phục</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE4EE]">
                  {backups.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-[#64748B]">
                        Chưa có bản sao lưu nào. Hệ thống sẽ tự động tạo bản sao lưu trước khi nhập Excel hàng loạt.
                      </td>
                    </tr>
                  ) : (
                    backups.map((b) => (
                      <tr key={b.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#475569]">
                          {new Date(b.createdAt).toLocaleString('vi-VN')}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[#172B4D]">{b.createdBy}</td>
                        <td className="py-2.5 px-3 text-[#334155] font-medium">{b.reason}</td>
                        <td className="py-2.5 px-3 text-center tabular-nums">
                          {b.departmentsCount} khoa • {b.staffCount} NV • {b.schedulesCount} bảng lịch
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setConfirmRestore(b)}
                            className="his-btn bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#B45309] border border-[#FDE68A] px-3 py-1 text-[11px]"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Khôi phục mốc này</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Log Detail Diff Modal */}
      {selectedLog && (
        <div className="his-modal-backdrop fixed inset-0 z-[130] flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-2xl w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase">Chi tiết thay đổi dữ liệu</h3>
              <button type="button" onClick={() => setSelectedLog(null)} className="text-[#CBD5E1] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs bg-white max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3">
                  <div className="font-bold text-[#B91C1C] mb-1.5 uppercase text-[10.5px]">Dữ liệu trước thay đổi</div>
                  <pre className="text-[11px] font-mono whitespace-pre-wrap break-all text-[#334155]">
                    {selectedLog.beforeData || 'Không có'}
                  </pre>
                </div>
                <div className="bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg p-3">
                  <div className="font-bold text-[#15803D] mb-1.5 uppercase text-[10.5px]">Dữ liệu sau thay đổi</div>
                  <pre className="text-[11px] font-mono whitespace-pre-wrap break-all text-[#334155]">
                    {selectedLog.afterData || 'Không có'}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Restore Modal */}
      {confirmRestore && (
        <div className="his-modal-backdrop fixed inset-0 z-[130] flex items-center justify-center p-4">
          <div className="his-modal-panel max-w-md w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#172B4D] text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
              <h3 className="text-xs font-extrabold uppercase">Xác nhận khôi phục dữ liệu</h3>
            </div>
            <div className="p-5 space-y-3 text-xs bg-white">
              <p className="text-[#334155] leading-relaxed">
                Khôi phục toàn bộ phòng ban, nhân sự và lịch trực về bản sao lưu lúc{' '}
                <strong>{new Date(confirmRestore.createdAt).toLocaleString('vi-VN')}</strong> ({confirmRestore.reason})?
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setConfirmRestore(null)} className="his-btn his-btn-secondary px-3.5 py-2 text-xs">
                  Hủy
                </button>
                <button type="button" disabled={busy} onClick={handleExecuteRestore} className="his-btn his-btn-danger px-4 py-2 text-xs">
                  {busy ? 'Đang khôi phục...' : 'Xác nhận khôi phục'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
