/**
 * PipelineDashboard - Main dashboard for AImHighAI Pipeline Engine
 * Provides high-level overview of the acquisition pipeline and Guided 3-Step First-Search Onboarding.
 */

import { TrendingUp, Users, DollarSign, ArrowUpRight, Play, Clock, CheckCircle2, Target, Sparkles, Loader2, Search as SearchIcon, Receipt, RefreshCw, Send, Flame, Lock, Compass, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePipelineStats, usePipelineStages, useActivity, useStartAgent, useStopAgent, useAgentRuns, useEntitlements } from '@/store/pipeline-store';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { useEffect, useState } from 'react';
import { loadPipelineConfig, savePipelineConfig, SUGGESTED_NICHES } from '@/lib/pipelineConfig';
import { BACKEND_URL, authedFetch, startOfferCheckout } from '@/lib/api';

const SERVICE_OFFERS = [
  { id: 'missed_call', label: 'Missed-Call Text-Back', price: '$197/mo', hint: 'Captures emergency callers before they dial a rival' },
  { id: 'review_growth', label: 'Review Growth Plan', price: '$197/mo', hint: 'Closes Google review gaps after every finished job' },
  { id: 'site_build', label: 'Website + Monthly Care', price: '$497 + $49/mo', hint: 'Fast mobile-first site for shops with no website' },
  { id: 'local_seo', label: 'Google Profile & Local SEO', price: '$497/mo', hint: 'Pushes established shops into the top-3 Map Pack' },
] as const;

type ServiceOfferId = (typeof SERVICE_OFFERS)[number]['id'];

const QUICK_NICHES = [
  'Plumbers',
  'HVAC Companies',
  'Roofing Contractors',
  'Emergency Plumbers',
  'Water Damage Restoration',
  'Pest Control Companies',
];

interface StatsCardProps {
  title: string;
  value: string | number;
  change?: number;
  icon: React.ReactNode;
}

function StatsCard({ title, value, change, icon }: StatsCardProps) {
  return (
    <Card className="bg-[#111317] border-white/10">
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-400">{title}</p>
            <p className="text-2xl font-bold text-white mt-1">{value}</p>
            {change !== undefined && (
              <div className="flex items-center gap-1 mt-1">
                <ArrowUpRight className="w-3 h-3 text-emerald-400" />
                <span className="text-xs text-emerald-400">+{change}%</span>
                <span className="text-xs text-slate-500">vs last week</span>
              </div>
            )}
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/10">
            <div className="text-emerald-400">{icon}</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

interface PipelineStageProps {
  name: string;
  count: number;
  color: string;
  onClick: () => void;
}

function PipelineStage({ name, count, color, onClick }: PipelineStageProps) {
  return (
    <div
      className="flex-shrink-0 w-40 p-4 rounded-xl bg-[#16191F] border border-white/10 cursor-pointer hover:border-red-500/50 transition-colors"
      onClick={onClick}
    >
      <div className="flex items-center gap-2 mb-2">
        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: color }} />
        <span className="text-sm font-medium text-white capitalize">{name.replace('_', ' ')}</span>
      </div>
      <p className="text-2xl font-bold text-white">{count}</p>
    </div>
  );
}

