export type UserRole = 'student' | 'teacher' | 'admin';

export interface User {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  email: string;
  birth_year?: number;
  phone?: string;
  academy: string;
  profile_image_url?: string;
  assigned_teacher_id?: string;
  status: string;
  can_manage_all_payments?: boolean;
  can_manage_payroll?: boolean;
  can_manage_teachers?: boolean;
  created_at: string;
}

export interface Student {
  user_id: string;
  assigned_teachers: string[];
  parent_phone?: string;
  tuition_fee?: number;
  current_curriculum_id?: string;
  enrollment_start_date: string;
  enrollment_end_date?: string;
  created_at: string;
}

export interface Teacher {
  user_id: string;
  bio?: string;
  position?: string;
  image?: string;
  certs?: any;
  career?: any;
  created_at: string;
}

export interface Curriculum {
  id: string;
  title: string;
  description?: string;
  category?: string;
  level: '기초' | '중급' | '고급';
  image?: string;
  checklist?: string[];
  created_by?: string;
  public: boolean;
  show_on_main?: boolean;
  main_display_order?: number;
  created_at: string;
}

export interface MainCurriculum {
  id: string;
  title: string;
  description?: string;
  category?: string;
  level: '기초' | '중급' | '고급';
  image?: string;
  display_order: number;
  created_at: string;
  updated_at: string;
}

export interface TypingExercise {
  id: string;
  title: string;
  content: string;
  language: 'Korean' | 'English' | 'Code';
  level: '기초' | '중급' | '고급';
  exercise_type: '자리연습' | '실전연습';
  created_at: string;
}





export interface CommunityPost {
  id: string;
  user_id: string;
  title: string;
  content: string;
  is_deleted: boolean;
  created_at: string;
}

export interface CommunityComment {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  is_deleted: boolean;
  created_at: string;
}

export interface Notice {
  id: string;
  title: string;
  content: string;
  author_id: string;
  is_notice: boolean;
  created_at: string;
  author_name?: string;
}

export interface Review {
  id: string;
  author: string;
  avatar: string;
  course: string;
  content: string;
}

export interface Certificate {
  name: string;
  issuer: string;
  date: string;
}

export interface CareerItem {
  company: string;
  position: string;
  period: string;
}

export interface Instructor {
  id: string;
  name: string;
  bio: string;
  position?: string;
  profile_image: string;
  subject?: string;
  certs?: Certificate[] | string;
  career?: CareerItem[] | string;
  email?: string;
  phone?: string;
}

export interface Consultation {
  id: number;
  name: string;
  phone: string;
  academy: string;
  subject: string;
  message: string;
  privacy_consent: boolean;
  status: 'pending' | 'completed';
  created_at: string;
  updated_at: string;
  responded_at?: string;
  response_note?: string;
}
