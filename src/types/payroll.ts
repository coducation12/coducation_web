export type PayType =
  | 'salary_fixed'
  | 'salary_hourly'
  | 'salary_incentive'
  | 'freelance_daily'
  | 'freelance_ratio';
export type SalaryBaseMode = 'fixed' | 'hourly';
export type CalcMode = 'individual' | 'unified';
export type ConfigCalcMode = 'default' | CalcMode;
export type TaxType = 'four_insurance' | 'freelance_33' | 'freelance_33_employer' | 'none';
export type WithholdingMode = 'percent' | 'amount';
export type PayrollStatus = 'draft' | 'confirmed' | 'paid';

export interface PayrollGrade {
  id: string;
  name: string;
  min_years: number;
  base_unit: number;
  incentive_rate: number;
  freelance_rate: number;
}

export interface PayrollTaxRates {
  national_pension: number;       // 국민연금 (%)
  health_insurance: number;       // 건강보험 (%)
  long_term_care: number;         // 장기요양 (건강보험료의 %)
  employment_insurance: number;   // 고용보험 (%)
  employer_accident: number;      // 산재보험 - 사업주 (%)
  income_tax_rate?: number;       // 근로소득세 기본 원천징수 (%)
  freelance_tax: number;          // 프리랜서 원천징수 (%)
}

export type PayDayType = 'current' | 'next';

export interface PayrollSettings {
  id: string;
  default_base_unit: number;
  default_calc_mode: CalcMode;
  unified_unit_fee: number;
  special_student_allowance: number; // 특수교육대상자 1단위(주2회)당 추가 수당 (기본 10,000원)
  base_hourly_wage: number;          // 기본 시급 (기본 10,320원)
  pay_day_type?: PayDayType;         // 'current'(당월) | 'next'(익월)
  default_pay_day?: number;          // 1~31 또는 99(말일), 0(미지정)
  grades: PayrollGrade[];
  tax_rates: PayrollTaxRates;
  updated_at?: string;
}

export interface AllowanceItem {
  id: string;
  label: string;
  amount: number;
  is_tax_free?: boolean;
}

export interface DeductionItem {
  id: string;
  label: string;
  amount: number;
}

export interface ManualInsuranceAmounts {
  national_pension?: number | null;
  health_insurance?: number | null;
  long_term_care?: number | null;
  employment_insurance?: number | null;
  employer_total_override?: number | null;
}

export interface TeacherPayrollConfig {
  teacher_id: string;
  pay_type: PayType;
  salary_base_mode?: SalaryBaseMode;
  weekly_hours?: number;
  hourly_wage_override?: number | null;
  manual_insurance?: ManualInsuranceAmounts | null;
  hire_date?: string | null;
  grade_id?: string | null;
  base_salary: number;
  daily_rate: number;
  revenue_ratio: number;
  calc_mode: ConfigCalcMode;
  unified_unit_fee_override?: number | null;
  base_unit_override?: number | null;
  incentive_rate_override?: number | null;
  tax_type: TaxType;
  withholding_mode: WithholdingMode;
  withholding_value: number;
  default_allowances: AllowanceItem[];
  bank_name?: string | null;
  bank_account?: string | null;
  memo?: string | null;
  updated_at?: string;
}

export interface StudentTuitionContribution {
  student_id: string;
  student_name: string;
  academy: string;
  is_new_student: boolean;
  is_special_education?: boolean;
  unit_for_teacher: number;        // 해당 강사 단위계 (학원시간표 동일)
  total_student_unit: number;      // 학생 전체 단위계 (2인 강사 안분 분모)
  allocation_ratio: number;        // 안분 비율 (0 ~ 1)
  teacher_count: number;           // 배정 강사 수 (1 or 2)
  base_amount: number;             // 당월 기준 수강료
  paid_amount: number;             // 당월 실수납액
  allocated_base_amount: number;   // 안분 기준 수강료
  allocated_paid_amount: number;   // 안분 실수납액
  payment_status: 'paid' | 'partial' | 'pending';
}

export interface TeacherTuitionSnapshot {
  paid_count: number;
  total_count: number;
  total_unit: number;
  base_unit: number;
  excess_unit: number;
  special_student_count?: number;
  special_unit?: number;
  special_unit_allowance?: number;
  special_allowance_pay?: number;
  total_paid_revenue: number;
  total_base_revenue: number;
  unified_unit_fee: number;
  applied_rate: number;
  students: StudentTuitionContribution[];
}

export interface TaxBreakdown {
  taxable_pay: number;
  tax_free_pay: number;
  is_manual_insurance?: boolean;
  manual_insurance_overrides?: ManualInsuranceAmounts | null;
  employer_total_override?: number | null;
  national_pension: number;
  health_insurance: number;
  long_term_care: number;
  employment_insurance: number;
  income_tax: number;
  local_income_tax: number;
  freelance_income_tax: number;
  freelance_local_tax: number;
  is_freelance_gross_up?: boolean;
  gross_up_addition?: number;
  employer_national_pension: number;
  employer_health_insurance: number;
  employer_long_term_care: number;
  employer_employment_insurance: number;
  employer_accident_insurance: number;
  employer_total: number;
}

