'use client';

import * as React from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface UnitInputProps extends Omit<React.ComponentProps<typeof Input>, 'type'> {
  unit?: string;
  wrapperClassName?: string;
  selectOnFocus?: boolean;
}

/**
 * 급여 문서용 숫자 입력 컴포넌트
 * - 브라우저 기본 위/아래 증감 화살표(spinner) 완전 제거
 * - 마우스 스크롤로 숫자가 실수로 바뀌는 현상 방지
 * - 클릭 또는 Tab 이동으로 포커스 진입 시 기존 입력값 전체 자동 선택 (바로 덮어쓰기 가능)
 * - 단위('원', '%', '명', '시간', '일' 등)를 입력창 내부 우측에 자동 표시
 */
export function UnitInput({
  unit,
  className,
  wrapperClassName,
  selectOnFocus = true,
  onWheel,
  onFocus,
  onMouseUp,
  ...props
}: UnitInputProps) {
  const justFocusedRef = React.useRef(false);
  const padRight = !unit
    ? 'pr-2.5'
    : unit.length >= 2
      ? 'pr-10'
      : 'pr-7';

  return (
    <div className={cn('relative flex items-center', wrapperClassName)}>
      <Input
        type="number"
        onFocus={(e) => {
          if (selectOnFocus) {
            justFocusedRef.current = true;
            e.currentTarget.select();
          }
          onFocus?.(e);
        }}
        onMouseUp={(e) => {
          if (selectOnFocus && justFocusedRef.current) {
            justFocusedRef.current = false;
            e.preventDefault();
            e.currentTarget.select();
          }
          onMouseUp?.(e);
        }}
        onWheel={(e) => {
          e.currentTarget.blur();
          onWheel?.(e);
        }}
        className={cn(
          'bg-[#0e1726] border-slate-600/80 text-slate-100 placeholder:text-slate-500 focus-visible:ring-1 focus-visible:ring-cyan-400 focus-visible:border-cyan-400 font-mono font-bold text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none',
          padRight,
          className
        )}
        {...props}
      />
      {unit && (
        <span className="pointer-events-none select-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-sans font-medium text-slate-400">
          {unit}
        </span>
      )}
    </div>
  );
}
