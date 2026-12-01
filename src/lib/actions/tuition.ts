'use server'

import { supabase, supabaseAdmin } from "@/lib/supabase"
import { revalidatePath } from "next/cache"
import { calculateFirstMonthTuition } from "@/lib/timetable-utils"

const buildScheduleMap = (rows: any[] | null | undefined) => {
    const map = new Map<string, Record<string, { startTime: string; endTime: string }>>();
    (rows || []).forEach((s: any) => {
        if (!map.has(s.student_id)) map.set(s.student_id, {});
        map.get(s.student_id)![String(s.day_of_week)] = {
            startTime: s.start_time ? s.start_time.substring(0, 5) : '',
            endTime: s.end_time ? s.end_time.substring(0, 5) : ''
        };
    });
    return map;
};

/**
 * 학원비 수납 현황 및 대시보드 데이터 조회
 */
export async function getTuitionDashboardData(month: string, currentUserId: string, currentUserRole: string) {
    try {
        const year = parseInt(month.split('-')[0]);
        const monthKey = month.split('-')[1]; // "MM" 형식

        // 1. 권한 확인 (관리자 또는 특격 강사 여부)
        let canManageAll = currentUserRole === 'admin';
        if (!canManageAll && currentUserRole === 'teacher') {
            const { data: userData } = await supabaseAdmin
                .from('users')
                .select('can_manage_all_payments')
                .eq('id', currentUserId)
                .single();
            canManageAll = userData?.can_manage_all_payments || false;
        }

        // 2, 3, 4 단계를 병렬로 실행하여 최적화
        const studentsQuery = supabaseAdmin
            .from('users')
            .select(`
                id, 
                name, 
                phone, 
                status,
                academy,
                students!students_user_id_fkey!inner (
                    tuition_fee,
                    assigned_teachers,
                    parent_phone,
                    enrollment_start_date,
                    enrollment_end_date,
                    sub_subject,
                    main_subject
                )
            `)
            .eq('role', 'student');

        if (!canManageAll && currentUserRole === 'teacher') {
            studentsQuery.filter('students.assigned_teachers', 'cs', `{"${currentUserId}"}`);
        }

        const [studentsRes, annualRecordsRes, teachersRes, schedulesRes] = await Promise.all([
            studentsQuery,
            supabaseAdmin
                .from('tuition_annual_records')
                .select('*')
                .eq('year', year),
            supabaseAdmin
                .from('users')
                .select('id, name')
                .eq('role', 'teacher'),
            supabaseAdmin
                .from('student_schedules')
                .select('student_id, day_of_week, start_time, end_time')
        ]);

        if (studentsRes.error) throw studentsRes.error;
        if (annualRecordsRes.error) throw annualRecordsRes.error;

        const students = studentsRes.data;
        const annualRecords = annualRecordsRes.data;
        const allTeachers = teachersRes.data;
        const teacherMap = new Map(allTeachers?.map((t: any) => [t.id as string, t.name as string]) || []);
        const scheduleMap = buildScheduleMap(schedulesRes.data);

        const annualRecordMap = new Map(annualRecords?.map((r: any) => [r.student_id, r]) || []);

        // 5. 데이터 가공 및 대시보드 형식 변환
        const dashboardData = (students || []).map((user: any) => {
            const student = Array.isArray(user.students) ? user.students[0] : user.students;
            if (!student) return null;

            const annualRecord = annualRecordMap.get(user.id) as any;
            const monthlyData = annualRecord?.monthly_data || {};
            const payment = monthlyData[monthKey]; // { base_amount, total_paid_amount, payment_details, status }

            const studentStatus = user.status;
            const monthStartStr = `${year}-${monthKey}-01`;
            const lastDayOfMonth = new Date(year, parseInt(monthKey, 10), 0).getDate();
            const monthEndStr = `${year}-${monthKey}-${String(lastDayOfMonth).padStart(2, '0')}`;

            const enrollStartStr = student.enrollment_start_date ? String(student.enrollment_start_date).split('T')[0] : null;
            const enrollEndStr = student.enrollment_end_date ? String(student.enrollment_end_date).split('T')[0] : null;

            const isNotEnrolledYet = !!enrollStartStr && enrollStartStr > monthEndStr;
            const isEnded = !!enrollEndStr && enrollEndStr < monthStartStr;
            const isNotActive = studentStatus === 'suspended' || studentStatus === 'inactive' || 
                                studentStatus === '휴강' || studentStatus === '종료' || 
                                studentStatus === 'consulting' || studentStatus === '상담';

            // 해당 월에 수납 기록이 없는 경우: 아직 등록 전이거나 종료/비활성 상태면 제외
            if (!payment && (isNotEnrolledYet || isEnded || isNotActive)) return null;

            const assignedTeacherIds = student.assigned_teachers || [];
            const teacherNames = assignedTeacherIds.map((tid: string) => teacherMap.get(tid) || tid).join(', ');
            const studentSchedule = scheduleMap.get(user.id) || {};

            const standardFee = student.tuition_fee || 0;
            const defaultMonthFee = calculateFirstMonthTuition(
                year,
                parseInt(monthKey, 10),
                standardFee,
                studentSchedule,
                student.enrollment_start_date
            );
            const hasPaymentRecord = !!payment;

            // 대시보드 표시용 금액 결정 (신규 연도별 구조 및 첫 달 일수 계산 반영)
            let displayBaseAmount = defaultMonthFee;
            if (hasPaymentRecord && payment.status !== 'pending') {
                displayBaseAmount = payment.base_amount ?? defaultMonthFee;
            }

            const autoStatus = displayBaseAmount === 0 ? 'paid' : 'pending';

            return {
                student_id: user.id,
                name: user.name,
                phone: user.phone,
                parent_name: '-',
                parent_phone: student.parent_phone || '-',
                subject: student.sub_subject || student.main_subject,
                standard_fee: standardFee,
                base_amount: displayBaseAmount,
                enrollment_start_date: student.enrollment_start_date,
                attendance_schedule: studentSchedule,
                teacher_names: teacherNames,
                teacher_ids: assignedTeacherIds,
                academy: user.academy,
                payment: payment ? {
                    ...payment,
                    memo: annualRecord?.memo, // 메모는 연도별로 관리 중
                    status: (payment.base_amount ?? displayBaseAmount) === 0 ? 'paid' : payment.status
                } : {
                    status: autoStatus,
                    total_paid_amount: 0,
                    payment_details: []
                }
            };
        }).filter(Boolean);

        return { success: true, data: dashboardData };
    } catch (error: any) {
        console.error('Dashboard data error:', error);
        return { success: false, error: error.message };
    }
}

