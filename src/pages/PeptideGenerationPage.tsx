import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useLanguage } from '@/i18n/LanguageContext';
import { PlatformLayout } from '@/layouts/PlatformLayout';
import { PipelineProgress } from '@/components/platform/PipelineProgress';
import { SectionCard } from '@/components/platform/SectionCard';
import { MetricCard } from '@/components/platform/MetricCard';
import { ScoreBar } from '@/components/platform/ScoreBar';
import { SequenceBadge } from '@/components/platform/SequenceBadge';
import { StatusPill } from '@/components/platform/StatusPill';
import { DataTableShell } from '@/components/platform/DataTableShell';
import { fetchClient } from '@/lib/api/client';
import { epitopeScansApi } from '@/lib/api/epitopeScans';
import { getSelectedEpitope } from '@/lib/realEpitopeApi';
import type { SelectedEpitope } from '@/types/realEpitope';
import {
  generateTargetingPeptides,
  storeSelectedTargetingPeptide
} from '@/lib/targetingPeptideApi';
import type { TargetingPeptideCandidate } from '@/types/targetingPeptide';
import {
  assembleStamp,
  storeAssembledStamp
} from '@/lib/stampAssemblyApi';
import {
  Database,
  AlertTriangle,
  Zap,
  Dna,
  ArrowRight,
  Loader2,
  CheckCircle
} from 'lucide-react';
import PipelineRunBanner from '@/components/platform/PipelineRunBanner';

const mockSelectedEpitope: SelectedEpitope = {
  candidate_id: 'ep-001',
  sequence: 'YGVYQPYRVVVLSFELLHAPATVCGPKKSTNLVKNKCVNFNFNGLTGTGVLTESNKKFLPFQQFGRDIADTTDAVRDPQTLEILDITPCSFGGVSVITPGTNTSNQVAVLYQDVNCTEVPVAIHADQLTPTWRVYSTGSNVFQTRAGCLIGAEHVNNSYECDIPIGAGICASYQTQTNSPRRARSVASQSIIAYTMSLGAENSVAYSNNSIAIPTNFTISVTTEILPVSMTKTSVDCTMYICGDSTECSNLLLQYGSFCTQLNRALTGIAVEQDKNTQEVFAQVKQIYKTPPIKDFGGFNFSQILPDPSKPSKRSFIEDLLFNKVTLADAGFIKQYGDCLGDIAARDLICAQKFNGLTVLPPLLTDEMIAQYTSALLAGTITSGWTFGAGAALQIPFAMQMAYRFNGIGVTQNVLYENQKLIANQFNSAIGKIQDSLSSTASALGKLQDVVNQNAQALNTLVKQLSSNFGAISSVLNDILSRLDKVEAEVQIDRLITGRLQSLQTYVTQQLIRAAEIRASANLAATKMSECVLGQSKRVDFCGKGYHLMSFPQSAPHGVVFLHVTYVPAQEKNFTTAPAICHDGKAHFPREGVFVSNGTHWFVTQRNFYEPQIITTDNTFVSGNCDVVIGIVNNTVYDPLQPELDSFKEELDKYFKNHTSPDVDLGDISGINASVVNIQKEIDRLNEVAKNLNESLIDLQELGKYEQYIKWPWYIWLGFIAGLIAIVMVTIMLCCMTSCCSCLKGCCSCGSCCKFDEDDSEPVLKGVKLHYT',
  start: 453,
  end: 505,
  length: 53,
  net_charge: 2,
  pI: 6.8,
  GRAVY: -0.35,
  cys_count: 1,
  disulfide_risk: 'Low',
  hydrophobicity_class: 'Moderate',
  filter_status: 'Pass',
  ranking_score: 0.94,
  target_name: 'SARS-CoV-2 Spike Glycoprotein',
  species: 'SARS-CoV-2 (Wuhan-Hu-1)',
};

