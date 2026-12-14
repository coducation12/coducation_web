import { Student, AttendanceStatus, AttendanceSession } from "../components/types";

/**
 * 주어진 날짜(targetDate)에 대해 학생 및 세션 매핑을 수행하는 공통 가공 함수
 */
function processStudentsForDate(
    students: any[],
    sessionsForDate: any[],
    teachers: any[],
    targetDate: Date,
    teacherId?: string | null
): Student[] {
    const sessionMap = new Map<string, any[]>();
    (sessionsForDate || []).forEach((session: any) => {
        const studentSessions = sessionMap.get(session.student_id) || [];
        studentSessions.push(session);
        sessionMap.set(session.student_id, studentSessions);
    });

    const teacherMap = new Map<string, string>();
    (teachers || []).forEach((t: any) => teacherMap.set(t.id, t.name));

    const dayOfWeek = targetDate.getDay();
    const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
    const studentMap = new Map<string, Student>();

    (students || []).forEach((student: any) => {
        const userId = student.user_id;
        const schedule = student.attendance_schedule || {};
        const assignedTeachers = student.assigned_teachers || [];
        const studentSessions = sessionMap.get(userId) || [];
        const teacherName = teacherMap.get(assignedTeachers[0]) || '미배정';

        const sessions: AttendanceSession[] = [];

        // A. 정규 수업 확인 및 추가
        const daySchedule = schedule[dayOfWeek] || schedule[dayOfWeek.toString()];
        if (daySchedule) {
            const slotTeacherId = daySchedule.teacherId || daySchedule.teacher_id;
            const isAssignedToMe = teacherId && slotTeacherId?.toLowerCase() === teacherId.toLowerCase();
            
            // teacherId가 제공된 경우 본인 수업만 필터링, 제공되지 않은 경우(관리자 등) 전체 표시
            if ((teacherId && isAssignedToMe) || !teacherId) {
                const regularSession = studentSessions.find((s: any) => s.session_type === 'regular');
                sessions.push({
                    id: `${userId}-regular`,
                    sessionId: regularSession?.id,
                    attendanceTime: {
                        start: daySchedule.startTime || '10:00',
                        end: daySchedule.endTime || '11:30',
                        status: (regularSession?.status || 'unregistered') as AttendanceStatus
                    },
                    isMakeup: false,
                    koreanSpeed: regularSession?.korean_typing_speed || 0,
                    englishSpeed: regularSession?.english_typing_speed || 0,
                    memo: regularSession?.memo || ''
                });
            }
        }

        // B. 보강 수업 확인 및 추가
        studentSessions.filter((s: any) => 
            s.session_type === 'makeup' && 
            ((teacherId && s.teacher_id?.toLowerCase() === teacherId.toLowerCase()) || !teacherId)
        ).forEach((session: any) => {
            sessions.push({
                id: `${userId}-makeup-${session.id}`,
                sessionId: session.id,
                attendanceTime: {
                    start: session.start_time || '14:00',
                    end: session.end_time || '15:30',
                    status: (session.status === 'makeup' ? 'unregistered' : (session.status || 'unregistered')) as AttendanceStatus
                },
                isMakeup: true,
                koreanSpeed: session.korean_typing_speed || 0,
                englishSpeed: session.english_typing_speed || 0,
                memo: session.memo || ''
            });
        });

        // 결과 세션이 하나라도 있는 경우에만 학생 레코드 생성
        if (sessions.length > 0) {
            const progress = student?.learning_progress || [];
            const ongoing = progress.filter((p: any) => p.status !== 'completed');
            const currentProgress = ongoing.length > 0 ? ongoing[ongoing.length - 1] : null;

            studentMap.set(userId, {
                userId: userId,
                name: student.users?.name || '알 수 없음',
                teacher: teacherName,
                day: Object.keys(schedule)
                    .filter(k => {
                        const dayNum = parseInt(k);
                        if (isNaN(dayNum)) return false;
                        const slotTeacherId = schedule[k]?.teacherId || schedule[k]?.teacher_id;
                        if (teacherId) {
                            return slotTeacherId?.toLowerCase() === teacherId.toLowerCase();
                        }
                        return true;
                    })
                    .map(k => dayNames[parseInt(k)])
                    .join('/'),
                course: currentProgress ? currentProgress.title : (student.main_subject || '미지정'),
                category: currentProgress ? (currentProgress.category || '') : '',
                curriculum: currentProgress ? currentProgress.title : (student.sub_subject || '미설정'),
                phone: '',
                sessions: sessions
            } as Student);
        }
    });

    const resultStudents = Array.from(studentMap.values());

    // 정렬 (첫 번째 수업 시간 기준)
    resultStudents.sort((a, b) => {
        const aFirstStart = a.sessions[0]?.attendanceTime.start || '24:00';
        const bFirstStart = b.sessions[0]?.attendanceTime.start || '24:00';
        
        if (aFirstStart !== bFirstStart) {
            return aFirstStart.localeCompare(bFirstStart);
        }
        return a.name.localeCompare(b.name, 'ko-KR');
    });

    return resultStudents;
}

