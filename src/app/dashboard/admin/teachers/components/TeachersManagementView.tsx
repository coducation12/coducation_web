'use client';

import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { User, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import Image from "next/image";
import AddTeacherModal from "./AddTeacherModal";
import EditTeacherModal from "./EditTeacherModal";
import {
    updateTeacherLabelColor,
    toggleTeacherTuitionPermission,
    toggleTeacherPayrollPermission,
    toggleTeacherManagePermission,
    getAllTeachersForAdmin,
} from "@/lib/actions";
import { Checkbox } from "@/components/ui/checkbox";
import { DashboardPageWrapper } from "@/components/common/DashboardPageWrapper";
import { useToast } from "@/hooks/use-toast";

interface Teacher {
    id: string;
    name: string;
    email: string;
    phone: string;
    subject: string;
    position: string;
    status: '활성' | '비활성';
    createdAt: string;
    image?: string;
    labelColor?: string;
    canManageAllPayments: boolean;
    canManagePayroll: boolean;
    canManageTeachers: boolean;
}

interface TeachersManagementViewProps {
    isAdmin?: boolean;
}

export function TeachersManagementView({ isAdmin = false }: TeachersManagementViewProps) {
    const [teachers, setTeachers] = useState<Teacher[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [sortField, setSortField] = useState<string | null>(null);
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const { toast } = useToast();

    useEffect(() => {
        fetchTeachers();
    }, []);

    const handleSort = (field: string) => {
        if (sortField === field) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortDirection('asc');
        }
    };

    const getSortIcon = (field: string) => {
        if (sortField !== field) {
            return <ArrowUpDown className="w-3 h-3 sm:w-4 sm:h-4" />;
        }
        return sortDirection === 'asc' ? (
            <ArrowUp className="w-3 h-3 sm:w-4 sm:h-4" />
        ) : (
            <ArrowDown className="w-3 h-3 sm:w-4 sm:h-4" />
        );
    };

    const getSortedTeachers = (list: Teacher[]) => {
        if (!sortField) return list;

        return [...list].sort((a, b) => {
            let aValue: any = a[sortField as keyof Teacher];
            let bValue: any = b[sortField as keyof Teacher];

            if (typeof aValue === 'string') {
                aValue = aValue.toLowerCase();
                bValue = bValue.toLowerCase();
            }

            if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
            if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
            return 0;
        });
    };

    const fetchTeachers = async () => {
        try {
            setLoading(true);
            const result = await getAllTeachersForAdmin();

            if (result.success && result.data) {
                setTeachers(result.data);
            } else {
                console.error('Error fetching teachers via server action:', result.error);
                setTeachers([]);
                toast({
                    title: "데이터 로드 실패",
                    description: result.error || "강사 정보를 불러오는 중 오류가 발생했습니다.",
                    variant: "destructive",
                });
            }
        } catch (error) {
            console.error('Exception fetching teachers:', error);
            setTeachers([]);
        } finally {
            setLoading(false);
        }
    };

    const handleRefreshTeachers = () => {
        fetchTeachers();
    };

    const handleEditTeacher = (teacher: Teacher) => {
        setEditingTeacher(teacher);
        setIsEditModalOpen(true);
    };

    const handleCloseEditModal = () => {
        setEditingTeacher(null);
        setIsEditModalOpen(false);
    };

    const handleUpdateTeacher = () => {
        fetchTeachers();
        handleCloseEditModal();
    };

    const handleColorChange = async (teacherId: string, color: string) => {
        try {
            const result = await updateTeacherLabelColor(teacherId, color);
            if (result.success) {
                setTeachers(prev => prev.map(t => t.id === teacherId ? { ...t, labelColor: color } : t));
                toast({
                    title: "색상 변경 완료",
                    description: "강사 라벨 색상이 업데이트되었습니다.",
                });
            } else {
                toast({
                    title: "색상 변경 실패",
                    description: result.error || "색상 업데이트 중 오류가 발생했습니다.",
                    variant: "destructive",
                });
            }
        } catch {
            toast({
                title: "오류 발생",
                description: "색상 업데이트 중 오류가 발생했습니다.",
                variant: "destructive",
            });
        }
    };

    const handleTeacherManageToggle = async (teacherId: string, checked: boolean) => {
        try {
            const result = await toggleTeacherManagePermission(teacherId, checked);
            if (result.success) {
                setTeachers(prev => prev.map(t => t.id === teacherId ? { ...t, canManageTeachers: checked } : t));
                toast({
                    title: "권한 변경 완료",
                    description: `강사 관리 권한이 ${checked ? '부여' : '해제'}되었습니다.`,
                });
            } else {
                toast({
                    title: "권한 변경 실패",
                    description: result.error || "권한 변경 중 오류가 발생했습니다.",
                    variant: "destructive",
                });
            }
        } catch {
            toast({
                title: "오류 발생",
                description: "권한 변경 중 오류가 발생했습니다.",
                variant: "destructive",
            });
        }
    };

    const handleTuitionPermissionToggle = async (teacherId: string, checked: boolean) => {
        try {
            const result = await toggleTeacherTuitionPermission(teacherId, checked);
            if (result.success) {
                setTeachers(prev => prev.map(t => t.id === teacherId ? { ...t, canManageAllPayments: checked } : t));
                toast({
                    title: "권한 변경 완료",
                    description: `수납 관리 권한이 ${checked ? '부여' : '해제'}되었습니다.`,
                });
            } else {
                toast({
                    title: "권한 변경 실패",
                    description: result.error || "권한 변경 중 오류가 발생했습니다.",
                    variant: "destructive",
                });
            }
        } catch {
            toast({
                title: "오류 발생",
                description: "권한 변경 중 오류가 발생했습니다.",
                variant: "destructive",
            });
        }
    };

    const handlePayrollPermissionToggle = async (teacherId: string, checked: boolean) => {
        try {
            const result = await toggleTeacherPayrollPermission(teacherId, checked);
            if (result.success) {
                setTeachers(prev => prev.map(t => t.id === teacherId ? { ...t, canManagePayroll: checked } : t));
                toast({
                    title: "권한 변경 완료",
                    description: `급여 관리 권한이 ${checked ? '부여' : '해제'}되었습니다.`,
                });
            } else {
                toast({
                    title: "권한 변경 실패",
                    description: result.error || "권한 변경 중 오류가 발생했습니다.",
                    variant: "destructive",
                });
            }
        } catch {
            toast({
                title: "오류 발생",
                description: "권한 변경 중 오류가 발생했습니다.",
                variant: "destructive",
            });
        }
    };

    if (loading) {
        return (
            <DashboardPageWrapper>
                <div className="text-cyan-100 text-center py-20">강사 정보를 불러오는 중...</div>
            </DashboardPageWrapper>
        );
    }

    const totalCols = isAdmin ? 10 : 7;

    return (
        <DashboardPageWrapper>
            <div className="flex items-center justify-between mb-6 pr-2">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-bold text-cyan-100 drop-shadow-[0_0_6px_#00fff7]">강사 관리</h1>
                </div>
                <AddTeacherModal onAddTeacher={handleRefreshTeachers} />
            </div>

            <Card className="bg-gradient-to-br from-cyan-900/20 to-blue-900/20 border-cyan-500/30">
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <Table className="text-[12px] sm:text-sm">
                            <TableHeader>
                                <TableRow className="border-cyan-500/20 hover:bg-transparent">
                                    <TableHead className="text-cyan-200 text-center w-[60px] sm:w-[80px] whitespace-nowrap">프로필</TableHead>
                                    <TableHead className="text-cyan-200 w-[100px] whitespace-nowrap">
                                        <div className="flex items-center gap-1 cursor-pointer select-none" onClick={() => handleSort('name')}>
                                            이름 <span className="hidden sm:inline-block">{getSortIcon('name')}</span>
                                        </div>
                                    </TableHead>
                                    <TableHead className="text-cyan-200 text-center w-[60px] sm:w-[80px] whitespace-nowrap">라벨</TableHead>
                                    <TableHead className="text-cyan-200 whitespace-nowrap">
                                        <div className="flex items-center gap-1 cursor-pointer select-none" onClick={() => handleSort('email')}>
                                            이메일 <span className="hidden sm:inline-block">{getSortIcon('email')}</span>
                                        </div>
                                    </TableHead>
                                    <TableHead className="text-cyan-200 whitespace-nowrap">
                                        <div className="flex items-center gap-1 cursor-pointer select-none" onClick={() => handleSort('phone')}>
                                            연락처 <span className="hidden sm:inline-block">{getSortIcon('phone')}</span>
                                        </div>
                                    </TableHead>
                                    <TableHead className="text-cyan-200 text-center whitespace-nowrap">
                                        <div className="flex items-center gap-1 justify-center cursor-pointer select-none" onClick={() => handleSort('position')}>
                                            직위 <span className="hidden sm:inline-block">{getSortIcon('position')}</span>
                                        </div>
                                    </TableHead>
                                    <TableHead className="text-cyan-200 text-center whitespace-nowrap">담당 과목</TableHead>
                                    {isAdmin && (
                                        <>
                                            <TableHead className="text-cyan-200 text-center whitespace-nowrap">강사 관리자</TableHead>
                                            <TableHead className="text-cyan-200 text-center whitespace-nowrap">수납 관리자</TableHead>
                                            <TableHead className="text-cyan-200 text-center whitespace-nowrap">급여 관리자</TableHead>
                                        </>
                                    )}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {getSortedTeachers(teachers).length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={totalCols} className="text-center text-cyan-200 py-12">
                                            등록된 강사가 없습니다.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    getSortedTeachers(teachers).map((teacher) => (
                                        <TableRow
                                            key={teacher.id}
                                            className="border-cyan-500/10 cursor-pointer hover:bg-cyan-500/5 transition-colors group whitespace-nowrap"
                                            onClick={() => handleEditTeacher(teacher)}
                                        >
                                            <TableCell className="py-2 sm:py-4">
                                                <div className="flex justify-center">
                                                    <div className="relative w-8 h-8 sm:w-10 sm:h-10 rounded-full overflow-hidden border-2 border-cyan-400/30">
                                                        {teacher.image ? (
                                                            <Image
                                                                src={teacher.image}
                                                                alt={teacher.name}
                                                                fill
                                                                className="object-cover"
                                                            />
                                                        ) : (
                                                            <div className="flex items-center justify-center h-full bg-cyan-900/20">
                                                                <User className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-400" />
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell className="font-medium text-cyan-100">
                                                {teacher.name}
                                            </TableCell>
                                            <TableCell className="py-2 sm:py-4">
                                                <div className="flex justify-center items-center">
                                                    <input
                                                        type="color"
                                                        value={teacher.labelColor || '#00fff7'}
                                                        onChange={(e) => handleColorChange(teacher.id, e.target.value)}
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="w-6 h-6 sm:w-8 sm:h-8 rounded-full border-none cursor-pointer bg-transparent overflow-hidden"
                                                        style={{ padding: 0 }}
                                                    />
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-cyan-200/80 max-w-[150px] truncate sm:max-w-none">
                                                {teacher.email}
                                            </TableCell>
                                            <TableCell className="text-cyan-200/80">
                                                {teacher.phone}
                                            </TableCell>
                                            <TableCell className="text-center text-cyan-200/80">
                                                {teacher.position}
                                            </TableCell>
                                            <TableCell className="text-center text-cyan-200/80">
                                                {teacher.subject}
                                            </TableCell>
                                            {isAdmin && (
                                                <>
                                                    <TableCell className="py-2 sm:py-4">
                                                        <div className="flex justify-center items-center">
                                                            <Checkbox
                                                                checked={teacher.canManageTeachers}
                                                                onCheckedChange={(checked) => handleTeacherManageToggle(teacher.id, !!checked)}
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="h-4 w-4 sm:h-5 sm:w-5 border-cyan-500/50 data-[state=checked]:bg-sky-600 data-[state=checked]:text-white"
                                                            />
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-2 sm:py-4">
                                                        <div className="flex justify-center items-center">
                                                            <Checkbox
                                                                checked={teacher.canManageAllPayments}
                                                                onCheckedChange={(checked) => handleTuitionPermissionToggle(teacher.id, !!checked)}
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="h-4 w-4 sm:h-5 sm:w-5 border-cyan-500/50 data-[state=checked]:bg-cyan-600 data-[state=checked]:text-white"
                                                            />
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="py-2 sm:py-4">
                                                        <div className="flex justify-center items-center">
                                                            <Checkbox
                                                                checked={teacher.canManagePayroll}
                                                                onCheckedChange={(checked) => handlePayrollPermissionToggle(teacher.id, !!checked)}
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="h-4 w-4 sm:h-5 sm:w-5 border-cyan-500/50 data-[state=checked]:bg-emerald-600 data-[state=checked]:text-white"
                                                            />
                                                        </div>
                                                    </TableCell>
                                                </>
                                            )}
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            <EditTeacherModal
                teacher={editingTeacher}
                isOpen={isEditModalOpen}
                onClose={handleCloseEditModal}
                onUpdate={handleUpdateTeacher}
            />
        </DashboardPageWrapper>
    );
}