/**
 * 납부 정보 업데이트 (연도별 통합 구조 반영)
 */
export async function saveTuitionPayment(data: {
    student_id: string;
    payment_details: any[];
    memo: string;
    recorded_by: string;
}) {
    try {
        // 1. 연도별 항목 그룹화
        const yearlyGroups: Record<number, any[]> = {};
        data.payment_details.forEach(item => {
            const year = parseInt(item.targetMonth.split('-')[0]);
            if (!yearlyGroups[year]) yearlyGroups[year] = [];
            yearlyGroups[year].push(item);
        });

        // 2. 학생의 기존 연도별 레코드 연도 조회 (전부 삭제된 연도 대응)
        const { data: existingRecords } = await supabaseAdmin
            .from('tuition_annual_records')
            .select('year')
            .eq('student_id', data.student_id);
        
        const existingYears = existingRecords?.map((r: any) => r.year) || [];
        
        // 처리해야 할 모든 연도 목록 (합집합)
        const allYears = Array.from(new Set([
            ...existingYears,
            ...Object.keys(yearlyGroups).map(Number)
        ]));

        // 3. 학생의 기본 수강료 및 스케줄 조회
        const [{ data: student }, { data: scheduleRows }] = await Promise.all([
            supabaseAdmin
                .from('students')
                .select('tuition_fee, enrollment_start_date')
                .eq('user_id', data.student_id)
                .maybeSingle(),
            supabaseAdmin
                .from('student_schedules')
                .select('student_id, day_of_week, start_time, end_time')
                .eq('student_id', data.student_id)
        ]);
        const standardFee = student?.tuition_fee || 0;
        const studentSchedule = buildScheduleMap(scheduleRows).get(data.student_id) || {};

        // 4. 각 연도별로 DB 업데이트
        const updatePromises = allYears.map(async (year) => {
            const itemsInYear = yearlyGroups[year] || [];

            // 기존 연도별 레코드 로드
            const { data: existingRecord } = await supabaseAdmin
                .from('tuition_annual_records')
                .select('*')
                .eq('student_id', data.student_id)
                .eq('year', year)
                .maybeSingle();

            // 이번에 전달된 내역도 없고, 기존 레코드도 없는 연도라면 패스
            if (itemsInYear.length === 0 && !existingRecord) {
                return { error: null };
            }

            // 새로운 월별 데이터를 담을 객체 (기존 레코드를 복사하지 않고 새로 정의하여 제외된 월은 삭제되도록 유도)
            const updatedMonthlyData: Record<string, any> = {};
            
            // 월별로 항목 다시 그룹화 (동일 월 내 다수 결제 처리)
            const monthlyGroups: Record<string, any[]> = {};
            itemsInYear.forEach(item => {
                const monthKey = item.targetMonth.split('-')[1];
                if (!monthlyGroups[monthKey]) monthlyGroups[monthKey] = [];
                monthlyGroups[monthKey].push(item);
            });

            // 각 월별로 합산 및 상세 내역 통합
            Object.entries(monthlyGroups).forEach(([monthKey, monthItems]) => {
                // 해당 월의 모든 결제 금액 합산
                const total_paid_amount = monthItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
                
                // baseAmount는 해당 월 항목 중 하나를 사용 (보통 모두 같거나 첫 번째가 기준)
                const defaultMonthFee = calculateFirstMonthTuition(
                    year,
                    parseInt(monthKey, 10),
                    standardFee,
                    studentSchedule,
                    student?.enrollment_start_date
                );
                const baseFee = monthItems[0].baseAmount !== undefined ? monthItems[0].baseAmount : defaultMonthFee;

                // 모든 상세 내역 통합
                const combinedDetails = monthItems.flatMap(item => 
                    item.payment_details && Array.isArray(item.payment_details) 
                        ? item.payment_details 
                        : [item]
                );

                // 상태 결정
                let status = 'pending';
                if (baseFee === 0) {
                    status = 'paid';
                } else {
                    status = total_paid_amount >= baseFee ? 'paid' : (total_paid_amount > 0 ? 'partial' : 'pending');
                }

                updatedMonthlyData[monthKey] = {
                    base_amount: baseFee,
                    total_paid_amount,
                    payment_details: combinedDetails,
                    status
                };
            });

            return supabaseAdmin
                .from('tuition_annual_records')
                .upsert({
                    student_id: data.student_id,
                    year,
                    monthly_data: updatedMonthlyData,
                    memo: data.memo, // 연도 대표 메모로 저장
                    recorded_by: data.recorded_by,
                    updated_at: new Date().toISOString()
                }, {
                    onConflict: 'student_id,year'
                });
        });

        const results = await Promise.all(updatePromises);
        const errors = results.filter(r => r.error).map(r => r.error);

        if (errors.length > 0) throw new Error('데이터 저장 중 오류가 발생했습니다.');

        revalidatePath('/dashboard/admin/payments');
        revalidatePath('/dashboard/teacher/payments');
        return { success: true };
    } catch (error: any) {
        console.error('Save annual tuition error:', error);
        return { success: false, error: error.message };
    }
}

