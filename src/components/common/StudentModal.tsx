"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Trash2, User, Users, Calendar, BookOpen, MessageSquare, CreditCard, RefreshCcw } from "lucide-react";
import { getTeacherColorSet } from "@/lib/colors";
import { deleteStudent, getCurriculums } from "@/lib/actions";
import { useToast } from "@/hooks/use-toast";

interface ClassSchedule {
    day: string;
    startTime: string;
    endTime: string;
    teacherId?: string; // 추가됨
}

interface Student {
    id: string;
    studentId?: string;
    name: string;
    birthDate: string;
    course: string;
    sub_subject?: string;
    phone: string;
    parentPhone: string;
    email: string;
    status: string;
    enrollment_date?: string;
    memo?: string;
    academy: string;
    tuition_fee?: number; // 추가됨
    classSchedules?: ClassSchedule[];
    assignedTeachers?: Array<{ id: string, name: string }>; // 객체 배열로 복구
    category?: string;
    is_special_education?: boolean;
}

interface StudentModalProps {
    mode: "add" | "edit";
    student?: Student | null;
    isOpen?: boolean;
    onClose?: () => void;
    onSave: (formData: any) => Promise<void>;
    triggerText?: string;
    teachers?: { id: string, name: string, label_color?: string }[]; // 강사 목록 추가
    currentUserId?: string; // 새 스케줄 생성 시 기본값으로 사용할 로그인된 강사 ID
    academies?: string[]; // 학원 목록 추가
}

const subjects = [
    "블록 코딩", "프로그래밍 언어", "Ai 바이브 코딩", "자격증", "디지털 드로잉", "3D 모델링", "프로젝트"
];

const daysOfWeek = [
    { id: "monday", label: "월요일" },
    { id: "tuesday", label: "화요일" },
    { id: "wednesday", label: "수요일" },
    { id: "thursday", label: "목요일" },
    { id: "friday", label: "금요일" },
    { id: "saturday", label: "토요일" },
    { id: "sunday", label: "일요일" }
];

// 휴대폰번호 포맷팅 함수
const formatPhoneNumber = (value: string): string => {
    const numbers = value.replace(/[^0-9]/g, '');
    if (numbers.length > 11) return numbers.slice(0, 11);
    if (numbers.length <= 3) return numbers;
    else if (numbers.length <= 7) return `${numbers.slice(0, 3)}-${numbers.slice(3)}`;
    else return `${numbers.slice(0, 3)}-${numbers.slice(3, 7)}-${numbers.slice(7)}`;
};

// 시간 포맷팅 함수
const formatTime = (value: string): string => {
    const numbers = value.replace(/[^0-9]/g, '');
    if (numbers.length > 4) return numbers.slice(0, 4);
    if (numbers.length >= 2) {
        const hours = numbers.slice(0, 2);
        const minutes = numbers.slice(2, 4);
        const hourNum = parseInt(hours);
        if (hourNum > 23) return '23' + (minutes || '');
        if (numbers.length >= 4) {
            const minuteNum = parseInt(minutes);
            if (minuteNum > 59) return hours + '59';
            return `${hours}:${minutes}`;
        }
        return `${hours}${minutes}`;
    }
    return numbers;
};

// 금액 포맷팅 함수 (3자리 쉼표)
const formatAmount = (value: string | number): string => {
    const num = String(value).replace(/[^0-9]/g, '');
    if (!num) return "";
    return Number(num).toLocaleString();
};

// 커리큘럼 마스터 목록 세션 캐시 (모달이 열릴 때 1회만 조회)
let cachedCurriculums: any[] | null = null;
let curriculumsInFlight: Promise<any[]> | null = null;

async function fetchCurriculumsCached(): Promise<any[]> {
    if (cachedCurriculums) return cachedCurriculums;
    if (curriculumsInFlight) return curriculumsInFlight;

    curriculumsInFlight = (async () => {
        try {
            const result = await getCurriculums();
            if (result.success) {
                const list = result.data || [];
                cachedCurriculums = list;
                return list;
            }
        } finally {
            curriculumsInFlight = null;
        }
        return [];
    })();

    return curriculumsInFlight;
}

