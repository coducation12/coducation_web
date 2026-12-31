import { calculateFirstMonthTuition, getStudentRegistrationUnit } from '@/lib/timetable-utils';
import {
  AllowanceItem,
  CalcMode,
  DeductionItem,
  DEFAULT_PAYROLL_SETTINGS,
  GradeSnapshot,
  HourlySalaryBreakdown,
  ManualInsuranceAmounts,
  PayrollGrade,
  PayrollSettings,
  PayrollTaxRates,
  PayType,
  SalaryBaseMode,
  StudentTuitionContribution,
  TaxBreakdown,
  TaxType,
  TeacherPayrollConfig,
  TeacherTuitionSnapshot,
  WithholdingMode,
} from '@/types/payroll';

export const floorTo10 = (amount: number): number => {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor((amount + 1e-6) / 10) * 10;
};

export const roundUnit = (val: number): number => {
  return Math.round(val * 100) / 100;
};

/**
 * 급여 설정의 기본 지급일(당월/익월 + 1~31일 또는 말일[99])로부터 YYYY-MM-DD 날짜 문자열 생성
 */
export function resolveDefaultPaidAt(
  yearMonth: string,
  settings?: Pick<PayrollSettings, 'default_pay_day' | 'pay_day_type'> | null
): string {
  const day = Number(settings?.default_pay_day ?? 0);
  if (!day || day <= 0 || !/^\d{4}-\d{2}$/.test(yearMonth)) return '';
  const [y, m] = yearMonth.split('-').map(Number);
  const target = settings?.pay_day_type === 'next' ? new Date(y, m, 1) : new Date(y, m - 1, 1);
  const ty = target.getFullYear();
  const tm = target.getMonth() + 1;
  const lastDay = new Date(ty, tm, 0).getDate();
  const actualDay = day >= 99 ? lastDay : Math.min(day, lastDay);
  return `${ty}-${String(tm).padStart(2, '0')}-${String(actualDay).padStart(2, '0')}`;
}

/**
 * 입사일 기준 근속 만 연수 계산 (예: 0 = 1년차, 1 = 2년차)
 */
export function calculateYearsOfService(
  hireDate?: string | null,
  referenceYearMonth?: string
): number | null {
  if (!hireDate) return null;
  const parts = hireDate.split('T')[0].split('-').map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return null;

  const [hYear, hMonth, hDay = 1] = parts;
  let refYear: number;
  let refMonth: number;
  let refDay: number;

  if (referenceYearMonth && /^\d{4}-\d{2}/.test(referenceYearMonth)) {
    const [ry, rm] = referenceYearMonth.split('-').map(Number);
    refYear = ry;
    refMonth = rm;
    refDay = new Date(ry, rm, 0).getDate();
  } else {
    const now = new Date();
    refYear = now.getFullYear();
    refMonth = now.getMonth() + 1;
    refDay = now.getDate();
  }

  let years = refYear - hYear;
  if (refMonth < hMonth || (refMonth === hMonth && refDay < hDay)) {
    years -= 1;
  }
  return Math.max(0, years);
}

export function createDefaultTeacherConfig(teacherId: string): TeacherPayrollConfig {
  return {
    teacher_id: teacherId,
    pay_type: 'salary_incentive',
    salary_base_mode: 'fixed',
    weekly_hours: 0,
    hourly_wage_override: null,
    manual_insurance: null,
    hire_date: null,
    grade_id: null,
    base_salary: 0,
    daily_rate: 0,
    revenue_ratio: 0,
    calc_mode: 'default',
    unified_unit_fee_override: null,
    base_unit_override: null,
    incentive_rate_override: null,
    tax_type: 'four_insurance',
    withholding_mode: 'percent',
    withholding_value: 0,
    default_allowances: [],
    bank_name: '',
    bank_account: '',
    memo: '',
  };
}

/**
 * 기본 시급 + 1일 소정근로시간(주 5일 기준) 기반 월 기본급(주휴수당 자동 포함) 계산
 * - 주간 근로시간 = 1일 근로시간 × 5일
 * - 주 15시간(일 3시간) 이상: 주휴시간 = min(8, 1일 근로시간), 월 유급시간 = ceil((주 근로시간 + 주휴시간) × 365/12/7)
 *   - 일 5시간(주 25h + 주휴 5h = 30h) → 130.36h → 올림 131시간 (× 10,320원 = 1,351,920원)
 *   - 일 4시간(주 20h + 주휴 4h = 24h) → 104.29h → 올림 105시간 (× 10,320원 = 1,083,600원)
 *   - 일 8시간(주 40h + 주휴 8h = 48h) → 208.57h → 올림 209시간 (× 10,320원 = 2,156,880원)
 * - 주 15시간(일 3시간) 미만: 주휴수당 없음
 */
