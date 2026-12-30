import { getAuthenticatedUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TeachersManagementView } from "@/app/dashboard/admin/teachers/components/TeachersManagementView";

export const dynamic = 'force-dynamic';

export default async function TeacherManageTeachersPage() {
    const user = await getAuthenticatedUser();

    if (!user) {
        redirect("/login");
    }

    if (user.role !== "admin" && !user.can_manage_teachers) {
        redirect("/dashboard/teacher");
    }

    return <TeachersManagementView isAdmin={user.role === "admin"} />;
}