export interface HourlySalaryBreakdown {
  is_hourly: boolean;
  hourly_wage: number;
  daily_hours?: number;
  weekly_hours: number;
  weekly_holiday_hours: number;
  monthly_work_hours: number;
  monthly_holiday_hours: number;
  monthly_paid_hours: number;
  work_pay: number;
  weekly_holiday_pay: number;
  total_base_pay: number;
}

export interface GradeSnapshot {
  grade_id?: string | null;
  grade_name: string;
  years_of_service: number | null;
  base_unit: number;
  applied_rate: number;
  hourly_breakdown?: HourlySalaryBreakdown | null;
}

export interface PayrollMonthlyRecord {
  id?: string;
  teacher_id: string;
  year_month: string;
  status: PayrollStatus;
  pay_type: PayType;
  calc_mode: CalcMode;
  grade_snapshot: GradeSnapshot;
  tuition_snapshot: TeacherTuitionSnapshot;
  work_days: number;
  base_pay: number;
  incentive_pay: number;
  special_allowance_pay?: number;
  extra_allowances: AllowanceItem[];
  extra_deductions: DeductionItem[];
  withholding_mode: WithholdingMode;
  withholding_value: number;
  tax_breakdown: TaxBreakdown;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
  employer_cost: number;
  paid_at?: string | null;
  memo?: string | null;
  updated_at?: string;
}

export interface PayrollDashboardRow {
  teacher: {
    id: string;
    name: string;
    position: string;
    phone?: string;
    email?: string;
    label_color?: string;
  };
  config: TeacherPayrollConfig;
  record: PayrollMonthlyRecord;
  liveTuition: TeacherTuitionSnapshot;
  suggestedWorkDays: number;
}

export const DEFAULT_PAYROLL_GRADES: PayrollGrade[] = [
  { id: 'grade-1', name: '1등급 (신입)', min_years: 0, base_unit: 15, incentive_rate: 20, freelance_rate: 40 },
  { id: 'grade-2', name: '2등급 (일반)', min_years: 1, base_unit: 15, incentive_rate: 25, freelance_rate: 45 },
  { id: 'grade-3', name: '3등급 (선임)', min_years: 3, base_unit: 15, incentive_rate: 30, freelance_rate: 50 },
];

export const DEFAULT_PAYROLL_TAX_RATES: PayrollTaxRates = {
  national_pension: 4.5,
  health_insurance: 3.545,
  long_term_care: 12.95,
  employment_insurance: 0.9,
  employer_accident: 0.7,
  income_tax_rate: 0,
  freelance_tax: 3.3,
};

export const DEFAULT_PAYROLL_SETTINGS: PayrollSettings = {
  id: 'default',
  default_base_unit: 15,
  default_calc_mode: 'individual',
  unified_unit_fee: 180000,
  special_student_allowance: 10000,
  base_hourly_wage: 10320,
  pay_day_type: 'current',
  default_pay_day: 25,
  grades: DEFAULT_PAYROLL_GRADES,
  tax_rates: DEFAULT_PAYROLL_TAX_RATES,
};

export const ALLOWANCE_PRESETS = [
  { label: '상여금', defaultTaxFree: false },
  { label: '식대', defaultTaxFree: true },
  { label: '통신비', defaultTaxFree: false },
  { label: '교통비', defaultTaxFree: false },
  { label: '보강수당', defaultTaxFree: false },
  { label: '특강비', defaultTaxFree: false },
  { label: '직책수당', defaultTaxFree: false },
  { label: '직접 입력', defaultTaxFree: false },
] as const;

export const DEDUCTION_PRESETS = [
  '가불금',
  '결근공제',
  '식비공제',
  '기타공제',
  '직접 입력',
] as const;

export const PAY_TYPE_LABELS: Record<PayType, string> = {
  salary_fixed: '월급(고정급)',
  salary_hourly: '월급 (시급)',
  salary_incentive: '월급 + 인센티브',
  freelance_daily: '프리랜서 (일급)',
  freelance_ratio: '프리랜서 (비율)',
};

export const TAX_TYPE_LABELS: Record<TaxType, string> = {
  four_insurance: '4대보험 + 원천징수',
  freelance_33: '프리랜서 3.3% (강사 공제)',
  freelance_33_employer: '프리랜서 3.3% (학원 부담)',
  none: '공제 없음',
};

export const PAYROLL_STATUS_LABELS: Record<PayrollStatus, string> = {
  draft: '작성중',
  confirmed: '확정',
  paid: '지급완료',
};