/**
 * 특정 학생의 과거 납부 이력 조회 (연도별 데이터 기반)
 */
export async function getStudentPaymentHistory(studentId: string) {
    try {
        const { data: annualRecords, error } = await supabaseAdmin
            .from('tuition_annual_records')
            .select('*')
            .eq('student_id', studentId)
            .order('year', { ascending: false });

        if (error) throw error;

        // 연도별/월별 JSON 데이터를 평탄화(Flattening)하여 기존 UI가 기대하는 배열 형식으로 변환
        const flattenedHistory: any[] = [];
        annualRecords?.forEach((record: any) => {
            const months = Object.keys(record.monthly_data || {}).sort((a, b) => parseInt(b) - parseInt(a));
            months.forEach(monthKey => {
                const monthData = record.monthly_data[monthKey];
                flattenedHistory.push({
                    ...monthData,
                    payment_month: `${record.year}-${monthKey}-01`,
                    memo: record.memo,
                    recorded_by: record.recorded_by,
                    updated_at: record.updated_at
                });
            });
        });

        return { success: true, data: flattenedHistory };
    } catch (error: any) {
        console.error('Annual payment history error:', error);
        return { success: false, error: error.message };
    }
}

/**
 * 연도별 종합 수납 현황 조회 (모든 학생 대상)
 */
