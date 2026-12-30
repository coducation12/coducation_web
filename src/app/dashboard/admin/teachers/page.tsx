import { TeachersManagementView } from "./components/TeachersManagementView";

export const dynamic = 'force-dynamic';

export default function AdminTeachersPage() {
    return <TeachersManagementView isAdmin={true} />;
}
