import React, { useState } from 'react';
import { AuthUser, Department, Role, Staff, WorkforceRequest } from '../types';
import {
  UserPlus,
  UserMinus,
  X,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  ArrowRightLeft
} from 'lucide-react';

interface WorkforceRequestCreateModalProps {
  isOpen: boolean;
  mode: 'ADD' | 'REDUCE';
  onClose: () => void;
  department: Department;
  departments: Department[];
  staffs: Staff[];
  onSubmit: (payload: {
    type: 'ADD' | 'REDUCE';
    department: Department;
    quantity?: number;
    positionTitle?: string;
    major?: string;
    targetStaffId?: string;
    targetStaffName?: string;
    actionMode?: 'INACTIVE' | 'TRANSFER' | 'REMOVE';
    targetTransferDept?: Department;
    reason: string;
    notes?: string;
  }) => void;
}

export function WorkforceRequestCreateModal({
  isOpen,
  mode,
  onClose,
  department,
  departments,
  staffs,
  onSubmit
}: WorkforceRequestCreateModalProps) {
  const activeStaffs = staffs.filter((s) => s.status !== 'INACTIVE');
  const [quantity, setQuantity] = useState(1);
  const [positionTitle, setPositionTitle] = useState('Điều dưỡng');
  const [major, setMajor] = useState('CNĐĐ');
  const [targetStaffId, setTargetStaffId] = useState<string>(activeStaffs[0]?.id || '');
  const [actionMode, setActionMode] = useState<'INACTIVE' | 'TRANSFER' | 'REMOVE'>('INACTIVE');
  const [targetTransferDept, setTargetTransferDept] = useState<Department>(
    departments.find((d) => d !== department) || department
  );
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!reason.trim()) {
      setErrorMsg('Vui lòng nhập lý do đề xuất rõ ràng để Phòng Điều dưỡng xem xét.');
      return;
    }

    if (mode === 'ADD') {
      if (quantity < 1) {
        setErrorMsg('Số lượng đề xuất phải lớn hơn hoặc bằng 1.');
        return;
      }
      onSubmit({
        type: 'ADD',
        department,
        quantity,
        positionTitle: positionTitle.trim() || 'Điều dưỡng',
        major: major.trim() || 'CNĐĐ',
        reason: reason.trim(),
        notes: notes.trim() || undefined
      });
    } else {
      const target = activeStaffs.find((s) => s.id === targetStaffId);
      if (!target) {
        setErrorMsg('Vui lòng chọn nhân sự cần yêu cầu giảm/điều chuyển.');
        return;
      }
      onSubmit({
        type: 'REDUCE',
        department,
        targetStaffId: target.id,
        targetStaffName: target.name,
        actionMode,
        targetTransferDept: actionMode === 'TRANSFER' ? targetTransferDept : undefined,
        reason: reason.trim(),
        notes: notes.trim() || undefined
      });
    }
    setReason('');
    setNotes('');
    onClose();
  };

  return (
    <div className="his-modal-backdrop fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="his-modal-panel max-w-lg w-full overflow-hidden text-left">
        <div className="px-5 py-3.5 bg-[#172B4D] text-white border-b border-[#0F213E] flex items-center justify-between">
          <div className="flex items-center gap-2">
            {mode === 'ADD' ? (
              <UserPlus className="w-4 h-4 text-[#34D399]" />
            ) : (
              <UserMinus className="w-4 h-4 text-[#F87171]" />
            )}
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              {mode === 'ADD' ? 'Đề xuất thêm nhân lực' : 'Yêu cầu giảm nhân lực'} — Khoa {department}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#CBD5E1] hover:text-white hover:bg-[#253B5E] p-1 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs bg-white">
          <div className="p-2.5 bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg text-[11px] text-[#1D4ED8] font-medium">
            Đề xuất sẽ được gửi trực tiếp lên <strong>Phòng Điều dưỡng / Admin</strong> để phê duyệt. Lịch sử làm việc cũ của nhân sự luôn được bảo toàn.
          </div>

          {mode === 'ADD' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Số lượng</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={quantity}
                  onChange={(e) => setQuantity(parseInt(e.target.value, 10) || 1)}
                  className="his-input w-full px-3 py-2 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Chức vụ / Vị trí</label>
                <input
                  type="text"
                  value={positionTitle}
                  onChange={(e) => setPositionTitle(e.target.value)}
                  placeholder="Điều dưỡng viên..."
                  className="his-input w-full px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">Chuyên môn</label>
                <input
                  type="text"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  placeholder="CNĐĐ, CĐĐĐ..."
                  className="his-input w-full px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">
                  Chọn nhân sự thuộc khoa {department}
                </label>
                <select
                  value={targetStaffId}
                  onChange={(e) => setTargetStaffId(e.target.value)}
                  className="his-select w-full px-3 py-2 text-xs font-semibold bg-white"
                >
                  {activeStaffs.length === 0 ? (
                    <option value="">Không có nhân sự đang hoạt động</option>
                  ) : (
                    activeStaffs.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.major}) {st.isChief ? '— ĐD Trưởng' : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">
                  Hình thức đề xuất xử lý
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setActionMode('INACTIVE')}
                    className={`p-2 rounded-lg border text-left text-[11px] font-semibold cursor-pointer ${
                      actionMode === 'INACTIVE'
                        ? 'bg-[#FFFBEB] border-[#F59E0B] text-[#92400E]'
                        : 'bg-white border-[#DCE4EE] text-[#475569]'
                    }`}
                  >
                    Ngừng hoạt động (Giữ lịch sử)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionMode('TRANSFER')}
                    className={`p-2 rounded-lg border text-left text-[11px] font-semibold cursor-pointer ${
                      actionMode === 'TRANSFER'
                        ? 'bg-[#EFF6FF] border-[#1677FF] text-[#1D4ED8]'
                        : 'bg-white border-[#DCE4EE] text-[#475569]'
                    }`}
                  >
                    Điều chuyển khoa khác
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionMode('REMOVE')}
                    className={`p-2 rounded-lg border text-left text-[11px] font-semibold cursor-pointer ${
                      actionMode === 'REMOVE'
                        ? 'bg-[#FEF2F2] border-[#DC2626] text-[#B91C1C]'
                        : 'bg-white border-[#DCE4EE] text-[#475569]'
                    }`}
                  >
                    Gỡ khỏi khoa trực
                  </button>
                </div>
              </div>

              {actionMode === 'TRANSFER' && (
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">
                    Khoa dự kiến điều chuyển đến
                  </label>
                  <select
                    value={targetTransferDept}
                    onChange={(e) => setTargetTransferDept(e.target.value as Department)}
                    className="his-select w-full px-3 py-2 text-xs font-semibold bg-white"
                  >
                    {departments
                      .filter((d) => d !== department)
                      .map((d) => (
                        <option key={d} value={d}>
                          Khoa {d}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">
              Lý do đề xuất <span className="text-[#DC2626]">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                mode === 'ADD'
                  ? 'VD: Tăng cường nhân lực cho tua trực đêm do số lượng bệnh nhân nội trú tăng...'
                  : 'VD: Nhân sự nghỉ thai sản / thuyên chuyển công tác / hoàn thành biệt phái...'
              }
              className="his-input w-full p-2.5 text-xs font-medium"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#334155] uppercase mb-1">
              Ghi chú bổ sung (tùy chọn)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Thời gian dự kiến áp dụng, lưu ý chuyên môn..."
              className="his-input w-full px-3 py-2 text-xs font-medium"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-[11px] text-[#B91C1C] font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#DCE4EE]">
            <button type="button" onClick={onClose} className="his-btn his-btn-secondary px-4 py-2 text-xs">
              Hủy
            </button>
            <button
              type="submit"
              className={`his-btn px-4 py-2 text-xs ${mode === 'ADD' ? 'his-btn-primary' : 'his-btn-danger'}`}
            >
              Gửi đề xuất
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface WorkforceRequestTrackerPanelProps {
  requests: WorkforceRequest[];
  currentRole: Role;
  currentUser: AuthUser | null;
  selectedDepartment: Department;
  onApproveAndExecute: (requestId: string, feedback?: string) => void;
  onRejectRequest: (requestId: string, reason: string) => void;
}

export function WorkforceRequestTrackerPanel({
  requests,
  currentRole,
  currentUser,
  selectedDepartment,
  onApproveAndExecute,
  onRejectRequest
}: WorkforceRequestTrackerPanelProps) {
  const [rejectingReqId, setRejectingReqId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | WorkforceRequest['status']>('ALL');

  const canReview = currentRole === 'ADMIN' || currentRole === 'HEAD_OF_NURSING';

  const scopedRequests = requests.filter((r) => {
    if (currentRole === 'CHIEF_NURSE') {
      const dept = currentUser?.role === 'CHIEF_NURSE' && currentUser.department ? currentUser.department : selectedDepartment;
      return r.department === dept;
    }
    return true;
  });

  const filtered = scopedRequests.filter((r) => (statusFilter === 'ALL' ? true : r.status === statusFilter));

  const statusMeta: Record<WorkforceRequest['status'], { label: string; cls: string }> = {
    PENDING: { label: 'Chờ duyệt', cls: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
    APPROVED: { label: 'Đã phê duyệt', cls: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]' },
    REJECTED: { label: 'Từ chối', cls: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]' },
    EXECUTED: { label: 'Đã thực hiện', cls: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]' }
  };

  return (
    <div className="mx-3 sm:mx-4 mb-2.5 bg-white border border-[#DCE4EE] rounded-xl overflow-hidden shadow-xs">
      <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-[#DCE4EE] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ArrowRightLeft className="w-4 h-4 text-[#1677FF]" />
          <span className="text-xs font-bold text-[#172B4D] uppercase tracking-wide">
            Theo dõi đề xuất thay đổi nhân lực ({scopedRequests.length})
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {(['ALL', 'PENDING', 'EXECUTED', 'REJECTED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#1677FF] text-white border-[#1677FF]'
                  : 'bg-white text-[#475569] border-[#DCE4EE] hover:bg-[#F1F5F9]'
              }`}
            >
              {st === 'ALL' ? 'Tất cả' : statusMeta[st].label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-4 text-center text-xs text-[#64748B]">
          Chưa có đề xuất thêm/giảm nhân lực nào trong bộ lọc hiện tại.
        </div>
      ) : (
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F1F5F9] text-[10.5px] font-bold uppercase text-[#475569] border-b border-[#DCE4EE]">
                <th className="py-2 px-3">Loại đề xuất</th>
                <th className="py-2 px-3">Khoa / Phòng</th>
                <th className="py-2 px-3">Chi tiết</th>
                <th className="py-2 px-3">Lý do &amp; Phản hồi</th>
                <th className="py-2 px-3">Trạng thái</th>
                {canReview && <th className="py-2 px-3 text-right">Xử lý</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((req) => (
                <tr key={req.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2 px-3 whitespace-nowrap">
                    {req.type === 'ADD' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] font-bold text-[10.5px]">
                        <UserPlus className="w-3 h-3" /> Thêm nhân lực
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] font-bold text-[10.5px]">
                        <UserMinus className="w-3 h-3" /> Giảm nhân lực
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 font-bold text-[#172B4D] whitespace-nowrap">{req.department}</td>
                  <td className="py-2 px-3 text-[#334155]">
                    {req.type === 'ADD' ? (
                      <span>
                        +<strong>{req.quantity || 1}</strong> {req.positionTitle} ({req.major})
                      </span>
                    ) : (
                      <span>
                        <strong>{req.targetStaffName}</strong>{' '}
                        <span className="text-[10.5px] text-[#64748B]">
                          (
                          {req.actionMode === 'TRANSFER'
                            ? `Chuyển -> ${req.targetTransferDept}`
                            : req.actionMode === 'REMOVE'
                              ? 'Gỡ khỏi danh sách khoa'
                              : 'Ngừng hoạt động'}
                          )
                        </span>
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 max-w-xs">
                    <p className="text-[#172B4D] font-medium">{req.reason}</p>
                    <p className="text-[10.5px] text-[#64748B] mt-0.5">
                      Gửi bởi: {req.requestedBy} • {new Date(req.requestedAt).toLocaleString('vi-VN')}
                    </p>
                    {req.reviewFeedback && (
                      <p className="text-[10.5px] text-[#B91C1C] font-semibold mt-0.5">
                        Phản hồi ({req.reviewedBy}): {req.reviewFeedback}
                      </p>
                    )}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${statusMeta[req.status].cls}`}>
                      {statusMeta[req.status].label}
                    </span>
                  </td>
                  {canReview && (
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {req.status === 'PENDING' ? (
                        rejectingReqId === req.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="text"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Lý do từ chối..."
                              className="his-input px-2 py-1 text-[11px] w-36"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!rejectReason.trim()) return;
                                onRejectRequest(req.id, rejectReason.trim());
                                setRejectingReqId(null);
                                setRejectReason('');
                              }}
                              className="his-btn his-btn-danger px-2 py-1 text-[10.5px]"
                            >
                              Xác nhận
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingReqId(null);
                                setRejectReason('');
                              }}
                              className="his-btn his-btn-secondary px-2 py-1 text-[10.5px]"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onApproveAndExecute(req.id)}
                              className="his-btn his-btn-success px-2.5 py-1 text-[11px]"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Duyệt &amp; Thực hiện</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingReqId(req.id);
                                setRejectReason('');
                              }}
                              className="his-btn his-btn-danger px-2.5 py-1 text-[11px]"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Từ chối</span>
                            </button>
                          </div>
                        )
                      ) : (
                        <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {req.reviewedBy || 'Đã xử lý'}
                        </span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
