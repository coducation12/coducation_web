import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Student, AttendanceStatus, AttendanceSession } from "../components/types";
import { getWeeklyAttendanceBundle } from "../lib/attendance";
import { saveAttendanceSessionAction, deleteAttendanceSessionAction } from "@/lib/actions";

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

const getWeekDatesFor = (date: Date): Date[] => {
    const week: Date[] = [];
    const startOfWeek = new Date(date);
    startOfWeek.setHours(0, 0, 0, 0);
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());

    for (let i = 0; i < 7; i++) {
        const day = new Date(startOfWeek);
        day.setDate(startOfWeek.getDate() + i);
        week.push(day);
    }
    return week;
};

// 자동 결석 처리 함수
const processAutoAbsence = (students: Student[], currentDate: Date): Student[] => {
    return students.map(student => {
        const updatedSessions = student.sessions.map(session => {
            // 이미 출석체크가 된 경우는 건드리지 않음
            if (session.attendanceTime.status !== 'unregistered' || session.attendanceTime.checkedAt) {
                return session;
            }

            // 수업 시간이 지났고 아직 미등록 상태라면 자동으로 결석 처리
            const classEndTime = new Date(currentDate);
            const [endHour, endMinute] = session.attendanceTime.end.split(':').map(Number);
            classEndTime.setHours(endHour, endMinute, 0, 0);

            if (new Date() > classEndTime) {
                return {
                    ...session,
                    attendanceTime: {
                        ...session.attendanceTime,
                        status: 'absent' as AttendanceStatus,
                        checkedAt: new Date()
                    }
                };
            }

            return session;
        }) as AttendanceSession[];

        // 세션 상태가 하나라도 변경되었는지 확인
        const isChanged = updatedSessions.some((session, idx) => session !== student.sessions[idx]);
        if (isChanged) {
            return { ...student, sessions: updatedSessions };
        }
        return student;
    });
};