export function PipelineDashboard({ onNavigate }: { onNavigate: (view: string) => void }) {
  const { data: stats, isLoading: statsLoading, refetch: refetchStats } = usePipelineStats();
  const { stages, isLoading: stagesLoading } = usePipelineStages();
  const { data: activity, isLoading: activityLoading, refetch: refetchActivity } = useActivity();
  const { data: agentRuns, refetch: refetchRuns } = useAgentRuns();
  const { data: entitlements, isLoading: entitlementsLoading } = useEntitlements();
  const [upgradingPlan, setUpgradingPlan] = useState<string | null>(null);
  const [showQuickStart, setShowQuickStart] = useState(false);
  const [dismissedEmptyGuide, setDismissedEmptyGuide] = useState(false);

  const initialConfig = loadPipelineConfig();
  const [guideOffer, setGuideOffer] = useState<ServiceOfferId>('missed_call');
  const [guideNiche, setGuideNiche] = useState<string>(initialConfig.niche || 'Plumbers');
  const [guideCity, setGuideCity] = useState<string>(initialConfig.regionFocus || 'Hattiesburg, MS');
  const [launchingFirstSearch, setLaunchingFirstSearch] = useState(false);

  const startAgent = useStartAgent();
  const stopAgent = useStopAgent();
  const canRunPipeline = entitlements?.canRunPipeline ?? false;
  const canUseOutreach = entitlements?.canUseOutreach ?? false;

  const hasZeroLeads = !statsLoading && (stats?.totalLeads ?? 0) === 0;
  const showGuidedOnboarding = showQuickStart || (hasZeroLeads && !dismissedEmptyGuide);

  const handleQuickUpgrade = async (offerId: 'missed_call' | 'review_growth' | 'site_build' | 'local_seo') => {
    setUpgradingPlan(offerId);
    try {
      window.location.href = await startOfferCheckout(offerId);
    } catch (err: any) {
      toast.error(err?.message || 'Checkout unavailable');
      setUpgradingPlan(null);
    }
  };

  // Auto-refresh logic (20s)
  useEffect(() => {
    const interval = setInterval(() => {
      refetchStats();
      refetchActivity();
      refetchRuns();
    }, 20000);
    return () => clearInterval(interval);
  }, [refetchStats, refetchActivity, refetchRuns]);

  const handleRunPipeline = async () => {
    toast('Starting acquisition cycle...', { icon: '🚀' });
    try {
      const { regionFocus, niche } = loadPipelineConfig();
      await startAgent.mutateAsync({ agentName: 'Full Pipeline', location: regionFocus, niche });
      toast.success('Pipeline running — watch progress below.');
      refetchRuns();
    } catch (error: any) {
      console.error('Pipeline start error:', error);
      toast.error(`Failed to start pipeline: ${error?.message || 'Unknown error'}`);
    }
  };

  const handleGuidedFirstSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const niche = guideNiche.trim();
    const city = guideCity.trim();
    if (!niche || !city) {
      toast.error('Enter both a target niche and a city to search.');
      return;
    }
    if (!canRunPipeline) {
      toast.error('Activate a paid plan first to run Lead Discovery.');
      return;
    }

    setLaunchingFirstSearch(true);
    try {
      const existing = loadPipelineConfig();
      savePipelineConfig({ ...existing, niche, regionFocus: city });

      await startAgent.mutateAsync({
        agentName: 'Lead Discovery',
        niche,
        location: city,
      });

      // Fire non-blocking funnel telemetry for guided onboarding completion.
      authedFetch(`${BACKEND_URL}/analytics/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'first_search_completed',
          niche,
          city,
          offerId: guideOffer,
          source: 'guided_onboarding',
          metadata: { zeroLeadStart: hasZeroLeads },
        }),
      }).catch(() => {});

      toast.success(`Searching Google Maps for ${niche} in ${city} — watch progress below.`);
      setShowQuickStart(false);
      setDismissedEmptyGuide(true);
      refetchRuns();
    } catch (error: any) {
      toast.error(`Could not start Lead Discovery: ${error?.message || 'Unknown error'}`);
    } finally {
      setLaunchingFirstSearch(false);
    }
  };

  // Only treat a run as "active" if it started within the last 2 minutes
  // This prevents stuck DB records from permanently disabling the button
  const TWO_MINUTES = 2 * 60 * 1000;
  const activeRun = agentRuns?.find(run =>
    run.status === 'running' &&
    (Date.now() - new Date(run.startedAt).getTime()) < TWO_MINUTES
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white tracking-tight italic">AImHighAI Pipeline</h1>
            {entitlements && (
              <Badge className={canRunPipeline ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-slate-800 text-slate-400 border-slate-700'}>
                {entitlements.label}
              </Badge>
            )}
          </div>
          <p className="text-sm text-slate-400 mt-1">Autonomous Acquisition &amp; Passive Revenue Engine for Local Service Agencies</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="border-white/15 bg-[#16191F] text-slate-200 hover:bg-white/10 hover:text-white gap-2"
            onClick={() => {
              setShowQuickStart((prev) => !prev);
              setDismissedEmptyGuide(false);
            }}
          >
            <Compass className="w-4 h-4 text-emerald-400" />
            Quick Start
          </Button>
          <Button
            className={activeRun ? "bg-red-700 hover:bg-red-600 gap-2 text-white" : "bg-[#DC2626] hover:bg-[#B91C1C] gap-2 text-white font-semibold"}
            onClick={activeRun ? () => stopAgent.mutate(undefined, { onSuccess: () => toast.success('Agent stopped.') }) : handleRunPipeline}
            disabled={startAgent.isPending || (!activeRun && !canRunPipeline)}
            title={!canRunPipeline ? 'Activate a paid plan to run the pipeline' : undefined}
          >
            {(startAgent.isPending || activeRun)
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : !canRunPipeline ? <Lock className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {activeRun ? 'Stop' : 'Run Full Cycle'}
          </Button>
        </div>
      </div>

      {!entitlementsLoading && !canRunPipeline && (
        <Card className="bg-[#111317] border-red-600/40">
          <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">Activate a plan to unlock the Pipeline Engine</h2>
              <p className="text-sm text-slate-400 mt-1">
                Choose a plan below to run Lead Discovery, Scoring, Asset Generation, and Outreach from your dashboard.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {([
                ['review_growth', 'Review Growth ($197/mo)'],
                ['missed_call', 'Missed-Call ($197/mo)'],
                ['site_build', 'Website + Care ($497 + $49/mo)'],
                ['local_seo', 'Local SEO ($497/mo)'],
              ] as const).map(([id, label]) => (
                <Button
                  key={id}
                  size="sm"
                  disabled={upgradingPlan !== null}
                  onClick={() => handleQuickUpgrade(id)}
                  className="bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold"
                >
                  {upgradingPlan === id ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
                  {label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Guided 3-Step First-Search Onboarding Card */}
      {showGuidedOnboarding && (
        <Card className="bg-[#111317] border-red-600/45 shadow-lg">
          <CardHeader className="pb-3 flex flex-row items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Guided 3-Step First Search
              </div>
              <CardTitle className="text-white text-xl">Find your first qualified local prospect in 60 seconds</CardTitle>
              <p className="text-sm text-slate-400 mt-1">
                <strong className="text-emerald-400">Note.</strong> Pick the service you want to pitch, choose one trade, and enter one city. Lead Discovery pulls live businesses and flags their highest-cost gaps.
              </p>
            </div>
            {!hasZeroLeads && (
              <button
                type="button"
                aria-label="Close Quick Start"
                onClick={() => { setShowQuickStart(false); setDismissedEmptyGuide(true); }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </CardHeader>
          <CardContent>
            <form onSubmit={handleGuidedFirstSearch} className="space-y-5">
              {/* Step 1: Pick Service Offer */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#DC2626] text-white text-xs font-bold flex items-center justify-center">1</span>
                  <span className="text-sm font-semibold text-white">Pick Service Offer</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {SERVICE_OFFERS.map((offer) => {
                    const active = guideOffer === offer.id;
                    return (
                      <button
                        key={offer.id}
                        type="button"
                        onClick={() => setGuideOffer(offer.id)}
                        className={`text-left p-3 rounded-xl border transition-all ${
                          active
                            ? 'bg-[#16191F] border-[#DC2626] ring-1 ring-[#DC2626]/50'
                            : 'bg-[#07080A] border-white/10 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white">{offer.label}</span>
                          {active && <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />}
                        </div>
                        <p className="text-xs font-semibold text-emerald-400 mt-0.5">{offer.price}</p>
                        <p className="text-xs text-slate-400 mt-1 leading-snug">{offer.hint}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Pick Niche & Step 3: Enter City */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#DC2626] text-white text-xs font-bold flex items-center justify-center">2</span>
                    <span className="text-sm font-semibold text-white">Pick Niche</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_NICHES.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setGuideNiche(n)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                          guideNiche === n
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-[#07080A] text-slate-300 border-white/10 hover:border-white/25'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <select
                      value={SUGGESTED_NICHES.includes(guideNiche) ? guideNiche : ''}
                      onChange={(e) => { if (e.target.value) setGuideNiche(e.target.value); }}
                      className="w-full px-3 py-2 rounded-lg bg-[#07080A] border border-white/15 text-white text-sm"
                    >
                      <option value="" disabled>More niches…</option>
                      {SUGGESTED_NICHES.map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                    <input
                      type="text"
                      value={guideNiche}
                      onChange={(e) => setGuideNiche(e.target.value)}
                      placeholder="e.g. Plumbers"
                      className="w-full px-3 py-2 rounded-lg bg-[#07080A] border border-white/15 text-white text-sm placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#DC2626] text-white text-xs font-bold flex items-center justify-center">3</span>
                    <span className="text-sm font-semibold text-white">Enter City</span>
                  </div>
                  <input
                    type="text"
                    value={guideCity}
                    onChange={(e) => setGuideCity(e.target.value)}
                    placeholder="City, State (e.g. Hattiesburg, MS or Austin, TX)"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#07080A] border border-white/15 text-white text-sm placeholder:text-slate-500"
                  />
                  <p className="text-xs text-slate-400">
                    Tip: Narrowing to one city gives cleaner Google Maps data and faster prospect scoring.
                  </p>
                </div>
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                <p className="text-xs text-slate-400">
                  Saves <strong className="text-white">{guideNiche || 'your niche'}</strong> in <strong className="text-white">{guideCity || 'your city'}</strong> and starts Lead Discovery immediately.
                </p>
                <Button
                  type="submit"
                  disabled={launchingFirstSearch || startAgent.isPending || !canRunPipeline}
                  className="bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold gap-2 px-5"
                  title={!canRunPipeline ? 'Activate a paid plan to run Lead Discovery' : undefined}
                >
                  {launchingFirstSearch || startAgent.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : !canRunPipeline ? (
                    <Lock className="w-4 h-4" />
                  ) : (
                    <SearchIcon className="w-4 h-4" />
                  )}
                  Find My First Qualified Prospect
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="cursor-pointer" onClick={() => onNavigate('leads')}>
          <StatsCard
            title="Total Leads"
            value={statsLoading ? '...' : (stats?.totalLeads || 0).toLocaleString()}
            icon={<Users className="w-5 h-5" />}
          />
        </div>
        <div className="cursor-pointer" onClick={() => onNavigate('invoices')}>
          <StatsCard
            title="Passive Revenue"
            value={statsLoading ? '...' : `$${(stats?.passiveRevenue || 0).toLocaleString()}`}
            icon={<DollarSign className="w-5 h-5" />}
          />
        </div>
        <div className="cursor-pointer" onClick={() => onNavigate('outreach')}>
          <StatsCard
            title="Response Rate"
            value={statsLoading ? '...' : `${(stats?.responseRate || 0).toFixed(1)}%`}
            icon={<TrendingUp className="w-5 h-5" />}
          />
        </div>
        <div className="cursor-pointer" onClick={() => onNavigate('scores')}>
          <StatsCard
            title="Avg Lead Score"
            value={statsLoading ? '...' : `${stats?.avgLeadScore ?? 0}`}
            icon={<Target className="w-5 h-5" />}
          />
        </div>
      </div>

      {/* Pipeline Overview */}
      <Card className="bg-[#111317] border-white/10">
        <CardHeader className="pb-4">
          <CardTitle className="text-white text-lg italic">Pipeline Stages</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {stagesLoading ? (
              <p className="text-slate-500">Loading pipeline...</p>
            ) : (
              stages.map((stage) => (
                <PipelineStage
                  key={stage.id}
                  name={stage.name}
                  count={stage.leads.length}
                  color={stage.color}
                  onClick={() => onNavigate('leads')}
                />
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Real-time Agent Progress */}
      {activeRun && (
        <Card className="bg-emerald-950/20 border-emerald-500/30">
          <CardContent className="p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
                <div>
                  <h3 className="font-semibold text-white">Agent Running: {activeRun.agentName}</h3>
                  <p className="text-sm text-slate-400">{activeRun.logsText}</p>
                </div>
              </div>
              <Badge className="bg-emerald-500/20 text-emerald-400">{activeRun.progressPercent}%</Badge>
            </div>
            <Progress value={activeRun.progressPercent} className="h-2 bg-slate-800" />
          </CardContent>
        </Card>
      )}

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 bg-[#111317] border-white/10">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-white text-lg italic">System Activity</CardTitle>
            <Button variant="ghost" size="sm" className="text-emerald-400 hover:text-emerald-300" onClick={() => onNavigate('logs')}>
              View Logs <ArrowUpRight className="ml-1 w-3 h-3" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {activityLoading ? (
              <p className="text-slate-500">Loading activity...</p>
            ) : activity?.length ? (
              activity.map((item) => (
                <div key={item.id} className="flex items-start gap-3 p-3 rounded-lg bg-[#16191F] border border-white/10">
                  <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400">
                    <ActivityIcon type={item.type} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white">{item.message}</p>
                    <p className="text-xs text-slate-500">{new Date(item.timestamp).toLocaleString()}</p>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-slate-500">No recent activity.</p>
            )}
          </CardContent>
        </Card>

        {/* Quick Agent Actions */}
        <Card className="bg-[#111317] border-white/10">
          <CardHeader>
            <CardTitle className="text-white text-lg italic">Agent Control Center</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <AgentActionButton name="Lead Discovery" icon={<SearchIcon className="w-4 h-4 text-emerald-400" />} disabled={!canRunPipeline} />
            <AgentActionButton name="Intent Discovery" icon={<Flame className="w-4 h-4 text-orange-400" />} disabled={!canRunPipeline} />
            <AgentActionButton name="Scoring" icon={<Target className="w-4 h-4 text-amber-400" />} disabled={!canRunPipeline} />
            <AgentActionButton name="Asset Generation" icon={<Sparkles className="w-4 h-4 text-emerald-400" />} disabled={!canRunPipeline} />
            <AgentActionButton name="Outreach" icon={<Send className="w-4 h-4 text-blue-400" />} disabled={!canUseOutreach} lockNote={!canUseOutreach && canRunPipeline ? 'Review Growth+' : undefined} />
            <AgentActionButton name="Invoicing" icon={<Receipt className="w-4 h-4 text-purple-400" />} disabled={!canRunPipeline} />
            <AgentActionButton name="Repurposing" icon={<RefreshCw className="w-4 h-4 text-orange-400" />} disabled={!canRunPipeline} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function AgentActionButton({ name, icon, disabled, lockNote }: { name: string; icon: React.ReactNode; disabled?: boolean; lockNote?: string }) {
  const startAgent = useStartAgent();
  const stopAgent = useStopAgent();
  const { data: agentRuns } = useAgentRuns();
  const TWO_MIN = 2 * 60 * 1000;
  const runningRun = agentRuns?.find(run =>
    run.agentName === name &&
    run.status === 'running' &&
    (Date.now() - new Date(run.startedAt).getTime()) < TWO_MIN
  );

  if (runningRun) {
    return (
      <Button
        variant="outline"
        className="w-full justify-start gap-3 border-red-700 text-red-400 hover:bg-red-900/30"
        onClick={() => stopAgent.mutate(undefined)}
      >
        <Loader2 className="w-4 h-4 animate-spin text-red-400" />
        Stop {name}
      </Button>
    );
  }

  return (
    <Button
      variant="outline"
      className="w-full justify-start gap-3 border-white/10 bg-[#16191F] text-slate-300 hover:bg-white/10"
      onClick={() => startAgent.mutate({ agentName: name, location: loadPipelineConfig().regionFocus, niche: loadPipelineConfig().niche })}
      disabled={disabled || startAgent.isPending}
    >
      {icon}
      <span className="flex-1 text-left">{name} Agent</span>
      {disabled && <span className="text-[10px] text-slate-500 flex items-center gap-1"><Lock className="w-3 h-3" />{lockNote}</span>}
    </Button>
  );
}

function ActivityIcon({ type }: { type: string }) {
  switch (type) {
    case 'qualified': return <CheckCircle2 className="w-4 h-4" />;
    case 'campaign_started': return <Play className="w-4 h-4" />;
    default: return <Clock className="w-4 h-4" />;
  }
}