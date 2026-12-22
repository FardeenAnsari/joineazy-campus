/**
 * Shared TypeScript contracts mirroring backend API payloads.
 */
export type UserRole = 'student' | 'admin';

export interface User {
  id: string;
  studentId: string | null;
  fullName: string;
  email: string;
  role: UserRole;
  avatarColor: string;
  createdAt?: string;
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
  name: string;
  code: string;
  description: string;
  createdAt: string;
  createdByName?: string;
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

export interface SubmissionState {
  status: 'step_one_verified' | 'confirmed';
  stepOneAt: string | null;
  confirmedAt: string | null;
  note: string;
}

export interface Assignment {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveUrl: string;
  targetScope: 'all' | 'groups';
  targetGroups: TargetGroupRef[];
  createdAt: string;
  updatedAt?: string;
  createdByName?: string;
  mySubmission?: SubmissionState | null;
  groupProgress?: {
    totalMembers: number;
    confirmedMembers: number;
    stepOneMembers: number;
  };
  stats?: {
    expectedCount: number;
    confirmedCount: number;
    stepOneCount: number;
  };
}

export interface ProgressMember {
  id: string;
  studentId: string;
  fullName: string;
  avatarColor: string;
  memberRole: 'leader' | 'member';
  confirmedCount: number;
  stepOneCount: number;
  totalAssignments: number;
}

export interface StudentProgressResponse {
  group: { id: string; name: string; code: string; memberCount: number } | null;
  members: ProgressMember[];
  summary: {
    totalAssignments: number;
    myConfirmed: number;
    groupCompletionRate: number;
  };
}

export interface AnalyticsOverview {
  summary: {
    totalStudents: number;
    totalGroups: number;
    totalAssignments: number;
    confirmedSubmissions: number;
    awaitingFinalStep: number;
    overallCompletionRate: number;
  };
  assignmentCompletion: Array<{
    id: string;
    title: string;
    dueDate: string;
    targetScope: 'all' | 'groups';
    expected: number;
    confirmed: number;
    stepOne: number;
    pending: number;
    completionRate: number;
  }>;
  groupPerformance: Array<{
    id: string;
    name: string;
    code: string;
    memberCount: number;
    expected: number;
    confirmed: number;
    stepOne: number;
    pending: number;
    completionRate: number;
  }>;
}

export interface TrackingRow {
  assignmentId: string;
  assignmentTitle: string;
  dueDate: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  studentEmail: string;
  avatarColor: string;
  groupId: string | null;
  groupName: string | null;
  groupCode: string | null;
  status: 'confirmed' | 'step_one_verified' | 'pending';
  stepOneAt: string | null;
  confirmedAt: string | null;
  note: string;
}

export interface StudentSearchResult {
  id: string;
  studentId: string;
  fullName: string;
  email: string;
  avatarColor: string;
}
