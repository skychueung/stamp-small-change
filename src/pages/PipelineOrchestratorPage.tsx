import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { useLanguage } from '@/i18n/LanguageContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { pipelineRunsApi, toBackendEpitopeFilterConfig, type PipelineRun, type PipelineStatus, type PipelineStepSummary } from '@/lib/api/pipelineRuns';
import {
  EpitopeFilterParametersDrawer,
  EpitopeFilterParametersSummary,
  loadEpitopeFilterParams,
  saveEpitopeFilterParams,
  type EpitopeFilterParams,
} from '@/components/platform/EpitopeFilterParameters';
import {
  Play,
  RefreshCw,
  Download,
  Dna,
  Microscope,
  Atom,
  Beaker,
  Layers,
  Trophy,
  GitBranch,
  AlertTriangle,
  CheckCircle2,
  Clock,
  XCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSpreadsheet,
  ListOrdered,
  FileText,
  SlidersHorizontal,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const STEP_ICONS: Record<string, React.ElementType> = {
  TARGET_INPUT: Dna,
  EPITOPE_SCREENING: Microscope,
  PEPTIDE_GENERATION: Atom,
  PEPTIDE_OPTIMIZATION: Beaker,
  STAMP_ASSEMBLY: Layers,
  STRUCTURE_VALIDATION_READY: Trophy,
  FINAL_RANKING: ListOrdered,
  REPORT_EXPORT: FileText,
};

const STEP_LABELS: Record<string, string> = {
  TARGET_INPUT: '目标蛋白输入',
  EPITOPE_SCREENING: '表位筛选',
  PEPTIDE_GENERATION: '靶向肽生成',
  PEPTIDE_OPTIMIZATION: '靶向肽优化',
  STAMP_ASSEMBLY: 'STAMP 组装',
  STRUCTURE_VALIDATION_READY: '结构验证',
  FINAL_RANKING: '最终排序',
  REPORT_EXPORT: '报告导出',
};

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-gray-100 text-gray-600',
  RUNNING: 'bg-blue-100 text-blue-700 animate-pulse',
  SUCCEEDED: 'bg-green-100 text-green-700',
  FAILED: 'bg-red-100 text-red-700',
  BLOCKED: 'bg-amber-100 text-amber-700',
};

const STATUS_ICONS: Record<string, React.ElementType> = {
  PENDING: Clock,
  RUNNING: RefreshCw,
  SUCCEEDED: CheckCircle2,
  FAILED: XCircle,
  BLOCKED: AlertTriangle,
};

