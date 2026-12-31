'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Settings2,
  Wallet,
  TrendingDown,
  Banknote,
  Building2,
  FileImage,
  Search,
  AlertTriangle,
  Loader2,
  BarChart3,
  Check,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEFAULT_PAYROLL_SETTINGS,
  PAY_TYPE_LABELS,
  PayrollDashboardRow,
  PayrollSettings,
} from '@/types/payroll';
import { getPayrollMonthlyDashboard } from '@/lib/actions/payroll';
import { TeacherTuitionDetailModal } from './TeacherTuitionDetailModal';
import { PayrollSettingsModal } from './PayrollSettingsModal';
import { PayrollRowSheet } from './PayrollRowSheet';
import { PayrollExcelModal } from './PayrollExcelModal';
import { PayslipPreviewModal } from './PayslipPreviewModal';
import { YearlyPayrollModal } from './YearlyPayrollModal';
import { FourInsuranceBulkModal } from './FourInsuranceBulkModal';

export function PayrollDashboard() {
  const [selectedYm, setSelectedYm] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [loading, setLoading] = useState(true);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [settings, setSettings] = useState<PayrollSettings>(DEFAULT_PAYROLL_SETTINGS);
  const [rows, setRows] = useState<PayrollDashboardRow[]>([]);
  const [expandedTeacherId, setExpandedTeacherId] = useState<string | null>(null);

  // 모달 상태
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isBulkInsuranceOpen, setIsBulkInsuranceOpen] = useState(false);
  const [isYearlyOpen, setIsYearlyOpen] = useState(false);
  const [isExcelOpen, setIsExcelOpen] = useState(false);
  const [selectedRowForTuition, setSelectedRowForTuition] = useState<PayrollDashboardRow | null>(null);
  const [selectedRowForPayslip, setSelectedRowForPayslip] = useState<PayrollDashboardRow | null>(null);

  const selectedYear = parseInt(selectedYm.split('-')[0], 10);

  const fetchMonthly = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getPayrollMonthlyDashboard(selectedYm);
      if (res.success && res.data) {
        setNeedsMigration(false);
        setSettings(res.data.settings);
        setRows(res.data.rows);
      } else {
        if ((res as any).needsMigration) setNeedsMigration(true);
        setErrorMsg(res.error || '데이터를 불러오지 못했습니다.');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedYm]);

  useEffect(() => {
    fetchMonthly();
  }, [fetchMonthly]);

  const handleMonthStep = (step: number) => {
    const [y, m] = selectedYm.split('-').map(Number);
    const next = new Date(y, m - 1 + step, 1);
    setSelectedYm(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`);
    setExpandedTeacherId(null);
  };

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => {
        const extra =
          (r.record.extra_allowances || []).reduce((s, a) => s + (Number(a.amount) || 0), 0) +
          (r.record.tax_breakdown?.gross_up_addition || 0);
        acc.base += r.record.base_pay || 0;
        acc.incentive += r.record.incentive_pay || 0;
        acc.special += r.record.special_allowance_pay || 0;
        acc.extra += extra;
        acc.gross += r.record.gross_pay || 0;
        acc.deductions += r.record.total_deductions || 0;
        acc.net += r.record.net_pay || 0;
        acc.employer += r.record.employer_cost || 0;
        return acc;
      },
      { base: 0, incentive: 0, special: 0, extra: 0, gross: 0, deductions: 0, net: 0, employer: 0 }
    );
  }, [rows]);

  return (
    <div className="space-y-6">
      {/* 상단 헤더 (모바일: 제목+월이동 1행 / 기능버튼 3등분 2행) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-start sm:items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-3xl font-bold text-cyan-100 drop-shadow-[0_0_8px_#00fff7]">
              급여 · 인건비 관리
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5 sm:mt-1">
              행을 터치하면 아래로 상세 급여 정산 및 계약 설정 시트가 펼쳐집니다.
            </p>
          </div>

          {/* 모바일 전용 상단 우측 월 선택기 */}
          <div className="flex sm:hidden items-center bg-slate-900/90 border border-slate-700 rounded-lg p-0.5 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => handleMonthStep(-1)}
              className="text-slate-200 hover:bg-slate-800 h-7 w-7"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-xs font-mono font-bold text-slate-100 min-w-[64px] text-center">
              {selectedYm}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => handleMonthStep(1)}
              className="text-slate-200 hover:bg-slate-800 h-7 w-7"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsSettingsOpen(true)}
            className="bg-slate-800/80 hover:bg-slate-700 text-slate-100 border-slate-600 h-8 sm:h-9 px-2 sm:px-3 text-xs gap-1 sm:gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
            <span className="truncate">급여 설정</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsBulkInsuranceOpen(true)}
            className="bg-slate-800/80 hover:bg-slate-700 text-slate-100 border-slate-600 h-8 sm:h-9 px-2 sm:px-3 text-xs gap-1 sm:gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
            <span className="truncate">공제 설정</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsYearlyOpen(true)}
            className="bg-slate-800/80 hover:bg-slate-700 text-slate-100 border-slate-600 h-8 sm:h-9 px-2 sm:px-3 text-xs gap-1 sm:gap-1.5"
          >
            <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
            <span className="truncate">연간현황</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsExcelOpen(true)}
            className="bg-slate-800/80 hover:bg-slate-700 text-slate-100 border-slate-600 h-8 sm:h-9 px-2 sm:px-3 text-xs gap-1 sm:gap-1.5"
          >
            <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
            <span className="truncate">엑셀</span>
          </Button>

          {/* 태블릿/PC용 월 선택기 */}
          <div className="hidden sm:flex items-center bg-slate-900/90 border border-slate-700 rounded-lg p-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => handleMonthStep(-1)}
              className="text-slate-200 hover:bg-slate-800 h-7 w-7 sm:h-8 sm:w-8"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm sm:text-base font-mono font-bold text-slate-100 min-w-[82px] text-center">
              {selectedYm}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => handleMonthStep(1)}
              className="text-slate-200 hover:bg-slate-800 h-7 w-7 sm:h-8 sm:w-8"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* DB 마이그레이션 미적용 안내 */}
      {needsMigration && (
        <Card className="bg-amber-950/30 border-amber-500/40">
          <CardContent className="p-4 flex items-start gap-3 text-amber-200 text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">DB 마이그레이션 SQL 실행이 필요합니다.</p>
              <p className="text-xs text-amber-200/80 mt-1">{errorMsg}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 상단 4개 요약 카드 */}
      {!needsMigration && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <Card className="bg-[#132038]/90 border-slate-700/80">
            <CardHeader className="p-2.5 sm:p-3 sm:pb-1 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-[11px] sm:text-xs font-medium text-slate-300 truncate">총 지급액 (세전)</CardTitle>
              <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400/80 shrink-0" />
            </CardHeader>
            <CardContent className="p-2.5 sm:p-3 pt-1">
              <div className="text-sm sm:text-xl xl:text-2xl font-bold font-mono text-slate-100 truncate">
                {totals.gross.toLocaleString()}원
              </div>
            </CardContent>
          </Card>

          <Card className="bg-[#132038]/90 border-slate-700/80">
            <CardHeader className="p-2.5 sm:p-3 sm:pb-1 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-[11px] sm:text-xs font-medium text-rose-300 truncate">총 공제액 (4대·원천)</CardTitle>
              <TrendingDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400/80 shrink-0" />
            </CardHeader>
            <CardContent className="p-2.5 sm:p-3 pt-1">
              <div className="text-sm sm:text-xl xl:text-2xl font-bold font-mono text-rose-300 truncate">
                -{totals.deductions.toLocaleString()}원
              </div>
            </CardContent>
          </Card>

          <Card className="bg-[#132038]/90 border-slate-700/80">
            <CardHeader className="p-2.5 sm:p-3 sm:pb-1 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-[11px] sm:text-xs font-medium text-emerald-300 truncate">총 실수령액</CardTitle>
              <Banknote className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400/80 shrink-0" />
            </CardHeader>
            <CardContent className="p-2.5 sm:p-3 pt-1">
              <div className="text-sm sm:text-xl xl:text-2xl font-bold font-mono text-emerald-300 truncate">
                {totals.net.toLocaleString()}원
              </div>
            </CardContent>
          </Card>

          <Card className="bg-[#132038]/90 border-slate-700/80">
            <CardHeader className="p-2.5 sm:p-3 sm:pb-1 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-[11px] sm:text-xs font-medium text-blue-300 truncate">학원 총 인건비</CardTitle>
              <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-400/80 shrink-0" />
            </CardHeader>
            <CardContent className="p-2.5 sm:p-3 pt-1">
              <div className="text-sm sm:text-xl xl:text-2xl font-bold font-mono text-blue-200 truncate">
                {totals.employer.toLocaleString()}원
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 통합 월별 급여 정산 & 설정 아코디언 테이블 (상태 컬럼 제거로 더욱 깔끔한 구성) */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-300">
          <Loader2 className="w-8 h-8 animate-spin text-cyan-400" />
          <span className="text-sm">급여 및 수납 연동 데이터를 불러오는 중...</span>
        </div>
      ) : (
        <Card className="bg-[#111c30]/95 border-slate-700/80 overflow-hidden shadow-xl">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table className="text-xs sm:text-sm">
                <TableHeader>
                  <TableRow className="border-slate-700/80 hover:bg-transparent bg-slate-900/90">
                    <TableHead className="text-slate-200 font-semibold whitespace-nowrap px-2.5 sm:px-4">성명 / 직위</TableHead>
                    <TableHead className="hidden xl:table-cell text-slate-200 font-semibold text-center whitespace-nowrap">연차/등급</TableHead>
                    <TableHead className="hidden md:table-cell text-slate-200 font-semibold text-center whitespace-nowrap">지급방식</TableHead>
                    <TableHead className="hidden md:table-cell text-slate-200 font-semibold text-center whitespace-nowrap">단위계 (초과)</TableHead>
                    <TableHead className="text-slate-200 font-semibold text-center whitespace-nowrap px-1.5 sm:px-4">
                      <span className="sm:hidden">수납</span>
                      <span className="hidden sm:inline">당월 수납현황</span>
                    </TableHead>
                    <TableHead className="hidden md:table-cell text-slate-200 font-semibold text-right whitespace-nowrap">기본/일급</TableHead>
                    <TableHead className="hidden md:table-cell text-slate-200 font-semibold text-right whitespace-nowrap">인센티브</TableHead>
                    <TableHead className="hidden xl:table-cell text-slate-200 font-semibold text-right whitespace-nowrap">특수수당</TableHead>
                    <TableHead className="hidden xl:table-cell text-slate-200 font-semibold text-right whitespace-nowrap">추가지급</TableHead>
                    <TableHead className="hidden md:table-cell text-slate-200 font-semibold text-right whitespace-nowrap">공제액</TableHead>
                    <TableHead className="text-slate-200 font-semibold text-right whitespace-nowrap px-2 sm:px-4">실수령액</TableHead>
                    <TableHead className="text-slate-200 font-semibold text-center whitespace-nowrap px-1.5 sm:px-4">명세서</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={12} className="text-center py-12 text-slate-400">
                        등록된 활성 강사가 없습니다.
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((row) => {
                      const { teacher, record, liveTuition } = row;
                      const snap = record.id ? record.tuition_snapshot || liveTuition : liveTuition;
                      const specialPay = record.special_allowance_pay || 0;
                      const grossUpAdd = record.tax_breakdown?.gross_up_addition || 0;
                      const extraTotal =
                        (record.extra_allowances || []).reduce((s, a) => s + (Number(a.amount) || 0), 0) +
                        grossUpAdd;
                      const isAllPaid = snap.total_count > 0 && snap.paid_count === snap.total_count;
                      const isExpanded = expandedTeacherId === teacher.id;
                      const isSaved = !!record.id;

                      return (
                        <React.Fragment key={teacher.id}>
                          <TableRow
                            onClick={() => setExpandedTeacherId(isExpanded ? null : teacher.id)}
                            className={`border-slate-800 cursor-pointer transition-colors whitespace-nowrap ${
                              isExpanded ? 'bg-slate-800/90 hover:bg-slate-800' : 'hover:bg-slate-800/50'
                            }`}
                          >
                            <TableCell className="font-bold text-slate-100 px-2.5 sm:px-4 py-2.5">
                              <div className="flex items-center gap-1.5 sm:gap-2">
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 shrink-0" />
                                )}
                                <span
                                  className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: teacher.label_color || '#00fff7' }}
                                />
                                <span>{teacher.name}</span>
                                <span className="text-[10px] sm:text-[11px] font-normal text-slate-400">{teacher.position}</span>
                                {isSaved && (
                                  <span
                                    title="당월 급여 저장됨 (강사 명세서 공개)"
                                    className="inline-flex items-center justify-center w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-emerald-500/20 text-emerald-400 shrink-0"
                                  >
                                    <Check className="w-2.5 h-2.5" />
                                  </span>
                                )}
                              </div>
                              {/* 모바일 전용 요약 보조줄 (생략된 지급방식 · 단위계 표시) */}
                              <div className="md:hidden text-[10px] font-normal text-slate-400 pl-5 mt-0.5">
                                {PAY_TYPE_LABELS[record.pay_type]} · {snap.total_unit}단위
                                {record.pay_type === 'salary_incentive' && snap.excess_unit > 0
                                  ? `(+${snap.excess_unit})`
                                  : ''}
                              </div>
                            </TableCell>
                            <TableCell className="hidden xl:table-cell text-center text-xs text-slate-300">
                              <div>{record.grade_snapshot?.grade_name || '미지정'}</div>
                              {record.grade_snapshot?.years_of_service !== null &&
                                record.grade_snapshot?.years_of_service !== undefined && (
                                  <div className="text-[10px] text-slate-400">
                                    {record.grade_snapshot.years_of_service + 1}년차
                                  </div>
                                )}
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-center">
                              <Badge variant="outline" className="border-slate-600 bg-slate-800/60 text-slate-200 text-[11px]">
                                {PAY_TYPE_LABELS[record.pay_type]}
                              </Badge>
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-center font-mono text-xs">
                              <span className="text-slate-100 font-bold">{snap.total_unit}</span>
                              {record.pay_type === 'salary_incentive' && snap.excess_unit > 0 && (
                                <span className="ml-1 text-emerald-400 font-bold">(+{snap.excess_unit})</span>
                              )}
                            </TableCell>
                            <TableCell className="text-center px-1.5 sm:px-4" onClick={(e) => e.stopPropagation()}>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setSelectedRowForTuition(row)}
                                className={`h-7 px-2 sm:px-2.5 text-[11px] sm:text-xs font-mono font-bold gap-1 ${
                                  snap.total_count === 0
                                    ? 'border-slate-700 text-slate-400 bg-slate-900/40'
                                    : isAllPaid
                                      ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20'
                                      : 'border-amber-500/40 text-amber-300 bg-amber-500/10 hover:bg-amber-500/20'
                                }`}
                                title="당월 담당학생 수납내역 상세 보기"
                              >
                                <span>
                                  {snap.paid_count}/{snap.total_count}
                                </span>
                                <Search className="hidden sm:inline w-3 h-3 opacity-80" />
                              </Button>
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-right font-mono text-slate-200">
                              {record.base_pay.toLocaleString()}
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-right font-mono text-emerald-300">
                              {record.incentive_pay > 0 ? `+${record.incentive_pay.toLocaleString()}` : '0'}
                            </TableCell>
                            <TableCell
                              className="hidden xl:table-cell text-right font-mono text-orange-300"
                              title={
                                snap.special_unit
                                  ? `특수교육대상자 ${snap.special_student_count || 0}명 (${snap.special_unit}단위)`
                                  : undefined
                              }
                            >
                              {specialPay > 0 ? `+${specialPay.toLocaleString()}` : '0'}
                            </TableCell>
                            <TableCell
                              className="hidden xl:table-cell text-right font-mono text-sky-300"
                              title={grossUpAdd > 0 ? `3.3% 학원부담 세액보전 +${grossUpAdd.toLocaleString()}원 포함` : undefined}
                            >
                              {extraTotal > 0 ? `+${extraTotal.toLocaleString()}` : '0'}
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-right font-mono text-rose-300">
                              {record.total_deductions > 0 ? `-${record.total_deductions.toLocaleString()}` : '0'}
                            </TableCell>
                            <TableCell className="text-right font-mono px-2 sm:px-4">
                              <div className="font-black text-white">{record.net_pay.toLocaleString()}원</div>
                              <div className="md:hidden text-[10px] font-normal text-slate-400 mt-0.5">
                                {record.total_deductions > 0 ? `공제 -${record.total_deductions.toLocaleString()}` : '공제 0'}
                              </div>
                            </TableCell>
                            <TableCell className="text-center px-1.5 sm:px-4" onClick={(e) => e.stopPropagation()}>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => setSelectedRowForPayslip(row)}
                                className="h-7 w-7 text-slate-300 hover:text-white hover:bg-slate-700/60"
                                title="급여명세서 이미지(PNG) 미리보기 및 다운로드"
                              >
                                <FileImage className="w-4 h-4" />
                              </Button>
                            </TableCell>
                          </TableRow>

                          {isExpanded && (
                            <TableRow className="hover:bg-transparent border-0">
                              <TableCell colSpan={12} className="p-0">
                                <PayrollRowSheet
                                  row={row}
                                  settings={settings}
                                  yearMonth={selectedYm}
                                  onSaved={fetchMonthly}
                                />
                              </TableCell>
                            </TableRow>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </TableBody>
                {rows.length > 0 && (
                  <TableFooter className="bg-slate-900/95 border-t-2 border-slate-700 font-bold">
                    <TableRow className="hover:bg-transparent whitespace-nowrap">
                      <TableCell className="text-slate-200 font-bold px-2.5 sm:px-4">
                        합계 ({rows.length}명)
                      </TableCell>
                      <TableCell className="hidden xl:table-cell" />
                      <TableCell className="hidden md:table-cell" />
                      <TableCell className="hidden md:table-cell" />
                      <TableCell className="px-1.5 sm:px-4" />
                      <TableCell className="hidden md:table-cell text-right font-mono text-slate-100">
                        {totals.base.toLocaleString()}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-right font-mono text-emerald-300">
                        +{totals.incentive.toLocaleString()}
                      </TableCell>
                      <TableCell className="hidden xl:table-cell text-right font-mono text-orange-300">
                        +{totals.special.toLocaleString()}
                      </TableCell>
                      <TableCell className="hidden xl:table-cell text-right font-mono text-sky-300">
                        +{totals.extra.toLocaleString()}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-right font-mono text-rose-300">
                        -{totals.deductions.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-white px-2 sm:px-4">
                        {totals.net.toLocaleString()}원
                      </TableCell>
                      <TableCell className="text-center text-[10px] sm:text-[11px] text-blue-300 font-mono px-1.5 sm:px-4">
                        <span className="hidden sm:inline">총 {totals.employer.toLocaleString()}원</span>
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 모달들 */}
      <FourInsuranceBulkModal
        isOpen={isBulkInsuranceOpen}
        onClose={() => setIsBulkInsuranceOpen(false)}
        yearMonth={selectedYm}
        rows={rows}
        settings={settings}
        onSaved={(next) => {
          if (next) setSettings(next);
          fetchMonthly();
        }}
      />

      <PayrollSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onSaved={(next) => {
          setSettings(next);
          fetchMonthly();
        }}
      />

      <YearlyPayrollModal
        isOpen={isYearlyOpen}
        onClose={() => setIsYearlyOpen(false)}
        defaultYear={selectedYear}
      />

      <TeacherTuitionDetailModal
        isOpen={!!selectedRowForTuition}
        onClose={() => setSelectedRowForTuition(null)}
        teacherName={selectedRowForTuition?.teacher.name || ''}
        teacherPosition={selectedRowForTuition?.teacher.position}
        yearMonth={selectedYm}
        snapshot={
          selectedRowForTuition
            ? selectedRowForTuition.record.id
              ? selectedRowForTuition.record.tuition_snapshot || selectedRowForTuition.liveTuition
              : selectedRowForTuition.liveTuition
            : null
        }
      />

      <PayrollExcelModal
        isOpen={isExcelOpen}
        onClose={() => setIsExcelOpen(false)}
        defaultYearMonth={selectedYm}
      />

      <PayslipPreviewModal
        isOpen={!!selectedRowForPayslip}
        onClose={() => setSelectedRowForPayslip(null)}
        record={selectedRowForPayslip?.record || null}
        teacherName={selectedRowForPayslip?.teacher.name || ''}
        teacherPosition={selectedRowForPayslip?.teacher.position}
      />
    </div>
  );
}
