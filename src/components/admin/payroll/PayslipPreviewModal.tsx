'use client';

import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { PayrollMonthlyRecord } from '@/types/payroll';
import { downloadPayslipPng, renderPayslipDataUrl } from '@/lib/payslip-image';
import { Download, FileImage } from 'lucide-react';

interface PayslipPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: PayrollMonthlyRecord | null;
  teacherName: string;
  teacherPosition?: string;
}

export function PayslipPreviewModal({
  isOpen,
  onClose,
  record,
  teacherName,
  teacherPosition = '강사',
}: PayslipPreviewModalProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    if (isOpen && record) {
      const url = renderPayslipDataUrl({ record, teacherName, teacherPosition });
      setDataUrl(url);
    } else {
      setDataUrl('');
    }
  }, [isOpen, record, teacherName, teacherPosition]);

  if (!record) return null;

  const handleDownload = () => {
    downloadPayslipPng({ record, teacherName, teacherPosition });
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[96vw] max-w-3xl max-h-[92vh] flex flex-col gap-0 rounded-xl bg-[#131d30] border-slate-600/80 text-slate-100 p-0 overflow-hidden shadow-2xl">
        <DialogHeader className="shrink-0 bg-[#1a2740] px-4 sm:px-5 py-3.5 pr-10 text-left border-b border-slate-700">
          <DialogTitle className="text-sm sm:text-lg font-bold text-slate-100 flex items-center gap-2">
            <FileImage className="w-5 h-5 text-cyan-400 shrink-0" />
            <span className="truncate">{teacherName} {teacherPosition} · {record.year_month} 급여명세서</span>
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4 flex justify-center bg-[#0c1322]">
          {dataUrl && (
            <img
              src={dataUrl}
              alt={`${teacherName} ${teacherPosition} ${record.year_month} 급여명세서`}
              className="max-w-full h-auto rounded border border-slate-700 shadow-lg"
            />
          )}
        </div>

        <DialogFooter className="shrink-0 flex-row justify-end px-4 sm:px-5 py-3 bg-[#1a2740] border-t border-slate-700 gap-2 sm:space-x-0">
          <Button variant="ghost" onClick={onClose} className="text-slate-300 hover:bg-slate-800">
            닫기
          </Button>
          <Button onClick={handleDownload} className="bg-cyan-600 hover:bg-cyan-500 text-white font-bold gap-2">
            <Download className="w-4 h-4" />
            명세서 PNG 다운로드
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