export function calculateHourlyBaseSalary(
  hourlyWage: number,
  dailyHours: number
): HourlySalaryBreakdown {
  const wage = Math.max(0, Math.round(Number(hourlyWage) || 0));
  const dh = Math.max(0, Number(dailyHours) || 0);
  const wh = Math.round(dh * 5 * 100) / 100;
  const WEEKS_PER_MONTH = 365 / 12 / 7; // 4.345238...

  const weeklyHolidayHours = wh >= 15 ? Math.min(8, Math.round((wh / 5) * 100) / 100) : 0;
  const monthlyPaidHours = wh > 0 ? Math.ceil((wh + weeklyHolidayHours) * WEEKS_PER_MONTH - 1e-9) : 0;
  const monthlyHolidayHours = wh >= 15 ? Math.round(weeklyHolidayHours * WEEKS_PER_MONTH) : 0;
  const monthlyWorkHours = Math.max(0, monthlyPaidHours - monthlyHolidayHours);

  const workPay = Math.round(monthlyWorkHours * wage);
  const weeklyHolidayPay = Math.round(monthlyHolidayHours * wage);
  const totalBasePay = workPay + weeklyHolidayPay;

  return {
    is_hourly: true,
    hourly_wage: wage,
    daily_hours: dh,
    weekly_hours: wh,
    weekly_holiday_hours: weeklyHolidayHours,
    monthly_work_hours: monthlyWorkHours,
    monthly_holiday_hours: monthlyHolidayHours,
    monthly_paid_hours: monthlyPaidHours,
    work_pay: workPay,
    weekly_holiday_pay: weeklyHolidayPay,
    total_base_pay: totalBasePay,
  };
}

export function formatHourlyFormulaText(hb?: HourlySalaryBreakdown | null): string | undefined {
  if (!hb || !hb.is_hourly || hb.weekly_hours <= 0 || hb.hourly_wage <= 0) return undefined;
  const daily = hb.daily_hours ?? Math.round((hb.weekly_hours / 5) * 10) / 10;
  if (hb.weekly_hours >= 15) {
    return `시급 ${hb.hourly_wage.toLocaleString()}원 × 일 ${daily}시간 (주 ${hb.weekly_hours}h · 근무 ${hb.monthly_work_hours}h + 주휴 ${hb.monthly_holiday_hours}h = 월 ${hb.monthly_paid_hours}h · 주휴수당 ${hb.weekly_holiday_pay.toLocaleString()}원 포함)`;
  }
  return `시급 ${hb.hourly_wage.toLocaleString()}원 × 일 ${daily}시간 (주 ${hb.weekly_hours}h · 월 ${hb.monthly_work_hours}h · 주 15시간 미만 주휴 미해당)`;
}

export function formatIncentiveFormulaText(
  payType: PayType,
  calcMode: CalcMode,
  snap?: TeacherTuitionSnapshot | null
): string | undefined {
  if (!snap) return undefined;

  if (payType === 'salary_incentive') {
    const revPart =
      calcMode === 'individual'
        ? `개별 안분 실수납 ${(snap.total_paid_revenue || 0).toLocaleString()}원`
        : `통합 단가 ${(snap.unified_unit_fee || 0).toLocaleString()}원`;
    return `총 ${snap.total_unit}단위 − 기준 ${snap.base_unit} = 초과 ${snap.excess_unit}단위 · ${revPart} × ${snap.applied_rate}%`;
  }
  if (payType === 'freelance_ratio') {
    return `총 ${snap.total_unit}단위 · 실수납 ${(snap.total_paid_revenue || 0).toLocaleString()}원 × ${snap.applied_rate}%`;
  }
  return undefined;
}

export function formatSpecialFormulaText(
  snap?: TeacherTuitionSnapshot | null,
  defaultUnitAllowance: number = DEFAULT_PAYROLL_SETTINGS.special_student_allowance
): string {
  const count = snap?.special_student_count || 0;
  const unit = snap?.special_unit || 0;
  const fee = snap?.special_unit_allowance ?? defaultUnitAllowance;
  return `특수교육대상자 ${count}명 (${unit}단위 × ${Number(fee).toLocaleString()}원)`;
}

