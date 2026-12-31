'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { BarChart3, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { getPayrollYearlySummary } from '@/lib/actions/payroll';

interface YearlyPayrollModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultYear: number;
}

export function YearlyPayrollModal({ isOpen, onClose, defaultYear }: YearlyPayrollModalProps) {
  const [year, setYear] = useState(defaultYear);
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<any[]>([]);

  useEffect(() => {
    setYear(defaultYear);
  }, [defaultYear]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const res = await getPayrollYearlySummary(year);
        if (!cancelled && res.success && res.data) {
          setRows(res.data.rows || []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, year]);

  const monthTotals = useMemo(() => {
    const byMonth: Record<string, number> = {};
    let totalNet = 0;
    let totalEmployer = 0;
    for (let m = 1; m <= 12; m++) {
      byMonth[String(m).padStart(2, '0')] = 0;
    }
    rows.forEach((r) => {
      for (let m = 1; m <= 12; m++) {
        const mk = String(m).padStart(2, '0');
        byMonth[mk] += r.months?.[mk]?.net_pay || 0;
      }
      totalNet += r.annualNet || 0;
      totalEmployer += r.annualEmployerCost || 0;
    });
    return { byMonth, totalNet, totalEmployer };
  }, [rows]);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[96vw] max-w-6xl max-h-[90vh] flex flex-col gap-0 rounded-xl bg-[#131d30] border-slate-600/80 text-slate-100 p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="shrink-0 bg-[#1a2740] px-4 sm:px-5 py-3.5 sm:py-4 text-left border-b border-slate-700">
          <div className="flex flex-wrap items-center justify-between pr-7 gap-2">
            <DialogTitle className="text-sm sm:text-lg font-bold text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-400 shrink-0" />
              <span>연간 인건비 현황</span>
            </DialogTitle>
            <div className="flex items-center bg-[#0e1726] border border-slate-600 rounded-lg p-0.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setYear((y) => y - 1)}
                className="h-7 w-7 text-slate-200 hover:bg-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="font-mono font-bold text-sm px-3 text-slate-100">{year}년</span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setYear((y) => y + 1)}
                className="h-7 w-7 text-slate-200 hover:bg-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-auto p-4 sm:p-5">
          {loading ? (
            <div className="flex items-center justify-center py-20 gap-2 text-slate-300">
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
              <span className="text-sm">{year}년 연간 인건비를 집계 중입니다...</span>
            </div>
          ) : (
            <div className="bg-[#111a2b] rounded-xl border border-slate-700 overflow-x-auto">
              <Table className="text-xs">
                <TableHeader className="bg-[#1a2740] border-b border-slate-700">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-slate-200 font-semibold whitespace-nowrap sticky left-0 bg-[#1a2740] z-10 shadow-[2px_0_6px_rgba(0,0,0,0.35)]">
                      성명
                    </TableHead>
                    {Array.from({ length: 12 }, (_, i) => (
                      <TableHead key={i} className="text-slate-200 font-semibold text-right whitespace-nowrap">
                        {i + 1}월
                      </TableHead>
                    ))}
                    <TableHead className="text-emerald-300 font-semibold text-right whitespace-nowrap">
                      연간 실수령
                    </TableHead>
                    <TableHead className="text-blue-300 font-semibold text-right whitespace-nowrap">
                      학원 총인건비
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={15} className="text-center py-12 text-slate-500">
                        {year}년 저장된 급여 정산 이력이 없습니다.
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((yr) => (
                      <TableRow key={yr.teacher_id} className="border-slate-800 hover:bg-slate-800/50 whitespace-nowrap">
                        <TableCell className="font-bold text-slate-100 sticky left-0 bg-[#111a2b] border-r border-slate-800 z-10 shadow-[2px_0_6px_rgba(0,0,0,0.35)]">
                          {yr.name}{' '}
                          <span className="hidden sm:inline text-[10px] font-normal text-slate-400">{yr.position}</span>
                        </TableCell>
                        {Array.from({ length: 12 }, (_, i) => {
                          const mk = String(i + 1).padStart(2, '0');
                          const mData = yr.months?.[mk];
                          return (
                            <TableCell key={mk} className="text-right font-mono text-slate-200">
                              {mData ? mData.net_pay.toLocaleString() : <span className="text-slate-600">-</span>}
                            </TableCell>
                          );
                        })}
                        <TableCell className="text-right font-mono font-bold text-emerald-300">
                          {(yr.annualNet || 0).toLocaleString()}원
                        </TableCell>
                        <TableCell className="text-right font-mono font-bold text-blue-300">
                          {(yr.annualEmployerCost || 0).toLocaleString()}원
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
                {rows.length > 0 && (
                  <TableFooter className="bg-[#1a2740] border-t-2 border-slate-600 font-bold">
                    <TableRow className="hover:bg-transparent whitespace-nowrap">
                      <TableCell className="text-slate-100 font-bold sticky left-0 bg-[#1a2740] z-10 shadow-[2px_0_6px_rgba(0,0,0,0.35)]">합계</TableCell>
                      {Array.from({ length: 12 }, (_, i) => {
                        const mk = String(i + 1).padStart(2, '0');
                        const val = monthTotals.byMonth[mk] || 0;
                        return (
                          <TableCell key={mk} className="text-right font-mono text-slate-100">
                            {val > 0 ? val.toLocaleString() : '-'}
                          </TableCell>
                        );
                      })}
                      <TableCell className="text-right font-mono font-black text-emerald-300">
                        {monthTotals.totalNet.toLocaleString()}원
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-blue-300">
                        {monthTotals.totalEmployer.toLocaleString()}원
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
