import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, RotateCcw, WandSparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

export interface EpitopeFilterParams {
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

export const DEFAULT_EPITOPE_FILTER_PARAMS: EpitopeFilterParams = {
  minLength: 10,
  maxLength: 15,
  fixedLength18: false,
  netChargeMin: -3,
  netChargeMax: 6,
  gravyMax: 2.5,
  pIMin: 4,
  pIMax: 12,
  minCys: 0,
  candidateLimit: null,
};

const STORAGE_KEY = 'stamp.smallChange.epitopeFilterParams';

function coerceNumber(value: unknown, fallback: number): number {
  const parsed = typeof value === 'string' ? Number(value) : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeRange(minValue: number, maxValue: number): [number, number] {
  const min = Math.max(1, Math.floor(minValue));
  const max = Math.max(min, Math.floor(maxValue));
  return [min, max];
}

function normalizeOrderedPair(minValue: number, maxValue: number): [number, number] {
  const min = Math.floor(minValue);
  const max = Math.floor(maxValue);
  return min <= max ? [min, max] : [max, min];
}

function normalizeParams(params: Partial<EpitopeFilterParams> | null | undefined): EpitopeFilterParams {
  const base = { ...DEFAULT_EPITOPE_FILTER_PARAMS, ...(params || {}) };
  const [minLength, maxLength] = base.fixedLength18 ? [18, 18] : normalizeRange(base.minLength, base.maxLength);
  const [netChargeMin, netChargeMax] = normalizeOrderedPair(base.netChargeMin, base.netChargeMax);
  const [pIMin, pIMax] = normalizeOrderedPair(base.pIMin, base.pIMax);
  const candidateLimit =
    base.candidateLimit == null || Number(base.candidateLimit) <= 0
      ? null
      : Math.max(1, Math.floor(Number(base.candidateLimit)));

  return {
    minLength,
    maxLength,
    fixedLength18: Boolean(base.fixedLength18),
    netChargeMin,
    netChargeMax,
    gravyMax: Number.isFinite(Number(base.gravyMax)) ? Number(base.gravyMax) : DEFAULT_EPITOPE_FILTER_PARAMS.gravyMax,
    pIMin,
    pIMax,
    minCys: Math.max(0, Math.floor(coerceNumber(base.minCys, DEFAULT_EPITOPE_FILTER_PARAMS.minCys))),
    candidateLimit,
  };
}

export function loadEpitopeFilterParams(): EpitopeFilterParams {
  if (typeof window === 'undefined') return DEFAULT_EPITOPE_FILTER_PARAMS;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_EPITOPE_FILTER_PARAMS;
    const parsed = JSON.parse(raw) as Partial<EpitopeFilterParams>;
    return normalizeParams(parsed);
  } catch {
    return DEFAULT_EPITOPE_FILTER_PARAMS;
  }
}

export function saveEpitopeFilterParams(params: EpitopeFilterParams) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeParams(params)));
}

function formatRange(minValue: number, maxValue: number) {
  return `${minValue}–${maxValue}`;
}

function ParameterItem({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border px-4 py-3 bg-white shadow-sm',
        highlight ? 'border-[#156B98]/30 bg-[#F4FAFF]' : 'border-slate-200'
      )}
    >
      <p className="text-[11px] uppercase tracking-[0.18em] text-slate-500 font-semibold">{label}</p>
      <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
    </div>
  );
}

export function EpitopeFilterParametersSummary({ params, className }: { params: EpitopeFilterParams; className?: string }) {
  return (
    <div className={cn('space-y-4', className)}>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <ParameterItem
          label="长度范围"
          value={params.fixedLength18 ? '固定长度：18 aa（快捷预设）' : `${formatRange(params.minLength, params.maxLength)} aa（默认，可调节）`}
          highlight={params.fixedLength18}
        />
        <ParameterItem label="净电荷" value={`${params.netChargeMin} ~ ${params.netChargeMax}`} />
        <ParameterItem label="最大 GRAVY" value={params.gravyMax.toFixed(1)} />
        <ParameterItem label="pI" value={`${params.pIMin}–${params.pIMax}`} />
        <ParameterItem label="最少 Cys" value={String(params.minCys)} />
        <ParameterItem
          label="候选数量上限"
          value={params.candidateLimit == null ? '默认值按当前系统可用逻辑设置' : String(params.candidateLimit)}
        />
      </div>
      <p className="text-xs text-slate-500">
        当 Pipeline 运行到第 6 步「六层表位筛选」时，将采用以上长度范围与理化参数进行筛选。固定 18 aa 只是快捷预设之一。
      </p>
    </div>
  );
}

interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  params: EpitopeFilterParams;
  onSave: (params: EpitopeFilterParams) => void;
  title?: string;
  description?: string;
}

