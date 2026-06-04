import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useLanguage } from '@/i18n/LanguageContext';
import { PlatformLayout } from '@/layouts/PlatformLayout';
import { PipelineProgress } from '@/components/platform/PipelineProgress';
import { SectionCard } from '@/components/platform/SectionCard';
import { MetricCard } from '@/components/platform/MetricCard';
import { ScoreBar } from '@/components/platform/ScoreBar';
import { DataTableShell } from '@/components/platform/DataTableShell';
import { epitopeScansApi } from '@/lib/api/epitopeScans';
import { jobsApi } from '@/lib/api/jobs';
import { pipelineRunsApi, fromBackendEpitopeFilterConfig, toBackendEpitopeFilterConfig, type PipelineStatus } from '@/lib/api/pipelineRuns';
import { getStoredEpitopeScan, storeSelectedEpitope, exportCandidatesCSV } from '@/lib/realEpitopeApi';
import type { EpitopeScanResponse, EpitopeCandidate } from '@/types/realEpitope';
import type { EpitopeScan } from '@/types/epitope';
import {
  Loader2,
  AlertTriangle,
  Database,
  Download,
  Send,
  Zap,
  RotateCcw,
  PencilLine,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import PipelineRunBanner from '@/components/platform/PipelineRunBanner';
import {
  EpitopeFilterParametersDrawer,
  EpitopeFilterParametersSummary,
  loadEpitopeFilterParams,
  saveEpitopeFilterParams,
  type EpitopeFilterParams,
} from '@/components/platform/EpitopeFilterParameters';

function getStatusColor(status: string): string {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'pass' || normalized === 'passed') return 'text-green-600 bg-green-50';
  if (normalized === 'warning' || normalized === 'warn') return 'text-amber-600 bg-amber-50';
  return 'text-red-600 bg-red-50';
}

