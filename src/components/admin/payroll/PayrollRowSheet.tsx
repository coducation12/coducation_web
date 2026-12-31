'use client';

import { useState, useMemo, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  ALLOWANCE_PRESETS,
  AllowanceItem,
  CalcMode,
  DEDUCTION_PRESETS,
  DeductionItem,
  ManualInsuranceAmounts,
  PayrollDashboardRow,
  PayrollMonthlyRecord,
  PayrollSettings,
  PayType,
  SalaryBaseMode,
  TaxType,
  TeacherPayrollConfig,
  WithholdingMode,
} from '@/types/payroll';
import {
  calculateHourlyBaseSalary,
  calculateIncentivePay,
  calculatePayrollTotals,
  calculateSpecialAllowancePay,
  calculateYearsOfService,
  formatHourlyFormulaText,
  formatIncentiveFormulaText,
  formatSpecialFormulaText,
  resolveDefaultPaidAt,
} from '@/lib/payroll-calculator';
import { saveMonthlyPayrollRecord, saveTeacherPayrollConfig } from '@/lib/actions/payroll';
import { useToast } from '@/hooks/use-toast';
import { Plus, Trash2, RefreshCw, Save } from 'lucide-react';
import { UnitInput } from './UnitInput';

function extractInitialManualInsurance(r: PayrollDashboardRow): ManualInsuranceAmounts {
  const tb = r.record.tax_breakdown;
  if (tb && !tb.is_freelance_gross_up && tb.is_manual_insurance) {
    const ov = tb.manual_insurance_overrides;
    if (ov) {
      return {
        national_pension: ov.national_pension ?? null,
        health_insurance: ov.health_insurance ?? null,
        long_term_care: ov.long_term_care ?? null,
        employment_insurance: ov.employment_insurance ?? null,
        employer_total_override: ov.employer_total_override ?? tb.employer_total_override ?? null,
      };
    }
    return {
      national_pension: Number(tb.national_pension || 0),
      health_insurance: Number(tb.health_insurance || 0),
      long_term_care: Number(tb.long_term_care || 0),
      employment_insurance: Number(tb.employment_insurance || 0),
      employer_total_override: tb.employer_total_override ?? null,
    };
  }
  if (r.config.manual_insurance) {
    return {
      national_pension: r.config.manual_insurance.national_pension ?? null,
      health_insurance: r.config.manual_insurance.health_insurance ?? null,
      long_term_care: r.config.manual_insurance.long_term_care ?? null,
      employment_insurance: r.config.manual_insurance.employment_insurance ?? null,
      employer_total_override: r.config.manual_insurance.employer_total_override ?? null,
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

interface PayrollRowSheetProps {
  row: PayrollDashboardRow;
  settings: PayrollSettings;
  yearMonth: string;
  onSaved: () => void;
}

const inputCls =
  'h-9 bg-[#0e1726] border-slate-600/80 text-slate-100 placeholder:text-slate-500 focus-visible:ring-1 focus-visible:ring-cyan-400 focus-visible:border-cyan-400';
const triggerCls =
  '!h-9 w-full bg-[#0e1726] border-slate-600/80 text-slate-100 focus:ring-1 focus:ring-cyan-400 focus:border-cyan-400 text-xs';

export function PayrollRowSheet({
  row,
  settings,
  yearMonth,
  onSaved,
}: PayrollRowSheetProps) {
  const { toast } = useToast();
  const { teacher, record } = row;
  const teacherTitle = `${teacher.name} ${teacher.position || '강사'}`;

  // 계약 설정 상태
  const [hireDate, setHireDate] = useState<string>(row.config.hire_date || '');
  const [gradeId, setGradeId] = useState<string>(row.config.grade_id || '');
  const [payType, setPayType] = useState<PayType>(record.pay_type || row.config.pay_type || 'salary_incentive');
  const [salaryBaseMode, setSalaryBaseMode] = useState<SalaryBaseMode>(
    (record.pay_type || row.config.pay_type) === 'salary_hourly'
      ? 'hourly'
      : record.grade_snapshot?.hourly_breakdown?.is_hourly
        ? 'hourly'
        : row.config.salary_base_mode || 'fixed'
  );
  const [weeklyHours, setWeeklyHours] = useState<number>(
    record.grade_snapshot?.hourly_breakdown?.daily_hours ??
      (record.grade_snapshot?.hourly_breakdown?.weekly_hours
        ? Math.round((record.grade_snapshot.hourly_breakdown.weekly_hours / 5) * 10) / 10
        : row.config.weekly_hours ?? 0)
  );
  const [hourlyWageOverride, setHourlyWageOverride] = useState<number | null>(
    row.config.hourly_wage_override ?? null
  );
  const [baseUnitOverride, setBaseUnitOverride] = useState<number | null>(
    row.config.base_unit_override ?? null
  );
  const [rateOverride, setRateOverride] = useState<number | null>(
    row.config.pay_type === 'freelance_ratio'
      ? row.config.revenue_ratio && row.config.revenue_ratio > 0
        ? row.config.revenue_ratio
        : null
      : row.config.incentive_rate_override ?? null
  );
  const [dailyRate, setDailyRate] = useState<number>(row.config.daily_rate || 0);
  const [taxType, setTaxType] = useState<TaxType>(
    record.tax_breakdown?.is_freelance_gross_up
      ? 'freelance_33_employer'
      : row.config.tax_type || 'four_insurance'
  );
  const [bankName, setBankName] = useState<string>(row.config.bank_name || '');
  const [bankAccount, setBankAccount] = useState<string>(row.config.bank_account || '');

  // 당월 정산 상태
  const [workDays, setWorkDays] = useState<number>(record.work_days || 0);
  const [basePay, setBasePay] = useState<number>(record.base_pay || row.config.base_salary || 0);
  const [incentivePay, setIncentivePay] = useState<number>(record.incentive_pay || 0);
  const [specialAllowancePay, setSpecialAllowancePay] = useState<number>(
    record.special_allowance_pay ??
      record.tuition_snapshot?.special_allowance_pay ??
      row.liveTuition.special_allowance_pay ??
      0
  );
  const [extraAllowances, setExtraAllowances] = useState<AllowanceItem[]>(() =>
    JSON.parse(JSON.stringify(record.extra_allowances || []))
  );
  const [extraDeductions, setExtraDeductions] = useState<DeductionItem[]>(() =>
    JSON.parse(JSON.stringify(record.extra_deductions || []))
  );
  const [withholdingMode, setWithholdingMode] = useState<WithholdingMode>(
    record.withholding_mode || row.config.withholding_mode || 'percent'
  );
  const [withholdingValue, setWithholdingValue] = useState<number>(
    record.withholding_value ?? row.config.withholding_value ?? 0
  );
  const [manualInsurance, setManualInsurance] = useState<ManualInsuranceAmounts>(() =>
    extractInitialManualInsurance(row)
  );
  const [paidAt, setPaidAt] = useState<string>(
    record.paid_at || resolveDefaultPaidAt(yearMonth, settings)
  );
  const [memo, setMemo] = useState<string>(record.memo || '');
  const [tuitionSnap, setTuitionSnap] = useState(
    record.id ? record.tuition_snapshot || row.liveTuition : row.liveTuition
  );

  const [saving, setSaving] = useState(false);

  // row 변경 시 초기화
  useEffect(() => {
    const nextPayType = row.record.pay_type || row.config.pay_type || 'salary_incentive';
    setHireDate(row.config.hire_date || '');
    setGradeId(row.config.grade_id || '');
    setPayType(nextPayType);
    setSalaryBaseMode(
      nextPayType === 'salary_hourly'
        ? 'hourly'
        : row.record.grade_snapshot?.hourly_breakdown?.is_hourly
          ? 'hourly'
          : row.config.salary_base_mode || 'fixed'
    );
    setWeeklyHours(
      row.record.grade_snapshot?.hourly_breakdown?.daily_hours ??
        (row.record.grade_snapshot?.hourly_breakdown?.weekly_hours
          ? Math.round((row.record.grade_snapshot.hourly_breakdown.weekly_hours / 5) * 10) / 10
          : row.config.weekly_hours ?? 0)
    );
    setHourlyWageOverride(row.config.hourly_wage_override ?? null);
    setBaseUnitOverride(row.config.base_unit_override ?? null);
    setRateOverride(
      row.config.pay_type === 'freelance_ratio'
        ? row.config.revenue_ratio && row.config.revenue_ratio > 0
          ? row.config.revenue_ratio
          : null
        : row.config.incentive_rate_override ?? null
    );
    setDailyRate(row.config.daily_rate || 0);
    setTaxType(
      row.record.tax_breakdown?.is_freelance_gross_up
        ? 'freelance_33_employer'
        : row.config.tax_type || 'four_insurance'
    );
    setBankName(row.config.bank_name || '');
    setBankAccount(row.config.bank_account || '');
    setWorkDays(row.record.work_days || 0);
    setBasePay(row.record.base_pay || row.config.base_salary || 0);
    setIncentivePay(row.record.incentive_pay || 0);
    setSpecialAllowancePay(
      row.record.special_allowance_pay ??
        row.record.tuition_snapshot?.special_allowance_pay ??
        row.liveTuition.special_allowance_pay ??
        0
    );
    setExtraAllowances(JSON.parse(JSON.stringify(row.record.extra_allowances || [])));
    setExtraDeductions(JSON.parse(JSON.stringify(row.record.extra_deductions || [])));
    setWithholdingMode(row.record.withholding_mode || row.config.withholding_mode || 'percent');
    setWithholdingValue(row.record.withholding_value ?? row.config.withholding_value ?? 0);
    setManualInsurance(extractInitialManualInsurance(row));
    setPaidAt(row.record.paid_at || resolveDefaultPaidAt(yearMonth, settings));
    setMemo(row.record.memo || '');
    setTuitionSnap(row.record.id ? row.record.tuition_snapshot || row.liveTuition : row.liveTuition);
  }, [row, yearMonth]);

  useEffect(() => {
    if (!row.record.paid_at) {
      setPaidAt(resolveDefaultPaidAt(yearMonth, settings));
    }
  }, [row.record.paid_at, yearMonth, settings.default_pay_day, settings.pay_day_type]);

  const yearsOfService = useMemo(() => calculateYearsOfService(hireDate || null, yearMonth), [hireDate, yearMonth]);
  const selectedGrade = useMemo(() => settings.grades.find((g) => g.id === gradeId) || null, [settings.grades, gradeId]);

  // 프리랜서 비율제는 항상 실수납액('individual') 기준, 월급+인센티브는 기준표 설정(초과기준·등급비율) 100% 자동 반영
  const effectiveCalcMode: CalcMode =
    payType === 'freelance_ratio' ? 'individual' : settings.default_calc_mode || 'individual';
  const effectiveUnifiedFee = settings.unified_unit_fee ?? 180000;
  const effectiveBaseUnit = settings.default_base_unit ?? 15;
  const effectiveRate =
    payType === 'salary_incentive'
      ? selectedGrade?.incentive_rate ?? 0
      : rateOverride !== null
        ? rateOverride
        : selectedGrade?.incentive_rate ?? 0;
  const effectiveHourlyWage =
    hourlyWageOverride !== null && hourlyWageOverride > 0
      ? hourlyWageOverride
      : settings.base_hourly_wage ?? 10320;
  const effectiveSpecialUnitFee = settings.special_student_allowance ?? 10000;

  const isHourlyBase =
    payType === 'salary_hourly' || (payType === 'salary_incentive' && salaryBaseMode === 'hourly');
  const hasIncentive = payType === 'salary_incentive' || payType === 'freelance_ratio';

  const hourlyBreakdown = useMemo(() => {
    if (!isHourlyBase) return null;
    return calculateHourlyBaseSalary(effectiveHourlyWage, weeklyHours);
  }, [isHourlyBase, effectiveHourlyWage, weeklyHours]);

  const activeSnap = useMemo(() => {
    const excess = Math.max(0, Math.round((tuitionSnap.total_unit - effectiveBaseUnit) * 100) / 100);
    return {
      ...tuitionSnap,
      base_unit: effectiveBaseUnit,
      excess_unit: excess,
      unified_unit_fee: effectiveUnifiedFee,
      applied_rate: effectiveRate,
      special_unit_allowance: effectiveSpecialUnitFee,
    };
  }, [tuitionSnap, effectiveBaseUnit, effectiveUnifiedFee, effectiveRate, effectiveSpecialUnitFee]);

  // 기준표(settings) 변경 시 미저장 행은 자동으로 최신 기준값 반영
  useEffect(() => {
    if (row.record.id) return;
    if (hasIncentive) {
      setIncentivePay(calculateIncentivePay(payType, effectiveCalcMode, activeSnap));
    } else {
      setIncentivePay(0);
    }
    setSpecialAllowancePay(
      calculateSpecialAllowancePay(activeSnap.special_unit || 0, effectiveSpecialUnitFee)
    );
    if (isHourlyBase) {
      setBasePay(calculateHourlyBaseSalary(effectiveHourlyWage, weeklyHours).total_base_pay);
    }
  }, [
    row.record.id,
    settings,
    hasIncentive,
    payType,
    effectiveCalcMode,
    activeSnap,
    effectiveSpecialUnitFee,
    isHourlyBase,
    effectiveHourlyWage,
    weeklyHours,
  ]);

  const computed = useMemo(() => {
    return calculatePayrollTotals({
      basePay,
      incentivePay,
      specialAllowancePay,
      extraAllowances,
      extraDeductions,
      taxType,
      taxRates: settings.tax_rates,
      withholdingMode,
      withholdingValue,
      manualInsurance: taxType === 'four_insurance' ? manualInsurance : null,
    });
  }, [
    basePay,
    incentivePay,
    specialAllowancePay,
    extraAllowances,
    extraDeductions,
    taxType,
    settings.tax_rates,
    withholdingMode,
    withholdingValue,
    manualInsurance,
  ]);

  const recalcIncentive = (
    nextPayType: PayType = payType,
    nextBaseUnit: number = effectiveBaseUnit,
    nextRate: number = effectiveRate,
    nextSnap = tuitionSnap
  ) => {
    if (nextPayType !== 'salary_incentive' && nextPayType !== 'freelance_ratio') {
      setIncentivePay(0);
      return;
    }
    const modeForCalc: CalcMode = nextPayType === 'freelance_ratio' ? 'individual' : effectiveCalcMode;
    const excess = Math.max(0, Math.round((nextSnap.total_unit - nextBaseUnit) * 100) / 100);
    const auto = calculateIncentivePay(nextPayType, modeForCalc, {
      ...nextSnap,
      base_unit: nextBaseUnit,
      excess_unit: excess,
      unified_unit_fee: effectiveUnifiedFee,
      applied_rate: nextRate,
    });
    setIncentivePay(auto);
  };

  const handlePayTypeChange = (nextType: PayType) => {
    setPayType(nextType);
    const isFreelance = nextType === 'freelance_daily' || nextType === 'freelance_ratio';
    setTaxType((prev) => {
      if (!isFreelance) return 'four_insurance';
      return prev === 'freelance_33_employer' ? 'freelance_33_employer' : 'freelance_33';
    });

    if (nextType === 'freelance_daily') {
      const days = workDays || row.suggestedWorkDays || 0;
      setWorkDays(days);
      setBasePay(Math.round(dailyRate * days));
      setIncentivePay(0);
    } else if (nextType === 'freelance_ratio') {
      setBasePay(0);
      recalcIncentive(nextType);
    } else if (nextType === 'salary_hourly') {
      setSalaryBaseMode('hourly');
      setBasePay(calculateHourlyBaseSalary(effectiveHourlyWage, weeklyHours).total_base_pay);
      setIncentivePay(0);
    } else if (nextType === 'salary_fixed') {
      setSalaryBaseMode('fixed');
      setBasePay(row.config.base_salary || basePay);
      setIncentivePay(0);
    } else {
      // salary_incentive
      if (salaryBaseMode === 'hourly') {
        setBasePay(calculateHourlyBaseSalary(effectiveHourlyWage, weeklyHours).total_base_pay);
      } else {
        setBasePay(row.config.base_salary || basePay);
      }
      recalcIncentive(nextType);
    }
  };

  const handleSalaryBaseModeChange = (nextMode: SalaryBaseMode) => {
    setSalaryBaseMode(nextMode);
    if (nextMode === 'hourly') {
      setBasePay(calculateHourlyBaseSalary(effectiveHourlyWage, weeklyHours).total_base_pay);
    } else {
      setBasePay(row.config.base_salary || 0);
    }
  };

  const handleGradeChange = (nextGradeId: string) => {
    const actualId = nextGradeId === 'none' ? '' : nextGradeId;
    setGradeId(actualId);
    // 등급 변경 시 개별 비율 override를 초기화해 선택 등급 비율이 즉시 자동 반영되도록 처리
    setRateOverride(null);
    const grade = settings.grades.find((g) => g.id === actualId);
    const nextRate = grade?.incentive_rate ?? 0;
    recalcIncentive(payType, effectiveBaseUnit, nextRate);
  };

  const handleSyncLiveTuition = () => {
    setTuitionSnap(row.liveTuition);
    recalcIncentive(payType, effectiveBaseUnit, effectiveRate, row.liveTuition);
    setSpecialAllowancePay(
      calculateSpecialAllowancePay(row.liveTuition.special_unit || 0, effectiveSpecialUnitFee)
    );
    toast({ title: '수납 데이터 재연동 완료', description: `${teacherTitle}의 최신 당월 수납 현황을 반영했습니다.` });
  };

  const buildConfigPayload = (): TeacherPayrollConfig => ({
    ...row.config,
    teacher_id: teacher.id,
    pay_type: payType,
    salary_base_mode: payType === 'salary_hourly' ? 'hourly' : salaryBaseMode,
    weekly_hours: weeklyHours,
    hourly_wage_override:
      hourlyWageOverride !== null && hourlyWageOverride !== (settings.base_hourly_wage ?? 10320)
        ? hourlyWageOverride
        : null,
    manual_insurance: taxType === 'four_insurance' ? manualInsurance : null,
    hire_date: hireDate || null,
    grade_id: gradeId || null,
    base_salary:
      payType === 'salary_fixed' || (payType === 'salary_incentive' && salaryBaseMode === 'fixed')
        ? basePay
        : row.config.base_salary,
    daily_rate: dailyRate,
    revenue_ratio:
      payType === 'freelance_ratio' && rateOverride !== null ? rateOverride : 0,
    calc_mode: 'default',
    unified_unit_fee_override: null,
    base_unit_override: null,
    incentive_rate_override: null,
    tax_type: taxType,
    withholding_mode: withholdingMode,
    withholding_value: withholdingValue,
    default_allowances: extraAllowances.filter((a) => a.label.trim() !== '' || a.amount > 0),
    bank_name: bankName || null,
    bank_account: bankAccount || null,
  });

  const buildRecordPayload = (): PayrollMonthlyRecord => ({
    ...record,
    teacher_id: teacher.id,
    year_month: yearMonth,
    status: 'confirmed',
    pay_type: payType,
    calc_mode: effectiveCalcMode,
    grade_snapshot: {
      grade_id: selectedGrade?.id || null,
      grade_name: selectedGrade?.name || '미지정',
      years_of_service: yearsOfService,
      base_unit: effectiveBaseUnit,
      applied_rate: effectiveRate,
      hourly_breakdown: hourlyBreakdown,
    },
    tuition_snapshot: {
      ...activeSnap,
      special_unit_allowance: effectiveSpecialUnitFee,
      special_allowance_pay: specialAllowancePay,
    },
    work_days: workDays,
    base_pay: basePay,
    incentive_pay: hasIncentive ? incentivePay : 0,
    special_allowance_pay: specialAllowancePay,
    extra_allowances: extraAllowances.filter((a) => a.label.trim() !== '' || a.amount > 0),
    extra_deductions: extraDeductions.filter((d) => d.label.trim() !== '' || d.amount > 0),
    withholding_mode: withholdingMode,
    withholding_value: withholdingValue,
    tax_breakdown: computed.taxBreakdown,
    gross_pay: computed.grossPay,
    total_deductions: computed.totalDeductions,
    net_pay: computed.netPay,
    employer_cost: computed.employerCost,
    paid_at: paidAt || null,
    memo,
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      const [cfgRes, recRes] = await Promise.all([
        saveTeacherPayrollConfig(buildConfigPayload()),
        saveMonthlyPayrollRecord(buildRecordPayload()),
      ]);
      if (cfgRes.success && recRes.success) {
        toast({
          title: `${teacherTitle} 급여 저장 완료`,
          description: `계약 설정 및 ${yearMonth} 실수령액(${computed.netPay.toLocaleString()}원)이 저장되었습니다.`,
        });
        onSaved();
      } else {
        toast({
          title: '저장 실패',
          description: recRes.error || cfgRes.error || '저장 중 오류가 발생했습니다.',
          variant: 'destructive',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const presetLabels = ALLOWANCE_PRESETS.map((p) => p.label);
  const tb = computed.taxBreakdown;
  const hourlyFormulaText = formatHourlyFormulaText(hourlyBreakdown);
  const incentiveFormulaText = formatIncentiveFormulaText(payType, effectiveCalcMode, activeSnap);
  const specialFormulaText = formatSpecialFormulaText(activeSnap, effectiveSpecialUnitFee);

  return (
    <div className="p-2 sm:p-4 bg-[#0b1322] border-t border-b border-slate-700/90">
      <div className="bg-[#162033] text-slate-100 rounded-xl border border-slate-600/80 shadow-xl overflow-hidden">
        {/* 상단 문서 헤더 & 넉넉한 2열(모바일)/4열(PC) 계약 설정 바 */}
        <div className="bg-[#1c2940] border-b border-slate-700 px-3 sm:px-5 py-3 sm:py-3.5 space-y-2.5 sm:space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm sm:text-base font-bold text-slate-100">
                {teacherTitle} · {yearMonth} 급여 정산 및 계약 설정
              </span>
              {yearsOfService !== null && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30">
                  {yearsOfService + 1}년차
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleSyncLiveTuition}
                className="h-7 px-2.5 text-xs font-semibold bg-[#0e1726] border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" /> 수납 재연동
              </Button>
            </div>
          </div>

          {/* 1행: 입사일 / 지급 방식 / 등급 / 세금·4대보험 (모바일 2열 · PC 4열 균등 크기) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 pt-1">
            <div className="space-y-1 min-w-0">
              <Label className="text-[11px] font-medium text-slate-300 block truncate">입사일</Label>
              <Input
                type="date"
                value={hireDate}
                onChange={(e) => setHireDate(e.target.value)}
                className={`${inputCls} w-full min-w-0 px-2 sm:px-3 text-xs`}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-medium text-slate-300">지급 방식</Label>
              <Select value={payType} onValueChange={(v: any) => handlePayTypeChange(v)}>
                <SelectTrigger className={triggerCls}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-[#162033] border-slate-600 text-slate-100">
                  <SelectItem value="salary_fixed" className="text-xs">월급(고정급)</SelectItem>
                  <SelectItem value="salary_hourly" className="text-xs">월급 (시급)</SelectItem>
                  <SelectItem value="salary_incentive" className="text-xs">월급 + 인센티브</SelectItem>
                  <SelectItem value="freelance_daily" className="text-xs">프리랜서 (일급)</SelectItem>
                  <SelectItem value="freelance_ratio" className="text-xs">프리랜서 (비율)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-medium text-slate-300">등급 (기준표)</Label>
              <Select value={gradeId || 'none'} onValueChange={handleGradeChange}>
                <SelectTrigger className={triggerCls}>
                  <SelectValue placeholder="등급 선택" />
                </SelectTrigger>
                <SelectContent className="bg-[#162033] border-slate-600 text-slate-100">
                  <SelectItem value="none" className="text-xs">미지정</SelectItem>
                  {settings.grades.map((g) => (
                    <SelectItem key={g.id} value={g.id} className="text-xs">
                      {g.name} ({g.incentive_rate}%)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-medium text-slate-300">세금 · 4대보험</Label>
              <Select value={taxType} onValueChange={(v: any) => setTaxType(v)}>
                <SelectTrigger className={triggerCls}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-[#162033] border-slate-600 text-slate-100">
                  <SelectItem value="four_insurance" className="text-xs">4대보험 + 원천징수</SelectItem>
                  <SelectItem value="freelance_33" className="text-xs">프리랜서 3.3% (강사 공제)</SelectItem>
                  <SelectItem value="freelance_33_employer" className="text-xs">프리랜서 3.3% (학원 부담)</SelectItem>
                  <SelectItem value="none" className="text-xs">공제 없음</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* 2행: 1행과 100% 동일한 모바일 2열 · PC 4열 균등 격자 */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
            <div className="space-y-1">
              <Label className="text-[11px] font-medium text-slate-300">은행명</Label>
              <Input
                placeholder="예: 국민은행, 카카오뱅크"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className={`${inputCls} w-full text-xs`}
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[11px] font-medium text-slate-300">계좌번호</Label>
              <Input
                placeholder="예: 123-4567-8901-23"
                value={bankAccount}
                onChange={(e) => setBankAccount(e.target.value)}
                className={`${inputCls} w-full text-xs font-mono`}
              />
            </div>

            {payType === 'freelance_daily' && (
              <div className="space-y-1">
                <Label className="text-[11px] font-medium text-slate-300">1일 일급 단가</Label>
                <UnitInput
                  unit="원"
                  value={dailyRate || ''}
                  onChange={(e) => {
                    const nextRate = Number(e.target.value) || 0;
                    setDailyRate(nextRate);
                    setBasePay(Math.round(nextRate * workDays));
                  }}
                  wrapperClassName="w-full"
                  className="h-9 text-xs"
                />
              </div>
            )}

            {payType === 'freelance_ratio' && (
              <div className="space-y-1">
                <Label className="text-[11px] font-medium text-slate-300 block truncate">
                  적용 비율 <span className="hidden sm:inline text-slate-400">· 기준표 자동 반영</span>
                </Label>
                <UnitInput
                  unit="%"
                  step="0.5"
                  value={effectiveRate}
                  onChange={(e) => {
                    const next = Number(e.target.value) || 0;
                    setRateOverride(next === (selectedGrade?.incentive_rate ?? 0) ? null : next);
                    recalcIncentive(payType, effectiveBaseUnit, next);
                  }}
                  wrapperClassName="w-full"
                  className="h-9 text-xs text-sky-300"
                />
              </div>
            )}

            {isHourlyBase && (
              <>
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-slate-300 block truncate">적용 시급</Label>
                  <UnitInput
                    unit="원"
                    value={effectiveHourlyWage}
                    onChange={(e) => {
                      const nextWage = Number(e.target.value) || 0;
                      setHourlyWageOverride(nextWage === settings.base_hourly_wage ? null : nextWage);
                      setBasePay(calculateHourlyBaseSalary(nextWage, weeklyHours).total_base_pay);
                    }}
                    wrapperClassName="w-full"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-sky-300 block truncate">
                    1일 근무시간 <span className="hidden sm:inline">(주 5일)</span>
                  </Label>
                  <UnitInput
                    unit="시간"
                    step="0.5"
                    min={0}
                    placeholder="예: 5"
                    value={weeklyHours || ''}
                    onChange={(e) => {
                      const nextHours = Number(e.target.value) || 0;
                      setWeeklyHours(nextHours);
                      setBasePay(calculateHourlyBaseSalary(effectiveHourlyWage, nextHours).total_base_pay);
                    }}
                    wrapperClassName="w-full"
                    className="h-9 text-xs text-sky-300"
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* 본문 2단 문서 시트 (좌: 지급 내역 / 우: 공제 내역) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-700/80">
          {/* 좌측: 지급 내역 (한 줄 정리 + 하단 소형 계산식) */}
          <div className="p-3 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between bg-sky-950/50 border border-sky-500/30 rounded-lg px-3.5 py-2">
              <span className="text-xs sm:text-sm font-bold text-sky-200">지급 내역 (세전)</span>
              <span className="font-mono font-bold text-sm text-sky-200">
                {computed.grossPay.toLocaleString()}원
              </span>
            </div>

            <div className="divide-y divide-slate-700/60 text-xs sm:text-sm">
              {/* 1. 월 기본급 (월급 / 월급(시급) / 월급+인센티브) */}
              {(payType === 'salary_fixed' || payType === 'salary_hourly' || payType === 'salary_incentive') && (
                <div className="py-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <Label className="font-semibold text-slate-200 whitespace-nowrap">월 기본급</Label>
                      {payType === 'salary_incentive' && (
                        <div className="flex bg-[#0e1726] border border-slate-600 rounded p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleSalaryBaseModeChange('fixed')}
                            className={`px-1.5 sm:px-2 py-0.5 rounded font-semibold whitespace-nowrap ${
                              salaryBaseMode === 'fixed' ? 'bg-sky-600 text-white' : 'text-slate-400'
                            }`}
                          >
                            고정급
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSalaryBaseModeChange('hourly')}
                            className={`px-1.5 sm:px-2 py-0.5 rounded font-semibold whitespace-nowrap ${
                              salaryBaseMode === 'hourly' ? 'bg-sky-600 text-white' : 'text-slate-400'
                            }`}
                          >
                            시급+주휴
                          </button>
                        </div>
                      )}
                    </div>
                    <UnitInput
                      unit="원"
                      value={basePay || ''}
                      onChange={(e) => setBasePay(Number(e.target.value) || 0)}
                      wrapperClassName="w-28 sm:w-40 ml-auto shrink-0"
                      className="h-8 text-xs sm:text-sm"
                    />
                  </div>

                  {isHourlyBase && hourlyFormulaText && (
                    <p className="text-[11px] text-slate-400">{hourlyFormulaText}</p>
                  )}
                </div>
              )}

              {/* 1-B. 프리랜서 일급 */}
              {payType === 'freelance_daily' && (
                <div className="py-2.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Label className="font-semibold text-slate-200">일급 합계</Label>
                      <UnitInput
                        unit="일"
                        step="0.5"
                        value={workDays || ''}
                        onChange={(e) => {
                          const d = Number(e.target.value) || 0;
                          setWorkDays(d);
                          setBasePay(Math.round(dailyRate * d));
                        }}
                        wrapperClassName="w-20"
                        className="h-7 text-xs"
                      />
                      {row.suggestedWorkDays > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setWorkDays(row.suggestedWorkDays);
                            setBasePay(Math.round(dailyRate * row.suggestedWorkDays));
                          }}
                          className="text-[11px] text-sky-300 underline"
                        >
                          출결 {row.suggestedWorkDays}일
                        </button>
                      )}
                    </div>
                    <UnitInput
                      unit="원"
                      value={basePay || ''}
                      onChange={(e) => setBasePay(Number(e.target.value) || 0)}
                      wrapperClassName="w-32 sm:w-40 shrink-0"
                      className="h-8 text-xs sm:text-sm"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    일급 {dailyRate.toLocaleString()}원 × {workDays}일 근무
                  </p>
                </div>
              )}

              {/* 2. 초과 인원 인센티브 / 수강료 비율급 (한 줄 + 하단 소형 계산식) */}
              {hasIncentive && (
                <div className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <Label className="font-semibold text-emerald-300">
                      {payType === 'freelance_ratio' ? '수강료 비율급' : '초과 인원 인센티브'}
                    </Label>
                    <UnitInput
                      unit="원"
                      value={incentivePay || ''}
                      onChange={(e) => setIncentivePay(Number(e.target.value) || 0)}
                      wrapperClassName="w-32 sm:w-40 shrink-0"
                      className="h-8 border-emerald-500/40 text-emerald-300 text-xs sm:text-sm"
                    />
                  </div>
                  {incentiveFormulaText && (
                    <p className="text-[11px] text-slate-400 whitespace-normal break-keep">{incentiveFormulaText}</p>
                  )}
                </div>
              )}

              {/* 3. 특수학생 수당 (한 줄 + 하단 소형 계산식) */}
              <div className="py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <Label className="font-semibold text-orange-300">특수학생 수당</Label>
                  <UnitInput
                    unit="원"
                    value={specialAllowancePay || ''}
                    onChange={(e) => setSpecialAllowancePay(Number(e.target.value) || 0)}
                    wrapperClassName="w-32 sm:w-40 shrink-0"
                    className="h-8 border-orange-500/40 text-orange-300 text-xs sm:text-sm"
                  />
                </div>
                <p className="text-[11px] text-slate-400 whitespace-normal break-keep">{specialFormulaText}</p>
              </div>

              {/* 3.3% 학원 부담 Gross-up 세액 보전 안내 (해당 시 한 줄 표시) */}
              {taxType === 'freelance_33_employer' && (tb.gross_up_addition || 0) > 0 && (
                <div className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs sm:text-sm font-semibold text-blue-200">
                      3.3% 세액 보전 (학원 부담)
                    </span>
                    <span className="font-mono font-bold text-sm text-blue-200">
                      +{(tb.gross_up_addition || 0).toLocaleString()}원
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    약정 비율 금액 100% 실수령 보장을 위한 신고 세전 역산 가산분
                  </p>
                </div>
              )}
            </div>

            {/* 추가 지급 항목 */}
            <div className="pt-1 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">상여금 · 식대 · 통신비 등 추가 지급</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setExtraAllowances((prev) => [
                      ...prev,
                      { id: `alw-${Date.now()}`, label: '상여금', amount: 0, is_tax_free: false },
                    ])
                  }
                  className="h-7 px-2 text-xs bg-[#0e1726] border-slate-600 text-slate-200 hover:bg-slate-800 gap-1"
                >
                  <Plus className="w-3 h-3" /> 항목 추가
                </Button>
              </div>

              {extraAllowances.length === 0 ? (
                <div className="text-xs text-slate-500 text-center py-2.5 bg-[#121b2c] rounded-lg border border-dashed border-slate-700">
                  추가 지급 항목 없음
                </div>
              ) : (
                <div className="space-y-1.5">
                  {extraAllowances.map((item, idx) => {
                    const isCustom = !presetLabels.includes(item.label as any) || item.label === '직접 입력';
                    return (
                      <div
                        key={item.id || idx}
                        className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 bg-[#121b2c] p-1.5 rounded-lg border border-slate-700"
                      >
                        <Select
                          value={isCustom ? '직접 입력' : item.label}
                          onValueChange={(val) => {
                            const preset = ALLOWANCE_PRESETS.find((p) => p.label === val);
                            setExtraAllowances((prev) =>
                              prev.map((a, i) =>
                                i === idx
                                  ? {
                                      ...a,
                                      label: val === '직접 입력' ? '' : val,
                                      is_tax_free: preset?.defaultTaxFree ?? a.is_tax_free,
                                    }
                                  : a
                              )
                            );
                          }}
                        >
                          <SelectTrigger className={`${inputCls} w-24 text-xs`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-[#162033] border-slate-600 text-slate-100">
                            {ALLOWANCE_PRESETS.map((p) => (
                              <SelectItem key={p.label} value={p.label} className="text-xs">
                                {p.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {isCustom && (
                          <Input
                            placeholder="항목명"
                            value={item.label === '직접 입력' ? '' : item.label}
                            onChange={(e) =>
                              setExtraAllowances((prev) =>
                                prev.map((a, i) => (i === idx ? { ...a, label: e.target.value } : a))
                              )
                            }
                            className={`${inputCls} flex-1 min-w-[72px] text-xs`}
                          />
                        )}

                        <UnitInput
                          unit="원"
                          placeholder="0"
                          value={item.amount || ''}
                          onChange={(e) =>
                            setExtraAllowances((prev) =>
                              prev.map((a, i) => (i === idx ? { ...a, amount: Number(e.target.value) || 0 } : a))
                            )
                          }
                          wrapperClassName="w-32 ml-auto"
                          className="h-8 text-xs"
                        />

                        <label className="flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer whitespace-nowrap">
                          <Checkbox
                            checked={!!item.is_tax_free}
                            onCheckedChange={(v) =>
                              setExtraAllowances((prev) =>
                                prev.map((a, i) => (i === idx ? { ...a, is_tax_free: !!v } : a))
                              )
                            }
                            className="h-3.5 w-3.5 border-slate-500"
                          />
                          비과세
                        </label>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setExtraAllowances((prev) => prev.filter((_, i) => i !== idx))}
                          className="h-7 w-7 text-slate-400 hover:text-rose-400 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 우측: 공제 내역 */}
          <div className="p-3 sm:p-5 space-y-4">
            <div className="flex items-center justify-between bg-rose-950/40 border border-rose-500/30 rounded-lg px-3.5 py-2">
              <span className="text-xs sm:text-sm font-bold text-rose-200">공제 내역 (4대보험 · 원천징수)</span>
              <span className="font-mono font-bold text-sm text-rose-300">
                -{computed.totalDeductions.toLocaleString()}원
              </span>
            </div>

            {taxType === 'four_insurance' && (
              <div className="space-y-2.5">
                {/* 4대보험 & 원천징수: '공제 설정' 모달에서 설정·입력된 값을 읽기 전용으로 표시 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-x-4 sm:gap-y-2 text-xs bg-[#121b2c] border border-slate-700 rounded-lg p-3">
                  <div className="flex justify-between">
                    <span className="text-slate-300">국민연금</span>
                    <span className="font-mono font-semibold text-rose-300">-{tb.national_pension.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">건강보험</span>
                    <span className="font-mono font-semibold text-rose-300">-{tb.health_insurance.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">장기요양</span>
                    <span className="font-mono font-semibold text-rose-300">-{tb.long_term_care.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">고용보험</span>
                    <span className="font-mono font-semibold text-rose-300">-{tb.employment_insurance.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-700/70">
                    <span className="text-slate-300">근로소득세</span>
                    <span className="font-mono font-semibold text-rose-300">-{tb.income_tax.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between sm:pt-1.5 sm:border-t sm:border-slate-700/70">
                    <span className="text-slate-300">지방소득세 (10%)</span>
                    <span className="font-mono font-semibold text-rose-300">-{tb.local_income_tax.toLocaleString()}원</span>
                  </div>
                </div>

                {/* 사업주(학원) 부담 합계: 읽기 전용 */}
                <div className="flex flex-wrap items-center justify-between gap-1 text-xs bg-blue-950/40 border border-blue-500/25 rounded-lg px-3 py-2">
                  <span className="text-blue-200">사업주(학원) 4대보험·산재 부담</span>
                  <span className="font-mono font-bold text-blue-200">
                    +{tb.employer_total.toLocaleString()}원 (총 인건비 {computed.employerCost.toLocaleString()}원)
                  </span>
                </div>
              </div>
            )}

            {(taxType === 'freelance_33' || taxType === 'freelance_33_employer') && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-x-4 text-xs bg-[#121b2c] border border-slate-700 rounded-lg p-3">
                  <div className="flex justify-between">
                    <span className="text-slate-300">사업소득세 (3.0%)</span>
                    <span className="font-mono font-semibold text-rose-300">-{tb.freelance_income_tax.toLocaleString()}원</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">지방소득세 (0.3%)</span>
                    <span className="font-mono font-semibold text-rose-300">-{tb.freelance_local_tax.toLocaleString()}원</span>
                  </div>
                </div>
                {taxType === 'freelance_33_employer' && (
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs bg-blue-950/40 border border-blue-500/25 rounded-lg px-3 py-2">
                    <span className="text-blue-200">학원 부담 원천세 (세전 가산 후 공제 → 실수령액 보장)</span>
                    <span className="font-mono font-bold text-blue-200">
                      총 인건비 {computed.employerCost.toLocaleString()}원
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* 기타 공제 항목 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">기타 공제 항목</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setExtraDeductions((prev) => [
                      ...prev,
                      { id: `ded-${Date.now()}`, label: '기타공제', amount: 0 },
                    ])
                  }
                  className="h-7 px-2 text-xs bg-[#0e1726] border-slate-600 text-rose-300 hover:bg-rose-500/10 gap-1"
                >
                  <Plus className="w-3 h-3" /> 공제 추가
                </Button>
              </div>
              {extraDeductions.map((d, idx) => {
                const isCustom = !DEDUCTION_PRESETS.includes(d.label as any) || d.label === '직접 입력';
                return (
                  <div
                    key={d.id || idx}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 bg-[#121b2c] p-1.5 rounded-lg border border-slate-700"
                  >
                    <Select
                      value={isCustom ? '직접 입력' : d.label}
                      onValueChange={(val) =>
                        setExtraDeductions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, label: val === '직접 입력' ? '' : val } : item))
                        )
                      }
                    >
                      <SelectTrigger className={`${inputCls} w-24 text-xs`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-[#162033] border-slate-600 text-slate-100">
                        {DEDUCTION_PRESETS.map((p) => (
                          <SelectItem key={p} value={p} className="text-xs">{p}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {isCustom && (
                      <Input
                        placeholder="항목명"
                        value={d.label === '직접 입력' ? '' : d.label}
                        onChange={(e) =>
                          setExtraDeductions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                          )
                        }
                        className={`${inputCls} flex-1 min-w-[72px] text-xs`}
                      />
                    )}
                    <UnitInput
                      unit="원"
                      placeholder="0"
                      value={d.amount || ''}
                      onChange={(e) =>
                        setExtraDeductions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, amount: Number(e.target.value) || 0 } : item))
                        )
                      }
                      wrapperClassName="w-32 ml-auto"
                      className="h-8 text-rose-300 text-xs"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setExtraDeductions((prev) => prev.filter((_, i) => i !== idx))}
                      className="h-7 w-7 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>

            {/* 지급일 & 비고 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-700/60">
              <div className="space-y-1 min-w-0">
                <Label className="text-[11px] font-medium text-slate-300">실제 지급일</Label>
                <Input
                  type="date"
                  value={paidAt}
                  onChange={(e) => setPaidAt(e.target.value)}
                  className={`${inputCls} w-full min-w-0 px-2 sm:px-3 text-xs`}
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-[11px] font-medium text-slate-300">비고 (명세서 표시)</Label>
                <Input
                  placeholder="상여 사유나 특이사항 입력"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  className={`${inputCls} text-xs`}
                />
              </div>
            </div>
          </div>
        </div>

        {/* 하단 합계 및 단일 저장 액션 바 (모바일: 요약 상단 + 저장 버튼 전체폭) */}
        <div className="bg-[#1a2740] border-t border-slate-700 px-3 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 sm:gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              <span className="text-slate-300">
                세전 <strong className="font-mono text-slate-100">{computed.grossPay.toLocaleString()}원</strong>
              </span>
              <span className="text-slate-300">
                공제 <strong className="font-mono text-rose-300">-{computed.totalDeductions.toLocaleString()}원</strong>
              </span>
            </div>
            <span className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 sm:px-3 py-1 rounded-lg font-bold">
              실수령액{' '}
              <span className="font-mono text-sm sm:text-base text-white">{computed.netPay.toLocaleString()}원</span>
            </span>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={handleSave}
            className="w-full sm:w-auto justify-center h-10 sm:h-9 px-4 bg-cyan-600 hover:bg-cyan-500 text-white font-bold gap-1.5 text-xs"
          >
            <Save className="w-3.5 h-3.5" /> {teacherTitle} 급여 저장
          </Button>
        </div>
      </div>
    </div>
  );
}