export default function StudentModal({ mode, student, isOpen, onClose, onSave, triggerText, teachers = [], currentUserId, academies = ["코딩메이커", "광양코딩"] }: StudentModalProps) {
    const { toast } = useToast();
    const defaultTeacherId = currentUserId || (teachers.length === 1 ? teachers[0].id : "");

    const [internalOpen, setInternalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showConfirmDialog, setShowConfirmDialog] = useState(false);
    const [originalData, setOriginalData] = useState<any>(null);
    const [formData, setFormData] = useState({
        studentId: "",
        name: "",
        birthYear: "",
        password: "",
        subject: "", // Category (분류)
        sub_subject: "", // Subject Name (과목)
        phone: "",
        parentPhone: "",
        email: "",
        enrollment_date: new Date().toISOString().split('T')[0],
        status: "상담",
        memo: "",
        academy: academies[0] || "",
        tuition_fee: 0, // 숫자로 저장
        classSchedules: [
            { day: "", startTime: "", endTime: "", teacherId: "" },
            { day: "", startTime: "", endTime: "", teacherId: "" }
        ] as ClassSchedule[],
        is_special_education: false
    });

    const [curriculums, setCurriculums] = useState<any[]>(() => cachedCurriculums || []);
    const [categories, setCategories] = useState<string[]>(() => {
        if (!cachedCurriculums) return [];
        const uniqueCategories = Array.from(new Set(cachedCurriculums.map((c: any) => c.category))).filter(Boolean) as string[];
        return [...uniqueCategories, "기타"];
    });
    const [subjectsForCategory, setSubjectsForCategory] = useState<string[]>([]);

    const isControlled = isOpen !== undefined;
    const dialogOpen = isControlled ? isOpen : internalOpen;
    const setDialogOpen = isControlled ? (open: boolean) => !open && onClose?.() : setInternalOpen;

    useEffect(() => {
        if (!dialogOpen || curriculums.length > 0) return;
        let cancelled = false;
        const fetchCurriculumData = async () => {
            const data = await fetchCurriculumsCached();
            if (!cancelled && data.length > 0) {
                setCurriculums(data);
                const uniqueCategories = Array.from(new Set(data.map((c: any) => c.category))).filter(Boolean) as string[];
                setCategories([...uniqueCategories, "기타"]);
            }
        };
        fetchCurriculumData();
        return () => { cancelled = true; };
    }, [dialogOpen, curriculums.length]);

    useEffect(() => {
        if (mode === "edit" && student) {
            // 커리큘럼 데이터가 있으면 현재 과목명(student.course)에 해당하는 카테고리 찾기
            let resolvedCategory = student.category || "";
            let resolvedSubject = student.course || "";

            if (!resolvedCategory && resolvedSubject && curriculums.length > 0) {
                const matchedCurriculum = curriculums.find(c => c.title === resolvedSubject);
                if (matchedCurriculum) {
                    resolvedCategory = matchedCurriculum.category;
                } else {
                    resolvedCategory = "기타";
                }
            }

            const initialData = {
                studentId: student.studentId || "",
                name: student.name,
                birthYear: student.birthDate || "",
                password: "", // 수정 시 비밀번호는 비워둠
                subject: resolvedCategory, 
                sub_subject: resolvedSubject,
                phone: student.phone || "",
                parentPhone: student.parentPhone || "",
                email: student.email || "",
                enrollment_date: student.enrollment_date || new Date().toISOString().split('T')[0],
                status: student.status || "상담",
                memo: student.memo || "",
                academy: student.academy || academies[0] || "",
                tuition_fee: student.tuition_fee || 0, // 숫자로 설정
                classSchedules: student.classSchedules && student.classSchedules.length > 0
                    ? student.classSchedules.map(s => ({
                        ...s,
                        teacherId: s.teacherId || defaultTeacherId
                    }))
                    : [{ day: "", startTime: "", endTime: "", teacherId: defaultTeacherId }],
                is_special_education: student.is_special_education || false
            };
            setFormData(initialData);
            setOriginalData(initialData);

            // 카테고리에 맞는 세부 과목 목록 업데이트
            if (resolvedCategory) {
                const subjects = curriculums
                    .filter(c => c.category === resolvedCategory)
                    .map(c => c.title);
                setSubjectsForCategory(subjects);
            }
        } else if (mode === "add") {
            setFormData({
                studentId: "",
                name: "",
                birthYear: "",
                password: "",
                subject: "",
                sub_subject: "",
                phone: "",
                parentPhone: "",
                email: "",
                enrollment_date: new Date().toISOString().split('T')[0],
                status: "상담",
                memo: "",
                academy: academies[0] || "",
                tuition_fee: 0, // 0으로 초기화
                classSchedules: [
                    { day: "", startTime: "", endTime: "", teacherId: defaultTeacherId },
                    { day: "", startTime: "", endTime: "", teacherId: defaultTeacherId }
                ],
                is_special_education: false
            });
        }
    }, [mode, student, dialogOpen, teachers.length, curriculums.length]);

    useEffect(() => {
        if (formData.subject) {
            const subjects = curriculums
                .filter(c => c.category === formData.subject)
                .map(c => c.title);
            setSubjectsForCategory(subjects);
        } else {
            setSubjectsForCategory([]);
        }
    }, [formData.subject, curriculums]);

    // ID 자동 생성 및 중복 체크 로직
    useEffect(() => {
        const updateUniqueId = async () => {
            if (mode === 'add') {
                const yearSuffix = formData.birthYear.length >= 4
                    ? formData.birthYear.slice(-2)
                    : (formData.birthYear.length === 2 ? formData.birthYear : "");

                if (formData.name && yearSuffix) {
                    const baseId = formData.name + yearSuffix;
                    try {
                        // 서버 액션 호출하여 중복 없는 아이디 확보
                        const { getUniqueUsername } = await import("@/lib/actions");
                        const uniqueId = await getUniqueUsername(baseId);
                        setFormData(prev => ({ ...prev, studentId: uniqueId }));
                    } catch (error) {
                        console.error("아이디 생성 오류:", error);
                        setFormData(prev => ({ ...prev, studentId: baseId }));
                    }
                }
            }
        };

        const timer = setTimeout(updateUniqueId, 500); // 타이핑 중 잦은 호출 방지
        return () => clearTimeout(timer);
    }, [formData.name, formData.birthYear, mode]);

    const handleInputChange = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handlePhoneChange = (field: 'phone' | 'parentPhone', value: string) => {
        setFormData(prev => ({ ...prev, [field]: formatPhoneNumber(value) }));
    };

    const handleAmountChange = (field: string, value: string) => {
        // 숫자 부분만 추출하여 숫자로 저장
        const num = Number(value.replace(/[^0-9]/g, '')) || 0;
        setFormData(prev => ({ ...prev, [field]: num }));
    };

    const handleScheduleChange = (index: number, field: keyof ClassSchedule, value: string) => {
        setFormData(prev => {
            const newSchedules = prev.classSchedules.map((s, i) => {
                if (i !== index) return s;

                let newValue = (field === 'startTime' || field === 'endTime') ? formatTime(value) : value;
                const updatedSchedule = { ...s, [field]: newValue };

                // 시작 시간을 입력했고, 종료 시간이 비어있거나 시작 시간과 연동 중일 때 자동 계산 (1.5시간)
                if (field === 'startTime' && newValue.length === 5 && newValue.includes(':')) {
                    try {
                        const [hours, minutes] = newValue.split(':').map(Number);
                        const date = new Date();
                        date.setHours(hours, minutes + 90); // 90분 추가

                        const endHours = String(date.getHours()).padStart(2, '0');
                        const endMinutes = String(date.getMinutes()).padStart(2, '0');
                        updatedSchedule.endTime = `${endHours}:${endMinutes}`;
                    } catch (e) {
                        // 계산 실패 시 무시
                    }
                }

                return updatedSchedule;
            });
            return { ...prev, classSchedules: newSchedules };
        });
    };

    const addSchedule = () => {
        setFormData(prev => ({
            ...prev,
            classSchedules: [...prev.classSchedules, {
                day: "",
                startTime: "",
                endTime: "",
                teacherId: defaultTeacherId
            }]
        }));
    };

    const removeSchedule = (index: number) => {
        if (formData.classSchedules.length > 1) {
            setFormData(prev => ({ ...prev, classSchedules: prev.classSchedules.filter((_, i) => i !== index) }));
        }
    };

    const getDiff = () => {
        if (!originalData) return [];
        const diff = [];
        const labels: { [key: string]: string } = {
            name: "이름",
            birthYear: "출생년도",
            subject: "분류",
            sub_subject: "과목",
            phone: "본인 연락처",
            parentPhone: "학부모 연락처",
            email: "이메일",
            status: "상태",
            enrollment_date: "수강 시작일",
            memo: "메모",
            academy: "소속 학원",
            tuition_fee: "기준 학원비",
            password: "비밀번호",
            is_special_education: "특수교육대상자"
        };

        for (const key in labels) {
            if (formData[key as keyof typeof formData] !== originalData[key as keyof typeof formData]) {
                if (key === 'password' && !formData.password) continue;
                diff.push({
                    label: labels[key],
                    old: String(originalData[key as keyof typeof originalData] || "(공백)"),
                    new: String(formData[key as keyof typeof formData] || "(공백)")
                });
            }
        }

        // 스케줄 비교 (간략히)
        const oldScheds = JSON.stringify(originalData.classSchedules);
        const newScheds = JSON.stringify(formData.classSchedules);
        if (oldScheds !== newScheds) {
            diff.push({
                label: "수업 스케줄",
                old: `${originalData.classSchedules.length}개 슬롯`,
                new: `${formData.classSchedules.length}개 슬롯 (참고: 시간/강사가 변경됨)`
            });
        }

        return diff;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        // 간단한 필수 입력 검증
        if (mode === 'add' && (!formData.studentId || !formData.password)) {
            toast({
                title: "입력 오류",
                description: "아이디와 비밀번호를 입력해주세요.",
                variant: "destructive",
            });
            return;
        }
        if (!formData.name || !formData.subject) {
            toast({
                title: "입력 오류",
                description: "이름과 과목을 입력해주세요.",
                variant: "destructive",
            });
            return;
        }

        if (mode === 'edit') {
            const diff = getDiff();
            if (diff.length === 0) {
                toast({
                    title: "변경 내역 없음",
                    description: "수정된 내용이 없습니다.",
                });
                return;
            }
            setShowConfirmDialog(true);
        } else {
            try {
                setIsSubmitting(true);
                await onSave(formData);
                if (!isControlled) {
                    setInternalOpen(false);
                } else {
                    onClose?.();
                }
            } catch (error) {
                console.error("저장 중 오류 발생:", error);
            } finally {
                setIsSubmitting(false);
            }
        }
    };

    const handleConfirmSave = async () => {
        try {
            setIsSubmitting(true);
            await onSave(formData);
            setShowConfirmDialog(false);
            if (!isControlled) {
                setInternalOpen(false);
            } else {
                onClose?.();
            }
        } catch (error) {
            console.error("확인 저장 중 오류 발생:", error);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            {!isControlled && (
                <DialogTrigger asChild>
                    <Button className="bg-cyan-600 hover:bg-cyan-700 text-white shadow-[0_0_10px_rgba(0,255,247,0.2)]">
                        <Plus className="w-4 h-4 mr-2" />
                        {triggerText || (mode === "add" ? "학생 추가" : "수정")}
                    </Button>
                </DialogTrigger>
            )}
            <DialogContent className="max-w-2xl max-h-[95vh] overflow-y-auto bg-[#0a1120] border-cyan-500/30 text-cyan-50 scrollbar-hide">
                <DialogHeader className="border-b border-cyan-500/20 pb-4">
                    <DialogTitle className="text-2xl font-bold text-cyan-100 flex items-center gap-2">
                        <User className="w-6 h-6 text-cyan-400" />
                        {mode === "add" ? "신규 학생 등록" : "학생 정보 수정"}
                    </DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-6 pt-4">
                    {/* 1행: 이름, 출생년도, 등록일 */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">이름</Label>
                            <Input
                                value={formData.name}
                                onChange={(e) => handleInputChange("name", e.target.value)}
                                disabled={mode === "edit"}
                                className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400 disabled:opacity-80 disabled:cursor-not-allowed"
                                placeholder="학생 이름"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">출생년도</Label>
                            <Input
                                value={formData.birthYear}
                                onChange={(e) => handleInputChange("birthYear", e.target.value)}
                                maxLength={4}
                                disabled={mode === "edit"}
                                className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400 disabled:opacity-80 disabled:cursor-not-allowed"
                                placeholder="예: 2010"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">
                                <Calendar className="w-4 h-4" /> 등록일
                            </Label>
                            <Input
                                type="date"
                                value={formData.enrollment_date}
                                onChange={(e) => handleInputChange("enrollment_date", e.target.value)}
                                className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400 disabled:opacity-80 disabled:cursor-not-allowed"
                            />
                        </div>
                    </div>

                    {/* 2행: 아이디, 비밀번호, 학원 */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-cyan-500/10 pt-4">
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">아이디 (ID)</Label>
                            <Input
                                value={formData.studentId}
                                onChange={(e) => handleInputChange("studentId", e.target.value)}
                                disabled
                                className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400 disabled:opacity-80 disabled:cursor-not-allowed"
                                placeholder="이름+뒷자리2자리(자동생성)"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">
                                {mode === "add" ? "비밀번호" : "새 비밀번호 (선택)"}
                            </Label>
                            <Input
                                type="password"
                                value={formData.password}
                                onChange={(e) => handleInputChange("password", e.target.value)}
                                className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400"
                                placeholder={mode === "add" ? "비밀번호 입력" : "변경 시에만 입력"}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">소속 학원</Label>
                            <Select value={formData.academy} onValueChange={(v) => handleInputChange("academy", v)}>
                                <SelectTrigger className="bg-cyan-950/30 border-cyan-500/30">
                                    <SelectValue placeholder="학원 선택" />
                                </SelectTrigger>
                                <SelectContent className="bg-[#0f172a] border-cyan-500/30 text-cyan-50">
                                    {academies.map(a => (
                                        <SelectItem key={a} value={a}>{a}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {/* 3행: 학생 연락처, 학부모 연락처, 학원비 */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-cyan-500/10 pt-4">
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">
                                <User className="w-4 h-4" /> 학생 연락처
                            </Label>
                            <Input
                                value={formData.phone}
                                onChange={(e) => handlePhoneChange("phone", e.target.value)}
                                className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400"
                                placeholder="010-0000-0000"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">
                                <Users className="w-4 h-4 text-pink-400" /> 학부모 연락처
                            </Label>
                            <Input
                                value={formData.parentPhone}
                                onChange={(e) => handlePhoneChange("parentPhone", e.target.value)}
                                className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400"
                                placeholder="부모님 연락처"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">
                                <CreditCard className="w-4 h-4 text-cyan-400" /> 학원비
                            </Label>
                            <Input
                                type="text"
                                value={formData.tuition_fee ? formData.tuition_fee.toLocaleString() : ""}
                                onChange={(e) => handleAmountChange("tuition_fee", e.target.value)}
                                className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400 font-bold"
                                placeholder="0"
                            />
                        </div>
                    </div>

                    {/* 4행: 주요 과목, 세부 과목, 상태 */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-cyan-500/10 pt-4">
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">
                                <BookOpen className="w-4 h-4" /> 분류
                            </Label>
                            <Select value={formData.subject} onValueChange={(v) => {
                                handleInputChange("subject", v);
                                handleInputChange("sub_subject", ""); // 분류 변경 시 과목 초기화
                            }}>
                                <SelectTrigger className="bg-cyan-950/30 border-cyan-500/30">
                                    <SelectValue placeholder="분류 선택" />
                                </SelectTrigger>
                                <SelectContent className="bg-[#0f172a] border-cyan-500/30">
                                    {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">과목</Label>
                            {formData.subject === "기타" ? (
                                <Input
                                    value={formData.sub_subject}
                                    onChange={(e) => handleInputChange("sub_subject", e.target.value)}
                                    placeholder="강의 이름을 입력하세요"
                                    className="bg-cyan-950/30 border-cyan-500/30 focus:border-cyan-400"
                                />
                            ) : (
                                <Select
                                    value={formData.sub_subject}
                                    onValueChange={(v) => handleInputChange("sub_subject", v)}
                                    disabled={!formData.subject}
                                >
                                    <SelectTrigger className="bg-cyan-950/30 border-cyan-500/30 disabled:opacity-50">
                                        <SelectValue placeholder={formData.subject ? "과목 선택" : "분류를 먼저 선택하세요"} />
                                    </SelectTrigger>
                                    <SelectContent className="bg-[#0f172a] border-cyan-500/30">
                                        {subjectsForCategory.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            )}
                        </div>
                        <div className="space-y-2">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">상태</Label>
                            <Select value={formData.status} onValueChange={(v) => handleInputChange("status", v)}>
                                <SelectTrigger className="bg-cyan-950/30 border-cyan-500/30">
                                    <SelectValue placeholder="상태 선택" />
                                </SelectTrigger>
                                <SelectContent className="bg-[#0f172a] border-cyan-500/30">
                                    <SelectItem value="상담">상담</SelectItem>
                                    <SelectItem value="수강">수강</SelectItem>
                                    <SelectItem value="휴강">휴강</SelectItem>
                                    <SelectItem value="종료">종료</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {/* 5행: 수업 일정 */}
                    <div className="space-y-3 border-t border-cyan-500/10 pt-4">
                        <div className="flex items-center justify-between">
                            <Label className="text-cyan-100 font-bold flex items-center gap-2">
                                <Calendar className="w-4 h-4 text-cyan-400" /> 수업 일정 (스케줄)
                            </Label>
                            <Button type="button" onClick={addSchedule} size="sm" variant="outline" className="h-7 border-cyan-500/50 text-cyan-400 hover:bg-cyan-500/10 hover:text-cyan-300">
                                <Plus className="w-3 h-3 mr-1" /> 일정 추가
                            </Button>
                        </div>
                        <div className="space-y-1.5 max-h-[400px] overflow-y-auto pr-1 custom-scrollbar">
                            {formData.classSchedules.map((schedule, index) => (
                                <div key={index} className="flex flex-row items-center gap-1.5 w-full bg-cyan-950/20 p-2 sm:p-3 rounded-lg border border-cyan-500/10 mb-1">
                                    <div className="flex gap-1 flex-shrink-0">
                                        <Select value={schedule.day} onValueChange={(v) => handleScheduleChange(index, "day", v)}>
                                            <SelectTrigger className="w-[65px] sm:w-[110px] bg-cyan-950/30 border-cyan-500/30 text-[11px] sm:text-xs h-8 sm:h-9 px-1.5 sm:px-3 [&>svg]:hidden sm:[&>svg]:block">
                                                <SelectValue placeholder="요일" />
                                            </SelectTrigger>
                                            <SelectContent className="bg-[#0f172a] border-cyan-500/30">
                                                {daysOfWeek.map(d => <SelectItem key={d.id} value={d.id}>{d.label}</SelectItem>)}
                                            </SelectContent>
                                        </Select>

                                        {teachers.length === 1 ? (
                                            <div className="flex items-center px-1.5 sm:px-3 bg-cyan-950/50 border border-cyan-500/20 rounded-md h-8 sm:h-9 text-[11px] sm:text-xs">
                                                <span
                                                    className="font-medium whitespace-nowrap"
                                                    style={{ color: getTeacherColorSet(teachers[0].label_color || teachers[0].id).style.color }}
                                                >
                                                    {teachers[0].name}
                                                </span>
                                            </div>
                                        ) : (
                                            <Select value={schedule.teacherId || ""} onValueChange={(v) => handleScheduleChange(index, "teacherId", v)}>
                                                <SelectTrigger className="w-[70px] sm:w-[110px] bg-cyan-950/30 border-cyan-500/30 text-[11px] sm:text-xs text-white h-8 sm:h-9 px-1.5 sm:px-3 [&>svg]:hidden sm:[&>svg]:block">
                                                    <SelectValue placeholder="강사">
                                                        {schedule.teacherId && schedule.teacherId !== "none" ? (
                                                            <span
                                                                className="font-medium"
                                                                style={{ color: getTeacherColorSet(teachers.find(t => t.id === schedule.teacherId)?.label_color || schedule.teacherId).style.color }}
                                                            >
                                                                {teachers.find(t => t.id === schedule.teacherId)?.name}
                                                            </span>
                                                        ) : (
                                                            <span className="text-gray-400">강사</span>
                                                        )}
                                                    </SelectValue>
                                                </SelectTrigger>
                                                <SelectContent className="bg-[#0f172a] border-cyan-500/30">
                                                    <SelectItem value="none">
                                                        <span className="text-gray-400">미배정</span>
                                                    </SelectItem>
                                                    {teachers.map(t => (
                                                        <SelectItem key={t.id} value={t.id}>
                                                            <span
                                                                className="font-medium"
                                                                style={{ color: getTeacherColorSet(t.label_color || t.id).style.color }}
                                                            >
                                                                {t.name}
                                                            </span>
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    </div>

                                    <div className="flex flex-row flex-1 gap-1 items-center min-w-0">
                                        <Input
                                            placeholder="시작"
                                            value={schedule.startTime}
                                            onChange={(e) => handleScheduleChange(index, "startTime", e.target.value)}
                                            className="bg-cyan-950/30 border-cyan-500/30 h-8 flex-1 text-center text-[11px] sm:text-xs px-1"
                                        />
                                        <span className="text-cyan-700 font-bold text-[10px] sm:text-xs">~</span>
                                        <Input
                                            placeholder="종료"
                                            value={schedule.endTime}
                                            onChange={(e) => handleScheduleChange(index, "endTime", e.target.value)}
                                            className="bg-cyan-950/30 border-cyan-500/30 h-8 flex-1 text-center text-[11px] sm:text-xs px-1"
                                        />
                                        <Button type="button" onClick={() => removeSchedule(index)} variant="ghost" size="icon" className="text-red-400 hover:text-red-300 hover:bg-red-400/10 h-8 w-8 flex-shrink-0">
                                            <Trash2 className="w-4 h-4" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* 6행: 기타 메모 */}
                    <div className="space-y-2 border-t border-cyan-500/10 pt-4">
                        <div className="flex items-center justify-between">
                            <Label className="text-cyan-300 flex items-center gap-2 text-sm">
                                <MessageSquare className="w-4 h-4" /> 기타 메모
                            </Label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    id="is_special_education"
                                    checked={formData.is_special_education}
                                    onChange={(e) => setFormData(prev => ({ ...prev, is_special_education: e.target.checked }))}
                                    className="w-4 h-4 bg-cyan-950/30 border-cyan-500/30 accent-cyan-500 rounded"
                                />
                                <Label htmlFor="is_special_education" className="text-xs text-orange-400 font-bold cursor-pointer hover:text-orange-300">
                                    특수교육대상자
                                </Label>
                            </div>
                        </div>
                        <Textarea
                            value={formData.memo}
                            onChange={(e) => handleInputChange("memo", e.target.value)}
                            className="bg-cyan-950/30 border-cyan-500/30 min-h-[80px]"
                            placeholder="학생에 대한 특이사항이나 메모를 입력하세요."
                        />
                    </div>

                    {/* 하단 버튼 */}
                    <div className="flex pt-6 justify-between items-center border-t border-cyan-500/20">
                        <div>
                            {mode === "edit" && student && (
                                <Button
                                    type="button"
                                    variant="destructive"
                                    onClick={async () => {
                                        if (confirm('정말로 이 학생을 삭제하시겠습니까?')) {
                                            const result = await deleteStudent(student.id);
                                            if (result.success) {
                                                toast({
                                                    title: "삭제 완료",
                                                    description: result.message || "학생 정보가 삭제되었습니다.",
                                                });
                                                onClose?.();
                                            } else {
                                                toast({
                                                    title: "삭제 실패",
                                                    description: result.error || "삭제 중 오류가 발생했습니다.",
                                                    variant: "destructive",
                                                });
                                            }
                                        }
                                    }}
                                    className="bg-red-900/40 hover:bg-red-900/60 text-red-200 border border-red-500/30"
                                >
                                    삭제
                                </Button>
                            )}
                        </div>
                        <div className="flex gap-3">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => isControlled ? onClose?.() : setInternalOpen(false)}
                                className="border-cyan-700 text-cyan-300 hover:bg-cyan-700/20 hover:text-cyan-100"
                            >
                                취소
                            </Button>
                            <Button
                                type="submit"
                                disabled={isSubmitting}
                                className="bg-cyan-600 hover:bg-cyan-500 text-white min-w-[100px] shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                            >
                                {isSubmitting ? (
                                    <span className="flex items-center gap-2">
                                        <RefreshCcw className="w-4 h-4 animate-spin" />
                                        처리 중...
                                    </span>
                                ) : (
                                    mode === "add" ? "등록 완료" : "정보 업데이트"
                                )}
                            </Button>
                        </div>
                    </div>
                </form>
            </DialogContent >

            {/* 변경 사항 확인 모달 */}
            <Dialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
                <DialogContent className="bg-slate-900 border-cyan-500/50 text-cyan-100 max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-bold text-cyan-100 flex items-center gap-2">
                            <Calendar className="w-5 h-5 text-cyan-400" /> 정보 업데이트 확인
                        </DialogTitle>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <p className="text-sm text-cyan-300">다음과 같이 학생 정보가 변경됩니다. 저장하시겠습니까?</p>
                        <div className="bg-cyan-950/30 rounded-lg border border-cyan-500/20 overflow-hidden">
                            <table className="w-full text-sm">
                                <thead className="bg-cyan-900/40 text-cyan-200">
                                    <tr>
                                        <th className="px-3 py-2 text-left font-medium">항목</th>
                                        <th className="px-3 py-2 text-left font-medium">기존</th>
                                        <th className="px-3 py-2 text-left font-medium">변경</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-cyan-500/10">
                                    {getDiff().map((item, i) => (
                                        <tr key={i} className="hover:bg-cyan-500/5 transition-colors">
                                            <td className="px-3 py-2 text-cyan-300 font-medium">{item.label}</td>
                                            <td className="px-3 py-2 text-gray-400 line-through truncate max-w-[80px]">{item.old}</td>
                                            <td className="px-3 py-2 text-white font-bold truncate max-w-[100px]">{item.new}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div className="flex justify-end gap-3 mt-4">
                        <Button
                            variant="outline"
                            onClick={() => setShowConfirmDialog(false)}
                            className="border-cyan-700 text-cyan-300 hover:bg-cyan-700/20"
                        >
                            취소
                        </Button>
                        <Button
                            onClick={handleConfirmSave}
                            disabled={isSubmitting}
                            className="bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(6,182,212,0.4)] min-w-[120px]"
                        >
                            {isSubmitting ? (
                                <span className="flex items-center gap-2">
                                    <RefreshCcw className="w-4 h-4 animate-spin" />
                                    저장 중...
                                </span>
                            ) : (
                                "최종 업데이트"
                            )}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </Dialog >
    );
}