/**
 * 특정 날짜의 학생 출결 및 스케줄 데이터를 가져오는 함수 (단일 일자)
 */
export const getAttendanceData = async (date: Date, teacherId?: string | null): Promise<Student[]> => {
    try {
        const dateStr = date.toLocaleDateString('en-CA');
        const response = await fetch(`/api/dashboard/attendance?date=${dateStr}`);

        if (!response.ok) {
            console.error('API에서 출결 데이터 조회 실패', response.status);
            return [];
        }

        const { students, sessions, teachers } = await response.json();
        return processStudentsForDate(students, sessions, teachers, date, teacherId);
    } catch (error) {
        console.error('getAttendanceData 처리 중 예기치 못한 오류:', error);
        return [];
    }
};

export interface WeeklyAttendanceBundle {
    byDate: Record<string, Student[]>;
    byDayName: Record<string, Student[]>;
    activeStudents: { id: string; name: string }[];
}

/**
 * 주간 캘린더 + 일일 스케줄 + 보강용 활성 학생 목록을 단 1회의 API 호출로 통합 조회
 */
export const getWeeklyAttendanceBundle = async (
    dates: Date[],
    teacherId?: string | null
): Promise<WeeklyAttendanceBundle> => {
    const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
    const byDate: Record<string, Student[]> = {};
    const byDayName: Record<string, Student[]> = {};
    dates.forEach(d => {
        byDate[d.toLocaleDateString('en-CA')] = [];
        byDayName[dayNames[d.getDay()]] = [];
    });

    if (dates.length === 0) {
        return { byDate, byDayName, activeStudents: [] };
    }

    try {
        const sortedDates = [...dates].sort((a, b) => a.getTime() - b.getTime());
        const startDate = sortedDates[0].toLocaleDateString('en-CA');
        const endDate = sortedDates[sortedDates.length - 1].toLocaleDateString('en-CA');

        const response = await fetch(`/api/dashboard/attendance?startDate=${startDate}&endDate=${endDate}`);
        if (!response.ok) {
            console.error('API에서 주간 출결 데이터 조회 실패', response.status);
            return { byDate, byDayName, activeStudents: [] };
        }

        const { students, sessions, teachers } = await response.json();

        const sessionsByDate = new Map<string, any[]>();
        (sessions || []).forEach((session: any) => {
            const sDate = session.date;
            if (sDate) {
                const list = sessionsByDate.get(sDate) || [];
                list.push(session);
                sessionsByDate.set(sDate, list);
            }
        });

        dates.forEach(date => {
            const dateStr = date.toLocaleDateString('en-CA');
            const dayName = dayNames[date.getDay()];
            const sessionsForDate = sessionsByDate.get(dateStr) || [];
            const processed = processStudentsForDate(students, sessionsForDate, teachers, date, teacherId);
            byDate[dateStr] = processed;
            byDayName[dayName] = processed;
        });

        const normalizedTeacherId = teacherId?.toLowerCase();
        const activeStudents = (students || [])
            .filter((s: any) => {
                if (!s.users?.name) return false;
                if (!normalizedTeacherId) return true;
                const assigned = Array.isArray(s.assigned_teachers) ? s.assigned_teachers : [];
                return assigned.some((id: string) => id?.toLowerCase() === normalizedTeacherId);
            })
            .map((s: any) => ({ id: s.user_id, name: s.users.name }))
            .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'ko-KR'));

        return { byDate, byDayName, activeStudents };
    } catch (error) {
        console.error('getWeeklyAttendanceBundle 처리 중 예기치 못한 오류:', error);
        return { byDate, byDayName, activeStudents: [] };
    }
};

/**
 * 주간 캘린더용: 1주일치 날짜를 한 번의 API 호출로 일괄 조회하는 초고속 배치 함수
 */
export const getWeeklyAttendanceData = async (
    dates: Date[], 
    teacherId?: string | null
): Promise<{ [dayName: string]: Student[] }> => {
    const { byDayName } = await getWeeklyAttendanceBundle(dates, teacherId);
    return byDayName;
};