export async function getTuitionYearlySummary(year: number, currentUserId: string, currentUserRole: string) {
    try {
        // 1. 권한 확인
        let canManageAll = currentUserRole === 'admin';
        if (!canManageAll && currentUserRole === 'teacher') {
            const { data: userData } = await supabaseAdmin
                .from('users')
                .select('can_manage_all_payments')
                .eq('id', currentUserId)
                .single();
            canManageAll = userData?.can_manage_all_payments || false;
        }

        // 2. 모든 학생 목록 조회 쿼리 구성
        let studentsQuery = supabaseAdmin
            .from('users')
            .select(`
                id, 
                name, 
                phone, 
                status,
                students!students_user_id_fkey!inner (
                    tuition_fee,
                    assigned_teachers,
                    sub_subject,
                    main_subject,
                    enrollment_start_date,
                    enrollment_end_date,
                    parent_phone
                )
            `)
            .eq('role', 'student');

        if (!canManageAll && currentUserRole === 'teacher') {
            studentsQuery = studentsQuery.filter('students.assigned_teachers', 'cs', `{"${currentUserId}"}`);
        }

        // 3. 병렬 데이터 조회 시작
        const studentsPromise = studentsQuery;
        const annualRecordsPromise = supabaseAdmin
            .from('tuition_annual_records')
            .select('*')
            .eq('year', year);
        const allTeachersPromise = supabaseAdmin
            .from('users')
            .select('id, name')
            .eq('role', 'teacher');
        const schedulesPromise = supabaseAdmin
            .from('student_schedules')
            .select('student_id, day_of_week, start_time, end_time');

        const [
            { data: students, error: studentError },
            { data: annualRecords, error: paymentError },
            { data: allTeachers },
            { data: scheduleRows }
        ] = await Promise.all([studentsPromise, annualRecordsPromise, allTeachersPromise, schedulesPromise]);

        if (studentError) throw studentError;
        if (paymentError) throw paymentError;

        const teacherMap = new Map(allTeachers?.map((t: any) => [t.id as string, t.name as string]) || []);
        const annualRecordMap = new Map(annualRecords?.map((r: any) => [r.student_id, r]) || []);
        const scheduleMap = buildScheduleMap(scheduleRows);

        // 5. 데이터 가공 및 정렬 (재원생 우선, 하단에 휴강/종료생)
        const yearlyData = (students || []).map((user: any) => {
            const student = Array.isArray(user.students) ? user.students[0] : user.students;
            if (!student) return null;

            const annualRecord = annualRecordMap.get(user.id) as any;
            const monthlyData = annualRecord?.monthly_data || {};

            const isInactive = user.status === 'suspended' || user.status === 'inactive' || 
                               user.status === '휴강' || user.status === '종료' || 
                               user.status === 'consulting' || user.status === '상담';

            // [추가] 휴강/종료생 중 해당 연도에 결제 내역이 하나도 없으면 제외
            if (isInactive && Object.keys(monthlyData).length === 0) {
                return null;
            }

            const assignedTeacherIds = student.assigned_teachers || [];
            const teacherNames = assignedTeacherIds.map((tid: string) => teacherMap.get(tid) || tid).join(', ');
            const studentSchedule = scheduleMap.get(user.id) || {};

            return {
                student_id: user.id,
                name: user.name,
                phone: user.phone,
                parent_name: '-',
                parent_phone: student.parent_phone || '-',
                status: user.status,
                subject: student.sub_subject || student.main_subject,
                standard_fee: student.tuition_fee || 0,
                base_amount: student.tuition_fee || 0,
                enrollment_start_date: student.enrollment_start_date,
                attendance_schedule: studentSchedule,
                teacher_names: teacherNames,
                teacher_ids: assignedTeacherIds,
                academy: user.academy,
                isInactive,
                monthly_payments: monthlyData,
                memo: annualRecord?.memo
            };
        }).filter(Boolean).sort((a: any, b: any) => {
            // 1순위: 활동 상태 (재원생 우선)
            if (a.isInactive !== b.isInactive) return a.isInactive ? 1 : -1;
            // 2순위: 이름 가나다순
            return a.name.localeCompare(b.name);
        });

        return { success: true, data: yearlyData };
    } catch (error: any) {
        console.error('Yearly summary error:', error);
        return { success: false, error: error.message };
    }
}