export const useAttendanceScheduler = (teacherId?: string) => {
    const [currentDate, setCurrentDate] = useState(new Date());
    const [studentsByDate, setStudentsByDate] = useState<Record<string, Student[]>>({});
    const [allActiveStudents, setAllActiveStudents] = useState<{ id: string, name: string }[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [refreshTrigger, setRefreshTrigger] = useState(0);
    const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());

    const currentDateStr = currentDate.toLocaleDateString('en-CA');
    const weekStartStr = useMemo(() => {
        const start = new Date(currentDate);
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - start.getDay());
        return start.toLocaleDateString('en-CA');
    }, [currentDate]);

    const weekDates = useMemo(() => getWeekDatesFor(currentDate), [weekStartStr]);
    const weekDatesRef = useRef(weekDates);
    weekDatesRef.current = weekDates;

    // 주간 단위로 단 1회만 통합 조회 (같은 주 내 날짜 이동은 0ms 즉시 전환)
    useEffect(() => {
        let cancelled = false;
        const fetchWeek = async () => {
            setIsLoading(true);
            const bundle = await getWeeklyAttendanceBundle(weekDatesRef.current, teacherId);
            if (!cancelled) {
                setStudentsByDate(bundle.byDate);
                if (bundle.activeStudents.length > 0 || allActiveStudents.length === 0) {
                    setAllActiveStudents(bundle.activeStudents);
                }
                setIsLoading(false);
            }
        };

        fetchWeek();
        return () => { cancelled = true; };
    }, [weekStartStr, teacherId]);

    const students = useMemo(
        () => studentsByDate[currentDateStr] || [],
        [studentsByDate, currentDateStr]
    );

    const studentsByDay = useMemo(() => {
        const map: Record<string, Student[]> = {};
        weekDates.forEach(d => {
            map[DAY_NAMES[d.getDay()]] = studentsByDate[d.toLocaleDateString('en-CA')] || [];
        });
        return map;
    }, [studentsByDate, weekDates]);

    const refreshData = useCallback(async () => {
        const bundle = await getWeeklyAttendanceBundle(weekDatesRef.current, teacherId);
        setStudentsByDate(bundle.byDate);
        setAllActiveStudents(bundle.activeStudents);
        setRefreshTrigger(prev => prev + 1);
    }, [teacherId]);

    // 자동 결석 처리 (1분마다 체크)
    useEffect(() => {
        const interval = setInterval(() => {
            setStudentsByDate(prev => {
                const dayList = prev[currentDateStr];
                if (!dayList || dayList.length === 0) return prev;
                const updated = processAutoAbsence(dayList, currentDate);
                const changed = updated.some((s, idx) => s !== dayList[idx]);
                if (!changed) return prev;
                return { ...prev, [currentDateStr]: updated };
            });
        }, 60000); // 1분마다 체크

        return () => clearInterval(interval);
    }, [currentDate, currentDateStr]);

    const handlePrev = useCallback(() => {
        setCurrentDate(prev => {
            const d = new Date(prev);
            d.setDate(d.getDate() - 1);
            return d;
        });
    }, []);

    const handleNext = useCallback(() => {
        setCurrentDate(prev => {
            const d = new Date(prev);
            d.setDate(d.getDate() + 1);
            return d;
        });
    }, []);

    const handleAttendanceChange = useCallback(async (id: string, value: AttendanceStatus) => {
        // 이미 처리 중인 ID면 무시 (중복 클릭 방지)
        if (updatingIds.has(id)) return;

        const today = currentDateStr;
        setUpdatingIds(prev => new Set(prev).add(id));

        // 1. 로컬 상태 업데이트 (Optimistic UI - 주간 캐시와 일일 목록 동시 반영)
        setStudentsByDate(prev => {
            const dayList = prev[today] || [];
            const updatedList = dayList.map(student => {
                const sessionIdx = student.sessions.findIndex(s => s.id === id);
                if (sessionIdx === -1) return student;

                const updatedSessions = [...student.sessions];
                updatedSessions[sessionIdx] = {
                    ...updatedSessions[sessionIdx],
                    attendanceTime: {
                        ...updatedSessions[sessionIdx].attendanceTime,
                        status: value,
                        checkedAt: value === 'unregistered' ? undefined : new Date()
                    }
                };
                return { ...student, sessions: updatedSessions };
            });
            return { ...prev, [today]: updatedList };
        });

        try {
            const realUserId = id.split('-').slice(0, 5).join('-');
            const isMakeup = id.includes('-makeup-');
            const sessionType = isMakeup ? 'makeup' : 'regular';

            // 현재 최신 학생 데이터에서 해당 세션 정보 찾기
            let targetSession: AttendanceSession | undefined;
            for (const student of students) {
                const s = student.sessions.find(item => item.id === id);
                if (s) {
                    targetSession = s;
                    break;
                }
            }

            let serverResult;
            if (value === 'unregistered') {
                if (isMakeup) {
                    serverResult = await saveAttendanceSessionAction({
                        id: targetSession?.sessionId,
                        student_id: realUserId,
                        date: today,
                        status: 'makeup',
                        session_type: 'makeup',
                        teacher_id: teacherId || null,
                        start_time: targetSession?.attendanceTime.start,
                        end_time: targetSession?.attendanceTime.end
                    });
                } else {
                    serverResult = await deleteAttendanceSessionAction(realUserId, today, 'regular');
                }
            } else {
                serverResult = await saveAttendanceSessionAction({
                    id: targetSession?.sessionId,
                    student_id: realUserId,
                    date: today,
                    status: value,
                    session_type: sessionType,
                    teacher_id: teacherId || null,
                    start_time: targetSession?.attendanceTime.start,
                    end_time: targetSession?.attendanceTime.end
                });
            }

            if (serverResult?.success) {
                // 서버 결과가 성공적이면 로컬 상태를 최신화 (id 생성 또는 정규 세션 삭제 시 id 제거)
                const resultId = (serverResult as any).id;
                const shouldClearId = value === 'unregistered' && !isMakeup;
                if (resultId || shouldClearId) {
                    setStudentsByDate(prev => {
                        const dayList = prev[today] || [];
                        const updatedList = dayList.map(student => {
                            const sessionIdx = student.sessions.findIndex(s => s.id === id);
                            if (sessionIdx === -1) return student;

                            const updatedSessions = [...student.sessions];
                            updatedSessions[sessionIdx] = {
                                ...updatedSessions[sessionIdx],
                                sessionId: shouldClearId ? undefined : resultId
                            };
                            return { ...student, sessions: updatedSessions };
                        });
                        return { ...prev, [today]: updatedList };
                    });
                }
            } else {
                // 에러 발생 시 데이터 정합성을 위해 리프레시
                await refreshData();
            }
        } catch (error) {
            console.error('출석 상태 저장 중 오류:', error);
            await refreshData();
        } finally {
            setUpdatingIds(prev => {
                const newSet = new Set(prev);
                newSet.delete(id);
                return newSet;
            });
        }
    }, [currentDateStr, teacherId, students, updatingIds, refreshData]);

    return {
        currentDate,
        students,
        studentsByDay,
        allActiveStudents,
        isLoading,
        refreshTrigger,
        updatingIds,
        handlePrev,
        handleNext,
        handleAttendanceChange,
        refreshData
    };
};
