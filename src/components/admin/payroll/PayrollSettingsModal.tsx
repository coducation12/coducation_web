'use client';

import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UnitInput } from './UnitInput';
import { PayrollGrade, PayrollSettings } from '@/types/payroll';
import { savePayrollSettings } from '@/lib/actions/payroll';
import { useToast } from '@/hooks/use-toast';
import { Plus, Trash2, Save, Settings2, Check } from 'lucide-react';

interface PayrollSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: PayrollSettings;
  onSaved: (next: PayrollSettings) => void;
}

const inputCls =
  'bg-[#0e1726] border-slate-600 text-slate-100 placeholder:text-slate-500 focus-visible:ring-1 focus-visible:ring-cyan-400 focus-visible:border-cyan-400';

export function PayrollSettingsModal({
  isOpen,
  onClose,
  settings,
  onSaved,
}: PayrollSettingsModalProps) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<PayrollSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(JSON.parse(JSON.stringify(settings)));
    }
  }, [isOpen, settings]);

  const updateGrade = (idx: number, field: 'name' | 'incentive_rate', value: string | number) => {
    setDraft((prev) => {
      const nextGrades = [...prev.grades];
      if (field === 'incentive_rate') {
        const rate = Number(value) || 0;
        nextGrades[idx] = { ...nextGrades[idx], incentive_rate: rate, freelance_rate: rate };
      } else {
        nextGrades[idx] = { ...nextGrades[idx], name: String(value) };
      }
      return { ...prev, grades: nextGrades };
    });
  };

  const addGrade = () => {
    setDraft((prev) => ({
      ...prev,
      grades: [
        ...prev.grades,
        {
          id: `grade-${Date.now()}`,
          name: `${prev.grades.length + 1}등급`,
          min_years: 0,
          base_unit: prev.default_base_unit || 15,
          incentive_rate: 25,
          freelance_rate: 25,
        },
      ],
    }));
  };

  const removeGrade = (idx: number) => {
    if (draft.grades.length <= 1) {
      toast({ title: '최소 1개의 등급이 필요합니다.', variant: 'destructive' });
      return;
    }
    setDraft((prev) => ({
      ...prev,
      grades: prev.grades.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const normalized: PayrollSettings = {
        ...draft,
        grades: draft.grades.map((g: PayrollGrade) => ({
          ...g,
          base_unit: draft.default_base_unit,
          freelance_rate: g.incentive_rate,
        })),
      };
      const res = await savePayrollSettings(normalized);
      if (res.success) {
        toast({ title: '급여 설정 저장 완료', description: '기본 단가 및 인센티브 등급표가 저장되었습니다.' });
        onSaved(normalized);
        onClose();
      } else {
        toast({ title: '저장 실패', description: res.error, variant: 'destructive' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[96vw] max-w-5xl max-h-[92vh] flex flex-col gap-0 rounded-xl bg-[#131d30] border-slate-600/80 text-slate-100 p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="shrink-0 bg-[#1a2740] px-4 sm:px-5 py-3.5 pr-10 text-left border-b border-slate-700">
          <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2 text-slate-100">
            <Settings2 className="w-5 h-5 text-cyan-400 shrink-0" />
            급여 설정
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3.5 sm:space-y-4">
          {/* 1. 인센티브 기본 계산 방식 & 고정 높이 기준값 입력 바 */}
          <section className="bg-[#1a263c] border border-slate-700 rounded-xl p-3.5 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-700">
              <div>
                <h3 className="text-sm font-bold text-slate-100">1. 인센티브 기본 계산 방식 및 공통 단가</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  수납액 산정 방식과 기본 시급, 초과 기준 인원, 특수학생 추가 수당, 급여 지급일을 설정합니다.
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-start gap-1.5 bg-[#121b2c] border border-slate-700 rounded-lg px-2.5 py-1.5 shrink-0 w-full sm:w-auto">
                <Label className="text-xs font-semibold text-slate-200 whitespace-nowrap mr-1">급여 지급일</Label>
                <div className="flex items-center gap-1.5">
                  <Select
                    value={draft.pay_day_type === 'next' ? 'next' : 'current'}
                    onValueChange={(v: 'current' | 'next') => setDraft((p) => ({ ...p, pay_day_type: v }))}
                  >
                    <SelectTrigger className="!h-7 w-[72px] bg-[#0e1726] border-slate-600 text-slate-100 text-xs px-2">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-[#162033] border-slate-600 text-slate-100">
                      <SelectItem value="current" className="text-xs">당월</SelectItem>
                      <SelectItem value="next" className="text-xs">익월</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select
                    value={String(draft.default_pay_day ?? 25)}
                    onValueChange={(v) => setDraft((p) => ({ ...p, default_pay_day: Number(v) }))}
                  >
                    <SelectTrigger className="!h-7 w-[82px] bg-[#0e1726] border-slate-600 text-cyan-300 font-bold text-xs px-2">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-[#162033] border-slate-600 text-slate-100 max-h-64">
                      <SelectItem value="0" className="text-xs">미지정</SelectItem>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <SelectItem key={d} value={String(d)} className="text-xs">
                          {d}일
                        </SelectItem>
                      ))}
                      <SelectItem value="99" className="text-xs">말일</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, default_calc_mode: 'individual' }))}
                className={`p-3.5 rounded-lg border text-left transition-all ${
                  draft.default_calc_mode === 'individual'
                    ? 'bg-sky-500/15 border-sky-400 text-slate-100'
                    : 'bg-[#121b2c] border-slate-700 text-slate-400 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">학생 개별 수납액 연동</span>
                  {draft.default_calc_mode === 'individual' && (
                    <span className="w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  수납관리의 담당 학생별 실제 수납액 합계(2인 공동담당 시간표 비율 안분)를 기준으로 계산
                </p>
              </button>

              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, default_calc_mode: 'unified' }))}
                className={`p-3.5 rounded-lg border text-left transition-all ${
                  draft.default_calc_mode === 'unified'
                    ? 'bg-sky-500/15 border-sky-400 text-slate-100'
                    : 'bg-[#121b2c] border-slate-700 text-slate-400 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">학원비 통합 단가 일괄 적용</span>
                  {draft.default_calc_mode === 'unified' && (
                    <span className="w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  월급+인센티브 초과 단위 × 통합 학원비 단가 × 등급 비율(%)로 계산 (프리랜서 비율제는 항상 실수납액 기준)
                </p>
              </button>
            </div>

            {/* 높이 고정 하단 입력 바: PC에서 4열 고정 높이, 모바일/태블릿에서는 자연스러운 1~2열 배치 */}
            <div className="sm:h-[104px] lg:h-[58px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-center gap-2 sm:gap-2.5 rounded-lg px-3 sm:px-3.5 py-2.5 border border-slate-700 bg-[#121b2c]">
              <div className="flex items-center justify-between gap-2 h-9 px-2.5 rounded-md bg-[#162136] border border-slate-700/80">
                <Label className="text-xs font-semibold text-slate-200 whitespace-nowrap">기본 시급</Label>
                <UnitInput
                  unit="원"
                  min={0}
                  value={draft.base_hourly_wage ?? 10320}
                  onChange={(e) => setDraft((p) => ({ ...p, base_hourly_wage: Number(e.target.value) || 0 }))}
                  wrapperClassName="w-28"
                  className="h-7 text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-2 h-9 px-2.5 rounded-md bg-[#162136] border border-slate-700/80">
                <Label className="text-xs font-semibold text-slate-200 whitespace-nowrap">초과 기준</Label>
                <UnitInput
                  unit="명"
                  step="0.5"
                  min={0}
                  value={draft.default_base_unit}
                  onChange={(e) => setDraft((p) => ({ ...p, default_base_unit: Number(e.target.value) || 0 }))}
                  wrapperClassName="w-20"
                  className="h-7 text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-2 h-9 px-2.5 rounded-md bg-[#162136] border border-slate-700/80">
                <Label className="text-xs font-semibold text-orange-300 whitespace-nowrap">특수학생(인당)</Label>
                <UnitInput
                  unit="원"
                  min={0}
                  value={draft.special_student_allowance ?? 10000}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, special_student_allowance: Number(e.target.value) || 0 }))
                  }
                  wrapperClassName="w-28"
                  className="h-7 text-xs text-orange-300"
                />
              </div>

              {draft.default_calc_mode === 'unified' ? (
                <div className="flex items-center justify-between gap-2 h-9 px-2.5 rounded-md bg-[#162136] border border-sky-500/40">
                  <Label className="text-xs font-semibold text-sky-300 whitespace-nowrap">통합 학원비 단가</Label>
                  <UnitInput
                    unit="원"
                    min={0}
                    value={draft.unified_unit_fee}
                    onChange={(e) => setDraft((p) => ({ ...p, unified_unit_fee: Number(e.target.value) || 0 }))}
                    wrapperClassName="w-28"
                    className="h-7 text-xs text-sky-200"
                  />
                </div>
              ) : (
                <div className="hidden sm:block h-9" aria-hidden="true" />
              )}
            </div>
          </section>

          {/* 2. 등급별 인센티브 기준표 (2~3열 그리드, 등급명 + 단일 비율%) */}
          <section className="bg-[#1a263c] border border-slate-700 rounded-xl p-3.5 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-700">
              <div>
                <h3 className="text-sm font-bold text-slate-100">2. 등급별 인센티브 기준표</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  등급명과 적용 비율(%)을 등록해 두면 강사별로 선택 시 자동 반영됩니다.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addGrade}
                className="border-slate-600 bg-[#0e1726] text-slate-200 hover:bg-slate-800 h-8 text-xs font-semibold gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> 등급 추가
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {draft.grades.map((g, idx) => (
                <div
                  key={g.id}
                  className="flex items-center gap-1.5 bg-[#121b2c] border border-slate-700 rounded-lg p-2 hover:border-slate-500 transition-colors"
                >
                  <Input
                    value={g.name}
                    placeholder="등급명"
                    onChange={(e) => updateGrade(idx, 'name', e.target.value)}
                    className={`${inputCls} flex-1 min-w-0 h-8 text-xs px-2`}
                  />
                  <UnitInput
                    unit="%"
                    step="0.5"
                    min={0}
                    max={100}
                    value={g.incentive_rate}
                    onChange={(e) => updateGrade(idx, 'incentive_rate', e.target.value)}
                    wrapperClassName="w-20 shrink-0"
                    className="h-8 text-sky-300 text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeGrade(idx)}
                    className="h-7 w-7 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 shrink-0"
                    title="등급 삭제"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </section>
        </div>

        <DialogFooter className="shrink-0 flex-row justify-end px-4 sm:px-5 py-3 bg-[#1a2740] border-t border-slate-700 gap-2 sm:space-x-0">
          <Button variant="ghost" onClick={onClose} className="text-slate-300 hover:bg-slate-800">
            취소
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving}
            className="bg-cyan-600 hover:bg-cyan-500 text-white font-bold gap-2"
          >
            <Save className="w-4 h-4" />
            {saving ? '저장 중...' : '저장'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