export default function PeptideGenerationPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const urlEpitopeId = searchParams.get('epitope_id');
  const urlScanId = searchParams.get('scan_id');

  const [isLoading, setIsLoading] = useState(true);
  const [dataSource, setDataSource] = useState<'sqlite' | 'localStorage' | 'mock'>('mock');
  const [selectedEpitope, setSelectedEpitopeState] = useState<SelectedEpitope | null>(null);
  const [candidates, setCandidates] = useState<TargetingPeptideCandidate[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  const mapBackendToSelectedEpitope = (c: any): SelectedEpitope => ({
    candidate_id: c.id || c.candidate_id || `epi_${c.start}_${c.end}`,
    sequence: c.sequence,
    start: c.start,
    end: c.end,
    length: c.sequence?.length || 0,
    net_charge: c.net_charge ?? 0,
    pI: c.pi ?? c.pI ?? 0,
    GRAVY: c.hydrophobicity ?? c.GRAVY ?? 0,
    cys_count: c.cys_count ?? 0,
    disulfide_risk: c.disulfide_risk ?? 'Unknown',
    hydrophobicity_class: c.hydrophobicity_class ?? 'Unknown',
    filter_status: c.filter_status || 'Pass',
    ranking_score: c.ranking_score ?? 0,
    target_name: c.target_name || 'Target Protein from DB',
    species: c.species || 'Unknown',
  });

  useEffect(() => {
    async function loadSourceData() {
      setIsLoading(true);

      try {
        if (urlEpitopeId) {
          const data = await fetchClient<any>(`/epitope-candidates/${urlEpitopeId}`);
          if (data) {
            setSelectedEpitopeState(mapBackendToSelectedEpitope(data));
            setDataSource('sqlite');
            setIsLoading(false);
            return;
          }
        }

        if (urlScanId) {
          const candidates = await epitopeScansApi.getCandidates(urlScanId);
          if (candidates && candidates.length > 0) {
            setSelectedEpitopeState(mapBackendToSelectedEpitope(candidates[0]));
            setDataSource('sqlite');
            setIsLoading(false);
            return;
          }
        }
      } catch (error) {
        console.warn('Backend API request failed, moving to fallback:', error);
      }

      const stored = getSelectedEpitope();
      if (stored) {
        setSelectedEpitopeState(stored);
        setDataSource('localStorage');
      } else {
        setSelectedEpitopeState(mockSelectedEpitope);
        setDataSource('mock');
      }
      setIsLoading(false);
    }

    loadSourceData();
  }, [urlEpitopeId, urlScanId]);

  const handleGenerate = async () => {
    if (!selectedEpitope) return;
    setIsGenerating(true);

    try {
      const response = await generateTargetingPeptides({
        source_epitope: {
          candidate_id: selectedEpitope.candidate_id,
          sequence: selectedEpitope.sequence,
          start: selectedEpitope.start,
          end: selectedEpitope.end,
          target_name: selectedEpitope.target_name,
          species: selectedEpitope.species,
        }
      });
      setCandidates(response.data?.candidates || []);
    } catch (error) {
      console.error('Generation failed:', error);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleProceed = async (peptide: TargetingPeptideCandidate) => {
    storeSelectedTargetingPeptide(peptide);
    const response = await assembleStamp({
      targeting_peptide: {
        candidate_id: peptide.candidate_id,
        sequence: peptide.sequence,
      },
      terminal_modification: '-NH2'
    });
    if (response.data) {
      storeAssembledStamp(response.data);
    }
    navigate('/final-ranking');
  };

  if (isLoading) {
    return (
      <PlatformLayout>
        <div className="flex flex-col items-center justify-center h-[60vh] gap-4">
          <Loader2 className="w-10 h-10 text-xh-primary animate-spin" />
          <p className="text-sm text-slate-500">Loading source epitope...</p>
        </div>
      </PlatformLayout>
    );
  }

  return (
    <PlatformLayout>
      <div className="max-w-7xl mx-auto px-4 py-6">
        <PipelineRunBanner />
        <PipelineProgress currentStep={2} />

        <div className="mb-6 space-y-2">
          <div className={`flex items-center gap-2 px-4 py-2 rounded-lg border ${
            dataSource === 'sqlite' ? 'bg-green-50 border-green-100 text-green-700' : 'bg-amber-50 border-amber-100 text-amber-700'
          }`}>
            <Database className="w-4 h-4" />
            <span className="text-xs font-bold uppercase">
              Source: {dataSource === 'sqlite' ? `SQLite DB` : 'Local History Fallback'}
            </span>
          </div>

          <div className="flex items-center gap-2 px-4 py-3 bg-slate-900 text-slate-200 rounded-lg border border-slate-800 shadow-sm">
            <AlertTriangle className="w-4 h-4 text-xh-primary" />
            <p className="text-xs font-medium">
              <span className="text-xh-primary font-bold">NOT_EXPERIMENTALLY_VALIDATED</span> —
              Targeting peptides are currently generated via biophysical complementarity rules.
              Real ML model (PepMLM) integration is scheduled for v0.8 production.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <SectionCard title={t.peptideGeneration.sourceEpitopeTitle}>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 mb-1 flex items-center gap-2">
                      <Dna className="w-4 h-4 text-xh-primary" />
                      {selectedEpitope?.target_name}
                    </h3>
                    <p className="text-[10px] text-slate-500 font-mono uppercase tracking-widest">
                      Position: {selectedEpitope?.start}-{selectedEpitope?.end} | {selectedEpitope?.species}
                    </p>
                  </div>
                  <StatusPill status="pass" />
                </div>
                <SequenceBadge sequence={selectedEpitope?.sequence || ''} size="lg" />
              </div>

              <div className="mt-6 flex justify-center">
                <button
                  onClick={handleGenerate}
                  disabled={isGenerating}
                  className="flex items-center gap-2 px-8 py-3 bg-xh-primary text-white rounded-full text-sm font-bold shadow-lg shadow-xh-primary/20 hover:scale-105 transition-transform disabled:opacity-50"
                >
                  {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                  {isGenerating ? 'Designing...' : 'Generate Complementary Peptides'}
                </button>
              </div>
            </SectionCard>

            {candidates.length > 0 && (
              <SectionCard title={t.peptideGeneration.candidatesTitle}>
                <DataTableShell
                  data={candidates}
                  columns={[
                    {
                      header: 'ID',
                      render: (c: TargetingPeptideCandidate) => <span className="font-mono text-[10px]">{c.candidate_id}</span>
                    },
                    {
                      header: 'Targeting Sequence',
                      render: (c: TargetingPeptideCandidate) => <SequenceBadge sequence={c.sequence} size="sm" />
                    },
                    {
                      header: 'Length',
                      render: (c: TargetingPeptideCandidate) => <span className="text-xs">{c.length} aa</span>
                    },
                    {
                      header: 'Charge',
                      render: (c: TargetingPeptideCandidate) => <span className="text-xs font-mono">{c.net_charge.toFixed(1)}</span>
                    },
                    {
                      header: 'Score',
                      render: (c: TargetingPeptideCandidate) => <ScoreBar score={c.ranking_score} showValue />
                    },
                    {
                      header: 'Action',
                      render: (c: TargetingPeptideCandidate) => (
                        <button
                          onClick={() => handleProceed(c)}
                          className="flex items-center gap-1 text-xh-primary hover:underline font-bold text-[10px] uppercase"
                        >
                          Assemble <ArrowRight className="w-3 h-3" />
                        </button>
                      )
                    }
                  ]}
                />
              </SectionCard>
            )}
          </div>

          <div className="space-y-6">
            <SectionCard title={t.peptideGeneration.designRulesTitle}>
              <ul className="space-y-3">
                {[
                  'Charge Complementarity (Electrostatic Matching)',
                  'Hydrophobicity Optimization (GRAVY Control)',
                  'Cys-Free Design (Disulfide Prevention)',
                  'Length Constraints (8-15 amino acids)'
                ].map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-xs text-slate-600">
                    <CheckCircle className="w-3.5 h-3.5 text-green-500 mt-0.5 shrink-0" />
                    {rule}
                  </li>
                ))}
              </ul>
            </SectionCard>

            <SectionCard title="Generation Summary">
              <div className="grid grid-cols-2 gap-3">
                <MetricCard label="Candidates" value={candidates.length || 0} />
                <MetricCard label="Algorithm" value="Rule-V1" />
              </div>
            </SectionCard>
          </div>
        </div>
      </div>
    </PlatformLayout>
  );
}
