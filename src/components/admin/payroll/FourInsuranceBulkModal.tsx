'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  ManualInsuranceAmounts,
  PayrollDashboardRow,
  PayrollMonthlyRecord,
  PayrollSettings,
  PayrollTaxRates,
  TeacherPayrollConfig,
  WithholdingMode,
} from '@/types/payroll';
import { calculatePayrollTotals } from '@/lib/payroll-calculator';
import { saveBulkFourInsuranceRecords, savePayrollSettings } from '@/lib/actions/payroll';
import { useToast } from '@/hooks/use-toast';
import { Calculator, Loader2, Save, SlidersHorizontal } from 'lucide-react';
import { UnitInput } from './UnitInput';

interface FourInsuranceBulkModalProps {
  isOpen: boolean;
  onClose: () => void;
  yearMonth: string;
  rows: PayrollDashboardRow[];
  settings: PayrollSettings;
  onSaved: (nextSettings?: PayrollSettings) => void;
}

interface EditableInsuranceRow {
  teacherId: string;
  manualInsurance: ManualInsuranceAmounts;
  withholdingMode: WithholdingMode;
  withholdingValue: number;
}

function getInitialManual(row: PayrollDashboardRow): ManualInsuranceAmounts {
  const tb = row.record.tax_breakdown;
  if (tb && !tb.is_freelance_gross_up && tb.is_manual_insurance) {
    const ov = tb.manual_insurance_overrides;
    if (ov) {
      return {
        national_pension: ov.national_pension ?? null,
        health_insurance: ov.health_insurance ?? null,
        long_term_care: ov.long_term_care ?? null,
        employment_insurance: ov.employment_insurance ?? null,
        employer_total_override: null,
      };
    }
    return {
      national_pension: Number(tb.national_pension || 0),
      health_insurance: Number(tb.health_insurance || 0),
      long_term_care: Number(tb.long_term_care || 0),
      employment_insurance: Number(tb.employment_insurance || 0),
      employer_total_override: null,
    };
  }
  if (row.config.manual_insurance) {
    return {
      national_pension: row.config.manual_insurance.national_pension ?? null,
      health_insurance: row.config.manual_insurance.health_insurance ?? null,
      long_term_care: row.config.manual_insurance.long_term_care ?? null,
      employment_insurance: row.config.manual_insurance.employment_insurance ?? null,
      employer_total_override: null,
    };
  }
  return {
    national_pension: null,
    health_insurance: null,
    long_term_care: null,
    employment_insurance: null,
    employer_total_override: null,
  };
}

