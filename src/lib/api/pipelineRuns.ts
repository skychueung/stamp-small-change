import { API_BASE_URL, fetchClient } from './client';

export interface EpitopeFilterUiParams {
  minLength: number;
  maxLength: number;
  fixedLength18: boolean;
  netChargeMin: number;
  netChargeMax: number;
  gravyMax: number;
  pIMin: number;
  pIMax: number;
  minCys: number;
  candidateLimit: number | null;
}

export interface EpitopeFilterConfigRequest {
  length_min: number;
  length_max: number;
  fixed_length: number | null;
  charge_min: number;
  charge_max: number;
  max_gravy: number;
  pi_min: number;
  pi_max: number;
  min_cys: number;
  candidate_limit: number;
}

export interface EpitopeFilterConfigResponse extends EpitopeFilterConfigRequest {
  run_id: string;
  source: 'default' | 'saved' | 'rerun';
}

export interface EpitopeFilterRerunCandidate {
  candidate_id: string | null;
  start: number;
  end: number;
  sequence: string;
  length: number;
  net_charge: number | null;
  pi: number | null;
  gravy: number | null;
  hydrophobicity: number | null;
  cys_count: number | null;
  ranking_score: number | null;
  filter_status: string;
  source?: string | null;
  metrics: Record<string, any>;
}

export interface EpitopeFilterRerunRequest {
  config?: EpitopeFilterConfigRequest | null;
  mode?: 'step6_only';
  preserve_previous?: boolean;
}

export interface EpitopeFilterRerunResponse {
  run_id: string;
  rerun_id: string | null;
  status: 'SUCCEEDED' | 'BLOCKED' | 'EMPTY_RESULT';
  message: string;
  reason: string | null;
  config: EpitopeFilterConfigResponse;
  candidate_count: number;
  top_candidates: EpitopeFilterRerunCandidate[];
}

export interface PipelineRunCreate {
  project_id?: string;
  target_name: string;
  target_sequence: string;
  mode?: 'run_all' | 'create_only';
  top_epitopes?: number;
  peptides_per_epitope?: number;
  top_stamp_candidates?: number;
  epitope_filter_config?: EpitopeFilterConfigRequest | null;
}

export interface PipelineRun {
  id: string;
  project_id: string | null;
  target_name: string;
  status: string;
  current_step: string;
  created_at: string;
  updated_at: string;
  error_message: string | null;
}

export interface PipelineStepSummary {
  step_name: string;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  method: string | null;
  output_summary: Record<string, any>;
}

export interface PipelineStatus {
  run_id: string;
  target_name: string;
  status: string;
  current_step: string;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  steps: PipelineStepSummary[];
}

export interface PipelineArtifact {
  path: string;
  size_bytes: number;
}

export function toBackendEpitopeFilterConfig(params: EpitopeFilterUiParams): EpitopeFilterConfigRequest {
  if (params.fixedLength18) {
    return {
      length_min: 18,
      length_max: 18,
      fixed_length: 18,
      charge_min: params.netChargeMin,
      charge_max: params.netChargeMax,
      max_gravy: params.gravyMax,
      pi_min: params.pIMin,
      pi_max: params.pIMax,
      min_cys: params.minCys,
      candidate_limit: params.candidateLimit ?? 1000,
    };
  }

  return {
    length_min: params.minLength,
    length_max: params.maxLength,
    fixed_length: null,
    charge_min: params.netChargeMin,
    charge_max: params.netChargeMax,
    max_gravy: params.gravyMax,
    pi_min: params.pIMin,
    pi_max: params.pIMax,
    min_cys: params.minCys,
    candidate_limit: params.candidateLimit ?? 1000,
  };
}

export function fromBackendEpitopeFilterConfig(config: EpitopeFilterConfigResponse): EpitopeFilterUiParams {
  return {
    minLength: config.length_min,
    maxLength: config.length_max,
    fixedLength18: config.fixed_length === 18,
    netChargeMin: config.charge_min,
    netChargeMax: config.charge_max,
    gravyMax: config.max_gravy,
    pIMin: config.pi_min,
    pIMax: config.pi_max,
    minCys: config.min_cys,
    candidateLimit: config.candidate_limit,
  };
}

export const pipelineRunsApi = {
  create: (data: PipelineRunCreate) =>
    fetchClient<PipelineRun>('/pipeline-runs', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  list: (params?: { project_id?: string; status?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.project_id) qs.set('project_id', params.project_id);
    if (params?.status) qs.set('status', params.status);
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.offset) qs.set('offset', String(params.offset));
    return fetchClient<{ items: PipelineRun[]; total: number }>(`/pipeline-runs?${qs.toString()}`);
  },

  get: (runId: string) => fetchClient<PipelineStatus>(`/pipeline-runs/${runId}`),

  getSteps: (runId: string) => fetchClient<PipelineStepSummary[]>(`/pipeline-runs/${runId}/steps`),

  getEpitopeFilterConfig: (runId: string) =>
    fetchClient<EpitopeFilterConfigResponse>(`/pipeline-runs/${runId}/epitope-filter/config`),

  saveEpitopeFilterConfig: (runId: string, config: EpitopeFilterConfigRequest) =>
    fetchClient<EpitopeFilterConfigResponse>(`/pipeline-runs/${runId}/epitope-filter/config`, {
      method: 'PUT',
      body: JSON.stringify(config),
    }),

  rerunEpitopeFilter: (runId: string, body: EpitopeFilterRerunRequest) =>
    fetchClient<EpitopeFilterRerunResponse>(`/pipeline-runs/${runId}/epitope-filter/rerun`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  run: (runId: string) =>
    fetchClient<PipelineRun>(`/pipeline-runs/${runId}/run`, { method: 'POST' }),

  retry: (runId: string, fromStep: string) =>
    fetchClient<PipelineRun>(`/pipeline-runs/${runId}/retry`, {
      method: 'POST',
      body: JSON.stringify({ from_step: fromStep }),
    }),

  listArtifacts: (runId: string) =>
    fetchClient<PipelineArtifact[]>(`/pipeline-runs/${runId}/artifacts`),

  download: (runId: string) => `${API_BASE_URL}/pipeline-runs/${runId}/download`,

  artifactUrl: (runId: string, path: string) =>
    `${API_BASE_URL}/pipeline-runs/${runId}/artifacts/download?path=${encodeURIComponent(path)}`,
};
