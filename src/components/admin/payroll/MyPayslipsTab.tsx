'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronLeft, ChevronRight, Download, FileImage, Loader2, Wallet } from 'lucide-react';
import { getMyPayrollRecords } from '@/lib/actions/payroll';
import { PAY_TYPE_LABELS, PayrollMonthlyRecord } from '@/types/payroll';
import {
  formatHourlyFormulaText,
  formatIncentiveFormulaText,
  formatSpecialFormulaText,
} from '@/lib/payroll-calculator';
import { downloadPayslipPng } from '@/lib/payslip-image';
import { PayslipPreviewModal } from './PayslipPreviewModal';

interface MyPayslipsTabProps {
  teacherName: string;
  teacherPosition?: string;
}

export function MyPayslipsTab({ teacherName, teacherPosition }: MyPayslipsTabProps) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [records, setRecords] = useState<PayrollMonthlyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewRecord, setPreviewRecord] = useState<PayrollMonthlyRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const res = await getMyPayrollRecords(year);
        if (!cancelled && res.success) {
          setRecords(res.data || []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [year]);

  const annualNet = records.reduce((sum, r) => sum + (r.net_pay || 0), 0);

  return (
    <div className="space-y-4">
      {/* 연도 선택 및 연간 요약 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-cyan-950/30 border border-cyan-500/20 rounded-xl p-4">
        <div className="flex items-center gap-3">
          <Wallet className="w-5 h-5 text-cyan-400" />
          <div>
            <div className="text-sm font-bold text-slate-100">{year}년 급여명세서</div>
            <div className="text-xs text-slate-400">
              저장된 월별 급여명세서를 확인하고 이미지로 저장할 수 있습니다. (연간 실수령 누계:{' '}
              <span className="font-mono font-bold text-emerald-300">{annualNet.toLocaleString()}원</span>)
            </div>
          </div>
        </div>

        <div className="flex items-center bg-[#0a1837] border border-cyan-500/20 rounded-lg p-1 self-start sm:self-auto">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setYear((y) => y - 1)}
            className="h-7 w-7 text-cyan-100"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <span className="font-mono font-bold text-cyan-200 text-sm px-3">{year}년</span>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setYear((y) => y + 1)}
            className="h-7 w-7 text-cyan-100"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-cyan-300 gap-2">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span className="text-sm">급여명세서를 불러오는 중...</span>
        </div>
      ) : records.length === 0 ? (
        <Card className="bg-[#131d30] border-slate-700">
          <CardContent className="py-16 text-center text-slate-400 text-sm">
            {year}년에 등록된 급여명세서가 없습니다.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {records.map((rec) => {
            const tb = rec.tax_breakdown || ({} as any);
            const [y, m] = rec.year_month.split('-');
            return (
              <Card key={rec.id || rec.year_month} className="bg-[#131d30] border-slate-700/90 shadow-lg">
                <CardHeader className="pb-3 border-b border-slate-700/70 bg-[#182338]">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base sm:text-lg text-slate-100 flex items-center gap-2">
                      <span>{y}년 {Number(m)}월 급여명세서</span>
                    </CardTitle>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewRecord(rec)}
                        className="h-7 px-2 text-xs border-cyan-500/30 text-cyan-200 hover:bg-cyan-500/20 gap-1"
                      >
                        <FileImage className="w-3.5 h-3.5" /> 보기
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          downloadPayslipPng({
                            record: rec,
                            teacherName,
                            teacherPosition,
                          })
                        }
                        className="h-7 px-2.5 text-xs bg-cyan-600 hover:bg-cyan-500 text-white gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> PNG
                      </Button>
                    </div>
                  </div>
                  <div className="text-[11px] text-cyan-400/70">
                    {PAY_TYPE_LABELS[rec.pay_type]} · 등급: {rec.grade_snapshot?.grade_name || '-'}
                    {rec.paid_at ? ` · 지급일: ${rec.paid_at}` : ''}
                  </div>
                </CardHeader>

                <CardContent className="p-3 sm:p-4 space-y-3 text-xs sm:text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* 지급 요약 */}
                    <div className="bg-[#071229]/60 rounded-lg p-3 border border-cyan-500/15 space-y-1.5">
                      <div className="text-[11px] font-bold text-cyan-400">지급 내역</div>
                      {rec.base_pay > 0 && (
                        <div>
                          <div className="flex justify-between">
                            <span className="text-cyan-300/80">
                              {rec.pay_type === 'freelance_daily' ? `일급 (${rec.work_days}일)` : '기본급'}
                            </span>
                            <span className="font-mono text-cyan-100">{rec.base_pay.toLocaleString()}</span>
                          </div>
                          {formatHourlyFormulaText(rec.grade_snapshot?.hourly_breakdown) && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {formatHourlyFormulaText(rec.grade_snapshot?.hourly_breakdown)}
                            </div>
                          )}
                        </div>
                      )}
                      {rec.incentive_pay > 0 && (
                        <div>
                          <div className="flex justify-between">
                            <span className="text-cyan-300/80">
                              {rec.pay_type === 'freelance_ratio' ? '수강료 비율급' : '초과 인원 인센티브'}
                            </span>
                            <span className="font-mono text-emerald-300">+{rec.incentive_pay.toLocaleString()}</span>
                          </div>
                          {formatIncentiveFormulaText(rec.pay_type, rec.calc_mode, rec.tuition_snapshot) && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {formatIncentiveFormulaText(rec.pay_type, rec.calc_mode, rec.tuition_snapshot)}
                            </div>
                          )}
                        </div>
                      )}
                      {(rec.special_allowance_pay || 0) > 0 && (
                        <div>
                          <div className="flex justify-between">
                            <span className="text-cyan-300/80">특수학생 수당</span>
                            <span className="font-mono text-orange-300">
                              +{(rec.special_allowance_pay || 0).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {formatSpecialFormulaText(rec.tuition_snapshot)}
                          </div>
                        </div>
                      )}
                      {(rec.extra_allowances || []).map((a, i) => (
                        <div key={a.id || i} className="flex justify-between">
                          <span className="text-cyan-300/80">{a.label}</span>
                          <span className="font-mono text-cyan-100">+{Number(a.amount || 0).toLocaleString()}</span>
                        </div>
                      ))}
                      {(tb.gross_up_addition || 0) > 0 && (
                        <div className="flex justify-between">
                          <span className="text-cyan-300/80">세액 보전 (학원부담)</span>
                          <span className="font-mono text-blue-300">+{Number(tb.gross_up_addition).toLocaleString()}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-1.5 border-t border-cyan-500/15 font-bold">
                        <span className="text-cyan-200">총 지급액</span>
                        <span className="font-mono text-cyan-100">{rec.gross_pay.toLocaleString()}원</span>
                      </div>
                    </div>

                    {/* 공제 요약 */}
                    <div className="bg-[#071229]/60 rounded-lg p-3 border border-rose-500/15 space-y-1.5">
                      <div className="text-[11px] font-bold text-rose-400">공제 내역</div>
                      {tb.national_pension > 0 && (
                        <div className="flex justify-between">
                          <span className="text-cyan-300/80">국민연금</span>
                          <span className="font-mono text-rose-300">-{tb.national_pension.toLocaleString()}</span>
                        </div>
                      )}
                      {tb.health_insurance > 0 && (
                        <div className="flex justify-between">
                          <span className="text-cyan-300/80">건강보험</span>
                          <span className="font-mono text-rose-300">-{tb.health_insurance.toLocaleString()}</span>
                        </div>
                      )}
                      {tb.long_term_care > 0 && (
                        <div className="flex justify-between">
                          <span className="text-cyan-300/80">장기요양</span>
                          <span className="font-mono text-rose-300">-{tb.long_term_care.toLocaleString()}</span>
                        </div>
                      )}
                      {tb.employment_insurance > 0 && (
                        <div className="flex justify-between">
                          <span className="text-cyan-300/80">고용보험</span>
                          <span className="font-mono text-rose-300">-{tb.employment_insurance.toLocaleString()}</span>
                        </div>
                      )}
                      {(tb.income_tax > 0 || tb.freelance_income_tax > 0) && (
                        <div className="flex justify-between">
                          <span className="text-cyan-300/80">소득세</span>
                          <span className="font-mono text-rose-300">
                            -{((tb.income_tax || 0) + (tb.freelance_income_tax || 0)).toLocaleString()}
                          </span>
                        </div>
                      )}
                      {(tb.local_income_tax > 0 || tb.freelance_local_tax > 0) && (
                        <div className="flex justify-between">
                          <span className="text-cyan-300/80">지방소득세</span>
                          <span className="font-mono text-rose-300">
                            -{((tb.local_income_tax || 0) + (tb.freelance_local_tax || 0)).toLocaleString()}
                          </span>
                        </div>
                      )}
                      {(rec.extra_deductions || []).map((d, i) => (
                        <div key={d.id || i} className="flex justify-between">
                          <span className="text-cyan-300/80">{d.label}</span>
                          <span className="font-mono text-rose-300">-{Number(d.amount || 0).toLocaleString()}</span>
                        </div>
                      ))}
                      <div className="flex justify-between pt-1.5 border-t border-rose-500/15 font-bold">
                        <span className="text-rose-300">총 공제액</span>
                        <span className="font-mono text-rose-300">-{rec.total_deductions.toLocaleString()}원</span>
                      </div>
                    </div>
                  </div>

                  {/* 실수령액 */}
                  <div className="flex items-center justify-between bg-cyan-500/15 border border-cyan-400/30 rounded-lg px-4 py-2.5">
                    <span className="text-xs font-bold text-cyan-200">최종 실수령액</span>
                    <span className="text-lg font-mono font-black text-white">{rec.net_pay.toLocaleString()}원</span>
                  </div>

                  {rec.memo && (
                    <div className="text-xs text-cyan-300/70 bg-[#071229]/50 rounded px-3 py-1.5">
                      비고: {rec.memo}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <PayslipPreviewModal
        isOpen={!!previewRecord}
        onClose={() => setPreviewRecord(null)}
        record={previewRecord}
        teacherName={teacherName}
        teacherPosition={teacherPosition}
      />
    </div>
  );
}