export function FourInsuranceBulkModal({
  isOpen,
  onClose,
  yearMonth,
  rows,
  settings,
  onSaved,
}: FourInsuranceBulkModalProps) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [draftTaxRates, setDraftTaxRates] = useState<PayrollTaxRates>(settings.tax_rates);

  const targetRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          !r.record.tax_breakdown?.is_freelance_gross_up &&
          !(Number(r.record.tax_breakdown?.freelance_income_tax || 0) > 0) &&
          r.config.tax_type === 'four_insurance'
      ),
    [rows]
  );

  const [draftMap, setDraftMap] = useState<Record<string, EditableInsuranceRow>>({});

  useEffect(() => {
    if (!isOpen) return;
    setDraftTaxRates(JSON.parse(JSON.stringify(settings.tax_rates)));
    const init: Record<string, EditableInsuranceRow> = {};
    targetRows.forEach((r) => {
      init[r.teacher.id] = {
        teacherId: r.teacher.id,
        manualInsurance: getInitialManual(r),
        withholdingMode: r.record.withholding_mode || r.config.withholding_mode || 'percent',
        withholdingValue: r.record.withholding_value ?? r.config.withholding_value ?? 0,
      };
    });
    setDraftMap(init);
  }, [isOpen, targetRows, settings.tax_rates]);

  const updateInsuranceField = (
    teacherId: string,
    field: 'national_pension' | 'health_insurance' | 'long_term_care' | 'employment_insurance',
    value: number | null
  ) => {
    setDraftMap((prev) => {
      const cur = prev[teacherId];
      if (!cur) return prev;
      return {
        ...prev,
        [teacherId]: {
          ...cur,
          manualInsurance: {
            ...cur.manualInsurance,
            [field]: value,
            employer_total_override: null,
          },
        },
      };
    });
  };

  // 근로소득세 칸을 직접 입력하면 금액 모드로 반영하고, 칸을 비우면 상단 기본 요율(%) 모드로 복원
  const handleIncomeTaxInput = (teacherId: string, rawVal: string) => {
    setDraftMap((prev) => {
      const cur = prev[teacherId];
      if (!cur) return prev;
      if (rawVal === '') {
        return {
          ...prev,
          [teacherId]: {
            ...cur,
            withholdingMode: 'percent',
            withholdingValue: 0,
          },
        };
      }
      return {
        ...prev,
        [teacherId]: {
          ...cur,
          withholdingMode: 'amount',
          withholdingValue: Math.max(0, Math.round(Number(rawVal) || 0)),
        },
      };
    });
  };

  // 전체 강사의 수동 입력값을 초기화하고 1번 카드의 법정 요율(%) 기준으로 일괄 재계산
  const handleResetAllToRates = () => {
    const next: Record<string, EditableInsuranceRow> = {};
    targetRows.forEach((r) => {
      next[r.teacher.id] = {
        teacherId: r.teacher.id,
        manualInsurance: {
          national_pension: null,
          health_insurance: null,
          long_term_care: null,
          employment_insurance: null,
          employer_total_override: null,
        },
        withholdingMode: 'percent',
        withholdingValue: 0,
      };
    });
    setDraftMap(next);
    toast({
      title: '전체 법정요율 계산 적용',
      description: '1번 법정 요율(%) 기준으로 전체 강사의 4대보험·근로소득세가 재계산되었습니다.',
    });
  };

  const computedRows = useMemo(() => {
    return targetRows.map((row) => {
      const edit = draftMap[row.teacher.id] || {
        teacherId: row.teacher.id,
        manualInsurance: getInitialManual(row),
        withholdingMode: row.record.withholding_mode || 'percent',
        withholdingValue: row.record.withholding_value || 0,
      };
      const rec = row.record;
      const calc = calculatePayrollTotals({
        basePay: rec.base_pay || 0,
        incentivePay: rec.incentive_pay || 0,
        specialAllowancePay: rec.special_allowance_pay || 0,
        extraAllowances: rec.extra_allowances || [],
        extraDeductions: rec.extra_deductions || [],
        taxType: 'four_insurance',
        taxRates: draftTaxRates,
        withholdingMode: edit.withholdingMode,
        withholdingValue: edit.withholdingValue,
        manualInsurance: edit.manualInsurance,
      });
      return { row, edit, calc };
    });
  }, [targetRows, draftMap, draftTaxRates]);

  const summary = useMemo(() => {
    return computedRows.reduce(
      (acc, { calc }) => {
        const tb = calc.taxBreakdown;
        acc.np += tb.national_pension;
        acc.hi += tb.health_insurance;
        acc.ltc += tb.long_term_care;
        acc.ei += tb.employment_insurance;
        acc.incomeTax += tb.income_tax;
        acc.employer += tb.employer_total;
        return acc;
      },
      { np: 0, hi: 0, ltc: 0, ei: 0, incomeTax: 0, employer: 0 }
    );
  }, [computedRows]);

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      const nextSettings: PayrollSettings = {
        ...settings,
        tax_rates: draftTaxRates,
      };

      const payload = computedRows.map(({ row, edit, calc }) => {
        const cleanManual: ManualInsuranceAmounts = {
          ...edit.manualInsurance,
          employer_total_override: null,
        };
        const nextConfig: TeacherPayrollConfig = {
          ...row.config,
          teacher_id: row.teacher.id,
          tax_type: 'four_insurance',
          manual_insurance: cleanManual,
          withholding_mode: edit.withholdingMode,
          withholding_value: edit.withholdingValue,
        };
        const nextRecord: PayrollMonthlyRecord = {
          ...row.record,
          teacher_id: row.teacher.id,
          year_month: yearMonth,
          status: 'confirmed',
          withholding_mode: edit.withholdingMode,
          withholding_value: edit.withholdingValue,
          tax_breakdown: calc.taxBreakdown,
          gross_pay: calc.grossPay,
          total_deductions: calc.totalDeductions,
          net_pay: calc.netPay,
          employer_cost: calc.employerCost,
        };
        return { config: nextConfig, record: nextRecord };
      });

      const [settingsRes, bulkRes] = await Promise.all([
        savePayrollSettings(nextSettings),
        payload.length > 0 ? saveBulkFourInsuranceRecords(payload) : Promise.resolve({ success: true, error: undefined }),
      ]);

      if (settingsRes.success && bulkRes.success) {
        toast({
          title: '공제 설정 저장 완료',
          description: `법정 요율 및 ${yearMonth} 공제 내역이 반영되었습니다.`,
        });
        onSaved(nextSettings);
        onClose();
      } else {
        toast({
          title: '저장 실패',
          description: settingsRes.error || bulkRes.error || '저장 중 오류가 발생했습니다.',
          variant: 'destructive',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[96vw] max-w-5xl max-h-[92vh] flex flex-col gap-0 rounded-xl bg-[#131d30] border-slate-600/80 text-slate-100 p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="shrink-0 bg-[#1a2740] px-4 sm:px-5 py-3.5 pr-10 text-left border-b border-slate-700">
          <DialogTitle className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-cyan-400 shrink-0" />
            <span>공제 설정 ({yearMonth})</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3.5 sm:space-y-4">
          {/* 1. 4대보험 및 원천징수 법정 요율 (%) */}
          <section className="bg-[#1a263c] border border-slate-700 rounded-xl p-3.5 sm:p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-100 pb-2 border-b border-slate-700">
              1. 4대보험 및 원천징수 법정 요율 (%)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-2.5">
              {[
                { key: 'national_pension', label: '국민연금 (근로자 %)' },
                { key: 'health_insurance', label: '건강보험 (근로자 %)' },
                { key: 'long_term_care', label: '장기요양 (건보료의 %)' },
                { key: 'employment_insurance', label: '고용보험 (근로자 %)' },
                { key: 'employer_accident', label: '산재보험 (사업주 %)' },
                { key: 'income_tax_rate', label: '근로소득세 기본 (%)' },
                { key: 'freelance_tax', label: '프리랜서 원천징수 (%)' },
              ].map((item) => (
                <div key={item.key} className="bg-[#121b2c] border border-slate-700 rounded-lg p-2.5 space-y-1">
                  <Label className="text-[11px] text-slate-300 block truncate" title={item.label}>
                    {item.label}
                  </Label>
                  <UnitInput
                    unit="%"
                    step="0.005"
                    value={(draftTaxRates as any)[item.key] ?? 0}
                    onChange={(e) =>
                      setDraftTaxRates((p) => ({
                        ...p,
                        [item.key]: Number(e.target.value) || 0,
                      }))
                    }
                    wrapperClassName="w-full"
                    className="h-8 text-xs"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* 2. 강사별 당월 4대보험 · 근로소득세 공제 금액 입력표 */}
          <section className="bg-[#1a263c] border border-slate-700 rounded-xl p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-700">
              <div>
                <h3 className="text-sm font-bold text-slate-100">
                  2. 강사별 4대보험 · 근로소득세 입력표 ({yearMonth})
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  기본 요율(%)로 자동 계산되며, 공단 고지서 금액으로 직접 수정할 수 있습니다.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={computedRows.length === 0}
                onClick={handleResetAllToRates}
                className="border-cyan-500/40 bg-[#0e1726] text-cyan-300 hover:bg-cyan-500/15 hover:text-cyan-200 h-8 text-xs font-semibold gap-1.5 shrink-0"
              >
                <Calculator className="w-3.5 h-3.5" />
                전체 법정요율 계산
              </Button>
            </div>

            {computedRows.length === 0 ? (
              <div className="text-center py-10 text-sm text-slate-400 bg-[#111a2b] rounded-xl border border-slate-700">
                세금 방식이 &apos;4대보험 + 원천징수&apos;로 설정된 강사가 없습니다.
              </div>
            ) : (
              <>
                {/* 모바일 전용 (< 768px): 좌우 스크롤 없는 강사별 2열 카드 입력뷰 */}
                <div className="md:hidden space-y-2.5">
                  {computedRows.map(({ row, edit, calc }) => {
                    const { teacher } = row;
                    const tb = calc.taxBreakdown;
                    return (
                      <div
                        key={teacher.id}
                        className="rounded-xl border border-slate-700 bg-[#111a2b] p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                          <div className="font-bold text-sm text-slate-100">
                            {teacher.name}{' '}
                            <span className="text-xs font-normal text-slate-400">{teacher.position}</span>
                          </div>
                          <div className="text-[11px] text-blue-200">
                            사업주 부담{' '}
                            <span className="font-mono font-bold">{tb.employer_total.toLocaleString()}원</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] text-slate-300">국민연금</Label>
                            <UnitInput
                              unit="원"
                              placeholder="0"
                              value={
                                edit.manualInsurance.national_pension !== null &&
                                edit.manualInsurance.national_pension !== undefined
                                  ? edit.manualInsurance.national_pension
                                  : tb.national_pension || ''
                              }
                              onChange={(e) =>
                                updateInsuranceField(
                                  teacher.id,
                                  'national_pension',
                                  e.target.value === '' ? null : Number(e.target.value) || 0
                                )
                              }
                              className="h-8 text-xs text-rose-300"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[11px] text-slate-300">건강보험</Label>
                            <UnitInput
                              unit="원"
                              placeholder="0"
                              value={
                                edit.manualInsurance.health_insurance !== null &&
                                edit.manualInsurance.health_insurance !== undefined
                                  ? edit.manualInsurance.health_insurance
                                  : tb.health_insurance || ''
                              }
                              onChange={(e) =>
                                updateInsuranceField(
                                  teacher.id,
                                  'health_insurance',
                                  e.target.value === '' ? null : Number(e.target.value) || 0
                                )
                              }
                              className="h-8 text-xs text-rose-300"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[11px] text-slate-300">장기요양</Label>
                            <UnitInput
                              unit="원"
                              placeholder="0"
                              value={
                                edit.manualInsurance.long_term_care !== null &&
                                edit.manualInsurance.long_term_care !== undefined
                                  ? edit.manualInsurance.long_term_care
                                  : tb.long_term_care || ''
                              }
                              onChange={(e) =>
                                updateInsuranceField(
                                  teacher.id,
                                  'long_term_care',
                                  e.target.value === '' ? null : Number(e.target.value) || 0
                                )
                              }
                              className="h-8 text-xs text-rose-300"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="text-[11px] text-slate-300">고용보험</Label>
                            <UnitInput
                              unit="원"
                              placeholder="0"
                              value={
                                edit.manualInsurance.employment_insurance !== null &&
                                edit.manualInsurance.employment_insurance !== undefined
                                  ? edit.manualInsurance.employment_insurance
                                  : tb.employment_insurance || ''
                              }
                              onChange={(e) =>
                                updateInsuranceField(
                                  teacher.id,
                                  'employment_insurance',
                                  e.target.value === '' ? null : Number(e.target.value) || 0
                                )
                              }
                              className="h-8 text-xs text-rose-300"
                            />
                          </div>

                          <div className="col-span-2 space-y-1">
                            <Label className="text-[11px] text-slate-300">
                              근로소득세 <span className="text-slate-400">(지방소득세 10% 자동 반영)</span>
                            </Label>
                            <UnitInput
                              unit="원"
                              placeholder="0"
                              value={tb.income_tax || ''}
                              onChange={(e) => handleIncomeTaxInput(teacher.id, e.target.value)}
                              className="h-8 text-xs text-rose-200"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <div className="rounded-xl border border-slate-600 bg-[#162136] p-3 text-xs space-y-1.5">
                    <div className="font-bold text-slate-100 pb-1 border-b border-slate-700">
                      합계 ({computedRows.length}명)
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-400">국민연금</span>
                        <span className="font-mono font-semibold text-rose-300">{summary.np.toLocaleString()}원</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">건강보험</span>
                        <span className="font-mono font-semibold text-rose-300">{summary.hi.toLocaleString()}원</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">장기요양</span>
                        <span className="font-mono font-semibold text-rose-300">{summary.ltc.toLocaleString()}원</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">고용보험</span>
                        <span className="font-mono font-semibold text-rose-300">{summary.ei.toLocaleString()}원</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">근로소득세</span>
                        <span className="font-mono font-semibold text-rose-200">{summary.incomeTax.toLocaleString()}원</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-blue-200">사업주 부담</span>
                        <span className="font-mono font-bold text-blue-200">{summary.employer.toLocaleString()}원</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 태블릿·PC (≥ 768px): 1줄 수평 정렬 엑셀형 입력표 */}
                <div className="hidden md:block rounded-xl border border-slate-700 bg-[#111a2b] overflow-x-auto">
                  <Table className="text-xs">
                    <TableHeader className="bg-[#162136] border-b border-slate-700">
                      <TableRow className="hover:bg-transparent whitespace-nowrap">
                        <TableHead className="text-slate-200 font-semibold sticky left-0 bg-[#162136] z-10 shadow-[2px_0_6px_rgba(0,0,0,0.35)] px-3">
                          성명
                        </TableHead>
                        <TableHead className="text-slate-200 font-semibold text-right min-w-[108px] lg:min-w-[116px]">국민연금</TableHead>
                        <TableHead className="text-slate-200 font-semibold text-right min-w-[108px] lg:min-w-[116px]">건강보험</TableHead>
                        <TableHead className="text-slate-200 font-semibold text-right min-w-[108px] lg:min-w-[116px]">장기요양</TableHead>
                        <TableHead className="text-slate-200 font-semibold text-right min-w-[108px] lg:min-w-[116px]">고용보험</TableHead>
                        <TableHead className="text-slate-200 font-semibold text-right min-w-[108px] lg:min-w-[116px]">근로소득세</TableHead>
                        <TableHead className="text-blue-200 font-semibold text-right whitespace-nowrap pr-3">
                          사업주 부담
                        </TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {computedRows.map(({ row, edit, calc }) => {
                        const { teacher } = row;
                        const tb = calc.taxBreakdown;

                        return (
                          <TableRow key={teacher.id} className="border-slate-800 hover:bg-slate-800/40 whitespace-nowrap">
                            <TableCell className="sticky left-0 bg-[#111a2b] border-r border-slate-800 z-10 shadow-[2px_0_6px_rgba(0,0,0,0.35)] py-2 px-3">
                              <div className="font-bold text-slate-100">
                                {teacher.name}{' '}
                                <span className="text-[11px] font-normal text-slate-400">{teacher.position}</span>
                              </div>
                            </TableCell>

                            <TableCell className="p-1.5 align-middle">
                              <UnitInput
                                unit="원"
                                placeholder="0"
                                value={
                                  edit.manualInsurance.national_pension !== null &&
                                  edit.manualInsurance.national_pension !== undefined
                                    ? edit.manualInsurance.national_pension
                                    : tb.national_pension || ''
                                }
                                onChange={(e) =>
                                  updateInsuranceField(
                                    teacher.id,
                                    'national_pension',
                                    e.target.value === '' ? null : Number(e.target.value) || 0
                                  )
                                }
                                className="h-8 text-xs text-rose-300"
                              />
                            </TableCell>

                            <TableCell className="p-1.5 align-middle">
                              <UnitInput
                                unit="원"
                                placeholder="0"
                                value={
                                  edit.manualInsurance.health_insurance !== null &&
                                  edit.manualInsurance.health_insurance !== undefined
                                    ? edit.manualInsurance.health_insurance
                                    : tb.health_insurance || ''
                                }
                                onChange={(e) =>
                                  updateInsuranceField(
                                    teacher.id,
                                    'health_insurance',
                                    e.target.value === '' ? null : Number(e.target.value) || 0
                                  )
                                }
                                className="h-8 text-xs text-rose-300"
                              />
                            </TableCell>

                            <TableCell className="p-1.5 align-middle">
                              <UnitInput
                                unit="원"
                                placeholder="0"
                                value={
                                  edit.manualInsurance.long_term_care !== null &&
                                  edit.manualInsurance.long_term_care !== undefined
                                    ? edit.manualInsurance.long_term_care
                                    : tb.long_term_care || ''
                                }
                                onChange={(e) =>
                                  updateInsuranceField(
                                    teacher.id,
                                    'long_term_care',
                                    e.target.value === '' ? null : Number(e.target.value) || 0
                                  )
                                }
                                className="h-8 text-xs text-rose-300"
                              />
                            </TableCell>

                            <TableCell className="p-1.5 align-middle">
                              <UnitInput
                                unit="원"
                                placeholder="0"
                                value={
                                  edit.manualInsurance.employment_insurance !== null &&
                                  edit.manualInsurance.employment_insurance !== undefined
                                    ? edit.manualInsurance.employment_insurance
                                    : tb.employment_insurance || ''
                                }
                                onChange={(e) =>
                                  updateInsuranceField(
                                    teacher.id,
                                    'employment_insurance',
                                    e.target.value === '' ? null : Number(e.target.value) || 0
                                  )
                                }
                                className="h-8 text-xs text-rose-300"
                              />
                            </TableCell>

                            <TableCell className="p-1.5 align-middle">
                              <UnitInput
                                unit="원"
                                placeholder="0"
                                value={tb.income_tax || ''}
                                onChange={(e) => handleIncomeTaxInput(teacher.id, e.target.value)}
                                title={`지방소득세(10%) ${tb.local_income_tax.toLocaleString()}원 별도 자동 반영`}
                                className="h-8 text-xs text-rose-200"
                              />
                            </TableCell>

                            <TableCell className="p-1.5 pr-3 align-middle text-right font-mono font-bold text-blue-200">
                              {tb.employer_total.toLocaleString()}원
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>

                    <TableFooter className="bg-[#162136] border-t-2 border-slate-600 font-bold">
                      <TableRow className="hover:bg-transparent whitespace-nowrap">
                        <TableCell className="sticky left-0 bg-[#162136] z-10 shadow-[2px_0_6px_rgba(0,0,0,0.35)] text-slate-100 px-3">
                          합계 ({computedRows.length}명)
                        </TableCell>
                        <TableCell className="text-right font-mono text-rose-300 pr-3">
                          {summary.np.toLocaleString()}원
                        </TableCell>
                        <TableCell className="text-right font-mono text-rose-300 pr-3">
                          {summary.hi.toLocaleString()}원
                        </TableCell>
                        <TableCell className="text-right font-mono text-rose-300 pr-3">
                          {summary.ltc.toLocaleString()}원
                        </TableCell>
                        <TableCell className="text-right font-mono text-rose-300 pr-3">
                          {summary.ei.toLocaleString()}원
                        </TableCell>
                        <TableCell className="text-right font-mono text-rose-200 pr-3">
                          {summary.incomeTax.toLocaleString()}원
                        </TableCell>
                        <TableCell className="text-right font-mono text-blue-200 pr-3">
                          {summary.employer.toLocaleString()}원
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              </>
            )}
          </section>
        </div>

        <DialogFooter className="shrink-0 flex-row justify-end px-4 sm:px-5 py-3 bg-[#1a2740] border-t border-slate-700 gap-2 sm:space-x-0">
          <Button variant="ghost" onClick={onClose} className="text-slate-300 hover:bg-slate-800">
            취소
          </Button>
          <Button
            onClick={handleSaveAll}
            disabled={saving}
            className="bg-cyan-600 hover:bg-cyan-500 text-white font-bold gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