function SequencePreview({ sequence }: { sequence: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className="inline-block max-w-[240px] lg:max-w-[340px] truncate align-top font-mono text-xs text-slate-700 cursor-help"
          title={sequence}
        >
          {sequence}
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[520px] break-all text-left">
        {sequence}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * MOCK / DEMO DATA — Explicitly labeled for UI demonstration only.
 * Not returned by P5-lite backend. Used when no SQLite or localStorage data exists.
 */
const mockEpitopeCandidates: EpitopeCandidate[] = [
  {
    candidate_id: 'ep-001',
    start: 453,
    end: 505,
    sequence: 'YGVYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNFNFNGLTGTGVLTESNKKFLPFQQFGRDIADTTDAVRDPQTLEILDITPCSFGGVSVITPGTNTSNQVAVLYQDVNCTEVPVAIHADQLTPTWRVYSTGSNVFQTRAGCLIGAEHVNNSYECDIPIGAGICASYQTQTNSPRRARSVASQSIIAYTMSLGAENSVAYSNNSIAIPTNFTISVTTEILPVSMTKTSVDCTMYICGDSTECSNLLLQYGSFCTQLNRALTGIAVEQDKNTQEVFAQVKQIYKTPPIKDFGGFNFSQILPDPSKPSKRSFIEDLLFNKVTLADAGFIKQYGDCLGDIAARDLICAQKFNGLTVLPPLLTDEMIAQYTSALLAGTITSGWTFGAGAALQIPFAMQMAYRFNGIGVTQNVLYENQKLIANQFNSAIGKIQDSLSSTASALGKLQDVVNQNAQALNTLVKQLSSNFGAISSVLNDILSRLDKVEAEVQIDRLITGRLQSLQTYVTQQLIRAAEIRASANLAATKMSECVLGQSKRVDFCGKGYHLMSFPQSAPHGVVFLHVTYPAQEKNFTTAPAICHDGKAHFPREGVFVSNGTHWFVTQRNFYEPQIITTDNTFVSGNCDVVIGIVNNTVYDPLQPELDSFKEELDKYFKNHTSPDVDLGDISGINASVVNIQKEIDRLNEVAKNLNESLIDLQELGKYEQYIKWPWYIWLGFIAGLIAIVMVTIMLCCMTSCCSCLKGCCSCGSCCKFDEDDSEPVLKGVKLHYT',
    length: 53,
    net_charge: 2,
    pI: 6.8,
    GRAVY: -0.35,
    cys_count: 1,
    disulfide_risk: 'Low',
    hydrophobicity_class: 'Moderate',
    filter_status: 'Pass',
    ranking_score: 0.94,
    risk_notes: null,
    recommendation_reason: 'High surface exposure, critical ACE2 contact residues, low off-target risk.',
  },
  {
    candidate_id: 'ep-002',
    start: 331,
    end: 365,
    sequence: 'NSTFNGTFTSDVYRYNSTNTNVAQYNTRELQLSLTE',
    length: 35,
    net_charge: -1,
    pI: 5.4,
    GRAVY: -0.52,
    cys_count: 0,
    disulfide_risk: 'None',
    hydrophobicity_class: 'Hydrophilic',
    filter_status: 'Pass',
    ranking_score: 0.87,
    risk_notes: null,
    recommendation_reason: 'Surface-exposed NTD region with moderate flexibility.',
  },
];

/**
 * Adapter: maps backend epitope candidate fields to frontend EpitopeCandidate.
 * Computes display-only fields (length, hydrophobicity_class, disulfide_risk)
 * from real backend properties (sequence, hydrophobicity, cys_count).
 * Does NOT fabricate surface_exposure_score.
 */
function adaptEpitopeCandidate(c: any): EpitopeCandidate {
  const sequence = c.sequence || '';
  const hydrophobicity = c.hydrophobicity ?? c.hydrophobic_ratio ?? c.GRAVY ?? 0;
  const cysCount = c.cys_count ?? c.cysteine_count ?? 0;

  // Display-only: classify hydrophobicity
  let hydrophobicity_class = 'Unknown';
  if (hydrophobicity < -0.5) hydrophobicity_class = 'Hydrophilic';
  else if (hydrophobicity < 0) hydrophobicity_class = 'Moderate';
  else hydrophobicity_class = 'Hydrophobic';

  // Display-only: classify disulfide risk from cysteine count
  let disulfide_risk = 'Unknown';
  if (cysCount === 0) disulfide_risk = 'None';
  else if (cysCount <= 2) disulfide_risk = 'Low';
  else disulfide_risk = 'High';

  const normalizedFilterStatus = String(c.filter_status || 'Pass').toLowerCase();
  const filterStatus: EpitopeCandidate['filter_status'] =
    normalizedFilterStatus === 'warning' ? 'Warning' : normalizedFilterStatus === 'fail' ? 'Fail' : 'Pass';

  return {
    candidate_id: c.candidate_id || c.id || `epi_${c.start}_${c.end}`,
    start: c.start,
    end: c.end,
    sequence,
    length: sequence.length,
    net_charge: c.net_charge ?? 0,
    pI: c.pi ?? c.pI ?? 0,
    GRAVY: hydrophobicity,
    cys_count: cysCount,
    disulfide_risk,
    hydrophobicity_class,
    filter_status: filterStatus.toLowerCase() === 'pass' ? 'Pass' : filterStatus.toLowerCase() === 'warning' ? 'Warning' : filterStatus.toLowerCase() === 'fail' ? 'Fail' : filterStatus,
    ranking_score: c.ranking_score ?? c.priority_score ?? 0,
    risk_notes: c.risk_notes ?? null,
    recommendation_reason: c.recommendation_reason ?? null,
    source: c.metrics?.source || c.source || c.algorithm || 'unknown',
  };

}

function buildScanResultFromCandidates({
  targetName,
  candidates,
  windowSize,
  mode,
}: {
  targetName: string;
  candidates: any[];
  windowSize: number;
  mode: string;
}): EpitopeScanResponse {
  const adaptedCandidates = candidates.map(adaptEpitopeCandidate);
  const total = adaptedCandidates.length;
  const passed = adaptedCandidates.filter((candidate) => String(candidate.filter_status).toLowerCase() === 'pass').length;
  const warning = adaptedCandidates.filter((candidate) => String(candidate.filter_status).toLowerCase() === 'warning').length;
  const failed = adaptedCandidates.filter((candidate) => String(candidate.filter_status).toLowerCase() === 'fail').length;

  return {
    code: 200,
    message: 'success',
    mode,
    validation_status: 'NOT_EXPERIMENTALLY_VALIDATED',
    input_summary: {
      target_name: targetName,
      species: 'Unknown',
      sequence_length: 0,
      window_size: windowSize,
      total_windows: total,
    },
    filtering_summary: {
      total_windows: total,
      passed,
      warning,
      failed,
      returned: total,
    },
    candidates: adaptedCandidates,
  };
}

export default function EpitopeScreeningPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scanId = searchParams.get('scan_id');
  const pipelineRunId = searchParams.get('pipeline_run_id');

  const [scanResult, setScanResult] = useState<EpitopeScanResponse | null>(null);
  const [scanTask, setScanTask] = useState<EpitopeScan | null>(null);
  const [pipelineRunDetail, setPipelineRunDetail] = useState<PipelineStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dataSource, setDataSource] = useState<'sqlite' | 'pipeline' | 'localStorage' | 'mock'>('mock');
  const [pepmlmLoadingId, setPepmlmLoadingId] = useState<string | null>(null);
  const [epitopeParamDrawerOpen, setEpitopeParamDrawerOpen] = useState(false);
  const [epitopeParams, setEpitopeParams] = useState<EpitopeFilterParams>(() => loadEpitopeFilterParams());
  const [rerunNotice, setRerunNotice] = useState<string | null>(null);
  const [rerunState, setRerunState] = useState<'IDLE' | 'SAVED' | 'RERUNNING' | 'SUCCEEDED' | 'BLOCKED' | 'EMPTY_RESULT' | 'FAILED'>('IDLE');

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);

      if (pipelineRunId) {
        try {
          const [runDetail, config] = await Promise.all([
            pipelineRunsApi.get(pipelineRunId),
            pipelineRunsApi.getEpitopeFilterConfig(pipelineRunId),
          ]);
          const epitopeStep = runDetail.steps.find((step) => step.step_name === 'EPITOPE_SCREENING');
          const pipelineCandidates = (epitopeStep?.output_summary?.candidates ?? []) as any[];
          const uiParams = fromBackendEpitopeFilterConfig(config);
          const windowSize = config.fixed_length ?? config.length_max;

          setPipelineRunDetail(runDetail);
          setEpitopeParams(uiParams);
          // P3-D: Do NOT overwrite localStorage when viewing an existing run.
          // LocalStorage should only be updated when the user explicitly saves.
          setScanTask(null);
          setScanResult(buildScanResultFromCandidates({
            targetName: runDetail.target_name,
            candidates: pipelineCandidates,
            windowSize,
            mode: config.source === 'rerun' ? 'PIPELINE_EPITOPE_FILTER_RERUN' : 'PIPELINE_EPITOPE_FILTER',
          }));
          setDataSource('pipeline');
          setIsLoading(false);
          return;
        } catch (error) {
          console.error('Failed to fetch pipeline run context, falling back...', error);
        }
      }

      if (scanId) {
        try {
          const [scanTask, candidates] = await Promise.all([
            epitopeScansApi.getById(scanId),
            epitopeScansApi.getCandidates(scanId)
          ]);

          const mappedResult: EpitopeScanResponse = {
            code: 200,
            message: 'success',
            mode: scanTask.algorithm === 'bepipred3_sidecar' ? 'BEPIPRED3_HTTP_SIDECAR' : 'REAL_BIOPHYSICS_SLIDING_WINDOW',
            validation_status: 'NOT_EXPERIMENTALLY_VALIDATED',
            input_summary: {
              target_name: 'Target Protein',
              species: 'Unknown',
              sequence_length: 0,
              window_size: scanTask.parameters?.window_size || 15,
              total_windows: candidates.length,
            },
            filtering_summary: {
              total_windows: candidates.length,
              passed: candidates.filter((c: any) => String(c.filter_status || '').toLowerCase() === 'pass').length,
              warning: candidates.filter((c: any) => String(c.filter_status || '').toLowerCase() === 'warning').length,
              failed: candidates.filter((c: any) => String(c.filter_status || '').toLowerCase() === 'fail').length,
              returned: candidates.length,
            },
            candidates: candidates.map(adaptEpitopeCandidate),
          };

          setScanTask(scanTask);
          setScanResult(mappedResult);
          setDataSource('sqlite');
          setIsLoading(false);
          return;
        } catch (error) {
          console.error('Failed to fetch from SQLite, falling back to localStorage...', error);
        }
      }

      const stored = getStoredEpitopeScan();
      if (stored) {
        setScanResult(stored);
        setDataSource('localStorage');
      } else {
        setDataSource('mock');
      }
      setIsLoading(false);
    }

    loadData();
  }, [pipelineRunId, scanId]);

  const handleSelectEpitope = (candidate: EpitopeCandidate) => {
    storeSelectedEpitope({
      candidate_id: candidate.candidate_id,
      sequence: candidate.sequence,
      start: candidate.start,
      end: candidate.end,
      length: candidate.length,
      net_charge: candidate.net_charge,
      pI: candidate.pI,
      GRAVY: candidate.GRAVY,
      cys_count: candidate.cys_count,
      disulfide_risk: candidate.disulfide_risk,
      hydrophobicity_class: candidate.hydrophobicity_class,
      filter_status: candidate.filter_status,
      ranking_score: candidate.ranking_score,
      target_name: scanResult?.input_summary.target_name || 'Unknown',
      species: scanResult?.input_summary.species || 'Unknown',
    });
    navigate('/peptide-generation');
  };

  const handleGenerateWithPepMLM = async (candidate: EpitopeCandidate) => {
    if (!scanTask) return;
    const projectId = scanTask.project_id;
    const epitopeId = candidate.candidate_id;
    setPepmlmLoadingId(candidate.candidate_id);
    try {
      // 1. Create PepMLM job
      const job = await jobsApi.createJob({
        project_id: projectId,
        job_type: 'pepmlm_generation',
        input_json: {
          project_id: projectId,
          epitope_id: epitopeId,
          sidecar_url: 'http://127.0.0.1:5011',
          top_k: 5,
          linker_seq: 'GGGGS',
        },
      });
      // 2. Run synchronously (blocks until done)
      const updated = await jobsApi.runReal(job.id);
      if (updated.status !== 'succeeded') {
        alert(`PepMLM job failed: ${updated.error_message || 'Unknown error'}`);
        return;
      }
      // 3. Persist results
      await jobsApi.persistPepMLMResults(job.id);
      // 4. Navigate to project results
      navigate(`/projects/${projectId}/results`);
    } catch (error) {
      console.error('PepMLM generation failed:', error);
      alert(`PepMLM generation failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setPepmlmLoadingId(null);
    }
  };

  const handleSaveEpitopeParams = async (nextParams: EpitopeFilterParams) => {
    const normalized = nextParams.fixedLength18
      ? { ...nextParams, minLength: 18, maxLength: 18 }
      : nextParams;
    saveEpitopeFilterParams(normalized);
    setEpitopeParams(normalized);

    if (pipelineRunId) {
      try {
        const saved = await pipelineRunsApi.saveEpitopeFilterConfig(
          pipelineRunId,
          toBackendEpitopeFilterConfig(normalized)
        );
        const uiParams = fromBackendEpitopeFilterConfig(saved);
        saveEpitopeFilterParams(uiParams);
        setEpitopeParams(uiParams);
        setRerunState('SAVED');
        setRerunNotice(
          uiParams.fixedLength18
            ? 'SAVED: 六层表位筛选参数已保存到后端，当前长度范围已切换为固定 18 aa 快捷预设。'
            : 'SAVED: 六层表位筛选参数已保存到后端，当前长度范围仍可调节。'
        );
        return;
      } catch (error) {
        console.error('Failed to save epitope filter config:', error);
        setRerunState('FAILED');
        setRerunNotice(`FAILED: ${error instanceof Error ? error.message : '保存六层表位筛选参数失败'}`);
        return;
      }
    }

    setRerunState('SAVED');
    setRerunNotice('SAVED: 六层表位筛选参数已更新，本页面将使用新的当前参数显示。');
  };

  const handleRerunEpitopeFiltering = async () => {
    if (!pipelineRunId) {
      setRerunState('BLOCKED');
      setRerunNotice('BLOCKED: P1 阶段仅完成 UI 骨架；真实重新运行将在 P2 后端接口接入后启用。');
      return;
    }

    try {
      setRerunState('RERUNNING');
      setRerunNotice('RERUNNING: 正在调用后端重新运行第 6 步...');

      const response = await pipelineRunsApi.rerunEpitopeFilter(pipelineRunId, {
        config: toBackendEpitopeFilterConfig(epitopeParams),
        mode: 'step6_only',
        preserve_previous: true,
      });

      if (response.status === 'BLOCKED') {
        setRerunState('BLOCKED');
        setRerunNotice(`BLOCKED: ${response.message}${response.reason ? ` (${response.reason})` : ''}`);
        return;
      }

      if (response.status === 'EMPTY_RESULT') {
        setRerunState('EMPTY_RESULT');
        setRerunNotice('EMPTY_RESULT: 筛选执行成功，但当前参数下没有候选通过。请尝试放宽参数。');
        setScanResult(buildScanResultFromCandidates({
          targetName: pipelineRunDetail?.target_name || scanResult?.input_summary.target_name || 'Unknown',
          candidates: response.top_candidates,
          windowSize: response.config.fixed_length ?? response.config.length_max,
          mode: 'PIPELINE_EPITOPE_FILTER_RERUN',
        }));
        return;
      }

      const nextUiParams = fromBackendEpitopeFilterConfig(response.config);
      saveEpitopeFilterParams(nextUiParams);
      setEpitopeParams(nextUiParams);
      setScanResult(buildScanResultFromCandidates({
        targetName: pipelineRunDetail?.target_name || scanResult?.input_summary.target_name || 'Unknown',
        candidates: response.top_candidates,
        windowSize: response.config.fixed_length ?? response.config.length_max,
        mode: 'PIPELINE_EPITOPE_FILTER_RERUN',
      }));
      setRerunState('SUCCEEDED');
      setRerunNotice(`SUCCEEDED: ${response.message}`);
    } catch (error) {
      console.error('Failed to rerun epitope filtering:', error);
      setRerunState('FAILED');
      setRerunNotice(`FAILED: ${error instanceof Error ? error.message : '重新运行六层筛选失败'}`);
    }
  };

  if (isLoading) {
    return (
      <PlatformLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
          <Loader2 className="w-10 h-10 text-xh-primary animate-spin" />
          <p className="text-sm text-slate-500 font-medium">Fetching candidates from {scanId ? 'SQLite' : 'Local Cache'}...</p>
        </div>
      </PlatformLayout>
    );
  }

  const candidates = scanResult?.candidates ?? mockEpitopeCandidates;
  const mode = scanResult?.mode ?? 'MOCK_DATA';
  const validationStatus = scanResult?.validation_status ?? 'NOT_EXPERIMENTALLY_VALIDATED';
  const inputSummary = scanResult?.input_summary ?? { target_name: 'Unknown', species: 'Unknown', sequence_length: 0, window_size: 15, total_windows: 0 };
  const filteringSummary = scanResult?.filtering_summary ?? { total_windows: 0, passed: 0, warning: 0, failed: 0, returned: 0 };

  return (
    <PlatformLayout>
      <div className="max-w-7xl mx-auto px-4 py-6">
        <PipelineRunBanner />
        <PipelineProgress currentStep={1} />

        <SectionCard
          title="六层表位筛选参数"
          subtitle="当前参数只保存在本地记忆中；真实第 6 步重跑将在 P2 后端接口接入后启用。"
          action={
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEpitopeParamDrawerOpen(true)}
                className="gap-2"
              >
                <PencilLine className="w-3.5 h-3.5" />
                编辑参数
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleRerunEpitopeFiltering}
                className="gap-2 bg-[#156B98] text-white hover:bg-[#125a80]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                重新运行六层筛选
              </Button>
            </div>
          }
          className="mb-6"
        >
          <div className="space-y-4">
            <EpitopeFilterParametersSummary params={epitopeParams} />
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              修改参数后，可仅重新运行第 6 步，无需从头运行整个 Pipeline。
            </div>
            {rerunNotice && (
              <div className={`rounded-xl border px-4 py-3 text-sm ${
                rerunState === 'BLOCKED'
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : rerunState === 'FAILED'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : rerunState === 'EMPTY_RESULT'
                      ? 'border-slate-300 bg-slate-100 text-slate-700'
                      : rerunState === 'SUCCEEDED'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : rerunState === 'RERUNNING'
                          ? 'border-blue-200 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-slate-50 text-slate-800'
              }`}>
                {rerunNotice}
              </div>
            )}
          </div>
        </SectionCard>

        <div className="mb-6 space-y-2">
          <div className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${
            dataSource === 'sqlite' ? 'bg-green-50 border-green-100 text-green-700' : 'bg-amber-50 border-amber-100 text-amber-700'
          }`}>
            <Database className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-wider">
              Data Source: {dataSource === 'sqlite' ? `SQLite Backend (Scan: ${scanId})` : dataSource === 'pipeline' ? `Pipeline Backend (Run: ${pipelineRunId})` : dataSource === 'localStorage' ? 'Local History' : 'Mock / Demo'}
            </span>
          </div>

          <div className="flex items-center gap-2 px-4 py-3 bg-slate-900 text-slate-200 rounded-lg border border-slate-800 shadow-sm">
            <AlertTriangle className="w-4 h-4 text-xh-primary" />
            <p className="text-xs font-medium">
              <span className="text-xh-primary font-bold">NOT_EXPERIMENTALLY_VALIDATED</span> —
              <span className="text-amber-400 font-bold"> COMPUTATIONAL_PREDICTION_ONLY</span> —
              Candidates are ranked by sequence-derived biophysical metrics (Charge, pI, GRAVY).
              No structural binding data or toxicity assays have been performed.
            </p>
          </div>

          {mode === 'BEPIPRED3_HTTP_SIDECAR' && (
            <div className="flex items-center gap-2 px-4 py-2 bg-blue-50 border border-blue-100 rounded-lg text-blue-700">
              <Database className="w-4 h-4" />
              <span className="text-xs font-bold uppercase tracking-wider">Source: BepiPred3 HTTP Sidecar</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <SectionCard
              title={t.epitopeScreening.candidatesTitle}
              action={
                <button
                  onClick={() => exportCandidatesCSV(candidates, inputSummary, mode, validationStatus)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {t.common.export} CSV
                </button>
              }
            >
              {candidates.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 gap-2">
                  <AlertTriangle className="w-8 h-8 text-slate-300" />
                  <p className="text-sm text-slate-500 font-medium">No epitope candidates found for this scan.</p>
                  <p className="text-xs text-slate-400">Candidate count: 0</p>
                  <p className="text-xs text-slate-400">The BepiPred3 sidecar returned no ranked peptides above threshold.</p>
                </div>
              ) : (
                <DataTableShell
                  data={candidates}
                  columns={[
                  {
                    header: 'Pos',
                    render: (c: EpitopeCandidate) => <span className="font-mono text-xs text-slate-500">{c.start}-{c.end}</span>
                  },
                  {
                    header: 'Sequence',
                    render: (c: EpitopeCandidate) => <SequencePreview sequence={c.sequence} />
                  },
                  {
                    header: 'Charge',
                    render: (c: EpitopeCandidate) => <span className="font-mono text-xs">{typeof c.net_charge === 'number' ? c.net_charge.toFixed(1) : 'N/A'}</span>
                  },
                  {
                    header: 'pI',
                    render: (c: EpitopeCandidate) => <span className="font-mono text-xs">{typeof c.pI === 'number' ? c.pI.toFixed(1) : 'N/A'}</span>
                  },
                  {
                    header: 'GRAVY',
                    render: (c: EpitopeCandidate) => <span className="font-mono text-xs">{typeof c.GRAVY === 'number' ? c.GRAVY.toFixed(2) : 'N/A'}</span>
                  },
                  {
                    header: 'Cys',
                    render: (c: EpitopeCandidate) => <span className="font-mono text-xs">{typeof c.cys_count === 'number' ? c.cys_count : 'N/A'}</span>
                  },
                  {
                    header: 'Score',
                    render: (c: EpitopeCandidate) => <ScoreBar score={c.ranking_score} showValue />
                  },
                  {
                    header: 'Source',
                    render: (c: EpitopeCandidate) => (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono uppercase">
                        {c.source || '—'}
                      </span>
                    )
                  },
                  {
                    header: 'Status',
                    render: (c: EpitopeCandidate) => (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${getStatusColor(c.filter_status)}`}>
                        {c.filter_status}
                      </span>
                    )
                  },
                  {
                    header: 'Action',
                    render: (c: EpitopeCandidate) => (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleSelectEpitope(c)}
                          className="flex items-center gap-1 text-xh-primary hover:underline font-bold text-[10px] uppercase tracking-tight"
                        >
                          <Send className="w-3 h-3" />
                          Select
                        </button>
                        {dataSource === 'sqlite' && (
                          <button
                            onClick={() => handleGenerateWithPepMLM(c)}
                            disabled={pepmlmLoadingId === c.candidate_id}
                            className="flex items-center gap-1 text-blue-600 hover:text-blue-700 font-bold text-[10px] uppercase tracking-tight disabled:opacity-50"
                            title="Generate targeting peptides with PepMLM REAL_MODEL"
                          >
                            {pepmlmLoadingId === c.candidate_id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Zap className="w-3 h-3" />
                            )}
                            {pepmlmLoadingId === c.candidate_id ? 'Running…' : 'PepMLM'}
                          </button>
                        )}
                      </div>
                    )
                  }
                  ]}
                />
              )}
            </SectionCard>
          </div>

          <div className="space-y-6">
            <SectionCard title={t.epitopeScreening.scanSummary}>
              <div className="grid grid-cols-2 gap-3">
                <MetricCard label="Total Windows" value={filteringSummary.total_windows} />
                <MetricCard label="Passed" value={filteringSummary.passed} />
                <MetricCard label="Warning" value={filteringSummary.warning} />
                <MetricCard label="Failed" value={filteringSummary.failed} />
              </div>
            </SectionCard>

            <SectionCard title="Target Info">
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-500 font-medium">Protein Name</span>
                  <span className="text-xs font-bold text-slate-900">{inputSummary.target_name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-500 font-medium">Organism</span>
                  <span className="text-xs font-mono text-slate-900">{inputSummary.species}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-slate-500 font-medium">Scan Algorithm</span>
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold uppercase tracking-tighter border border-blue-100">
                    {mode}
                  </span>
                </div>
              </div>
            </SectionCard>
          </div>
        </div>
      </div>

      <EpitopeFilterParametersDrawer
        open={epitopeParamDrawerOpen}
        onOpenChange={setEpitopeParamDrawerOpen}
        params={epitopeParams}
        onSave={handleSaveEpitopeParams}
      />
    </PlatformLayout>
  );
}
