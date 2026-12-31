'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Download, Loader2 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { getPayrollMonthlyDashboard, getPayrollYearlySummary } from '@/lib/actions/payroll';
import { PAY_TYPE_LABELS, PayrollDashboardRow } from '@/types/payroll';

interface PayrollExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultYearMonth: string;
}

export function PayrollExcelModal({ isOpen, onClose, defaultYearMonth }: PayrollExcelModalProps) {
  const [mode, setMode] = useState<'monthly' | 'yearly'>('monthly');
  const [year, setYear] = useState(() => defaultYearMonth.split('-')[0]);
  const [month, setMonth] = useState(() => defaultYearMonth.split('-')[1]);
  const [loading, setLoading] = useState(false);

  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 6 }, (_, i) => String(currentYear - i));
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

  const handleDownload = async () => {
    setLoading(true);
    try {
      const wb = XLSX.utils.book_new();

      if (mode === 'monthly') {
        const ym = `${year}-${month}`;
        const res = await getPayrollMonthlyDashboard(ym);
        if (!res.success || !res.data) {
          alert(res.error || '데이터 조회 실패');
          return;
        }

        const rows: PayrollDashboardRow[] = res.data.rows;

        // 1. 월별 급여 정산 시트
        const summaryRows = rows.map(({ teacher, config, record, liveTuition }) => {
          const snap = record.status === 'draft' ? liveTuition : record.tuition_snapshot || liveTuition;
          const tb = record.tax_breakdown || ({} as any);
          const allowancesTotal =
            (record.extra_allowances || []).reduce((s, a) => s + (Number(a.amount) || 0), 0) +
            (tb.gross_up_addition || 0);
          return {
            '정산월': ym,
            '강사명': teacher.name,
            '직위': teacher.position,
            '등급': record.grade_snapshot?.grade_name || '-',
            '지급방식': PAY_TYPE_LABELS[record.pay_type] || record.pay_type,
            '수납완료': `${snap.paid_count}/${snap.total_count}`,
            '총단위계': snap.total_unit,
            '초과단위': snap.excess_unit,
            '특수단위': snap.special_unit || 0,
            '담당수납액': snap.total_paid_revenue,
            '기본/일급': record.base_pay,
            '인센티브/비율급': record.incentive_pay,
            '특수수당': record.special_allowance_pay || 0,
            '추가수당': allowancesTotal,
            '세전총액': record.gross_pay,
            '국민연금': tb.national_pension || 0,
            '건강보험': tb.health_insurance || 0,
            '장기요양': tb.long_term_care || 0,
            '고용보험': tb.employment_insurance || 0,
            '소득세': (tb.income_tax || 0) + (tb.freelance_income_tax || 0),
            '지방소득세': (tb.local_income_tax || 0) + (tb.freelance_local_tax || 0),
            '총공제액': record.total_deductions,
            '실수령액': record.net_pay,
            '사업주4대보험': tb.employer_total || 0,
            '학원총인건비': record.employer_cost,
            '은행': config.bank_name || '',
            '계좌번호': config.bank_account || '',
            '지급일': record.paid_at || '',
            '비고': record.memo || '',
          };
        });

        const ws1 = XLSX.utils.json_to_sheet(summaryRows);
        ws1['!cols'] = Array(29).fill({ wch: 13 });
        XLSX.utils.book_append_sheet(wb, ws1, `${ym} 급여정산`);

        // 2. 담당학생 수납 연동 상세 시트
        const studentRows: any[] = [];
        rows.forEach(({ teacher, record, liveTuition }) => {
          const snap = record.status === 'draft' ? liveTuition : record.tuition_snapshot || liveTuition;
          (snap.students || []).forEach((s) => {
            studentRows.push({
              '강사명': teacher.name,
              '학생명': s.student_name,
              '특수학생': s.is_special_education ? '특수' : '',
              '소속학원': s.academy,
              '단위계': s.unit_for_teacher,
              '전체단위': s.total_student_unit,
              '안분율(%)': Math.round(s.allocation_ratio * 100),
              '기준수강료': s.base_amount,
              '실제수납액': s.paid_amount,
              '강사귀속액': s.allocated_paid_amount,
              '납부상태': s.payment_status === 'paid' ? '완납' : s.payment_status === 'partial' ? '부분납' : '미납',
            });
          });
        });

        if (studentRows.length > 0) {
          const ws2 = XLSX.utils.json_to_sheet(studentRows);
          ws2['!cols'] = Array(11).fill({ wch: 13 });
          XLSX.utils.book_append_sheet(wb, ws2, '담당학생 수납연동');
        }

        XLSX.writeFile(wb, `급여정산_${ym}.xlsx`);
      } else {
        const numYear = parseInt(year, 10);
        const res = await getPayrollYearlySummary(numYear);
        if (!res.success || !res.data) {
          alert(res.error || '연간 데이터 조회 실패');
          return;
        }

        const { rows, records } = res.data;
        const teacherNameMap = new Map<string, string>(rows.map((r: any) => [r.teacher_id, r.name]));

        // 1. 연간 강사별 실수령액 요약
        const yearlyRows = rows.map((r: any) => {
          const row: any = { '강사명': r.name, '직위': r.position };
          for (let m = 1; m <= 12; m++) {
            const mk = String(m).padStart(2, '0');
            row[`${m}월(실수령)`] = r.months[mk]?.net_pay || 0;
          }
          row['연간 세전합계'] = r.annualGross;
          row['연간 실수령합계'] = r.annualNet;
          row['연간 학원총인건비'] = r.annualEmployerCost;
          return row;
        });

        const ws1 = XLSX.utils.json_to_sheet(yearlyRows);
        ws1['!cols'] = [{ wch: 12 }, { wch: 10 }, ...Array(15).fill({ wch: 14 })];
        XLSX.utils.book_append_sheet(wb, ws1, `${numYear}년 인건비 요약`);

        // 2. 월별 전체 상세 시트
        const detailRows = (records || [])
          .sort((a: any, b: any) => a.year_month.localeCompare(b.year_month))
          .map((rec: any) => ({
            '정산월': rec.year_month,
            '강사명': teacherNameMap.get(rec.teacher_id) || rec.teacher_id,
            '지급방식': PAY_TYPE_LABELS[rec.pay_type as keyof typeof PAY_TYPE_LABELS] || rec.pay_type,
            '기본/일급': rec.base_pay || 0,
            '인센티브': rec.incentive_pay || 0,
            '특수수당': Number(rec.special_allowance_pay ?? rec.tuition_snapshot?.special_allowance_pay ?? 0),
            '세전총액': rec.gross_pay || 0,
            '총공제액': rec.total_deductions || 0,
            '실수령액': rec.net_pay || 0,
            '학원총인건비': rec.employer_cost || 0,
            '지급일': rec.paid_at || '',
          }));

        if (detailRows.length > 0) {
          const ws2 = XLSX.utils.json_to_sheet(detailRows);
          ws2['!cols'] = Array(11).fill({ wch: 14 });
          XLSX.utils.book_append_sheet(wb, ws2, `${numYear}년 월별 상세`);
        }

        XLSX.writeFile(wb, `연간_인건비_정산_${numYear}.xlsx`);
      }

      onClose();
    } catch (error) {
      console.error('Payroll excel export error:', error);
      alert('엑셀 파일 생성 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[95vw] max-w-md gap-0 rounded-xl bg-[#131d30] border-slate-600/80 text-slate-100 p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="bg-[#1a2740] px-4 sm:px-5 py-3.5 pr-10 text-left border-b border-slate-700">
          <DialogTitle className="text-base sm:text-lg font-bold text-slate-100">급여 · 인건비 엑셀 다운로드</DialogTitle>
          <DialogDescription className="text-slate-400 text-xs">
            월별 정산표(담당학생 수납 연동 포함) 또는 연도별 인건비 종합 내역을 다운로드합니다.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 p-5">
          <Tabs value={mode} onValueChange={(v: any) => setMode(v)}>
            <TabsList className="grid w-full grid-cols-2 bg-[#0e1726] border border-slate-700 p-1">
              <TabsTrigger value="monthly" className="data-[state=active]:bg-sky-600 data-[state=active]:text-white text-slate-300 font-bold text-xs">
                월별 다운로드
              </TabsTrigger>
              <TabsTrigger value="yearly" className="data-[state=active]:bg-sky-600 data-[state=active]:text-white text-slate-300 font-bold text-xs">
                연도별 다운로드
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-300">연도</Label>
              <Select value={year} onValueChange={setYear}>
                <SelectTrigger className="bg-[#0e1726] border-slate-600 text-slate-100 font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-[#162033] border-slate-600 text-slate-100">
                  {years.map((y) => (
                    <SelectItem key={y} value={y}>{y}년</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {mode === 'monthly' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-300">월</Label>
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger className="bg-[#0e1726] border-slate-600 text-slate-100 font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-[#162033] border-slate-600 text-slate-100">
                    {months.map((m) => (
                      <SelectItem key={m} value={m}>{Number(m)}월</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="flex-row justify-end px-4 sm:px-5 py-3 bg-[#1a2740] border-t border-slate-700 gap-2 sm:space-x-0">
          <Button variant="ghost" onClick={onClose} className="text-slate-300 hover:bg-slate-800">
            취소
          </Button>
          <Button
            onClick={handleDownload}
            disabled={loading}
            className="bg-cyan-600 hover:bg-cyan-500 text-white font-bold gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            엑셀 다운로드
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