export function EpitopeFilterParametersDrawer({
  open,
  onOpenChange,
  params,
  onSave,
  title = '六层表位筛选参数',
  description = '调整参数后将仅影响 UI 中显示的当前配置，真实第 6 步重跑将在后端接入后启用。',
}: DrawerProps) {
  const [draft, setDraft] = useState<EpitopeFilterParams>(params);
  const previousRangeRef = useRef({ minLength: DEFAULT_EPITOPE_FILTER_PARAMS.minLength, maxLength: DEFAULT_EPITOPE_FILTER_PARAMS.maxLength });

  useEffect(() => {
    if (open) {
      setDraft(params);
    }
  }, [open, params]);

  const updateField = (field: keyof EpitopeFilterParams, value: string) => {
    setDraft((current) => ({
      ...current,
      [field]:
        field === 'candidateLimit'
          ? value.trim() === ''
            ? null
            : Number(value)
          : Number(value),
    }));
  };

  const handleFixedToggle = (checked: boolean) => {
    setDraft((current) => {
      if (checked) {
        previousRangeRef.current = { minLength: current.minLength, maxLength: current.maxLength };
        return { ...current, fixedLength18: true, minLength: 18, maxLength: 18 };
      }

      return {
        ...current,
        fixedLength18: false,
        minLength: previousRangeRef.current.minLength,
        maxLength: previousRangeRef.current.maxLength,
      };
    });
  };

  const handleReset = () => {
    previousRangeRef.current = {
      minLength: DEFAULT_EPITOPE_FILTER_PARAMS.minLength,
      maxLength: DEFAULT_EPITOPE_FILTER_PARAMS.maxLength,
    };
    setDraft(DEFAULT_EPITOPE_FILTER_PARAMS);
  };

  const handleSave = () => {
    const next = normalizeParams(draft);
    onSave(next);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader className="pr-10">
          <SheetTitle className="flex items-center gap-2 text-slate-900">
            <SlidersHorizontal className="w-4 h-4 text-[#156B98]" />
            {title}
          </SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 sm:px-6 pb-2">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="fixed-length-toggle" className="text-sm font-semibold text-slate-900">
                  固定长度 18 aa（快捷预设）
                </Label>
                <p className="text-xs text-slate-500 mt-1">开启后，最小长度和最大长度都将设置为 18 aa；关闭后可继续按长度范围自由调节。</p>
              </div>
              <Switch
                id="fixed-length-toggle"
                checked={draft.fixedLength18}
                onCheckedChange={handleFixedToggle}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="min-length">最小长度</Label>
                <Input
                  id="min-length"
                  type="number"
                  value={draft.minLength}
                  min={1}
                  disabled={draft.fixedLength18}
                  onChange={(e) => updateField('minLength', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="max-length">最大长度</Label>
                <Input
                  id="max-length"
                  type="number"
                  value={draft.maxLength}
                  min={1}
                  disabled={draft.fixedLength18}
                  onChange={(e) => updateField('maxLength', e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="charge-min">净电荷下限</Label>
              <Input
                id="charge-min"
                type="number"
                value={draft.netChargeMin}
                onChange={(e) => updateField('netChargeMin', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="charge-max">净电荷上限</Label>
              <Input
                id="charge-max"
                type="number"
                value={draft.netChargeMax}
                onChange={(e) => updateField('netChargeMax', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gravy-max">最大 GRAVY</Label>
              <Input
                id="gravy-max"
                type="number"
                step="0.1"
                value={draft.gravyMax}
                onChange={(e) => updateField('gravyMax', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pi-min">pI 下限</Label>
              <Input
                id="pi-min"
                type="number"
                value={draft.pIMin}
                onChange={(e) => updateField('pIMin', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pi-max">pI 上限</Label>
              <Input
                id="pi-max"
                type="number"
                value={draft.pIMax}
                onChange={(e) => updateField('pIMax', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="min-cys">最少 Cys 数</Label>
              <Input
                id="min-cys"
                type="number"
                value={draft.minCys}
                min={0}
                onChange={(e) => updateField('minCys', e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="candidate-limit">候选数量上限</Label>
              <Input
                id="candidate-limit"
                type="number"
                min={1}
                placeholder="留空 = 系统默认"
                value={draft.candidateLimit ?? ''}
                onChange={(e) => updateField('candidateLimit', e.target.value)}
              />
            </div>
          </div>
        </div>

        <SheetFooter className="px-4 sm:px-6 pb-6 pt-2 border-t border-slate-100">
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between sm:items-center w-full">
            <Button variant="ghost" onClick={handleReset} className="gap-2 justify-start">
              <RotateCcw className="w-4 h-4" />
              恢复默认
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                取消
              </Button>
              <Button onClick={handleSave} className="gap-2 bg-[#156B98] text-white hover:bg-[#125a80]">
                <WandSparkles className="w-4 h-4" />
                保存并用于本次运行
              </Button>
            </div>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export { normalizeParams as normalizeEpitopeFilterParams };
