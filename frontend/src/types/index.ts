/**
 * Shared TypeScript contracts mirroring the Round 2 backend API payloads.
 */
export type UserRole = 'student' | 'admin';
export type RedirectTarget = '/student' | '/professor';
export type SubmissionType = 'individual' | 'group';
export type ComputedSubmissionStatus = 'pending' | 'submitted' | 'acknowledged';

export interface User {
  id: string;
  studentId: string | null;
  fullName: string;
  email: string;
  role: UserRole;
  avatarColor: string;
  createdAt?: string;
}

export interface AuthResponse {
  token: string;
  user: User;
  redirectTo: RedirectTarget;
}

export interface GroupMember {
  id: string;
  studentId: string | null;
  fullName: string;
  email: string;
  avatarColor: string;
  memberRole: 'leader' | 'member';
  status: 'invited' | 'active';
  joinedAt?: string | null;
}

export interface Group {
  id: string;
  courseId: string;
  courseCode?: string;
  courseTitle?: string;
  name: string;
  code: string;
  description: string;
  leaderId: string;
  leaderName: string;
  createdAt: string;
  myRole?: 'leader' | 'member';
  myStatus?: 'invited' | 'active';
  activeMemberCount: number;
  invitedMemberCount: number;
  members: GroupMember[];
}

export interface TargetGroupRef {
  id: string;
  name: string;
  code: string;
}

export interface SubmissionSummary {
  status: 'submitted' | 'acknowledged';
  submittedByName: string;
  submittedAt: string | null;
  acknowledgedByName: string | null;
  acknowledgedAt: string | null;
  note: string;
}

export interface SubmissionDetail {
  assignmentId: string;
  targetType: SubmissionType;
  groupId: string | null;
  status: 'submitted' | 'acknowledged';
  submittedBy: string;
  submittedByName: string;
  submittedAt: string;
  acknowledgedBy: string | null;
  acknowledgedByName: string | null;
  acknowledgedAt: string | null;
  isLate: boolean;
  note: string;
}

export interface AssignmentStats {
  expectedCount: number;
  acknowledgedCount: number;
  submittedCount: number;
  pendingCount: number;
  overdueCount: number;
}

export interface CourseBreakdown {
  total: number;
  acknowledged: number;
  submitted: number;
  pending: number;
  overdue: number;
}

export interface StudentCourseCard {
  id: string;
  code: string;
  title: string;
  description: string;
  professorName: string;
  createdAt: string;
  myGroup: { id: string; name: string; code: string; myRole: 'leader' | 'member' } | null;
  pendingInviteCount: number;
  totalAssignments: number;
  acknowledgedCount: number;
  submittedCount: number;
  pendingCount: number;
  overdueCount: number;
  progressPct: number;
  nextDueAssignment: {
    id: string;
    title: string;
    dueDate: string;
    submissionType: SubmissionType;
    myStatus: ComputedSubmissionStatus;
    isOverdue: boolean;
  } | null;
}

export interface ProfessorCourseCard {
  id: string;
  code: string;
  title: string;
  description: string;
  createdAt: string;
  professorName: string;
  studentCount: number;
  assignmentCount: number;
  groupCount: number;
  breakdown: CourseBreakdown;
  completionRate: number;
}

export interface ProfessorCoursesSummary {
  courses: number;
  students: number;
  assignments: number;
  acknowledged: number;
  submitted: number;
  pending: number;
  overdue: number;
  totalSlots: number;
  overallCompletionRate: number;
}

export interface CourseDetail {
  id: string;
  code: string;
  title: string;
  description: string;
  professorId: string;
  professorName: string;
  createdAt: string;
  studentCount: number;
  groupCount: number;
  assignmentCount: number;
  progressPct: number;
}

export interface Assignment {
  id: string;
  courseId: string;
  courseCode?: string;
  courseTitle?: string;
  professorName?: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveUrl: string;
  submissionType: SubmissionType;
  targetScope: 'all' | 'groups';
  targetGroups?: TargetGroupRef[];
  createdAt: string;
  updatedAt?: string;
  myStatus?: ComputedSubmissionStatus;
  isOverdue?: boolean;
  isLate?: boolean;
  needsGroup?: boolean;
  hasSubmissions?: boolean;
  waitingForLeaderName?: string | null;
  mySubmission?: SubmissionSummary | null;
  stats?: AssignmentStats;
}