/**
 * 엑셀 수출용 수납 데이터 조회
 */
export async function getTuitionExportData(startMonth: string, endMonth: string, currentUserId: string, currentUserRole: string) {
    try {
        const startYear = parseInt(startMonth.split('-')[0]);
        const endYear = parseInt(endMonth.split('-')[0]);
        const years = Array.from({ length: endYear - startYear + 1 }, (_, i) => startYear + i);

        // 1. 권한 확인
        let canManageAll = currentUserRole === 'admin';
        if (!canManageAll && currentUserRole === 'teacher') {
            const { data: userData } = await supabaseAdmin
                .from('users')
                .select('can_manage_all_payments')
                .eq('id', currentUserId)
                .single();
            canManageAll = userData?.can_manage_all_payments || false;
        }

        // 2. 학생 목록 조회
        let studentsQuery = supabaseAdmin
            .from('users')
            .select(`
                id, 
                name, 
                phone, 
                status,
                academy,
                students!students_user_id_fkey!inner (
                    tuition_fee,
                    assigned_teachers,
                    sub_subject,
                    main_subject,
                    enrollment_end_date,
                    parent_phone
                )
            `)
            .eq('role', 'student');

        if (!canManageAll && currentUserRole === 'teacher') {
            studentsQuery = studentsQuery.filter('students.assigned_teachers', 'cs', `{"${currentUserId}"}`);
        }

        const { data: students, error: studentError } = await studentsQuery;
        if (studentError) throw studentError;

        // 3. 해당 기간 연도별 수납 기록 조회
        const { data: annualRecords, error: paymentError } = await supabaseAdmin
            .from('tuition_annual_records')
            .select('*')
            .in('year', years);
        if (paymentError) throw paymentError;

        // 4. 강사 목록 조회
        const { data: allTeachers } = await supabaseAdmin
            .from('users')
            .select('id, name')
            .eq('role', 'teacher');
        const teacherMap = new Map(allTeachers?.map((t: any) => [t.id as string, t.name as string]) || []);

        const annualRecordMap = new Map(); // studentId-year -> record
        annualRecords?.forEach((r: any) => {
            annualRecordMap.set(`${r.student_id}-${r.year}`, r);
        });

        // 5. 데이터 가공
        const detailedData: any[] = [];
        const yearlySummaries: Record<number, any[]> = {};
        
        const [sYear, sMonth] = startMonth.split('-').map(Number);
        const [eYear, eMonth] = endMonth.split('-').map(Number);

        years.forEach(year => {
            yearlySummaries[year] = [];
        });

        (students || []).forEach((user: any) => {
            const student = Array.isArray(user.students) ? user.students[0] : user.students;
            if (!student) return;

            const teacherNames = (student.assigned_teachers || []).map((tid: string) => teacherMap.get(tid) || tid).join(', ');
            const parentName = '-';
            const parentPhone = student.parent_phone || '-';

            // 연도별 요약 데이터 구조 초기화
            years.forEach(year => {
                const annualRecord = annualRecordMap.get(`${user.id}-${year}`);
                const monthlyData = annualRecord?.monthly_data || {};
                
                const yearlyRow: any = {
                    '학생명': user.name,
                    '상태': user.status,
                    '과목': student.sub_subject || student.main_subject || '-',
                    '담당강사': teacherNames,
                };

                for (let m = 1; m <= 12; m++) {
                    const monthKey = m.toString().padStart(2, '0');
                    const payment = monthlyData[monthKey];
                    let displayValue = '-';
                    if (payment && payment.payment_details?.length > 0) {
                        // 납부일 추출 (MM/DD) - 여러 번에 걸쳐 납부한 경우 모두 표시
                        const dates = payment.payment_details
                            .map((p: any) => p.date ? p.date.slice(5, 10).replace('-', '/') : null)
                            .filter(Boolean);
                        
                        // 중복 제거 및 정렬
                        const uniqueDates = Array.from(new Set(dates)).sort();
                        
                        if (uniqueDates.length > 0) {
                            displayValue = uniqueDates.join(', ');
                        }
                    } else if (payment && (payment.status === 'paid' || payment.status === 'partial')) {
                        displayValue = '납부(날짜없음)';
                    }
                    yearlyRow[`${m}월`] = displayValue;
                }
                
                yearlyRow['비고'] = annualRecord?.memo || '-';
                yearlySummaries[year].push(yearlyRow);
            });

            // 상세 내역 데이터 생성 (지정된 기간 내)
            for (let year = startYear; year <= endYear; year++) {
                const startM = year === startYear ? sMonth : 1;
                const endM = year === endYear ? eMonth : 12;

                const annualRecord = annualRecordMap.get(`${user.id}-${year}`);
                const monthlyData = annualRecord?.monthly_data || {};

                for (let m = startM; m <= endM; m++) {
                    const monthKey = m.toString().padStart(2, '0');
                    const payment = monthlyData[monthKey];
                    const standardFee = student.tuition_fee || 0;
                    
                    // 사용자의 요청: "DB에 기록이 있는것만 넣도록 해줘" 
                    // monthlyData[monthKey]가 존재한다는 것은 해당 학생/월에 대해 
                    // 최소한 수납 정보 저장(액션)이 한 번이라도 일어났음을 의미합니다.
                    // 액션이 없었던 월은 '미납'으로 자동 생성하지 않고 건너뜁니다.
                    if (!payment) {
                        continue;
                    }

                    detailedData.push({
                        '연도': year,
                        '월': m,
                        '학생명': user.name,
                        '상태': user.status,
                        '과목': student.sub_subject || student.main_subject || '-',
                        '담당강사': teacherNames,
                        '기준 수강료': standardFee,
                        '조정 수납액': payment?.base_amount ?? standardFee,
                        '실제 수납액': payment?.total_paid_amount || 0,
                        '미납액': (payment?.base_amount ?? standardFee) - (payment?.total_paid_amount || 0),
                        '결제상태': payment?.status === 'paid' ? '완납' : (payment?.status === 'partial' ? '부분납' : '미납'),
                        '비고': annualRecord?.memo || '-'
                    });
                }
            }
        });

        // 결과 정렬 (최신순)
        detailedData.sort((a, b) => {
            if (a.연도 !== b.연도) return b.연도 - a.연도;
            if (a.월 !== b.월) return b.월 - a.월;
            return a.학생명.localeCompare(b.학생명);
        });

        // 각 연도별 요약 데이터 이름순 정렬
        years.forEach(year => {
            if (yearlySummaries[year]) {
                yearlySummaries[year].sort((a, b) => a.학생명.localeCompare(b.학생명));
            }
        });

        return { 
            success: true, 
            detailedData, 
            yearlySummaries 
        };
    } catch (error: any) {
        console.error('Export data error:', error);
        return { success: false, error: error.message };
    }
}
