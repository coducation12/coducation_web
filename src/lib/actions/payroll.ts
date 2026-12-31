'use server';

import { cookies } from 'next/headers';
import { supabaseAdmin } from '@/lib/supabase';
import {
  calculateIncentivePay,
  calculatePayrollTotals,
  computeTeacherTuitionSnapshot,
  createDefaultTeacherConfig,
  RawStudentForPayroll,
  resolveDefaultPaidAt,
  resolvePayrollRules,
} from '@/lib/payroll-calculator';
import {
  DEFAULT_PAYROLL_SETTINGS,
  ManualInsuranceAmounts,
  PayrollDashboardRow,
  PayrollMonthlyRecord,
  PayrollSettings,
  TeacherPayrollConfig,
} from '@/types/payroll';

async function verifyPayrollManager(): Promise<{ ok: boolean; userId?: string; role?: string; error?: string }> {
  const cookieStore = await cookies();
  const userId = cookieStore.get('user_id')?.value;
  const userRole = cookieStore.get('user_role')?.value;

  if (!userId || !userRole) {
    return { ok: false, error: '로그인이 필요합니다.' };
  }

  if (userRole === 'admin') {
    return { ok: true, userId, role: userRole };
  }

  if (userRole === 'teacher') {
    const { data, error } = await supabaseAdmin
      .from('users')
      .select('can_manage_payroll')
      .eq('id', userId)
      .single();

    if (!error && data?.can_manage_payroll) {
      return { ok: true, userId, role: userRole };
    }
  }

  return { ok: false, error: '급여 관리 권한이 없습니다.' };
}

function isMissingTableError(error: any): boolean {
  const msg = String(error?.message || error?.code || '');
  return (
    msg.includes('does not exist') ||
    msg.includes('42P01') ||
    msg.includes('PGRST205') ||
    msg.includes('Could not find the table')
  );
}

function normalizeSettings(raw: any): PayrollSettings {
  if (!raw) return DEFAULT_PAYROLL_SETTINGS;
  const rawSpecial = raw.special_student_allowance ?? raw.tax_rates?.special_student_allowance;
  const rawHourly = raw.base_hourly_wage ?? raw.tax_rates?.base_hourly_wage;
  const rawPayDayType = raw.pay_day_type ?? raw.tax_rates?.pay_day_type;
  const rawPayDay = raw.default_pay_day ?? raw.tax_rates?.default_pay_day;
  return {
    id: raw.id || 'default',
    default_base_unit: Number(raw.default_base_unit ?? DEFAULT_PAYROLL_SETTINGS.default_base_unit),
    default_calc_mode: raw.default_calc_mode === 'unified' ? 'unified' : 'individual',
    unified_unit_fee: Number(raw.unified_unit_fee ?? DEFAULT_PAYROLL_SETTINGS.unified_unit_fee),
    special_student_allowance:
      rawSpecial !== undefined && rawSpecial !== null
        ? Number(rawSpecial)
        : DEFAULT_PAYROLL_SETTINGS.special_student_allowance,
    base_hourly_wage:
      rawHourly !== undefined && rawHourly !== null && Number(rawHourly) > 0
        ? Number(rawHourly)
        : DEFAULT_PAYROLL_SETTINGS.base_hourly_wage,
    pay_day_type: rawPayDayType === 'next' ? 'next' : 'current',
    default_pay_day:
      rawPayDay !== undefined && rawPayDay !== null
        ? Number(rawPayDay)
        : DEFAULT_PAYROLL_SETTINGS.default_pay_day,
    grades: Array.isArray(raw.grades) && raw.grades.length > 0 ? raw.grades : DEFAULT_PAYROLL_SETTINGS.grades,
    tax_rates: {
      ...DEFAULT_PAYROLL_SETTINGS.tax_rates,
      ...(raw.tax_rates || {}),
    },
    updated_at: raw.updated_at,
  };
}

const toNullableNum = (v: any): number | null =>
  v !== undefined && v !== null ? Math.max(0, Math.round(Number(v) || 0)) : null;

