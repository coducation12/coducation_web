import { getAuthenticatedUser } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { DashboardPageWrapper } from '@/components/common/DashboardPageWrapper';
import { PayrollDashboard } from '@/components/admin/payroll/PayrollDashboard';

export const dynamic = 'force-dynamic';

export default async function TeacherPayrollPage() {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect('/login');
  }

  if (user.role !== 'admin' && !user.can_manage_payroll) {
    redirect('/dashboard/teacher');
  }

  return (
    <DashboardPageWrapper>
      <PayrollDashboard />
    </DashboardPageWrapper>
  );
}