export interface ResolvedPayrollRules {
  calcMode: CalcMode;
  grade: PayrollGrade | null;
  yearsOfService: number | null;
  baseUnit: number;
  unifiedUnitFee: number;
  appliedRate: number;
  hourlyWage: number;
  salaryBaseMode: SalaryBaseMode;
  hourlyBreakdown: HourlySalaryBreakdown | null;
  gradeSnapshot: GradeSnapshot;
}

/**
 * 학원 공통 설정 + 강사별 개별 설정을 결합해 실제 적용할 규칙 도출
 */
export function resolvePayrollRules(
  config: TeacherPayrollConfig,
  settings: PayrollSettings = DEFAULT_PAYROLL_SETTINGS,
  yearMonth?: string
): ResolvedPayrollRules {
  const grades = settings.grades?.length ? settings.grades : DEFAULT_PAYROLL_SETTINGS.grades;
  const yearsOfService = calculateYearsOfService(config.hire_date, yearMonth);

  let grade: PayrollGrade | null = null;
  if (config.grade_id) {
    grade = grades.find((g) => g.id === config.grade_id) || null;
  }

  // 프리랜서 비율제는 기준표 모드와 무관하게 항상 실수납액('individual') 기준, 월급+인센티브는 학원 기준표 설정 적용
  const calcMode: CalcMode =
    config.pay_type === 'freelance_ratio'
      ? 'individual'
      : settings.default_calc_mode || 'individual';

  const baseUnit =
    config.pay_type === 'salary_incentive'
      ? settings.default_base_unit ?? 15
      : config.base_unit_override !== null && config.base_unit_override !== undefined
        ? Number(config.base_unit_override)
        : settings.default_base_unit ?? 15;

  const unifiedUnitFee = settings.unified_unit_fee ?? 180000;

  const hourlyWage =
    config.hourly_wage_override !== null &&
    config.hourly_wage_override !== undefined &&
    Number(config.hourly_wage_override) > 0
      ? Number(config.hourly_wage_override)
      : settings.base_hourly_wage ?? DEFAULT_PAYROLL_SETTINGS.base_hourly_wage;

  const salaryBaseMode: SalaryBaseMode =
    config.pay_type === 'salary_hourly'
      ? 'hourly'
      : config.pay_type === 'salary_incentive' && config.salary_base_mode === 'hourly'
        ? 'hourly'
        : 'fixed';

  const hourlyBreakdown =
    salaryBaseMode === 'hourly'
      ? calculateHourlyBaseSalary(hourlyWage, Number(config.weekly_hours || 0))
      : null;

  let appliedRate = 0;
  if (config.pay_type === 'salary_incentive') {
    appliedRate = grade?.incentive_rate ?? 0;
  } else if (config.pay_type === 'freelance_ratio') {
    appliedRate =
      config.revenue_ratio && Number(config.revenue_ratio) > 0
        ? Number(config.revenue_ratio)
        : grade?.incentive_rate ?? grade?.freelance_rate ?? 0;
  }

  return {
    calcMode,
    grade,
    yearsOfService,
    baseUnit,
    unifiedUnitFee,
    appliedRate,
    hourlyWage,
    salaryBaseMode,
    hourlyBreakdown,
    gradeSnapshot: {
      grade_id: grade?.id || null,
      grade_name: grade?.name || '미지정',
      years_of_service: yearsOfService,
      base_unit: baseUnit,
      applied_rate: appliedRate,
      hourly_breakdown: hourlyBreakdown,
    },
  };
}

export interface RawStudentForPayroll {
  student_id: string;
  name: string;
  status: string;
  academy: string;
  tuition_fee: number;
  assigned_teachers: string[];
  enrollment_start_date?: string | null;
  enrollment_end_date?: string | null;
  is_special_education?: boolean;
  schedule: Record<string, { startTime: string; endTime: string; teacherId?: string }>;
  monthly_payment?: {
    base_amount?: number;
    total_paid_amount?: number;
    status?: string;
  } | null;
}

/**
 * 특수교육대상자 단위계 비례 수당 계산 (15단위 초과 여부와 무관하게 지급)
 */
export function calculateSpecialAllowancePay(
  specialUnit: number,
  unitAllowance: number = DEFAULT_PAYROLL_SETTINGS.special_student_allowance
): number {
  const u = Number(specialUnit || 0);
  const fee = Number(unitAllowance ?? DEFAULT_PAYROLL_SETTINGS.special_student_allowance);
  if (u <= 0 || fee <= 0) return 0;
  return Math.round(u * fee);
}