function normalizeManualInsurance(raw: any): ManualInsuranceAmounts | null {
  if (!raw || typeof raw !== 'object') return null;
  const normalized: ManualInsuranceAmounts = {
    national_pension: toNullableNum(raw.national_pension),
    health_insurance: toNullableNum(raw.health_insurance),
    long_term_care: toNullableNum(raw.long_term_care),
    employment_insurance: toNullableNum(raw.employment_insurance),
    employer_total_override: toNullableNum(raw.employer_total_override),
  };
  const hasAny = Object.values(normalized).some((v) => v !== null);
  return hasAny ? normalized : null;
}
function parseConfigMeta(rawMemo: any): {
  meta: {
    pay_type?: TeacherPayrollConfig['pay_type'];
    salary_base_mode?: TeacherPayrollConfig['salary_base_mode'];
    weekly_hours?: number;
    hourly_wage_override?: number | null;
    manual_insurance?: ManualInsuranceAmounts | null;
  } | null;
  plainMemo: string;
} {
  if (typeof rawMemo === 'string' && rawMemo.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMemo);
      if (parsed && parsed.__payroll_meta) {
        return {
          meta: parsed.__payroll_meta,
          plainMemo: typeof parsed.text === 'string' ? parsed.text : '',
        };
      }
    } catch {}
  }
  return { meta: null, plainMemo: typeof rawMemo === 'string' ? rawMemo : '' };
}

function normalizeConfig(teacherId: string, raw: any): TeacherPayrollConfig {
  const base = createDefaultTeacherConfig(teacherId);
  if (!raw) return base;
  const isFreelanceEmployerBurden =
    raw.tax_type === 'freelance_33_employer' ||
    (raw.tax_type === 'freelance_33' && Number(raw.withholding_value) === -1);
  const { meta, plainMemo } = parseConfigMeta(raw.memo);
  const resolvedPayType = meta?.pay_type || raw.pay_type || 'salary_incentive';
  const resolvedBaseMode =
    resolvedPayType === 'salary_hourly'
      ? 'hourly'
      : meta?.salary_base_mode === 'hourly'
        ? 'hourly'
        : 'fixed';

  return {
    ...base,
    ...raw,
    teacher_id: teacherId,
    pay_type: resolvedPayType,
    salary_base_mode: resolvedBaseMode,
    weekly_hours: Number(meta?.weekly_hours ?? raw.weekly_hours ?? 0),
    hourly_wage_override:
      meta?.hourly_wage_override !== undefined && meta?.hourly_wage_override !== null
        ? Number(meta.hourly_wage_override)
        : null,
    manual_insurance: normalizeManualInsurance(meta?.manual_insurance),
    memo: plainMemo,
    tax_type: isFreelanceEmployerBurden ? 'freelance_33_employer' : raw.tax_type || 'four_insurance',
    base_salary: Number(raw.base_salary || 0),
    daily_rate: Number(raw.daily_rate || 0),
    revenue_ratio: Number(raw.revenue_ratio || 0),
    unified_unit_fee_override:
      raw.unified_unit_fee_override !== null && raw.unified_unit_fee_override !== undefined
        ? Number(raw.unified_unit_fee_override)
        : null,
    base_unit_override:
      raw.base_unit_override !== null && raw.base_unit_override !== undefined
        ? Number(raw.base_unit_override)
        : null,
    incentive_rate_override:
      raw.incentive_rate_override !== null && raw.incentive_rate_override !== undefined
        ? Number(raw.incentive_rate_override)
        : null,
    withholding_mode: raw.withholding_mode === 'amount' ? 'amount' : 'percent',
    withholding_value: isFreelanceEmployerBurden ? 0 : Math.max(0, Number(raw.withholding_value || 0)),
    default_allowances: Array.isArray(raw.default_allowances) ? raw.default_allowances : [],
  };
}

/**
 * 월별 급여 대시보드 통합 조회 (단일 병렬 쿼리)
 */
