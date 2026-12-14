import { cache } from 'react';
import { cookies } from 'next/headers';
import { User } from '@/types';
import { supabase, supabaseAdmin } from './supabase';

// 하이브리드 인증 시스템: 학생은 DB, 강사/관리자는 Auth 사용
export const getAuthenticatedUser = cache(async (): Promise<User | null> => {
  try {
    const cookieStore = await cookies();
    const userId = cookieStore.get('user_id')?.value;
    const userRole = cookieStore.get('user_role')?.value;
    const authToken = cookieStore.get('auth_token')?.value;

    if (!userId || !userRole) {
      return null;
    }

    // 날짜 변경 체크 (KST 기준)
    const loginDate = cookieStore.get('login_date')?.value;
    if (loginDate) {
      const utc = Date.now();
      const kst = new Date(utc + 9 * 60 * 60 * 1000);
      const currentDate = kst.toISOString().split('T')[0];
      if (loginDate !== currentDate) {
        console.log(`[RSC] 날짜 변경 감지 (${loginDate} -> ${currentDate}). 세션 만료 처리.`);
        return null;
      }
    }

    let userResult: { data: any; error: any };

    if (userRole === 'teacher' || userRole === 'admin') {
      if (!authToken) {
        console.warn(`보안 경고: ${userRole} 권한 요청이나 auth_token이 없습니다. 접근을 차단합니다.`);
        return null;
      }

      try {
        // Auth 토큰 검증과 users 테이블 조회를 병렬 실행하여 SSR 인증 왕복 횟수 2회 -> 1회 단축
        const [response, dbRes] = await Promise.all([
          supabase.auth.getUser(authToken),
          supabaseAdmin
            .from('users')
            .select('*')
            .eq('id', userId)
            .single()
        ]);

        const authUser = response?.data?.user;
        const authError = response?.error;

        if (authError || !authUser) {
          const errMsg = authError?.message || '';
          if (
            errMsg.includes('expired') || 
            errMsg.includes('session missing') || 
            errMsg.includes('Session') || 
            authError?.status === 401
          ) {
            console.warn(`[RSC] 인증 세션 만료 또는 부재 (${errMsg}). 로그인 페이지로 유도합니다.`);
          } else {
            // Next.js 개발 환경에서 console.error로 Error 객체를 그대로 찍으면 화면 전체가 크래시 오버레이로 덮이므로 warn을 사용하고 안전하게 문자열 형태로 남깁니다.
            console.warn(`[RSC] Auth 토큰 검증 실패: ${errMsg}`, authError?.status);
          }
          return null;
        }

        userResult = dbRes;
      } catch (err: any) {
        // Next.js 개발 환경에서 console.error로 Error 객체를 그대로 찍으면 화면 전체가 크래시 오버레이로 덮이므로 warn을 사용하고 안전하게 문자열 형태로 남깁니다.
        console.warn('[RSC] Auth 검증 중 예외 발생:', err?.message || String(err));
        return null;
      }
    } else {
      userResult = await supabaseAdmin
        .from('users')
        .select('*')
        .eq('id', userId)
        .single();
    }

    const { data, error } = userResult;

    if (error || !data) return null;

    // 실시간 정지/비활성화 상태 검증
    if (data.role === 'student') {
      if (data.status !== 'active' && data.status !== 'suspended' && data.status !== '휴강') {
        console.warn(`보안 경고: 학생 ${data.username}의 계정이 비활성화 상태(${data.status})입니다. 접근을 차단합니다.`);
        return null;
      }
    } else {
      if (data.status !== 'active') {
        console.warn(`보안 경고: 사용자 ${data.username}의 계정이 비활성화 상태(${data.status})입니다. 접근을 차단합니다.`);
        return null;
      }
    }

    return data as User;
  } catch (error) {
    console.error('Authentication error:', error);
    return null;
  }
});

// 하이브리드 로그아웃: 강사/관리자는 Auth 로그아웃도 수행
export async function logout() {
  const cookieStore = await cookies();
  const userRole = cookieStore.get('user_role')?.value;
  const authToken = cookieStore.get('auth_token')?.value;

  // 강사/관리자인 경우 Auth 로그아웃
  if ((userRole === 'teacher' || userRole === 'admin') && authToken) {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.error('Auth 로그아웃 실패:', error);
    }
  }

  // 쿠키 삭제
  cookieStore.delete('user_id');
  cookieStore.delete('user_role');
  cookieStore.delete('auth_token');
  cookieStore.delete('refresh_token');
}