export interface AssignmentDetail {
  id: string;
  courseId: string;
  course: {
    id: string;
    code: string;
    title: string;
    professorId: string;
    professorName: string;
  };
  title: string;
  description: string;
  dueDate: string;
  onedriveUrl: string;
  submissionType: SubmissionType;
  targetScope: 'all' | 'groups';
  targetGroups: TargetGroupRef[];
  createdAt: string;
  updatedAt: string;
  isOverdue: boolean;
  myStatus: ComputedSubmissionStatus;
  isLate: boolean;
  submission: SubmissionDetail | null;
  myGroup: {
    id: string;
    name: string;
    code: string;
    leaderId: string;
    leaderName: string;
    myRole: 'leader' | 'member';
    myJoinedAt: string | null;
    members: GroupMember[];
  } | null;
  needsGroup: boolean;
  canSubmit: boolean;
  canAcknowledge: boolean;
  waitingForLeaderName: string | null;
  joinedAfterAck: boolean;
  stats?: AssignmentStats;
}

export interface AssignmentStatusPoll {
  id: string;
  status: ComputedSubmissionStatus;
  isOverdue: boolean;
  isLate: boolean;
  submittedByName: string | null;
  submittedAt: string | null;
  acknowledgedByName: string | null;
  acknowledgedAt: string | null;
  canSubmit: boolean;
  canAcknowledge: boolean;
  waitingForLeaderName: string | null;
  needsGroup: boolean;
  joinedAfterAck: boolean;
  leaderId: string | null;
  leaderName: string | null;
  members: GroupMember[];
}

export interface StudentProgressCourse {
  courseId: string;
  code: string;
  title: string;
  totalAssignments: number;
  acknowledgedCount: number;
  submittedCount: number;
  pendingCount: number;
  overdueCount: number;
  progressPct: number;
}

export interface StudentProgressResponse {
  courses: StudentProgressCourse[];
  summary: {
    totalAssignments: number;
    acknowledgedCount: number;
    overallCompletionRate: number;
  };
}

export interface AnalyticsOverview {
  summary: {
    totalCourses: number;
    totalStudents: number;
    totalGroups: number;
    totalAssignments: number;
    acknowledgedSubmissions: number;
    awaitingAcknowledgement: number;
    overallCompletionRate: number;
  };
  assignmentCompletion: Array<{
    id: string;
    courseCode?: string;
    title: string;
    dueDate: string;
    submissionType: SubmissionType;
    targetScope: 'all' | 'groups';
    expected: number;
    acknowledged: number;
    submitted: number;
    pending: number;
    overdue: number;
    completionRate: number;
  }>;
  groupPerformance: Array<{
    id: string;
    courseCode?: string;
    name: string;
    code: string;
    memberCount: number;
    expected: number;
    acknowledged: number;
    submitted: number;
    pending: number;
    completionRate: number;
  }>;
}

export interface TrackingRow {
  courseId?: string;
  courseCode?: string;
  assignmentId: string;
  assignmentTitle: string;
  dueDate: string;
  submissionType: SubmissionType;
  studentId: string;
  studentCode: string;
  studentName: string;
  studentEmail: string;
  avatarColor: string;
  groupId: string | null;
  groupName: string | null;
  groupCode: string | null;
  isGroupLeader?: boolean;
  status: ComputedSubmissionStatus;
  submittedByName: string | null;
  submittedAt: string | null;
  acknowledgedByName: string | null;
  acknowledgedAt: string | null;
  note: string;
  isOverdue: boolean;
  isLate: boolean;
  joinedAfterAck?: boolean;
}

export interface StudentSearchResult {
  id: string;
  studentId: string;
  fullName: string;
  email: string;
  avatarColor: string;
  groupName?: string | null;
}
