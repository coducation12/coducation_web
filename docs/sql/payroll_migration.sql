-- ============================================================================
-- Coducation 강사 급여 · 인건비 관리 시스템 마이그레이션 SQL
-- Supabase Dashboard → SQL Editor에 그대로 복사하여 실행하세요.
-- ============================================================================

-- 1. 기존 users 테이블에 급여 관리 / 강사 관리 권한 컬럼 추가
ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS can_manage_payroll BOOLEAN DEFAULT false;

ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS can_manage_teachers BOOLEAN DEFAULT false;

-- 2. 학원 공통 급여 기준표 (인센티브 등급표 · 계산방식 · 4대보험 요율)
CREATE TABLE IF NOT EXISTS public.payroll_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  default_base_unit NUMERIC(5,2) NOT NULL DEFAULT 15,
  default_calc_mode TEXT NOT NULL DEFAULT 'individual'
    CHECK (default_calc_mode IN ('individual', 'unified')),
  unified_unit_fee INTEGER NOT NULL DEFAULT 180000,
  grades JSONB NOT NULL DEFAULT '[
    {"id":"grade-1","name":"1등급 (신입)","min_years":0,"base_unit":15,"incentive_rate":20,"freelance_rate":40},
    {"id":"grade-2","name":"2등급 (일반)","min_years":1,"base_unit":15,"incentive_rate":25,"freelance_rate":45},
    {"id":"grade-3","name":"3등급 (선임)","min_years":3,"base_unit":15,"incentive_rate":30,"freelance_rate":50}
  ]'::JSONB,
  tax_rates JSONB NOT NULL DEFAULT '{
    "national_pension": 4.5,
    "health_insurance": 3.545,
    "long_term_care": 12.95,
    "employment_insurance": 0.9,
    "employer_accident": 0.7,
    "freelance_tax": 3.3,
    "special_student_allowance": 10000
  }'::JSONB,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 기본 설정 행 초기화 (이미 있으면 무시)
INSERT INTO public.payroll_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- 3. 강사별 급여 계약 설정 (강사당 1행)
CREATE TABLE IF NOT EXISTS public.teacher_payroll_configs (
  teacher_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  pay_type TEXT NOT NULL DEFAULT 'salary_incentive'
    CHECK (pay_type IN ('salary_incentive', 'freelance_daily', 'freelance_ratio')),
  hire_date DATE,
  grade_id TEXT,
  base_salary INTEGER DEFAULT 0,
  daily_rate INTEGER DEFAULT 0,
  revenue_ratio NUMERIC(5,2) DEFAULT 0,
  calc_mode TEXT NOT NULL DEFAULT 'default'
    CHECK (calc_mode IN ('default', 'individual', 'unified')),
  unified_unit_fee_override INTEGER,
  base_unit_override NUMERIC(5,2),
  incentive_rate_override NUMERIC(5,2),
  tax_type TEXT NOT NULL DEFAULT 'four_insurance'
    CHECK (tax_type IN ('four_insurance', 'freelance_33', 'none')),
  withholding_mode TEXT NOT NULL DEFAULT 'percent'
    CHECK (withholding_mode IN ('percent', 'amount')),
  withholding_value NUMERIC(12,2) DEFAULT 0,
  default_allowances JSONB DEFAULT '[]'::JSONB,
  bank_name TEXT,
  bank_account TEXT,
  memo TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. 월별 급여 정산 기록 (확정/지급 완료 시 스냅샷 보존)
CREATE TABLE IF NOT EXISTS public.payroll_monthly_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  year_month TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'confirmed', 'paid')),
  pay_type TEXT NOT NULL,
  calc_mode TEXT NOT NULL DEFAULT 'individual',
  grade_snapshot JSONB DEFAULT '{}'::JSONB,
  tuition_snapshot JSONB DEFAULT '{}'::JSONB,
  work_days NUMERIC(4,1) DEFAULT 0,
  base_pay INTEGER DEFAULT 0,
  incentive_pay INTEGER DEFAULT 0,
  extra_allowances JSONB DEFAULT '[]'::JSONB,
  extra_deductions JSONB DEFAULT '[]'::JSONB,
  withholding_mode TEXT NOT NULL DEFAULT 'percent',
  withholding_value NUMERIC(12,2) DEFAULT 0,
  tax_breakdown JSONB DEFAULT '{}'::JSONB,
  gross_pay INTEGER DEFAULT 0,
  total_deductions INTEGER DEFAULT 0,
  net_pay INTEGER DEFAULT 0,
  employer_cost INTEGER DEFAULT 0,
  paid_at DATE,
  memo TEXT,
  updated_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(teacher_id, year_month)
);

CREATE INDEX IF NOT EXISTS idx_payroll_monthly_ym
  ON public.payroll_monthly_records(year_month);

CREATE INDEX IF NOT EXISTS idx_payroll_monthly_teacher_ym
  ON public.payroll_monthly_records(teacher_id, year_month);

-- 5. RLS 활성화 (서버 액션에서 supabaseAdmin으로 안전하게 접근)
ALTER TABLE public.payroll_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_payroll_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_monthly_records ENABLE ROW LEVEL SECURITY;