// ---------------------------------------------------------------------------
// Generic result table
// ---------------------------------------------------------------------------
function ResultTable({ rows, columns }: { rows: Record<string, any>[]; columns: { key: string; label: string; width?: string }[] }) {
  if (!rows || rows.length === 0) return <p className="text-sm text-gray-500">暂无数据</p>;
  return (
    <div className="overflow-x-auto border rounded-lg">
      <table className="w-full text-sm">
        <thead className="bg-gray-50">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className="px-3 py-2 text-left font-medium text-gray-700 text-xs" style={{ width: c.width }}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row, i) => (
            <tr key={i} className="hover:bg-gray-50">
              {columns.map((c) => (
                <td key={c.key} className="px-3 py-2 text-gray-800 text-xs font-mono truncate max-w-[200px]">
                  {String(row[c.key] ?? '-')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step result card with expand/collapse
// ---------------------------------------------------------------------------
function StepResultCard({
  step,
  runId,
}: {
  step: PipelineStepSummary;
  runId: string;
}) {
  const [open, setOpen] = useState(false);
  const out = step.output_summary || {};

  const hasData =
    out.candidates?.length > 0 ||
    out.peptides?.length > 0 ||
    out.optimized_peptides?.length > 0 ||
    out.stamp_candidates?.length > 0 ||
    out.batch_items?.length > 0 ||
    out.final_ranking?.length > 0 ||
    out.manifest != null;

  if (!hasData) return null;

  const artifactFiles: string[] = out.artifact_files || [];
  const csvFile = artifactFiles.find((f: string) => f.endsWith('.csv'));

  return (
    <div className="border rounded-xl bg-white">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-gray-900">{STEP_LABELS[step.step_name] || step.step_name} 结果</span>
          <span className="text-xs text-gray-500">({out.record_count ?? 0} 条)</span>
        </div>
        <div className="flex items-center gap-2">
          {csvFile && (
            <a
              href={pipelineRunsApi.artifactUrl(runId, csvFile)}
              download
              onClick={(e) => e.stopPropagation()}
              className="text-xs flex items-center gap-1 text-[#156B98] hover:underline"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV
            </a>
          )}
          {open ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
        </div>
      </button>

      {open && (
        <div className="px-4 pb-4">
          {step.step_name === 'EPITOPE_SCREENING' && out.candidates && (
            <ResultTable
              rows={out.candidates}
              columns={[
                { key: 'rank', label: 'Rank', width: '50px' },
                { key: 'start', label: 'Start', width: '60px' },
                { key: 'end', label: 'End', width: '60px' },
                { key: 'sequence', label: 'Sequence' },
                { key: 'length', label: 'Len', width: '50px' },
                { key: 'net_charge', label: 'Charge', width: '60px' },
                { key: 'priority_score', label: 'Score', width: '70px' },
              ]}
            />
          )}
          {step.step_name === 'PEPTIDE_GENERATION' && out.peptides && (
            <ResultTable
              rows={out.peptides}
              columns={[
                { key: 'sequence', label: 'Sequence' },
                { key: 'length', label: 'Len', width: '50px' },
                { key: 'net_charge', label: 'Charge', width: '60px' },
                { key: 'hydrophobic_ratio', label: 'Hydro', width: '70px' },
                { key: 'pass_basic_filters', label: 'Pass', width: '60px' },
              ]}
            />
          )}
          {step.step_name === 'PEPTIDE_OPTIMIZATION' && out.optimized_peptides && (
            <ResultTable
              rows={out.optimized_peptides}
              columns={[
                { key: 'sequence', label: 'Sequence' },
                { key: 'length', label: 'Len', width: '50px' },
                { key: 'net_charge', label: 'Charge', width: '60px' },
                { key: 'aggregation_risk_proxy', label: 'AggRisk', width: '70px' },
                { key: 'synthesis_risk_proxy', label: 'SynthRisk', width: '80px' },
                { key: 'rank_score', label: 'Score', width: '70px' },
              ]}
            />
          )}
          {step.step_name === 'STAMP_ASSEMBLY' && out.stamp_candidates && (
            <ResultTable
              rows={out.stamp_candidates}
              columns={[
                { key: 'stamp_sequence', label: 'STAMP Sequence' },
                { key: 'targeting_peptide', label: 'Targeting' },
                { key: 'linker', label: 'Linker', width: '80px' },
                { key: 'functional_peptide', label: 'Functional', width: '100px' },
                { key: 'total_length', label: 'Len', width: '50px' },
                { key: 'rank_score', label: 'Score', width: '70px' },
              ]}
            />
          )}
          {step.step_name === 'STRUCTURE_VALIDATION_READY' && out.manifest && (
            <div className="space-y-2">
              <p className="text-xs text-gray-600">
                状态: {out.manifest.status} · 候选数: {out.manifest.candidate_count}
              </p>
              <p className="text-xs text-gray-500">{out.manifest.note}</p>
            </div>
          )}
          {step.step_name === 'FINAL_RANKING' && out.final_ranking && (
            <ResultTable
              rows={out.final_ranking}
              columns={[
                { key: 'rank', label: 'Rank', width: '40px' },
                { key: 'stamp_sequence', label: 'STAMP Sequence' },
                { key: 'targeting_peptide', label: 'Targeting', width: '100px' },
                { key: 'linker', label: 'Linker', width: '70px' },
                { key: 'functional_peptide', label: 'Functional', width: '90px' },
                { key: 'total_length', label: 'Len', width: '45px' },
                { key: 'final_rank_score', label: 'Score', width: '70px' },
              ]}
            />
          )}
          {step.step_name === 'REPORT_EXPORT' && (
            <div className="space-y-2">
              <p className="text-xs text-gray-600">报告已生成</p>
              <div className="flex gap-2">
                <a
                  href={pipelineRunsApi.artifactUrl(runId, 'REPORT_EXPORT/pipeline_report.md')}
                  download
                  className="text-xs flex items-center gap-1 text-[#156B98] hover:underline"
                >
                  <FileText className="w-3.5 h-3.5" />
                  pipeline_report.md
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
export default function PipelineOrchestratorPage() {
  useLanguage();
  const navigate = useNavigate();
  const [targetName, setTargetName] = useState('');
  const [sequence, setSequence] = useState('');
  const [creating, setCreating] = useState(false);
  const [runs, setRuns] = useState<PipelineRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [runDetail, setRunDetail] = useState<PipelineStatus | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [polling, setPolling] = useState(false);
  const [epitopeParamDrawerOpen, setEpitopeParamDrawerOpen] = useState(false);
  const [epitopeParams, setEpitopeParams] = useState<EpitopeFilterParams>(() => loadEpitopeFilterParams());
  const [epitopeParamNotice, setEpitopeParamNotice] = useState<string | null>(null);

  const loadRuns = useCallback(async () => {
    try {
      const res = await pipelineRunsApi.list({ limit: 20 });
      setRuns(res.items);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  // Poll selected run detail while running
  useEffect(() => {
    if (!selectedRunId || !polling) return;
    const interval = setInterval(async () => {
      try {
        const res = await pipelineRunsApi.get(selectedRunId);
        setRunDetail(res);
        if (res.status !== 'RUNNING') {
          setPolling(false);
          loadRuns();
        }
      } catch {
        setPolling(false);
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [selectedRunId, polling, loadRuns]);

  const handleCreate = async () => {
    const seq = sequence.trim().toUpperCase().replace(/\s+/g, '');
    if (!targetName.trim() || seq.length < 10) {
      alert('请输入有效的目标蛋白名称和序列（至少10个氨基酸）');
      return;
    }
    setCreating(true);
    try {
      const res = await pipelineRunsApi.create({
        target_name: targetName.trim(),
        target_sequence: seq,
        mode: 'run_all',
        top_epitopes: 20,
        peptides_per_epitope: 5,
        top_stamp_candidates: 100,
        epitope_filter_config: toBackendEpitopeFilterConfig(epitopeParams),
      });
      setSelectedRunId(res.id);
      setPolling(true);
      await loadRuns();
      // load detail immediately
      const detail = await pipelineRunsApi.get(res.id);
      setRunDetail(detail);
    } catch (e: any) {
      alert(e.message || '创建失败');
    } finally {
      setCreating(false);
    }
  };

  const handleSelectRun = async (runId: string) => {
    setSelectedRunId(runId);
    setLoadingDetail(true);
    try {
      const res = await pipelineRunsApi.get(runId);
      setRunDetail(res);
      if (res.status === 'RUNNING') setPolling(true);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleRetry = async (fromStep: string) => {
    if (!selectedRunId) return;
    try {
      await pipelineRunsApi.retry(selectedRunId, fromStep);
      setPolling(true);
    } catch (e: any) {
      alert(e.message || '重试失败');
    }
  };

  const handleSaveEpitopeParams = (nextParams: EpitopeFilterParams) => {
    const normalized = nextParams.fixedLength18
      ? { ...nextParams, minLength: 18, maxLength: 18 }
      : nextParams;
    saveEpitopeFilterParams(normalized);
    setEpitopeParams(normalized);
    setEpitopeParamNotice(
      normalized.fixedLength18
        ? 'SAVED: 六层表位筛选参数已保存，当前长度范围已切换为固定 18 aa 快捷预设。'
        : 'SAVED: 六层表位筛选参数已保存，当前长度范围仍可调节。'
    );
  };

  const openPage = (path: string) => navigate(path);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Pipeline 自动化运行</h1>
      </div>

      {/* Scientific boundary banner */}
      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
        <p>
          Sequence-level computational prioritization; not experimentally validated.
          所有结果均为序列级计算优先级，未经实验验证。请勿将启发式分数解释为实验结果。
        </p>
      </div>

      {/* Input Card */}
      <Card className="border-[#E5E7EB]">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-gray-900 flex items-center gap-2">
            <Dna className="w-5 h-5 text-[#156B98]" />
            新建 Pipeline Run
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-gray-700">目标蛋白名称</label>
              <Input
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                placeholder="例如：OprF"
                className="mt-1"
              />
            </div>
          <div className="md:col-span-2">
              <label className="text-sm font-medium text-gray-700">蛋白质序列（FASTA 格式或纯序列）</label>
              <Textarea
                value={sequence}
                onChange={(e) => setSequence(e.target.value)}
                placeholder="MKKLLPTAAAGLLLLAAQPAMA..."
                rows={4}
                className="mt-1 font-mono text-sm"
              />
              <p className="text-xs text-gray-500 mt-1">
                输入标准氨基酸序列（A-Z，不含空格）。序列级计算优先级；非实验验证。
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#156B98]" />
                  当前筛选参数（长度范围可调节）
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  当 Pipeline 运行到第 6 步「六层表位筛选」时，将采用以上长度范围与理化参数进行筛选。固定 18 aa 只是快捷预设之一。
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEpitopeParamDrawerOpen(true)}
                className="gap-2 shrink-0"
              >
                六层表位筛选参数
              </Button>
            </div>
            <div className="mt-4">
              <EpitopeFilterParametersSummary params={epitopeParams} />
            </div>
            {epitopeParamNotice && (
              <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
                {epitopeParamNotice}
              </div>
            )}
          </div>

          <div className="flex gap-3">
            <Button
              onClick={handleCreate}
              disabled={creating}
              className="bg-[#156B98] text-white hover:bg-[#125a80] gap-2"
            >
              <Play className="w-4 h-4" />
              {creating ? '创建中...' : 'Run Pipeline'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Runs List */}
      <div className="grid lg:grid-cols-3 gap-5">
        {/* Left: runs list */}
        <div className="lg:col-span-1 space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">历史 Runs</h2>
          {runs.length === 0 && (
            <p className="text-sm text-gray-500">暂无 Pipeline Run</p>
          )}
          {runs.map((run) => (
            <Card
              key={run.id}
              className={cn(
                'cursor-pointer border-[#E5E7EB] hover:shadow-md transition-shadow',
                selectedRunId === run.id && 'ring-2 ring-[#156B98]'
              )}
              onClick={() => handleSelectRun(run.id)}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{run.target_name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{run.id.slice(0, 8)}</p>
                  </div>
                  <span
                    className={cn(
                      'text-xs px-2 py-0.5 rounded-full font-medium shrink-0',
                      STATUS_COLORS[run.status] || 'bg-gray-100 text-gray-600'
                    )}
                  >
                    {run.status}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-2">当前: {STEP_LABELS[run.current_step] || run.current_step}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Right: detail */}
        <div className="lg:col-span-2 space-y-4">
          {loadingDetail && <p className="text-sm text-gray-500">加载中...</p>}
          {!loadingDetail && !runDetail && (
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-8 text-center">
              <GitBranch className="w-10 h-10 text-gray-300 mx-auto" />
              <p className="text-sm text-gray-500 mt-2">选择一个 Pipeline Run 查看详情</p>
            </div>
          )}
          {runDetail && (
            <div className="space-y-4">
              {/* Status header */}
              <Card className="border-[#E5E7EB]">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">{runDetail.target_name}</h3>
                      <p className="text-xs text-gray-500 mt-1">Run ID: {runDetail.run_id}</p>
                    </div>
                    <span
                      className={cn(
                        'text-sm px-3 py-1 rounded-full font-medium',
                        STATUS_COLORS[runDetail.status] || 'bg-gray-100 text-gray-600'
                      )}
                    >
                      {runDetail.status}
                    </span>
                  </div>
                  {runDetail.error_message && (
                    <div className="mt-3 p-3 bg-red-50 rounded-lg text-sm text-red-700">
                      {runDetail.error_message}
                    </div>
                  )}
                  <div className="mt-4 flex gap-2 flex-wrap">
                    {runDetail.status === 'FAILED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRetry(runDetail.current_step)}
                        className="gap-1"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        从当前步骤重试
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(pipelineRunsApi.download(runDetail.run_id), '_blank')}
                      className="gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      下载全部 Artifacts
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Steps */}
              <Card className="border-[#E5E7EB]">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-gray-900">步骤状态</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {runDetail.steps.map((step) => {
                    const Icon = STEP_ICONS[step.step_name] || GitBranch;
                    const StatusIcon = STATUS_ICONS[step.status] || Clock;
                    return (
                      <div
                        key={step.step_name}
                        className={cn(
                          'flex items-center gap-3 p-3 rounded-xl border',
                          step.status === 'SUCCEEDED'
                            ? 'bg-green-50 border-green-100'
                            : step.status === 'FAILED'
                            ? 'bg-red-50 border-red-100'
                            : step.status === 'RUNNING'
                            ? 'bg-blue-50 border-blue-100'
                            : 'bg-gray-50 border-gray-100'
                        )}
                      >
                        <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4 text-[#156B98]" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-gray-900">
                              {STEP_LABELS[step.step_name] || step.step_name}
                            </span>
                            <span
                              className={cn(
                                'text-[10px] px-1.5 py-0.5 rounded-full font-medium',
                                STATUS_COLORS[step.status] || 'bg-gray-100 text-gray-600'
                              )}
                            >
                              {step.status}
                            </span>
                          </div>
                          {step.method && (
                            <p className="text-xs text-gray-500 mt-0.5">方法: {step.method}</p>
                          )}
                          {step.output_summary?.record_count !== undefined && (
                            <p className="text-xs text-gray-600 mt-0.5">
                              产出: {step.output_summary.record_count} 条记录
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {step.status === 'SUCCEEDED' && ['EPITOPE_SCREENING', 'PEPTIDE_GENERATION', 'PEPTIDE_OPTIMIZATION', 'STAMP_ASSEMBLY', 'FINAL_RANKING'].includes(step.step_name) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs gap-1 text-[#156B98]"
                              onClick={() => {
                                const pathMap: Record<string, string> = {
                                  EPITOPE_SCREENING: `/epitope-screening?pipeline_run_id=${runDetail.run_id}`,
                                  PEPTIDE_GENERATION: `/peptide-generation?pipeline_run_id=${runDetail.run_id}`,
                                  PEPTIDE_OPTIMIZATION: `/peptide-optimization?pipeline_run_id=${runDetail.run_id}`,
                                  STAMP_ASSEMBLY: `/stamp-hybrid-design?pipeline_run_id=${runDetail.run_id}`,
                                  FINAL_RANKING: `/final-ranking?pipeline_run_id=${runDetail.run_id}`,
                                };
                                openPage(pathMap[step.step_name]);
                              }}
                            >
                              <ExternalLink className="w-3 h-3" />
                              查看
                            </Button>
                          )}
                          <StatusIcon className="w-4 h-4 text-gray-400" />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>

              {/* Result tables */}
              {runDetail.steps
                .filter((s) => s.status === 'SUCCEEDED' && (s.output_summary?.candidates?.length || s.output_summary?.peptides?.length || s.output_summary?.optimized_peptides?.length || s.output_summary?.stamp_candidates?.length || s.output_summary?.batch_items?.length || s.output_summary?.final_ranking?.length || s.output_summary?.manifest != null))
                .map((step) => (
                  <StepResultCard
                    key={step.step_name}
                    step={step}
                    runId={runDetail.run_id}
                  />
                ))}
            </div>
          )}
        </div>
      </div>

      <EpitopeFilterParametersDrawer
        open={epitopeParamDrawerOpen}
        onOpenChange={setEpitopeParamDrawerOpen}
        params={epitopeParams}
        onSave={handleSaveEpitopeParams}
      />
    </div>
  );
}
