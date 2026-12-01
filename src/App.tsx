import { Suspense, lazy, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ToastProvider } from './context/ToastContext';
import { AppShell } from './components/layout/AppShell';
import { CommandPalette } from './components/layout/CommandPalette';
import { LoginPage } from './features/auth/LoginPage';
import { Skeleton } from './components/ui/Skeleton';

const DashboardPage = lazy(() =>
  import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ScalesPage = lazy(() =>
  import('./features/scales/ScalesPage').then((m) => ({ default: m.ScalesPage }))
);
const EmployeesPage = lazy(() =>
  import('./features/employees/EmployeesPage').then((m) => ({ default: m.EmployeesPage }))
);
const CoursesPage = lazy(() =>
  import('./features/courses/CoursesPage').then((m) => ({ default: m.CoursesPage }))
);
const CredentialsPage = lazy(() =>
  import('./features/credentials/CredentialsPage').then((m) => ({ default: m.CredentialsPage }))
);
const DelaysPage = lazy(() =>
  import('./features/delays/DelaysPage').then((m) => ({ default: m.DelaysPage }))
);
const SectorsPage = lazy(() =>
  import('./features/sectors/SectorsPage').then((m) => ({ default: m.SectorsPage }))
);
const LeavePage = lazy(() =>
  import('./features/leave/LeavePage').then((m) => ({ default: m.LeavePage }))
);
const CompensationsPage = lazy(() =>
  import('./features/compensations/CompensationsPage').then((m) => ({ default: m.CompensationsPage }))
);
const OvertimePage = lazy(() =>
  import('./features/overtime/OvertimePage').then((m) => ({ default: m.OvertimePage }))
);
const RemindersPage = lazy(() =>
  import('./features/reminders/RemindersPage').then((m) => ({ default: m.RemindersPage }))
);
const SettingsPage = lazy(() =>
  import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function ViewFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-10 w-64" />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  );
}

function MainRouter() {
  const { user, authChecked, activeView, navigate } = useApp();
  const [commandOpen, setCommandOpen] = useState(false);
  const [quickRecordId, setQuickRecordId] = useState<string | null>(null);

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-app)] p-6">
        <div className="w-full max-w-md space-y-4">
          <Skeleton className="h-12 w-48 mx-auto" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const handleSelectEmployeeFromPalette = (employeeId: string) => {
    setQuickRecordId(employeeId);
    navigate('employees');
  };

  return (
    <>
      <AppShell onOpenCommandPalette={() => setCommandOpen(true)}>
        <Suspense fallback={<ViewFallback />}>
          {activeView === 'dashboard' && <DashboardPage />}
          {activeView === 'scales' && <ScalesPage />}
          {activeView === 'employees' && (
            <EmployeesPage
              externalRecordId={quickRecordId}
              onClearExternalRecord={() => setQuickRecordId(null)}
            />
          )}
          {activeView === 'courses' && <CoursesPage />}
          {activeView === 'credentials' && <CredentialsPage />}
          {activeView === 'delays' && <DelaysPage />}
          {activeView === 'sectors' && <SectorsPage />}
          {activeView === 'leave' && <LeavePage />}
          {activeView === 'compensations' && <CompensationsPage />}
          {activeView === 'overtime' && <OvertimePage />}
          {activeView === 'reminders' && <RemindersPage />}
          {activeView === 'settings' && <SettingsPage />}
        </Suspense>
      </AppShell>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onSelectEmployee={handleSelectEmployeeFromPalette}
      />
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppProvider>
        <MainRouter />
      </AppProvider>
    </ToastProvider>
  );
}
