import { getAuthenticatedUser } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { DashboardPageWrapper } from '@/components/common/DashboardPageWrapper';
import { PayrollDashboard } from '@/components/admin/payroll/PayrollDashboard';

export const dynamic = 'force-dynamic';

export default async function AdminPayrollPage() {
  const user = await getAuthenticatedUser();

  if (!user || user.role !== 'admin') {
    redirect('/login');
  }

  return (
    <DashboardPageWrapper>
      <PayrollDashboard />
    </DashboardPageWrapper>
  );
}