/**
 * 학원시간표 단위계(getStudentRegistrationUnit) + 2인 강사 시간표 비율 안분 기반
 * 특정 강사의 당월 수납 현황 및 초과 단위계·특수학생 단위계 집계
 */
export function computeTeacherTuitionSnapshot(params: {
  year: number;
  month: number;
  teacherId: string;
  students: RawStudentForPayroll[];
  baseUnit: number;
  unifiedUnitFee: number;
  appliedRate: number;
  specialUnitAllowance?: number;
}): TeacherTuitionSnapshot {
  const {
    year,
    month,
    teacherId,
    students,
    baseUnit,
    unifiedUnitFee,
    appliedRate,
    specialUnitAllowance = DEFAULT_PAYROLL_SETTINGS.special_student_allowance,
  } = params;
  const monthKey = String(month).padStart(2, '0');
  const monthStartStr = `${year}-${monthKey}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const monthEndStr = `${year}-${monthKey}-${String(lastDay).padStart(2, '0')}`;

  const contributions: StudentTuitionContribution[] = [];

  for (const s of students) {
    const assigned = Array.isArray(s.assigned_teachers) ? s.assigned_teachers.filter(Boolean) : [];
    const scheduleTeacherIds = Object.values(s.schedule || {})
      .map((slot) => slot?.teacherId)
      .filter((tid): tid is string => !!tid && tid !== 'none');

    const involvedTeachers = Array.from(new Set([...assigned, ...scheduleTeacherIds]));
    if (!involvedTeachers.includes(teacherId)) continue;

    // 당월 청구/수강 대상 여부 판별 (getTuitionDashboardData와 동일 기준)
    const payment = s.monthly_payment;
    const enrollStartStr = s.enrollment_start_date ? String(s.enrollment_start_date).split('T')[0] : null;
    const enrollEndStr = s.enrollment_end_date ? String(s.enrollment_end_date).split('T')[0] : null;

    const isNotEnrolledYet = !!enrollStartStr && enrollStartStr > monthEndStr;
    const isEnded = !!enrollEndStr && enrollEndStr < monthStartStr;
    const isNotActive =
      s.status === 'suspended' ||
      s.status === 'inactive' ||
      s.status === '휴강' ||
      s.status === '종료' ||
      s.status === 'consulting' ||
      s.status === '상담';

    if (!payment && (isNotEnrolledYet || isEnded || isNotActive)) continue;

    const defaultTeacherId = assigned[0] || '';
    const unitForTeacher = getStudentRegistrationUnit(
      year,
      month,
      s.schedule,
      teacherId,
      defaultTeacherId,
      s.enrollment_start_date || undefined
    );

    // 학생의 전체 담당 강사 단위계 합계 (2인 강사 시간표 비율 안분용)
    let totalStudentUnit = 0;
    for (const tid of involvedTeachers) {
      totalStudentUnit += getStudentRegistrationUnit(
        year,
        month,
        s.schedule,
        tid,
        defaultTeacherId,
        s.enrollment_start_date || undefined
      );
    }

    // 시간표에 해당 강사 수업이 전혀 없고 배정 목록에도 없으면 제외
    if (unitForTeacher === 0 && !assigned.includes(teacherId)) continue;

    // 2인 담당 시 시간표 비율대로 안분 (시간표가 아예 미입력된 예외 케이스만 인원수 균등 fallback)
    let allocationRatio = 0;
    if (totalStudentUnit > 0) {
      allocationRatio = unitForTeacher / totalStudentUnit;
    } else if (assigned.length > 0 && assigned.includes(teacherId)) {
      allocationRatio = 1 / assigned.length;
    }

    // 만약 시간표 상 다른 강사에게 100% 배정되어 본 강사 단위계가 0이면 제외
    if (allocationRatio <= 0) continue;

    const defaultMonthFee = calculateFirstMonthTuition(
      year,
      month,
      s.tuition_fee || 0,
      s.schedule,
      s.enrollment_start_date
    );
    const baseAmount =
      payment && payment.status !== 'pending' && payment.base_amount !== undefined
        ? Number(payment.base_amount)
        : defaultMonthFee;
    const paidAmount = Number(payment?.total_paid_amount || 0);

    const paymentStatus: 'paid' | 'partial' | 'pending' =
      baseAmount === 0 || paidAmount >= baseAmount
        ? 'paid'
        : paidAmount > 0
          ? 'partial'
          : 'pending';

    const isNewStudent =
      !!enrollStartStr &&
      Number(enrollStartStr.split('-')[0]) === year &&
      Number(enrollStartStr.split('-')[1]) === month;

    contributions.push({
      student_id: s.student_id,
      student_name: s.name,
      academy: s.academy || '코딩메이커',
      is_new_student: isNewStudent,
      is_special_education: !!s.is_special_education,
      unit_for_teacher: roundUnit(unitForTeacher),
      total_student_unit: roundUnit(totalStudentUnit),
      allocation_ratio: Math.round(allocationRatio * 1000) / 1000,
      teacher_count: Math.max(1, involvedTeachers.filter((tid) => {
        if (totalStudentUnit <= 0) return assigned.includes(tid);
        return getStudentRegistrationUnit(year, month, s.schedule, tid, defaultTeacherId, s.enrollment_start_date || undefined) > 0;
      }).length),
      base_amount: baseAmount,
      paid_amount: paidAmount,
      allocated_base_amount: Math.round(baseAmount * allocationRatio),
      allocated_paid_amount: Math.round(paidAmount * allocationRatio),
      payment_status: paymentStatus,
    });
  }

  contributions.sort((a, b) => a.student_name.localeCompare(b.student_name, 'ko-KR'));

  const totalCount = contributions.length;
  const paidCount = contributions.filter((c) => c.payment_status === 'paid').length;
  const totalUnit = roundUnit(contributions.reduce((sum, c) => sum + c.unit_for_teacher, 0));
  const excessUnit = roundUnit(Math.max(0, totalUnit - baseUnit));
  const specialContributions = contributions.filter((c) => c.is_special_education);
  const specialStudentCount = specialContributions.length;
  const specialUnit = roundUnit(specialContributions.reduce((sum, c) => sum + c.unit_for_teacher, 0));
  const specialAllowancePay = calculateSpecialAllowancePay(specialUnit, specialUnitAllowance);
  const totalPaidRevenue = contributions.reduce((sum, c) => sum + c.allocated_paid_amount, 0);
  const totalBaseRevenue = contributions.reduce((sum, c) => sum + c.allocated_base_amount, 0);

  return {
    paid_count: paidCount,
    total_count: totalCount,
    total_unit: totalUnit,
    base_unit: baseUnit,
    excess_unit: excessUnit,
    special_student_count: specialStudentCount,
    special_unit: specialUnit,
    special_unit_allowance: specialUnitAllowance,
    special_allowance_pay: specialAllowancePay,
    total_paid_revenue: totalPaidRevenue,
    total_base_revenue: totalBaseRevenue,
    unified_unit_fee: unifiedUnitFee,
    applied_rate: appliedRate,
    students: contributions,
  };
}

/**
 * 지급방식 × 계산모드(개별 수납액 vs 통합 학원비 단가)에 따른 인센티브/비율급 계산
 */
export function calculateIncentivePay(
  payType: PayType,
  calcMode: CalcMode,
  snapshot: TeacherTuitionSnapshot
): number {
  const rate = Number(snapshot.applied_rate || 0);
  if (rate <= 0) return 0;

  if (payType === 'salary_incentive') {
    if (snapshot.excess_unit <= 0) return 0;

    if (calcMode === 'unified') {
      return Math.round(snapshot.excess_unit * snapshot.unified_unit_fee * (rate / 100));
    }
    // individual: 초과 단위 비율 × 담당 실수납 총액 × 등급 %
    if (snapshot.total_unit <= 0 || snapshot.total_paid_revenue <= 0) return 0;
    const excessRevenue = snapshot.total_paid_revenue * (snapshot.excess_unit / snapshot.total_unit);
    return Math.round(excessRevenue * (rate / 100));
  }

  if (payType === 'freelance_ratio') {
    // 프리랜서 비율제는 통합 단가 설정과 무관하게 항상 실제 수납액 기준으로 계산
    return Math.round((snapshot.total_paid_revenue || 0) * (rate / 100));
  }

  return 0;
}

export interface CalculateTaxesParams {
  grossPay: number;
  taxFreePay: number;
  taxType: TaxType;
  taxRates: PayrollTaxRates;
  withholdingMode: WithholdingMode;
  withholdingValue: number;
  manualInsurance?: ManualInsuranceAmounts | null;
}

/**
 * 첫 고지서 수령 전 신규 입사자용: 과세 급여 × 기준표 요율(%) 기반 4대보험 예상치 계산
 */
export function estimateInsuranceByRates(
  taxablePay: number,
  taxRates: PayrollTaxRates = DEFAULT_PAYROLL_SETTINGS.tax_rates
): ManualInsuranceAmounts {
  const safeTaxable = Math.max(0, Math.round(Number(taxablePay) || 0));
  const np = floorTo10(safeTaxable * ((taxRates.national_pension ?? 4.5) / 100));
  const hi = floorTo10(safeTaxable * ((taxRates.health_insurance ?? 3.545) / 100));
  const ltc = floorTo10(hi * ((taxRates.long_term_care ?? 12.95) / 100));
  const ei = floorTo10(safeTaxable * ((taxRates.employment_insurance ?? 0.9) / 100));
  return {
    national_pension: np,
    health_insurance: hi,
    long_term_care: ltc,
    employment_insurance: ei,
    employer_total_override: null,
  };
}

/**
 * 근로자 4대보험 고지 입력액 기준 사업주(학원) 부담분 자동 연동 계산
 * - 국민연금·건강보험·장기요양: 근로자 고지액과 1:1 동일
 * - 고용보험(사업주) 및 산재보험: 근로자 고용보험료에서 역산된 보수월액 기준 산출
 */
export function computeEmployerInsuranceFromWorker(
  ins: {
    national_pension?: number | null;
    health_insurance?: number | null;
    long_term_care?: number | null;
    employment_insurance?: number | null;
  },
  taxRates: PayrollTaxRates = DEFAULT_PAYROLL_SETTINGS.tax_rates
) {
  const np = Math.max(0, Math.round(Number(ins.national_pension) || 0));
  const hi = Math.max(0, Math.round(Number(ins.health_insurance) || 0));
  const ltc = Math.max(0, Math.round(Number(ins.long_term_care) || 0));
  const ei = Math.max(0, Math.round(Number(ins.employment_insurance) || 0));

  const workerEiRate = Number(taxRates.employment_insurance ?? 0.9);
  const accRate = Number(taxRates.employer_accident ?? 0.7);
  // 근로자 고용보험 또는 국민연금/건보 고지액으로부터 기준 보수월액 추정
  const impliedBase =
    ei > 0 && workerEiRate > 0
      ? ei / (workerEiRate / 100)
      : hi > 0 && (taxRates.health_insurance ?? 3.545) > 0
        ? hi / ((taxRates.health_insurance ?? 3.545) / 100)
        : 0;

  const empNp = np;
  const empHi = hi;
  const empLtc = ltc;
  const empEi = impliedBase > 0 ? floorTo10(impliedBase * ((workerEiRate + 0.25) / 100)) : 0;
  const empAcc = impliedBase > 0 ? floorTo10(impliedBase * (accRate / 100)) : 0;

  return {
    employer_national_pension: empNp,
    employer_health_insurance: empHi,
    employer_long_term_care: empLtc,
    employer_employment_insurance: empEi,
    employer_accident_insurance: empAcc,
    auto_employer_total: empNp + empHi + empLtc + empEi + empAcc,
  };
}

/**
 * 4대보험(공단 고지액 직접 입력 또는 요율 계산) · 원천징수(금액 또는 %) · 프리랜서 3.3% · 사업주 부담분 계산
 */
export function calculateTaxes(params: CalculateTaxesParams): {
  taxBreakdown: TaxBreakdown;
  taxDeductionTotal: number;
} {
  const {
    grossPay,
    taxFreePay,
    taxType,
    taxRates,
    withholdingMode,
    withholdingValue,
    manualInsurance,
  } = params;
  const safeGross = Math.max(0, Math.round(grossPay));
  const safeTaxFree = Math.min(safeGross, Math.max(0, Math.round(taxFreePay)));
  const taxablePay = Math.max(0, safeGross - safeTaxFree);

  const breakdown: TaxBreakdown = {
    taxable_pay: taxablePay,
    tax_free_pay: safeTaxFree,
    national_pension: 0,
    health_insurance: 0,
    long_term_care: 0,
    employment_insurance: 0,
    income_tax: 0,
    local_income_tax: 0,
    freelance_income_tax: 0,
    freelance_local_tax: 0,
    employer_national_pension: 0,
    employer_health_insurance: 0,
    employer_long_term_care: 0,
    employer_employment_insurance: 0,
    employer_accident_insurance: 0,
    employer_total: 0,
  };

  if (taxType === 'none' || (safeGross === 0 && !manualInsurance)) {
    return { taxBreakdown: breakdown, taxDeductionTotal: 0 };
  }

  if (taxType === 'freelance_33_employer') {
    const totalRate = Number(taxRates.freelance_tax ?? 3.3);
    const incomeRate = totalRate / 1.1; // 표준 3.0%
    // 국세청 10원 미만 절사 규칙을 만족하면서 세후 금액이 safeGross와 100% 일치하는 신고 세전액(Gross-up) 역산
    let reportedGross = totalRate > 0 && totalRate < 100
      ? Math.round(safeGross / (1 - totalRate / 100))
      : safeGross;
    let incomeTax = 0;
    let localTax = 0;
    for (let i = 0; i < 5; i++) {
      incomeTax = floorTo10(reportedGross * (incomeRate / 100));
      localTax = floorTo10(incomeTax * 0.1);
      const nextGross = safeGross + incomeTax + localTax;
      if (nextGross === reportedGross) break;
      reportedGross = nextGross;
    }

    const grossUpAddition = incomeTax + localTax;
    breakdown.taxable_pay = Math.max(0, reportedGross - safeTaxFree);
    breakdown.freelance_income_tax = incomeTax;
    breakdown.freelance_local_tax = localTax;
    breakdown.is_freelance_gross_up = true;
    breakdown.gross_up_addition = grossUpAddition;
    return {
      taxBreakdown: breakdown,
      taxDeductionTotal: grossUpAddition,
    };
  }

  if (taxType === 'freelance_33') {
    const totalRate = Number(taxRates.freelance_tax ?? 3.3);
    // 표준 3.3% = 소득세 3.0% + 지방소득세 0.3% (10:1 비율 유지)
    const incomeRate = totalRate / 1.1;
    const incomeTax = floorTo10(safeGross * (incomeRate / 100));
    const localTax = floorTo10(incomeTax * 0.1);

    breakdown.freelance_income_tax = incomeTax;
    breakdown.freelance_local_tax = localTax;
    return {
      taxBreakdown: breakdown,
      taxDeductionTotal: incomeTax + localTax,
    };
  }

  // four_insurance (근로소득자)
  // 기본값은 기준표 요율(%)로 자동 산출하고, 사용자가 직접 입력(override)한 항목은 입력 금액을 우선 적용
  const rateEst = estimateInsuranceByRates(taxablePay, taxRates);
  const hasNp =
    manualInsurance?.national_pension !== null && manualInsurance?.national_pension !== undefined;
  const hasHi =
    manualInsurance?.health_insurance !== null && manualInsurance?.health_insurance !== undefined;
  const hasLtc =
    manualInsurance?.long_term_care !== null && manualInsurance?.long_term_care !== undefined;
  const hasEi =
    manualInsurance?.employment_insurance !== null &&
    manualInsurance?.employment_insurance !== undefined;
  const hasEmpOverride =
    manualInsurance?.employer_total_override !== null &&
    manualInsurance?.employer_total_override !== undefined;
  const anyManual = hasNp || hasHi || hasLtc || hasEi || hasEmpOverride;

  const np = hasNp
    ? Math.max(0, Math.round(Number(manualInsurance!.national_pension) || 0))
    : Number(rateEst.national_pension || 0);
  const hi = hasHi
    ? Math.max(0, Math.round(Number(manualInsurance!.health_insurance) || 0))
    : Number(rateEst.health_insurance || 0);
  const ltc = hasLtc
    ? Math.max(0, Math.round(Number(manualInsurance!.long_term_care) || 0))
    : floorTo10(hi * ((taxRates.long_term_care ?? 12.95) / 100));
  const ei = hasEi
    ? Math.max(0, Math.round(Number(manualInsurance!.employment_insurance) || 0))
    : Number(rateEst.employment_insurance || 0);

  let empNp = np;
  let empHi = hi;
  let empLtc = ltc;
  let empEi = 0;
  let empAcc = 0;
  let autoEmployerTotal = 0;

  if (hasNp || hasHi || hasLtc || hasEi) {
    const empAuto = computeEmployerInsuranceFromWorker(
      { national_pension: np, health_insurance: hi, long_term_care: ltc, employment_insurance: ei },
      taxRates
    );
    empNp = empAuto.employer_national_pension;
    empHi = empAuto.employer_health_insurance;
    empLtc = empAuto.employer_long_term_care;
    empEi = empAuto.employer_employment_insurance;
    empAcc = empAuto.employer_accident_insurance;
    autoEmployerTotal = empAuto.auto_employer_total;
  } else {
    empEi = floorTo10(taxablePay * (((taxRates.employment_insurance ?? 0.9) + 0.25) / 100));
    empAcc = floorTo10(taxablePay * ((taxRates.employer_accident ?? 0.7) / 100));
    autoEmployerTotal = empNp + empHi + empLtc + empEi + empAcc;
  }

  const employerTotal = hasEmpOverride
    ? Math.max(0, Math.round(Number(manualInsurance!.employer_total_override) || 0))
    : autoEmployerTotal;

  if (anyManual) {
    breakdown.is_manual_insurance = true;
    breakdown.manual_insurance_overrides = {
      national_pension: hasNp ? np : null,
      health_insurance: hasHi ? hi : null,
      long_term_care: hasLtc ? ltc : null,
      employment_insurance: hasEi ? ei : null,
      employer_total_override: hasEmpOverride ? employerTotal : null,
    };
  }
  breakdown.employer_total_override = hasEmpOverride ? employerTotal : null;

  // 월급제 원천징수(소득세): 고정 금액(원) 또는 비율(%, 개별 비율 미입력 시 기준표 income_tax_rate 기본 적용)
  let incomeTax = 0;
  let localIncomeTax = 0;
  if (withholdingMode === 'amount') {
    if (withholdingValue > 0) {
      incomeTax = Math.round(withholdingValue);
      localIncomeTax = floorTo10(incomeTax * 0.1);
    }
  } else {
    const effectivePct =
      withholdingValue > 0 ? withholdingValue : Number(taxRates.income_tax_rate || 0);
    if (effectivePct > 0) {
      incomeTax = floorTo10(taxablePay * (effectivePct / 100));
      localIncomeTax = floorTo10(incomeTax * 0.1);
    }
  }

  breakdown.national_pension = np;
  breakdown.health_insurance = hi;
  breakdown.long_term_care = ltc;
  breakdown.employment_insurance = ei;
  breakdown.income_tax = incomeTax;
  breakdown.local_income_tax = localIncomeTax;
  breakdown.employer_national_pension = empNp;
  breakdown.employer_health_insurance = empHi;
  breakdown.employer_long_term_care = empLtc;
  breakdown.employer_employment_insurance = empEi;
  breakdown.employer_accident_insurance = empAcc;
  breakdown.employer_total = employerTotal;

  const taxDeductionTotal = np + hi + ltc + ei + incomeTax + localIncomeTax;
  return { taxBreakdown: breakdown, taxDeductionTotal };
}

/**
 * 지급/공제 항목 전체로부터 최종 총액·공제·실수령액·총인건비 계산
 */
export function calculatePayrollTotals(params: {
  basePay: number;
  incentivePay: number;
  specialAllowancePay?: number;
  extraAllowances: AllowanceItem[];
  extraDeductions: DeductionItem[];
  taxType: TaxType;
  taxRates: PayrollTaxRates;
  withholdingMode: WithholdingMode;
  withholdingValue: number;
  manualInsurance?: ManualInsuranceAmounts | null;
}) {
  const allowancesSum = (params.extraAllowances || []).reduce((s, item) => s + (Number(item.amount) || 0), 0);
  const taxFreePay = (params.extraAllowances || [])
    .filter((item) => item.is_tax_free)
    .reduce((s, item) => s + (Number(item.amount) || 0), 0);

  const contractGross = Math.max(
    0,
    Math.round(
      (Number(params.basePay) || 0) +
        (Number(params.incentivePay) || 0) +
        (Number(params.specialAllowancePay) || 0) +
        allowancesSum
    )
  );

  const { taxBreakdown, taxDeductionTotal } = calculateTaxes({
    grossPay: contractGross,
    taxFreePay,
    taxType: params.taxType,
    taxRates: params.taxRates,
    withholdingMode: params.withholdingMode,
    withholdingValue: Number(params.withholdingValue) || 0,
    manualInsurance: params.manualInsurance,
  });

  // 프리랜서 3.3% 학원 부담(Gross-up)인 경우 세전 신고총액에 학원 부담 역산 세액이 가산되어 실수령액이 contractGross로 고정됨
  const grossPay = contractGross + (taxBreakdown.gross_up_addition || 0);
  const extraDeductionSum = (params.extraDeductions || []).reduce((s, item) => s + (Number(item.amount) || 0), 0);
  const totalDeductions = taxDeductionTotal + extraDeductionSum;
  const netPay = grossPay - totalDeductions;
  const employerCost = grossPay + taxBreakdown.employer_total;

  return {
    taxBreakdown,
    grossPay,
    totalDeductions,
    netPay,
    employerCost,
  };
}
