import { PAY_TYPE_LABELS, PayrollMonthlyRecord } from '@/types/payroll';
import {
  formatHourlyFormulaText,
  formatIncentiveFormulaText,
  formatSpecialFormulaText,
} from '@/lib/payroll-calculator';

const fmt = (n: number) => `${Math.round(n || 0).toLocaleString('ko-KR')}원`;

export interface PayslipRenderInput {
  record: PayrollMonthlyRecord;
  teacherName: string;
  teacherPosition?: string;
  academyName?: string;
}

/**
 * 순수 HTML5 Canvas 2D로 고해상도(2x) 급여명세서 PNG 생성
 * 외부 라이브러리 의존성 없이 모든 브라우저에서 깨짐 없이 동일한 이미지 출력
 */
export function renderPayslipDataUrl(input: PayslipRenderInput): string {
  const { record, teacherName, teacherPosition = '강사', academyName = 'Coducation (코딩메이커)' } = input;

  const payItems: Array<{ label: string; amount: number; note?: string; subText?: string }> = [];
  if (record.pay_type === 'freelance_daily') {
    payItems.push({
      label: '일급 합계',
      amount: record.base_pay,
      subText: `${record.work_days}일 근무`,
    });
  } else if (
    record.base_pay > 0 ||
    record.pay_type === 'salary_fixed' ||
    record.pay_type === 'salary_hourly' ||
    record.pay_type === 'salary_incentive'
  ) {
    payItems.push({
      label: '기본급',
      amount: record.base_pay,
      subText: formatHourlyFormulaText(record.grade_snapshot?.hourly_breakdown),
    });
  }

  if (
    record.incentive_pay > 0 ||
    record.pay_type === 'salary_incentive' ||
    record.pay_type === 'freelance_ratio'
  ) {
    payItems.push({
      label: record.pay_type === 'freelance_ratio' ? '수강료 비율급' : '초과 인원 인센티브',
      amount: record.incentive_pay,
      subText: formatIncentiveFormulaText(record.pay_type, record.calc_mode, record.tuition_snapshot),
    });
  }

  const specialPay = Number(
    record.special_allowance_pay ?? record.tuition_snapshot?.special_allowance_pay ?? 0
  );
  if (specialPay > 0) {
    payItems.push({
      label: '특수학생 수당',
      amount: specialPay,
      subText: formatSpecialFormulaText(record.tuition_snapshot),
    });
  }

  (record.extra_allowances || []).forEach((a) => {
    if (!a.label && !a.amount) return;
    payItems.push({
      label: a.label || '추가 수당',
      amount: Number(a.amount || 0),
      note: a.is_tax_free ? '비과세' : undefined,
    });
  });

  const tb = record.tax_breakdown || ({} as any);
  if ((tb.gross_up_addition || 0) > 0) {
    payItems.push({
      label: '3.3% 세액 보전',
      amount: Number(tb.gross_up_addition || 0),
      subText: '학원 부담 (약정 실수령액 보장 역산분)',
    });
  }
  const dedItems: Array<{ label: string; amount: number }> = [];
  if (tb.national_pension > 0) dedItems.push({ label: '국민연금', amount: tb.national_pension });
  if (tb.health_insurance > 0) dedItems.push({ label: '건강보험', amount: tb.health_insurance });
  if (tb.long_term_care > 0) dedItems.push({ label: '장기요양보험', amount: tb.long_term_care });
  if (tb.employment_insurance > 0) dedItems.push({ label: '고용보험', amount: tb.employment_insurance });
  if (tb.income_tax > 0) dedItems.push({ label: '근로소득세', amount: tb.income_tax });
  if (tb.local_income_tax > 0) dedItems.push({ label: '지방소득세', amount: tb.local_income_tax });
  if (tb.freelance_income_tax > 0) dedItems.push({ label: '사업소득세 (3%)', amount: tb.freelance_income_tax });
  if (tb.freelance_local_tax > 0) dedItems.push({ label: '지방소득세 (0.3%)', amount: tb.freelance_local_tax });
  (record.extra_deductions || []).forEach((d) => {
    if (!d.label && !d.amount) return;
    dedItems.push({ label: d.label || '기타 공제', amount: Number(d.amount || 0) });
  });

  const maxRows = Math.max(payItems.length, dedItems.length, 4);
  const rowHeight = 48;
  const width = 860;
  const height = 410 + maxRows * rowHeight + (record.memo ? 56 : 0);

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  const fontBase = '"Noto Sans KR", "Malgun Gothic", -apple-system, BlinkMacSystemFont, sans-serif';

  // 배경 (깔끔한 화이트)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // 상단 헤더 바
  ctx.fillStyle = '#0a1837';
  ctx.fillRect(0, 0, width, 108);

  const [y, m] = record.year_month.split('-');
  ctx.fillStyle = '#22d3ee';
  ctx.font = `700 13px ${fontBase}`;
  ctx.fillText(academyName.toUpperCase(), 40, 38);

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 28px ${fontBase}`;
  ctx.fillText(`${y}년 ${Number(m)}월 급여명세서`, 40, 78);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 13px ${fontBase}`;
  ctx.textAlign = 'right';
  const paidText = record.paid_at ? `지급일: ${record.paid_at}` : `정산월: ${record.year_month}`;
  ctx.fillText(paidText, width - 40, 76);
  ctx.textAlign = 'left';

  // 기본 정보 박스
  const infoY = 128;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.fillRect(40, infoY, width - 80, 66);
  ctx.strokeRect(40, infoY, width - 80, 66);

  const gradeName = record.grade_snapshot?.grade_name || '-';
  const yearsText =
    record.grade_snapshot?.years_of_service !== null && record.grade_snapshot?.years_of_service !== undefined
      ? `${record.grade_snapshot.years_of_service + 1}년차`
      : '-';

  const infoCols = [
    { k: '성명 / 직위', v: `${teacherName} (${teacherPosition})` },
    { k: '지급 방식', v: PAY_TYPE_LABELS[record.pay_type] || record.pay_type },
    { k: '등급 / 연차', v: `${gradeName} / ${yearsText}` },
    {
      k: '담당 단위계',
      v: record.tuition_snapshot
        ? record.pay_type === 'salary_incentive'
          ? `${record.tuition_snapshot.total_unit}단위 (초과 ${record.tuition_snapshot.excess_unit})`
          : `${record.tuition_snapshot.total_unit}단위`
        : '-',
    },
  ];
  const colW = (width - 80) / infoCols.length;
  infoCols.forEach((col, i) => {
    const cx = 56 + i * colW;
    ctx.fillStyle = '#64748b';
    ctx.font = `600 11px ${fontBase}`;
    ctx.fillText(col.k, cx, infoY + 24);
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 14px ${fontBase}`;
    ctx.fillText(col.v, cx, infoY + 48);
  });

  // 지급 / 공제 2단 테이블
  const tableY = 214;
  const halfW = (width - 96) / 2;
  const leftX = 40;
  const rightX = leftX + halfW + 16;

  const drawTableHeader = (x: number, title: string, bg: string, fg: string) => {
    ctx.fillStyle = bg;
    ctx.fillRect(x, tableY, halfW, 34);
    ctx.fillStyle = fg;
    ctx.font = `700 14px ${fontBase}`;
    ctx.fillText(title, x + 14, tableY + 22);
    ctx.textAlign = 'right';
    ctx.fillText('금액', x + halfW - 14, tableY + 22);
    ctx.textAlign = 'left';
  };

  drawTableHeader(leftX, '지급 내역 (세전)', '#e0f2fe', '#0369a1');
  drawTableHeader(rightX, '공제 내역', '#fee2e2', '#b91c1c');

  for (let i = 0; i < maxRows; i++) {
    const ry = tableY + 34 + i * rowHeight;
    const isAlt = i % 2 === 1;

    // 좌측 행
    ctx.fillStyle = isAlt ? '#f8fafc' : '#ffffff';
    ctx.fillRect(leftX, ry, halfW, rowHeight);
    ctx.strokeStyle = '#e2e8f0';
    ctx.strokeRect(leftX, ry, halfW, rowHeight);
    const p = payItems[i];
    if (p) {
      const mainY = p.subText ? ry + 20 : ry + 29;
      ctx.fillStyle = '#0f172a';
      ctx.font = `600 13px ${fontBase}`;
      ctx.fillText(p.label, leftX + 14, mainY);
      if (p.note) {
        ctx.fillStyle = '#64748b';
        ctx.font = `500 11px ${fontBase}`;
        const labelW = ctx.measureText(p.label).width;
        ctx.fillText(`(${p.note})`, leftX + 20 + labelW, mainY);
      }
      if (p.subText) {
        ctx.fillStyle = '#64748b';
        ctx.font = `500 10.5px ${fontBase}`;
        ctx.fillText(p.subText, leftX + 14, ry + 38, halfW - 28);
      }
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 13px ${fontBase}`;
      ctx.textAlign = 'right';
      ctx.fillText(fmt(p.amount), leftX + halfW - 14, mainY);
      ctx.textAlign = 'left';
    }

    // 우측 행
    ctx.fillStyle = isAlt ? '#f8fafc' : '#ffffff';
    ctx.fillRect(rightX, ry, halfW, rowHeight);
    ctx.strokeStyle = '#e2e8f0';
    ctx.strokeRect(rightX, ry, halfW, rowHeight);
    const d = dedItems[i];
    if (d) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `600 13px ${fontBase}`;
      ctx.fillText(d.label, rightX + 14, ry + 29);
      ctx.fillStyle = '#b91c1c';
      ctx.font = `700 13px ${fontBase}`;
      ctx.textAlign = 'right';
      ctx.fillText(`-${fmt(d.amount)}`, rightX + halfW - 14, ry + 29);
      ctx.textAlign = 'left';
    }
  }

  // 소계 행
  const subY = tableY + 34 + maxRows * rowHeight;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(leftX, subY, halfW, 38);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(leftX, subY, halfW, 38);
  ctx.fillStyle = '#0369a1';
  ctx.font = `800 14px ${fontBase}`;
  ctx.fillText('총 지급액', leftX + 14, subY + 24);
  ctx.textAlign = 'right';
  ctx.fillText(fmt(record.gross_pay), leftX + halfW - 14, subY + 24);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#fef2f2';
  ctx.fillRect(rightX, subY, halfW, 38);
  ctx.strokeStyle = '#fecaca';
  ctx.strokeRect(rightX, subY, halfW, 38);
  ctx.fillStyle = '#b91c1c';
  ctx.font = `800 14px ${fontBase}`;
  ctx.fillText('총 공제액', rightX + 14, subY + 24);
  ctx.textAlign = 'right';
  ctx.fillText(`-${fmt(record.total_deductions)}`, rightX + halfW - 14, subY + 24);
  ctx.textAlign = 'left';

  // 실수령액 강조 박스
  const netY = subY + 54;
  ctx.fillStyle = '#0a1837';
  ctx.fillRect(40, netY, width - 80, 62);
  ctx.fillStyle = '#67e8f9';
  ctx.font = `700 15px ${fontBase}`;
  ctx.fillText('최종 실수령액 (차인지급액)', 62, netY + 37);
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 26px ${fontBase}`;
  ctx.textAlign = 'right';
  ctx.fillText(fmt(record.net_pay), width - 62, netY + 40);
  ctx.textAlign = 'left';

  // 메모 (있을 경우)
  if (record.memo) {
    const memoY = netY + 78;
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#e2e8f0';
    ctx.fillRect(40, memoY, width - 80, 40);
    ctx.strokeRect(40, memoY, width - 80, 40);
    ctx.fillStyle = '#475569';
    ctx.font = `500 12px ${fontBase}`;
    ctx.fillText(`비고: ${record.memo}`, 54, memoY + 25);
  }

  // 하단 발행 문구
  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 11px ${fontBase}`;
  ctx.textAlign = 'center';
  ctx.fillText(`귀하의 노고에 깊이 감사드립니다. — ${academyName}`, width / 2, height - 18);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function downloadPayslipPng(input: PayslipRenderInput) {
  const dataUrl = renderPayslipDataUrl(input);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `급여명세서_${input.teacherName}_${input.record.year_month}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
