import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { supabaseAdmin } from '@/lib/supabase';

export async function GET(request: NextRequest) {
    try {
        const cookieStore = await cookies();
        const userId = cookieStore.get('user_id')?.value;
        const userRole = cookieStore.get('user_role')?.value;

        if (!userId || !userRole) {
            return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
        }

        const dateStr = request.nextUrl.searchParams.get('date');
        const startDate = request.nextUrl.searchParams.get('startDate');
        const endDate = request.nextUrl.searchParams.get('endDate');

        if (!dateStr && (!startDate || !endDate)) {
            return NextResponse.json({ error: 'Date or date range (startDate, endDate) is required' }, { status: 400 });
        }

        // 🟢 최적화: 1단계(세션 + 담당 학생 + 강사 목록)와 2단계(진도 + 스케줄 + 보강 추가 학생) 2회 왕복으로 통합
        let sessionData: any[] = [];
        let studentsData: any[] = [];
        let teachersData: any[] = [];

        const teachersQuery = supabaseAdmin
            .from('users')
            .select('id, name')
            .in('role', ['teacher', 'admin']);

        if (userRole === 'admin') {
            let sessionQuery = supabaseAdmin
                .from('attendance_sessions')
                .select('id, student_id, date, status, session_type, start_time, end_time, teacher_id, korean_typing_speed, english_typing_speed, memo');

            if (startDate && endDate) {
                sessionQuery = sessionQuery.gte('date', startDate).lte('date', endDate);
            } else if (dateStr) {
                sessionQuery = sessionQuery.eq('date', dateStr);
            }

            const [sessionRes, studentsRes, teachersRes] = await Promise.all([
                sessionQuery,
                supabaseAdmin
                    .from('students')
                    .select('user_id, assigned_teachers, main_subject, sub_subject, users!students_user_id_fkey(name, status)'),
                teachersQuery
            ]);

            if (sessionRes.error) throw sessionRes.error;
            if (studentsRes.error) throw studentsRes.error;

            sessionData = sessionRes.data || [];
            studentsData = studentsRes.data || [];
            teachersData = teachersRes.data || [];
        } else {
            // 강사 계정: 본인 세션 + 담당 학생 + 강사 목록을 1단계에서 병렬 조회
            let sessionQuery = supabaseAdmin
                .from('attendance_sessions')
                .select('id, student_id, date, status, session_type, start_time, end_time, teacher_id, korean_typing_speed, english_typing_speed, memo')
                .eq('teacher_id', userId);

            if (startDate && endDate) {
                sessionQuery = sessionQuery.gte('date', startDate).lte('date', endDate);
            } else if (dateStr) {
                sessionQuery = sessionQuery.eq('date', dateStr);
            }

            const [sessionRes, assignedStudentsRes, teachersRes] = await Promise.all([
                sessionQuery,
                supabaseAdmin
                    .from('students')
                    .select('user_id, assigned_teachers, main_subject, sub_subject, users!students_user_id_fkey(name, status)')
                    .contains('assigned_teachers', [userId]),
                teachersQuery
            ]);

            if (sessionRes.error) throw sessionRes.error;
            if (assignedStudentsRes.error) throw assignedStudentsRes.error;

            sessionData = sessionRes.data || [];
            studentsData = assignedStudentsRes.data || [];
            teachersData = teachersRes.data || [];
        }

        const existingStudentIdSet = new Set<string>(studentsData.map((s: any) => s.user_id));
        const missingStudentIds = userRole === 'admin'
            ? []
            : Array.from(new Set(
                sessionData
                    .map((s: any) => s.student_id)
                    .filter((sid: string) => sid && !existingStudentIdSet.has(sid))
            ));

        const baseActiveStudents = studentsData.filter((s: any) =>
            s.users?.status === 'active' || !s.users?.status
        );
        const allCandidateStudentIds = Array.from(new Set([
            ...baseActiveStudents.map((s: any) => s.user_id),
            ...missingStudentIds
        ]));

        // 2단계: student_progresses, student_schedules 및 (필요 시) 타 강사 소속 보강 학생을 병렬 조회
        let progressesData: any[] = [];
        let schedulesData: any[] = [];
        let extraStudentsData: any[] = [];

        if (allCandidateStudentIds.length > 0) {
            const [progRes, schedRes, extraStudentsRes] = await Promise.all([
                supabaseAdmin
                    .from('student_progresses')
                    .select('student_id, category, title, percentage, status')
                    .in('student_id', allCandidateStudentIds)
                    .eq('status', 'ongoing'),
                supabaseAdmin
                    .from('student_schedules')
                    .select('student_id, day_of_week, start_time, end_time, teacher_id')
                    .in('student_id', allCandidateStudentIds),
                missingStudentIds.length > 0
                    ? supabaseAdmin
                        .from('students')
                        .select('user_id, assigned_teachers, main_subject, sub_subject, users!students_user_id_fkey(name, status)')
                        .in('user_id', missingStudentIds)
                    : Promise.resolve({ data: [], error: null })
            ]);

            if (!progRes.error) progressesData = progRes.data || [];
            if (!schedRes.error) schedulesData = schedRes.data || [];
            if (!extraStudentsRes.error) extraStudentsData = extraStudentsRes.data || [];
        }

        const extraActiveStudents = extraStudentsData.filter((s: any) =>
            s.users?.status === 'active' || !s.users?.status
        );
        const activeStudents = [...baseActiveStudents, ...extraActiveStudents];

        const progressMap = new Map<string, any[]>();
        progressesData.forEach((p: any) => {
            const list = progressMap.get(p.student_id) || [];
            list.push({
                category: p.category,
                title: p.title,
                percentage: p.percentage,
                status: p.status
            });
            progressMap.set(p.student_id, list);
        });

        const scheduleMap = new Map<string, any>();
        schedulesData.forEach((s: any) => {
            const studentId = s.student_id;
            if (!scheduleMap.has(studentId)) {
                scheduleMap.set(studentId, {});
            }
            const schedObj = scheduleMap.get(studentId);
            schedObj[s.day_of_week.toString()] = {
                startTime: s.start_time ? s.start_time.substring(0, 5) : '',
                endTime: s.end_time ? s.end_time.substring(0, 5) : '',
                teacherId: s.teacher_id || 'none'
            };
        });

        const finalizedStudents = activeStudents.map((s: any) => ({
            ...s,
            attendance_schedule: scheduleMap.get(s.user_id) || {},
            learning_progress: progressMap.get(s.user_id) || []
        }));

        return NextResponse.json({
            students: finalizedStudents,
            sessions: sessionData.map((s: any) => ({
                ...s,
                start_time: s.start_time ? s.start_time.substring(0, 5) : null,
                end_time: s.end_time ? s.end_time.substring(0, 5) : null
            })),
            teachers: teachersData,
            userId: userId,
            userRole: userRole
        });

    } catch (error) {
        console.error('API /dashboard/attendance error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
