'use client';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TeacherTuitionSnapshot } from '@/types/payroll';
import { Users, CheckCircle2, AlertCircle, Clock } from 'lucide-react';

interface TeacherTuitionDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  teacherName: string;
  teacherPosition?: string;
  yearMonth: string;
  snapshot: TeacherTuitionSnapshot | null;
}

export function TeacherTuitionDetailModal({
  isOpen,
  onClose,
  teacherName,
  teacherPosition = '강사',
  yearMonth,
  snapshot,
}: TeacherTuitionDetailModalProps) {
  if (!snapshot) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[96vw] max-w-4xl max-h-[90vh] flex flex-col gap-0 rounded-xl bg-[#131d30] border-slate-600/80 text-slate-100 p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="shrink-0 bg-[#1a2740] px-4 sm:px-5 py-3.5 pr-10 text-left border-b border-slate-700">
          <DialogTitle className="text-sm sm:text-lg font-bold text-slate-100 flex items-center gap-2">
            <Users className="w-5 h-5 text-cyan-400 shrink-0" />
            <span className="truncate">
              {teacherName} {teacherPosition} · {yearMonth} 담당학생 수납 내역
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="p-4 sm:p-5 flex-1 flex flex-col min-h-0 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="bg-[#1a263c] border border-slate-700 rounded-lg p-3">
              <div className="text-[11px] text-slate-400">수납 완료 현황</div>
              <div className="text-lg font-bold text-slate-100 mt-0.5 font-mono">
                <span className={snapshot.paid_count === snapshot.total_count && snapshot.total_count > 0 ? 'text-emerald-400' : 'text-amber-300'}>
                  {snapshot.paid_count}
                </span>
                <span className="text-slate-400"> / {snapshot.total_count}명</span>
              </div>
            </div>
            <div className="bg-[#1a263c] border border-slate-700 rounded-lg p-3">
              <div className="text-[11px] text-slate-400">총 단위계 (기준 {snapshot.base_unit})</div>
              <div className="text-lg font-bold text-slate-100 mt-0.5 font-mono">
                {snapshot.total_unit}
                {snapshot.excess_unit > 0 && (
                  <span className="ml-1.5 text-xs font-bold text-emerald-400">(+{snapshot.excess_unit} 초과)</span>
                )}
              </div>
            </div>
            <div className="bg-[#1a263c] border border-slate-700 rounded-lg p-3">
              <div className="text-[11px] text-slate-400">안분 기준 수강료</div>
              <div className="text-lg font-bold text-slate-200 mt-0.5 font-mono">
                {snapshot.total_base_revenue.toLocaleString()}원
              </div>
            </div>
            <div className="bg-[#1a263c] border border-emerald-500/30 rounded-lg p-3">
              <div className="text-[11px] text-emerald-300/80">안분 실수납 합계</div>
              <div className="text-lg font-bold text-emerald-300 mt-0.5 font-mono">
                {snapshot.total_paid_revenue.toLocaleString()}원
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 shrink-0">
            * 단위계는 학원시간표 기준(주2회=1.0, 주1회=0.5, 주3회=1.5, 월중 신규 비례)과 동일하며, 2인 담당 학생은 수업 시간표 비율대로 자동 안분됩니다.
          </p>

          <div className="flex-1 overflow-auto rounded-lg border border-slate-700 bg-[#111a2b]">
            <Table className="text-xs sm:text-sm">
              <TableHeader className="bg-[#1a2740] sticky top-0 z-10 border-b border-slate-700">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-slate-200 font-semibold whitespace-nowrap px-2.5 sm:px-4">학생명</TableHead>
                  <TableHead className="text-slate-200 font-semibold text-center whitespace-nowrap px-1.5 sm:px-4">단위</TableHead>
                  <TableHead className="hidden md:table-cell text-slate-200 font-semibold text-center whitespace-nowrap">안분율</TableHead>
                  <TableHead className="hidden md:table-cell text-slate-200 font-semibold text-right whitespace-nowrap">기준 수강료</TableHead>
                  <TableHead className="hidden sm:table-cell text-slate-200 font-semibold text-right whitespace-nowrap">실제 수납액</TableHead>
                  <TableHead className="text-slate-200 font-semibold text-right whitespace-nowrap px-2 sm:px-4">귀속 수납액</TableHead>
                  <TableHead className="text-slate-200 font-semibold text-center whitespace-nowrap px-2 sm:px-4">상태</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {snapshot.students.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-slate-500">
                      해당 월에 연동된 담당 학생 수납 내역이 없습니다.
                    </TableCell>
                  </TableRow>
                ) : (
                  snapshot.students.map((s) => (
                    <TableRow key={s.student_id} className="border-slate-800 hover:bg-slate-800/50">
                      <TableCell className="font-semibold text-slate-100 whitespace-nowrap px-2.5 sm:px-4">
                        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                          <span>{s.student_name}</span>
                          {s.is_special_education && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 border-orange-400/60 text-orange-300 bg-orange-500/10">
                              특수
                            </Badge>
                          )}
                          {s.is_new_student && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 border-amber-400/50 text-amber-300">
                              신규
                            </Badge>
                          )}
                          {s.teacher_count > 1 && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 border-purple-400/50 text-purple-300">
                              공동({s.teacher_count})
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-center font-mono text-slate-200 px-1.5 sm:px-4">
                        {s.unit_for_teacher}
                        {s.teacher_count > 1 && (
                          <span className="text-[10px] text-slate-400 ml-0.5">/{s.total_student_unit}</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-center font-mono text-slate-300">
                        {Math.round(s.allocation_ratio * 100)}%
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-right font-mono text-slate-300">
                        {s.base_amount.toLocaleString()}원
                      </TableCell>
                      <TableCell className="hidden sm:table-cell text-right font-mono text-slate-200">
                        {s.paid_amount.toLocaleString()}원
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-emerald-300 px-2 sm:px-4 whitespace-nowrap">
                        {s.allocated_paid_amount.toLocaleString()}원
                      </TableCell>
                      <TableCell className="text-center px-2 sm:px-4 whitespace-nowrap">
                        {s.payment_status === 'paid' ? (
                          <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 gap-1 text-[11px]">
                            <CheckCircle2 className="w-3 h-3" /> 완납
                          </Badge>
                        ) : s.payment_status === 'partial' ? (
                          <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40 gap-1 text-[11px]">
                            <Clock className="w-3 h-3" /> 부분납
                          </Badge>
                        ) : (
                          <Badge className="bg-rose-500/20 text-rose-300 border-rose-500/40 gap-1 text-[11px]">
                            <AlertCircle className="w-3 h-3" /> 미납
                          </Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
