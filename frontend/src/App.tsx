/**
 * Root router, role guards, MotionConfig (respecting prefers-reduced-motion),
 * and single global Sonner Toaster mounted at document root.
 */
import * as React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/features/auth/AuthPage';
import { StudentAssignmentsPage } from '@/features/student/StudentAssignmentsPage';
import { StudentProgressPage } from '@/features/student/StudentProgressPage';
import { GroupsPage } from '@/features/groups/GroupsPage';
import { CardSkeleton } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import type { Group, UserRole } from '@/types';

// Lazy-load faculty views so student sessions skip downloading Recharts.
const AdminOverviewPage = React.lazy(() =>
  import('@/features/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
);
const AdminAssignmentsPage = React.lazy(() =>
  import('@/features/admin/AdminAssignmentsPage').then((m) => ({ default: m.AdminAssignmentsPage }))
);
const AdminSubmissionsPage = React.lazy(() =>
  import('@/features/admin/AdminSubmissionsPage').then((m) => ({ default: m.AdminSubmissionsPage }))
);

function LazyAdminFallback() {
  return (
    <div className="px-5 py-8 sm:px-8">
      <CardSkeleton rows={3} />
    </div>
  );
}

function ProtectedShell({
  allowedRole,
  pendingInviteCount,
}: {
  allowedRole: UserRole;
  pendingInviteCount: number;
}) {
  const user = useAuthStore((s) => s.user);
  const initializing = useAuthStore((s) => s.initializing);

  if (initializing) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--canvas)] text-[14px] text-[var(--ink-muted)]">
        Loading workspace…
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== allowedRole) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/assignments'} replace />;
  }

  return <AppShell pendingInviteCount={pendingInviteCount} />;
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const initializing = useAuthStore((s) => s.initializing);
  if (initializing) return null;
  if (user) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/assignments'} replace />;
  }
  return <>{children}</>;
}

export function App() {
  const hydrate = useAuthStore((s) => s.hydrate);
  const user = useAuthStore((s) => s.user);
  const [pendingInvites, setPendingInvites] = React.useState(0);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Fetch student pending invite badge count once authenticated.
  React.useEffect(() => {
    if (!user || user.role !== 'student') {
      setPendingInvites(0);
      return;
    }
    let active = true;
    apiRequest<{ groups: Group[] }>('/groups')
      .then((res) => {
        if (active) setPendingInvites(res.groups.filter((g) => g.myStatus === 'invited').length);
      })
      .catch(() => {
        if (active) setPendingInvites(0);
      });
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<PublicOnly><AuthPage mode="login" /></PublicOnly>} />
          <Route path="/register" element={<PublicOnly><AuthPage mode="register" /></PublicOnly>} />

          {/* Student workspace */}
          <Route element={<ProtectedShell allowedRole="student" pendingInviteCount={pendingInvites} />}>
            <Route path="/assignments" element={<StudentAssignmentsPage />} />
            <Route path="/groups" element={<GroupsPage onInvitesChanged={setPendingInvites} />} />
            <Route path="/progress" element={<StudentProgressPage />} />
          </Route>

          {/* Professor (Admin) workspace */}
          <Route element={<ProtectedShell allowedRole="admin" pendingInviteCount={0} />}>
            <Route
              path="/admin"
              element={
                <React.Suspense fallback={<LazyAdminFallback />}>
                  <AdminOverviewPage />
                </React.Suspense>
              }
            />
            <Route
              path="/admin/assignments"
              element={
                <React.Suspense fallback={<LazyAdminFallback />}>
                  <AdminAssignmentsPage />
                </React.Suspense>
              }
            />
            <Route
              path="/admin/submissions"
              element={
                <React.Suspense fallback={<LazyAdminFallback />}>
                  <AdminSubmissionsPage />
                </React.Suspense>
              }
            />
          </Route>

          <Route
            path="*"
            element={
              <Navigate
                to={user ? (user.role === 'admin' ? '/admin' : '/assignments') : '/login'}
                replace
              />
            }
          />
        </Routes>
      </BrowserRouter>

      {/* Single global Sonner Toaster mounted outside modals/layouts so z-index always stays clear. */}
      <Toaster
        position="bottom-right"
        richColors
        offset={24}
        mobileOffset={16}
        toastOptions={{
          style: {
            fontFamily: 'var(--font-sans)',
            borderRadius: '10px',
          },
        }}
      />
    </MotionConfig>
  );
}
export default App;