export async function getPayrollMonthlyDashboard(yearMonth: string) {
  try {
    const auth = await verifyPayrollManager();
    if (!auth.ok) return { success: false, error: auth.error };

    const [yearStr, monthStr] = yearMonth.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    if (!year || !month) return { success: false, error: '유효하지 않은 연월 형식입니다.' };

    const monthKey = String(month).padStart(2, '0');
    const firstDay = `${year}-${monthKey}-01`;
    const lastDay = `${year}-${monthKey}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;

    const [
      teachersRes,
      settingsRes,
      configsRes,
      recordsRes,
      prevRecordsRes,
      studentsRes,
      schedulesRes,
      tuitionRes,
      attendanceRes,
    ] = await Promise.all([
      supabaseAdmin
        .from('users')
        .select('id, name, phone, email, teachers(position, label_color)')
        .eq('role', 'teacher')
        .eq('status', 'active')
        .order('name', { ascending: true }),
      supabaseAdmin.from('payroll_settings').select('*').eq('id', 'default').maybeSingle(),
      supabaseAdmin.from('teacher_payroll_configs').select('*'),
      supabaseAdmin.from('payroll_monthly_records').select('*').eq('year_month', yearMonth),
      supabaseAdmin
        .from('payroll_monthly_records')
        .select('*')
        .lt('year_month', yearMonth)
        .order('year_month', { ascending: false })
        .limit(60),
      supabaseAdmin
        .from('users')
        .select(`
          id, name, status, academy,
          students!students_user_id_fkey!inner (
            tuition_fee,
            assigned_teachers,
            enrollment_start_date,
            enrollment_end_date,
            is_special_education
          )
        `)
        .eq('role', 'student'),
      supabaseAdmin
        .from('student_schedules')
        .select('student_id, day_of_week, start_time, end_time, teacher_id'),
      supabaseAdmin.from('tuition_annual_records').select('student_id, monthly_data').eq('year', year),
      supabaseAdmin
        .from('attendance_sessions')
        .select('teacher_id, date')
        .gte('date', firstDay)
        .lte('date', lastDay),
    ]);

    if (
      isMissingTableError(settingsRes.error) ||
      isMissingTableError(configsRes.error) ||
      isMissingTableError(recordsRes.error)
    ) {
      return {
        success: false,
        needsMigration: true,
        error: '급여 관리 DB 테이블이 아직 생성되지 않았습니다. 제공된 SQL을 Supabase SQL Editor에서 먼저 실행해 주세요.',
      };
    }

    if (teachersRes.error) throw teachersRes.error;
    if (studentsRes.error) throw studentsRes.error;

    const settings = normalizeSettings(settingsRes.data);
    const configMap = new Map<string, any>((configsRes.data || []).map((c: any) => [c.teacher_id, c]));
    const recordMap = new Map<string, any>((recordsRes.data || []).map((r: any) => [r.teacher_id, r]));
    const prevRecordMap = new Map<string, any>();
    (prevRecordsRes.data || []).forEach((r: any) => {
      if (!prevRecordMap.has(r.teacher_id)) {
        prevRecordMap.set(r.teacher_id, r);
      }
    });

    // 학생 스케줄 맵
    const scheduleMap = new Map<string, Record<string, { startTime: string; endTime: string; teacherId?: string }>>();
    (schedulesRes.data || []).forEach((s: any) => {
      if (!scheduleMap.has(s.student_id)) scheduleMap.set(s.student_id, {});
      scheduleMap.get(s.student_id)![String(s.day_of_week)] = {
        startTime: s.start_time ? String(s.start_time).substring(0, 5) : '',
        endTime: s.end_time ? String(s.end_time).substring(0, 5) : '',
        teacherId: s.teacher_id || undefined,
      };
    });

    // 당월 수납 맵
    const paymentMap = new Map<string, any>();
    (tuitionRes.data || []).forEach((r: any) => {
      const mData = r.monthly_data?.[monthKey];
      if (mData) paymentMap.set(r.student_id, mData);
    });

    // 강사별 출결 기반 근무일수 제안 맵 (중복 날짜 제거)
    const teacherDatesMap = new Map<string, Set<string>>();
    (attendanceRes.data || []).forEach((a: any) => {
      if (!a.teacher_id || !a.date) return;
      if (!teacherDatesMap.has(a.teacher_id)) teacherDatesMap.set(a.teacher_id, new Set());
      teacherDatesMap.get(a.teacher_id)!.add(a.date);
    });

    // 학생 데이터 표준화
    const rawStudents: RawStudentForPayroll[] = (studentsRes.data || [])
      .map((u: any) => {
        const st = Array.isArray(u.students) ? u.students[0] : u.students;
        if (!st) return null;
        return {
          student_id: u.id,
          name: u.name,
          status: u.status,
          academy: u.academy || '코딩메이커',
          tuition_fee: Number(st.tuition_fee || 0),
          assigned_teachers: Array.isArray(st.assigned_teachers) ? st.assigned_teachers : [],
          enrollment_start_date: st.enrollment_start_date,
          enrollment_end_date: st.enrollment_end_date,
          is_special_education: !!st.is_special_education,
          schedule: scheduleMap.get(u.id) || {},
          monthly_payment: paymentMap.get(u.id) || null,
        } as RawStudentForPayroll;
      })
      .filter(Boolean) as RawStudentForPayroll[];

    const rows: PayrollDashboardRow[] = (teachersRes.data || []).map((t: any) => {
      const detail = Array.isArray(t.teachers) ? t.teachers[0] : t.teachers;
      let config = normalizeConfig(t.id, configMap.get(t.id));
      const saved = recordMap.get(t.id);
      const prev = prevRecordMap.get(t.id);

      // 아직 당월 저장 기록이 없고 직전 월 저장 기록이 있으면 직전 월의 계약·기본급·수당 설정을 우선 이월
      if (!saved && prev) {
        const prevPayType = prev.pay_type || config.pay_type;
        const prevHb = prev.grade_snapshot?.hourly_breakdown;
        const prevIsHourly = prevPayType === 'salary_hourly' || !!prevHb?.is_hourly;
        const prevDailyHours =
          prevHb?.daily_hours ??
          (prevHb?.weekly_hours
            ? Math.round((Number(prevHb.weekly_hours) / 5) * 10) / 10
            : config.weekly_hours || 0);

        const prevTb = prev.tax_breakdown;
        const prevManualIns: ManualInsuranceAmounts | null =
          prevTb && !prevTb.is_freelance_gross_up && prevTb.is_manual_insurance
            ? normalizeManualInsurance(
                prevTb.manual_insurance_overrides || {
                  national_pension: prevTb.national_pension,
                  health_insurance: prevTb.health_insurance,
                  long_term_care: prevTb.long_term_care,
                  employment_insurance: prevTb.employment_insurance,
                  employer_total_override: prevTb.employer_total_override,
                }
              )
            : config.manual_insurance || null;

        config = {
          ...config,
          pay_type: prevPayType,
          grade_id: config.grade_id || prev.grade_snapshot?.grade_id || null,
          salary_base_mode: prevIsHourly ? 'hourly' : config.salary_base_mode || 'fixed',
          weekly_hours: prevDailyHours,
          manual_insurance: prevManualIns,
          base_salary:
            !prevIsHourly && Number(prev.base_pay) > 0
              ? Number(prev.base_pay)
              : config.base_salary,
          revenue_ratio:
            prevPayType === 'freelance_ratio'
              ? config.revenue_ratio ||
                Number(prev.tuition_snapshot?.applied_rate ?? prev.grade_snapshot?.applied_rate ?? 0)
              : config.revenue_ratio,
          tax_type: prev.tax_breakdown?.is_freelance_gross_up
            ? 'freelance_33_employer'
            : config.tax_type,
          withholding_mode:
            prev.withholding_mode === 'amount'
              ? 'amount'
              : prev.withholding_mode || config.withholding_mode,
          withholding_value:
            prev.withholding_value !== undefined && prev.withholding_value !== null
              ? Math.max(0, Number(prev.withholding_value))
              : config.withholding_value,
          default_allowances:
            Array.isArray(prev.extra_allowances) && prev.extra_allowances.length > 0
              ? prev.extra_allowances
              : config.default_allowances,
        };
      }

      const rules = resolvePayrollRules(config, settings, yearMonth);

      const liveTuition = computeTeacherTuitionSnapshot({
        year,
        month,
        teacherId: t.id,
        students: rawStudents,
        baseUnit: rules.baseUnit,
        unifiedUnitFee: rules.unifiedUnitFee,
        appliedRate: rules.appliedRate,
        specialUnitAllowance: settings.special_student_allowance,
      });

      const suggestedWorkDays = teacherDatesMap.get(t.id)?.size || 0;

      let record: PayrollMonthlyRecord;
      if (saved) {
        // 저장된 레코드가 있는 경우 그대로 사용 (confirmed/paid는 스냅샷 영구 보존)
        const savedSnap =
          saved.status === 'draft' && (!saved.tuition_snapshot || !saved.tuition_snapshot.students)
            ? liveTuition
            : saved.tuition_snapshot || liveTuition;
        const savedSpecialPay = Number(
          saved.special_allowance_pay ?? savedSnap?.special_allowance_pay ?? 0
        );

        const savedPayType = saved.pay_type || config.pay_type;
        const savedAllowances = Array.isArray(saved.extra_allowances) ? saved.extra_allowances : [];
        const savedDeductions = Array.isArray(saved.extra_deductions) ? saved.extra_deductions : [];
        const savedWithholdingMode = saved.withholding_mode === 'amount' ? 'amount' : 'percent';
        const savedWithholdingValue = Number(saved.withholding_value || 0);

        // 이전에 통합단가(unified)로 잘못 저장되었던 프리랜서 비율제 금액(예: 9.5 * 160,000 * 55% = 836,000)을 실수납액 기준으로 자동 보정
        const expectedFreelancePay =
          savedPayType === 'freelance_ratio'
            ? calculateIncentivePay('freelance_ratio', 'individual', savedSnap)
            : Number(saved.incentive_pay || 0);
        const legacyUnifiedPay =
          savedPayType === 'freelance_ratio'
            ? Math.round(
                Number(savedSnap?.total_unit || 0) *
                  Number(savedSnap?.unified_unit_fee || settings.unified_unit_fee || 0) *
                  (Number(savedSnap?.applied_rate || 0) / 100)
              )
            : -1;
        const needsFreelanceRepair =
          savedPayType === 'freelance_ratio' &&
          (saved.calc_mode === 'unified' ||
            (legacyUnifiedPay > 0 &&
              Number(saved.incentive_pay) === legacyUnifiedPay &&
              Number(saved.incentive_pay) !== expectedFreelancePay));

        let finalIncentivePay = Number(saved.incentive_pay || 0);
        let finalTaxBreakdown = saved.tax_breakdown || {};
        let finalGrossPay = Number(saved.gross_pay || 0);
        let finalTotalDeductions = Number(saved.total_deductions || 0);
        let finalNetPay = Number(saved.net_pay || 0);
        let finalEmployerCost = Number(saved.employer_cost || 0);

        if (needsFreelanceRepair) {
          finalIncentivePay = expectedFreelancePay;
          const repairedTaxType = saved.tax_breakdown?.is_freelance_gross_up
            ? 'freelance_33_employer'
            : config.tax_type;
          const repairedTotals = calculatePayrollTotals({
            basePay: Number(saved.base_pay || 0),
            incentivePay: finalIncentivePay,
            specialAllowancePay: savedSpecialPay,
            extraAllowances: savedAllowances,
            extraDeductions: savedDeductions,
            taxType: repairedTaxType,
            taxRates: settings.tax_rates,
            withholdingMode: savedWithholdingMode,
            withholdingValue: savedWithholdingValue,
          });
          finalTaxBreakdown = repairedTotals.taxBreakdown;
          finalGrossPay = repairedTotals.grossPay;
          finalTotalDeductions = repairedTotals.totalDeductions;
          finalNetPay = repairedTotals.netPay;
          finalEmployerCost = repairedTotals.employerCost;

          // DB에도 보정된 실수납 기준 스냅샷을 비동기 반영
          supabaseAdmin
            .from('payroll_monthly_records')
            .update({
              calc_mode: 'individual',
              incentive_pay: finalIncentivePay,
              tax_breakdown: finalTaxBreakdown,
              gross_pay: finalGrossPay,
              total_deductions: finalTotalDeductions,
              net_pay: finalNetPay,
              employer_cost: finalEmployerCost,
              updated_at: new Date().toISOString(),
            })
            .eq('id', saved.id)
            .then(() => {});
        }

        record = {
          id: saved.id,
          teacher_id: t.id,
          year_month: yearMonth,
          status: saved.status || 'draft',
          pay_type: savedPayType,
          calc_mode: savedPayType === 'freelance_ratio' ? 'individual' : saved.calc_mode || rules.calcMode,
          grade_snapshot: saved.grade_snapshot || rules.gradeSnapshot,
          tuition_snapshot: savedSnap,
          work_days: Number(saved.work_days || 0),
          base_pay: Number(saved.base_pay || 0),
          incentive_pay: finalIncentivePay,
          special_allowance_pay: savedSpecialPay,
          extra_allowances: savedAllowances,
          extra_deductions: savedDeductions,
          withholding_mode: savedWithholdingMode,
          withholding_value: savedWithholdingValue,
          tax_breakdown: finalTaxBreakdown,
          gross_pay: finalGrossPay,
          total_deductions: finalTotalDeductions,
          net_pay: finalNetPay,
          employer_cost: finalEmployerCost,
          paid_at: saved.paid_at || resolveDefaultPaidAt(yearMonth, settings) || null,
          memo: saved.memo || '',
          updated_at: saved.updated_at,
        };
      } else {
        // 아직 저장 전인 월은 직전 월 설정 이월 + 당월 실시간 수납/시간표/특수학생 데이터 자동 계산으로 초안 생성
        const workDays =
          config.pay_type === 'freelance_daily'
            ? suggestedWorkDays > 0
              ? suggestedWorkDays
              : Number(prev?.work_days || 0)
            : 0;
        const basePay =
          config.pay_type === 'freelance_daily'
            ? Math.round(config.daily_rate * workDays)
            : config.pay_type === 'freelance_ratio'
              ? 0
              : rules.salaryBaseMode === 'hourly'
                ? rules.hourlyBreakdown?.total_base_pay || 0
                : config.base_salary;
        const incentivePay = calculateIncentivePay(config.pay_type, rules.calcMode, liveTuition);
        const specialAllowancePay = liveTuition.special_allowance_pay || 0;
        const defaultAllowances = (config.default_allowances || []).map((a, idx) => ({
          id: a.id || `def-${idx}`,
          label: a.label,
          amount: Number(a.amount || 0),
          is_tax_free: !!a.is_tax_free,
        }));
        const carriedDeductions = (Array.isArray(prev?.extra_deductions) ? prev.extra_deductions : []).map(
          (d: any, idx: number) => ({
            id: d.id || `ded-${idx}`,
            label: d.label,
            amount: Number(d.amount || 0),
          })
        );

        const defaultManualInsurance: ManualInsuranceAmounts | null =
          config.tax_type === 'four_insurance' ? config.manual_insurance || null : null;

        const totals = calculatePayrollTotals({
          basePay,
          incentivePay,
          specialAllowancePay,
          extraAllowances: defaultAllowances,
          extraDeductions: carriedDeductions,
          taxType: config.tax_type,
          taxRates: settings.tax_rates,
          withholdingMode: config.withholding_mode,
          withholdingValue: config.withholding_value,
          manualInsurance: defaultManualInsurance,
        });

        record = {
          teacher_id: t.id,
          year_month: yearMonth,
          status: 'draft',
          pay_type: config.pay_type,
          calc_mode: rules.calcMode,
          grade_snapshot: rules.gradeSnapshot,
          tuition_snapshot: liveTuition,
          work_days: workDays,
          base_pay: basePay,
          incentive_pay: incentivePay,
          special_allowance_pay: specialAllowancePay,
          extra_allowances: defaultAllowances,
          extra_deductions: carriedDeductions,
          withholding_mode: config.withholding_mode,
          withholding_value: config.withholding_value,
          tax_breakdown: totals.taxBreakdown,
          gross_pay: totals.grossPay,
          total_deductions: totals.totalDeductions,
          net_pay: totals.netPay,
          employer_cost: totals.employerCost,
          paid_at: resolveDefaultPaidAt(yearMonth, settings) || null,
          memo: '',
        };
      }

      return {
        teacher: {
          id: t.id,
          name: t.name,
          position: detail?.position || '강사',
          phone: t.phone || '',
          email: t.email || '',
          label_color: detail?.label_color || '#00fff7',
        },
        config,
        record,
        liveTuition,
        suggestedWorkDays,
      };
    });

    return { success: true, data: { settings, rows } };
  } catch (error: any) {
    console.error('getPayrollMonthlyDashboard error:', error);
    return { success: false, error: error.message || '급여 데이터를 불러오는 중 오류가 발생했습니다.' };
  }
}

/**
 * 학원 공통 급여 기준표(인센티브 등급표 · 계산방식 · 4대보험 요율) 저장
 */
export async function savePayrollSettings(settings: PayrollSettings) {
  try {
    const auth = await verifyPayrollManager();
    if (!auth.ok) return { success: false, error: auth.error };

    const { error } = await supabaseAdmin.from('payroll_settings').upsert(
      {
        id: 'default',
        default_base_unit: Number(settings.default_base_unit || 15),
        default_calc_mode: settings.default_calc_mode === 'unified' ? 'unified' : 'individual',
        unified_unit_fee: Number(settings.unified_unit_fee || 0),
        grades: settings.grades || [],
        tax_rates: {
          ...(settings.tax_rates || DEFAULT_PAYROLL_SETTINGS.tax_rates),
          special_student_allowance: Number(
            settings.special_student_allowance ?? DEFAULT_PAYROLL_SETTINGS.special_student_allowance
          ),
          base_hourly_wage: Number(
            settings.base_hourly_wage ?? DEFAULT_PAYROLL_SETTINGS.base_hourly_wage
          ),
          pay_day_type: settings.pay_day_type === 'next' ? 'next' : 'current',
          default_pay_day: Number(
            settings.default_pay_day ?? DEFAULT_PAYROLL_SETTINGS.default_pay_day
          ),
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    console.error('savePayrollSettings error:', error);
    return { success: false, error: error.message || '기준표 저장에 실패했습니다.' };
  }
}

/**
 * 강사별 급여 계약 설정 저장
 */
export async function saveTeacherPayrollConfig(config: TeacherPayrollConfig) {
  try {
    const auth = await verifyPayrollManager();
    if (!auth.ok) return { success: false, error: auth.error };

    const isFreelanceEmployerBurden = config.tax_type === 'freelance_33_employer';
    const dbTaxType = isFreelanceEmployerBurden ? 'freelance_33' : config.tax_type || 'four_insurance';
    const dbWithholdingValue = isFreelanceEmployerBurden
      ? -1
      : config.tax_type === 'freelance_33'
        ? 0
        : Math.max(0, Number(config.withholding_value || 0));

    // 기존 DB pay_type CHECK 제약조건('salary_incentive','freelance_daily','freelance_ratio')과 무중단 호환
    const dbPayType =
      config.pay_type === 'salary_fixed' || config.pay_type === 'salary_hourly'
        ? 'salary_incentive'
        : config.pay_type;

    const { plainMemo } = parseConfigMeta(config.memo);
    const serializedMemo = JSON.stringify({
      __payroll_meta: {
        pay_type: config.pay_type,
        salary_base_mode:
          config.pay_type === 'salary_hourly'
            ? 'hourly'
            : config.salary_base_mode === 'hourly'
              ? 'hourly'
              : 'fixed',
        weekly_hours: Number(config.weekly_hours || 0),
        hourly_wage_override:
          config.hourly_wage_override !== null && config.hourly_wage_override !== undefined
            ? Number(config.hourly_wage_override)
            : null,
        manual_insurance: normalizeManualInsurance(config.manual_insurance),
      },
      text: plainMemo || '',
    });

    const { error } = await supabaseAdmin.from('teacher_payroll_configs').upsert(
      {
        teacher_id: config.teacher_id,
        pay_type: dbPayType,
        hire_date: config.hire_date || null,
        grade_id: config.grade_id || null,
        base_salary: Number(config.base_salary || 0),
        daily_rate: Number(config.daily_rate || 0),
        revenue_ratio: Number(config.revenue_ratio || 0),
        calc_mode: config.calc_mode || 'default',
        unified_unit_fee_override:
          config.unified_unit_fee_override !== null && config.unified_unit_fee_override !== undefined
            ? Number(config.unified_unit_fee_override)
            : null,
        base_unit_override:
          config.base_unit_override !== null && config.base_unit_override !== undefined
            ? Number(config.base_unit_override)
            : null,
        incentive_rate_override:
          config.incentive_rate_override !== null && config.incentive_rate_override !== undefined
            ? Number(config.incentive_rate_override)
            : null,
        tax_type: dbTaxType,
        withholding_mode: config.withholding_mode === 'amount' ? 'amount' : 'percent',
        withholding_value: dbWithholdingValue,
        default_allowances: config.default_allowances || [],
        bank_name: config.bank_name || null,
        bank_account: config.bank_account || null,
        memo: serializedMemo,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'teacher_id' }
    );

    if (error) throw error;
    return { success: true };
  } catch (error: any) {
    console.error('saveTeacherPayrollConfig error:', error);
    return { success: false, error: error.message || '강사 급여 설정 저장에 실패했습니다.' };
  }
}

/**
 * 월별 급여 정산 기록 저장 (임시저장 / 확정 / 지급완료)
 */
export async function saveMonthlyPayrollRecord(record: PayrollMonthlyRecord) {
  try {
    const auth = await verifyPayrollManager();
    if (!auth.ok) return { success: false, error: auth.error };

    const specialPay = Math.round(
      Number(record.special_allowance_pay ?? record.tuition_snapshot?.special_allowance_pay ?? 0)
    );
    const mergedTuitionSnapshot = {
      ...(record.tuition_snapshot || {}),
      special_allowance_pay: specialPay,
    };

    const { data, error } = await supabaseAdmin
      .from('payroll_monthly_records')
      .upsert(
        {
          teacher_id: record.teacher_id,
          year_month: record.year_month,
          status: record.status,
          pay_type: record.pay_type,
          calc_mode: record.calc_mode,
          grade_snapshot: record.grade_snapshot || {},
          tuition_snapshot: mergedTuitionSnapshot,
          work_days: Number(record.work_days || 0),
          base_pay: Math.round(Number(record.base_pay || 0)),
          incentive_pay: Math.round(Number(record.incentive_pay || 0)),
          extra_allowances: record.extra_allowances || [],
          extra_deductions: record.extra_deductions || [],
          withholding_mode: record.withholding_mode || 'percent',
          withholding_value: Number(record.withholding_value || 0),
          tax_breakdown: record.tax_breakdown || {},
          gross_pay: Math.round(Number(record.gross_pay || 0)),
          total_deductions: Math.round(Number(record.total_deductions || 0)),
          net_pay: Math.round(Number(record.net_pay || 0)),
          employer_cost: Math.round(Number(record.employer_cost || 0)),
          paid_at: record.status === 'paid' ? record.paid_at || new Date().toISOString().split('T')[0] : record.paid_at || null,
          memo: record.memo || null,
          updated_by: auth.userId || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'teacher_id,year_month' }
      )
      .select('id')
      .single();

    if (error) throw error;
    return { success: true, id: data?.id };
  } catch (error: any) {
    console.error('saveMonthlyPayrollRecord error:', error);
    return { success: false, error: error.message || '급여 정산 저장에 실패했습니다.' };
  }
}

/**
 * 엑셀형 '4대보험 입력표' 모달 일괄 저장 (단일 호출로 강사 설정 + 당월 정산 기록 동시 반영)
 */
export async function saveBulkFourInsuranceRecords(
  entries: Array<{ config: TeacherPayrollConfig; record: PayrollMonthlyRecord }>
) {
  try {
    const auth = await verifyPayrollManager();
    if (!auth.ok) return { success: false, error: auth.error };
    if (!Array.isArray(entries) || entries.length === 0) {
      return { success: true, count: 0 };
    }

    const results = await Promise.all(
      entries.map(async ({ config, record }) => {
        const [cfgRes, recRes] = await Promise.all([
          saveTeacherPayrollConfig(config),
          saveMonthlyPayrollRecord(record),
        ]);
        if (!cfgRes.success) throw new Error(cfgRes.error || '설정 저장 실패');
        if (!recRes.success) throw new Error(recRes.error || '정산 저장 실패');
        return true;
      })
    );

    return { success: true, count: results.length };
  } catch (error: any) {
    console.error('saveBulkFourInsuranceRecords error:', error);
    return { success: false, error: error.message || '4대보험 일괄 저장 중 오류가 발생했습니다.' };
  }
}

/**
 * 연간 인건비 현황 조회 (1~12월)
 */
export async function getPayrollYearlySummary(year: number) {
  try {
    const auth = await verifyPayrollManager();
    if (!auth.ok) return { success: false, error: auth.error };

    const startYm = `${year}-01`;
    const endYm = `${year}-12`;

    const [teachersRes, recordsRes] = await Promise.all([
      supabaseAdmin
        .from('users')
        .select('id, name, teachers(position)')
        .eq('role', 'teacher')
        .eq('status', 'active')
        .order('name', { ascending: true }),
      supabaseAdmin
        .from('payroll_monthly_records')
        .select('*')
        .gte('year_month', startYm)
        .lte('year_month', endYm),
    ]);

    if (isMissingTableError(recordsRes.error)) {
      return { success: true, data: { rows: [], records: [] } };
    }
    if (teachersRes.error) throw teachersRes.error;
    if (recordsRes.error) throw recordsRes.error;

    const byTeacherMonth = new Map<string, any>();
    (recordsRes.data || []).forEach((r: any) => {
      byTeacherMonth.set(`${r.teacher_id}:${r.year_month}`, r);
    });

    const rows = (teachersRes.data || []).map((t: any) => {
      const detail = Array.isArray(t.teachers) ? t.teachers[0] : t.teachers;
      const months: Record<string, { gross_pay: number; net_pay: number; employer_cost: number; status: string }> = {};
      let annualGross = 0;
      let annualNet = 0;
      let annualEmployerCost = 0;

      for (let m = 1; m <= 12; m++) {
        const mk = String(m).padStart(2, '0');
        const ym = `${year}-${mk}`;
        const rec = byTeacherMonth.get(`${t.id}:${ym}`);
        if (rec) {
          const gross = Number(rec.gross_pay || 0);
          const net = Number(rec.net_pay || 0);
          const emp = Number(rec.employer_cost || gross);
          months[mk] = { gross_pay: gross, net_pay: net, employer_cost: emp, status: rec.status };
          annualGross += gross;
          annualNet += net;
          annualEmployerCost += emp;
        }
      }

      return {
        teacher_id: t.id,
        name: t.name,
        position: detail?.position || '강사',
        months,
        annualGross,
        annualNet,
        annualEmployerCost,
      };
    });

    return { success: true, data: { rows, records: recordsRes.data || [] } };
  } catch (error: any) {
    console.error('getPayrollYearlySummary error:', error);
    return { success: false, error: error.message || '연간 인건비 조회에 실패했습니다.' };
  }
}

/**
 * 강사 본인 급여명세서 조회 (내 정보 -> 급여 명세서 탭 전용)
 * 확정(confirmed) 또는 지급완료(paid) 상태의 본인 명세서만 반환
 */
export async function getMyPayrollRecords(year: number) {
  try {
    const cookieStore = await cookies();
    const userId = cookieStore.get('user_id')?.value;
    const userRole = cookieStore.get('user_role')?.value;

    if (!userId || (userRole !== 'teacher' && userRole !== 'admin')) {
      return { success: false, error: '권한이 없습니다.' };
    }

    const { data, error } = await supabaseAdmin
      .from('payroll_monthly_records')
      .select('*')
      .eq('teacher_id', userId)
      .in('status', ['confirmed', 'paid'])
      .gte('year_month', `${year}-01`)
      .lte('year_month', `${year}-12`)
      .order('year_month', { ascending: false });

    if (isMissingTableError(error)) {
      return { success: true, data: [] };
    }
    if (error) throw error;

    const normalized = (data || []).map((r: any) => ({
      ...r,
      special_allowance_pay: Number(r.special_allowance_pay ?? r.tuition_snapshot?.special_allowance_pay ?? 0),
    })) as PayrollMonthlyRecord[];

    return { success: true, data: normalized };
  } catch (error: any) {
    console.error('getMyPayrollRecords error:', error);
    return { success: false, error: error.message || '급여 명세서를 불러오는데 실패했습니다.' };
  }
}
