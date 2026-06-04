import { Routes, Route, Navigate } from 'react-router';
import { Suspense, lazy } from 'react';
import { LanguageProvider } from '@/i18n/LanguageContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { Sidebar } from '@/components/platform/Sidebar';
import HomePage from '@/pages/HomePage';
import TargetingPeptidePage from '@/pages/TargetingPeptidePage';
import PipelineOrchestratorPage from '@/pages/PipelineOrchestratorPage';
import StructureViewerPage from '@/pages/StructureViewerPage';

const ProjectDashboardPage = lazy(() => import('@/pages/ProjectDashboardPage'));

const TargetProteinInputPage = lazy(() => import('@/pages/TargetProteinInputPage'));
const EpitopeScreeningPage = lazy(() => import('@/pages/EpitopeScreeningPage'));
const PeptideGenerationPage = lazy(() => import('@/pages/PeptideGenerationPage'));
const PeptideOptimizationPage = lazy(() => import('@/pages/PeptideOptimizationPage'));
const StructureValidationPage = lazy(() => import('@/pages/StructureValidationPage'));
const FinalRankingPage = lazy(() => import('@/pages/FinalRankingPage'));
const StampHybridDesignPage = lazy(() => import('@/pages/StampHybridDesignPage'));
const ProjectResultsPage = lazy(() => import('@/pages/ProjectResultsPage'));
const ExperimentalValidationDashboardPage = lazy(() => import('@/pages/ExperimentalValidationDashboardPage'));
const CandidatePrioritizationPage = lazy(() => import('@/pages/CandidatePrioritizationPage'));
const LIMSIntegrationPage = lazy(() => import('@/pages/LIMSIntegrationPage'));
const ProductionMDPage = lazy(() => import('@/pages/ProductionMDPage'));
const BatchComputationPage = lazy(() => import('@/pages/BatchComputationPage'));
const BatchComputationDetailPage = lazy(() => import('@/pages/BatchComputationDetailPage'));
const JobCenterPage = lazy(() => import('@/pages/JobCenterPage'));
const SystemHealthPage = lazy(() => import('@/pages/SystemHealthPage'));
const AuditLogsPage = lazy(() => import('@/pages/AuditLogsPage'));
const FileManagerPage = lazy(() => import('@/pages/FileManagerPage'));

function LazyWrapper({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center h-screen bg-xh-bg ml-[260px]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-xh-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-sm text-xh-muted">Loading...</span>
        </div>
      </div>
    }>
      {children}
    </Suspense>
  );
}

export default function App() {
  return (
    <LanguageProvider>
    <AuthProvider>
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 bg-xh-bg min-w-0 ml-[260px]">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/workspaces" element={<LazyWrapper><ProjectDashboardPage /></LazyWrapper>} />
          <Route path="/design" element={<TargetingPeptidePage />} />
          <Route path="/structure" element={<StructureViewerPage />} />
          <Route path="/filter" element={<PipelineOrchestratorPage />} />
          <Route path="/demo" element={<PipelineOrchestratorPage />} />
          <Route path="/target-protein" element={<LazyWrapper><TargetProteinInputPage /></LazyWrapper>} />
          <Route path="/epitope-screening" element={<LazyWrapper><EpitopeScreeningPage /></LazyWrapper>} />
          <Route path="/peptide-generation" element={<LazyWrapper><PeptideGenerationPage /></LazyWrapper>} />
          <Route path="/peptide-optimization" element={<LazyWrapper><PeptideOptimizationPage /></LazyWrapper>} />
          <Route path="/structure-validation" element={<LazyWrapper><StructureValidationPage /></LazyWrapper>} />
          <Route path="/stamp-hybrid-design" element={<LazyWrapper><StampHybridDesignPage /></LazyWrapper>} />
          <Route path="/final-ranking" element={<LazyWrapper><FinalRankingPage /></LazyWrapper>} />
          <Route path="/projects/:projectId/results" element={<LazyWrapper><ProjectResultsPage /></LazyWrapper>} />
          <Route path="/projects/:projectId/experimental-validation" element={<LazyWrapper><ExperimentalValidationDashboardPage /></LazyWrapper>} />
          <Route path="/projects/:projectId/candidate-prioritization" element={<LazyWrapper><CandidatePrioritizationPage /></LazyWrapper>} />
          <Route path="/lims-integration" element={<LazyWrapper><LIMSIntegrationPage /></LazyWrapper>} />
          <Route path="/production-md" element={<LazyWrapper><ProductionMDPage /></LazyWrapper>} />
          <Route path="/batch-computation" element={<LazyWrapper><BatchComputationPage /></LazyWrapper>} />
          <Route path="/batch-computation/:id" element={<LazyWrapper><BatchComputationDetailPage /></LazyWrapper>} />
          <Route path="/job-center" element={<LazyWrapper><JobCenterPage /></LazyWrapper>} />
          <Route path="/system-health" element={<LazyWrapper><SystemHealthPage /></LazyWrapper>} />
          <Route path="/audit-logs" element={<LazyWrapper><AuditLogsPage /></LazyWrapper>} />
          <Route path="/file-manager" element={<LazyWrapper><FileManagerPage /></LazyWrapper>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
    </AuthProvider>
    </LanguageProvider>
  );
}
