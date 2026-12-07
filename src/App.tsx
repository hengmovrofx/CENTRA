import { useState } from 'react';
import { motion } from 'motion/react';
import { LifeOSProvider, useLifeOS } from './context/LifeOSContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { MobileTabBar } from './components/layout/MobileTabBar';
import { ToastViewport } from './components/ui/Toast';
import { QuickCaptureModal } from './components/modals/QuickCaptureModal';
import { OverviewPage } from './modules/OverviewPage';
import { AcademicHubPage } from './modules/AcademicHubPage';
import { TasksPage } from './modules/TasksPage';
import { CalendarPage } from './modules/CalendarPage';
import { FinancePage } from './modules/FinancePage';
import { ProjectsPage } from './modules/ProjectsPage';
import { InboxPage } from './modules/InboxPage';
import { HabitsPage } from './modules/HabitsPage';
import { AIAssistantPage } from './modules/AIAssistantPage';
import { SettingsPage } from './modules/SettingsPage';

function ActiveModuleView() {
  const { activeSection } = useLifeOS();

  const renderPage = () => {
    switch (activeSection) {
      case 'overview':
        return <OverviewPage />;
      case 'academic':
        return <AcademicHubPage />;
      case 'tasks':
        return <TasksPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'finance':
        return <FinancePage />;
      case 'projects':
        return <ProjectsPage />;
      case 'inbox':
        return <InboxPage />;
      case 'habits':
        return <HabitsPage />;
      case 'assistant':
        return <AIAssistantPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OverviewPage />;
    }
  };

  return (
    <motion.div
      key={activeSection}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
    >
      {renderPage()}
    </motion.div>
  );
}

function CentraShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-150">
      <Sidebar
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar onOpenMobileNav={() => setMobileNavOpen(true)} />

        <main className="flex-1 px-4 sm:px-6 lg:px-10 pt-5 pb-20 lg:py-8 max-w-[1240px] w-full mx-auto">
          <ActiveModuleView />
        </main>
      </div>

      <MobileTabBar onOpenMore={() => setMobileNavOpen(true)} />
      <ToastViewport />
      <QuickCaptureModal />
    </div>
  );
}

export default function App() {
  return (
    <LifeOSProvider>
      <CentraShell />
    </LifeOSProvider>
  );
}
