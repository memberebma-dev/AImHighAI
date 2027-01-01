import { useState, useEffect } from 'react'
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts'
import { TrendingUp, Users, Send, DollarSign, Target, Bot, RefreshCw, Loader2, Activity, Globe, Tag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { BACKEND_URL, authedFetch } from '@/lib/api'

interface AnalyticsSummary {
  totalLeads: number
  totalOutreach: number
  totalClients: number
  revenue: number
  pending: number
  sentCount: number
  openCount: number
  repliedCount: number
  openRate: string
  replyRate: string
  conversionRate: string
  agentSuccessRate: string
}

interface DailyPoint { date: string; leads: number; outreach: number; revenue: number }
interface FunnelPoint { stage: string; value: number }
interface FunnelEventsSummary {
  total: number
  byEvent: Array<{ event: string; count: number }>
  bySource: Array<{ source: string; count: number }>
  byNiche: Array<{ niche: string; count: number }>
}

const EVENT_LABELS: Record<string, string> = {
  landing_viewed: 'Landing Viewed',
  audit_started: 'Audit Started',
  audit_completed: 'Audit Completed',
  audit_result_viewed: 'Audit Result Viewed',
  calculator_completed: 'Calculator Completed',
  offer_cta_clicked: 'Offer CTA Clicked',
  signup_completed: 'Signup Completed',
  first_search_completed: 'First Search Completed',
  lead_opened: 'Lead Opened',
  outreach_approved: 'Outreach Approved',
  checkout_started: 'Checkout Started',
  paid_conversion: 'Paid Conversion',
}

const KPI = ({ label, value, sub, icon: Icon, color }: { label: string; value: string | number; sub?: string; icon: any; color: string }) => (
  <div className="p-5 rounded-xl bg-[#111317] border border-white/10">
    <div className="flex items-center justify-between mb-3">
      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</p>
      <div className={`p-2 rounded-lg ${color}`}><Icon className="w-4 h-4" /></div>
    </div>
    <p className="text-3xl font-bold text-white">{value}</p>
    {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
  </div>
)

export function AnalyticsPage() {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null)
  const [dailyData, setDailyData] = useState<DailyPoint[]>([])
  const [funnelData, setFunnelData] = useState<FunnelPoint[]>([])
  const [funnelEvents, setFunnelEvents] = useState<FunnelEventsSummary>({
    total: 0,
    byEvent: [],
    bySource: [],
    byNiche: [],
  })
  const [loading, setLoading] = useState(true)

  const fetchAnalytics = async () => {
    setLoading(true)
    try {
      const res = await authedFetch(`${BACKEND_URL}/analytics`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json() as any
      setSummary(data.summary)
      setDailyData(data.dailyData || [])
      setFunnelData(data.outreachFunnel || [])
      setFunnelEvents(data.funnelEvents || { total: 0, byEvent: [], bySource: [], byNiche: [] })
    } catch (e: any) {
      toast.error('Failed to load analytics: ' + e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchAnalytics() }, [])

  const customTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null
    return (
      <div className="bg-[#16191F] border border-white/15 rounded-lg p-3 text-xs">
        <p className="text-slate-400 mb-2 font-medium">{label}</p>
        {payload.map((p: any) => (
          <p key={p.name} style={{ color: p.color }}>{p.name}: <strong>{p.value}</strong></p>
        ))}
      </div>
    )
  }

  const maxStepCount = Math.max(1, ...funnelEvents.byEvent.map((e) => e.count))

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight italic">Pipeline Analytics</h1>
          <p className="text-sm text-slate-400 mt-1">Real-time acquisition engine performance &amp; 10-step funnel attribution</p>
        </div>
        <Button onClick={fetchAnalytics} disabled={loading} variant="outline"
          className="border-white/15 bg-[#16191F] text-slate-200 hover:bg-white/10 gap-2">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPI label="Total Leads" value={summary?.totalLeads || 0} icon={Users} color="bg-blue-500/10 text-blue-400" />
        <KPI label="Outreach Sent" value={summary?.sentCount || 0} sub={`${summary?.replyRate || 0}% reply rate`} icon={Send} color="bg-emerald-500/10 text-emerald-400" />
        <KPI label="Revenue Collected" value={`$${(summary?.revenue || 0).toLocaleString()}`} icon={DollarSign} color="bg-emerald-500/10 text-emerald-400" />
        <KPI label="Clients Won" value={summary?.totalClients || 0} sub={`${summary?.conversionRate || 0}% conversion`} icon={Target} color="bg-amber-500/10 text-amber-400" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPI label="Open Rate" value={`${summary?.openRate || 0}%`} icon={TrendingUp} color="bg-purple-500/10 text-purple-400" />
        <KPI label="Reply Rate" value={`${summary?.replyRate || 0}%`} icon={TrendingUp} color="bg-red-500/10 text-red-400" />
        <KPI label="Pending Revenue" value={`$${(summary?.pending || 0).toLocaleString()}`} icon={DollarSign} color="bg-orange-500/10 text-orange-400" />
        <KPI label="Agent Success Rate" value={`${summary?.agentSuccessRate || 0}%`} icon={Bot} color="bg-emerald-500/10 text-emerald-400" />
      </div>

      {/* Funnel Attribution Breakdown Card */}
      <div className="p-6 rounded-xl bg-[#111317] border border-white/10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
              <Activity className="w-3.5 h-3.5" />
              10-Step Funnel Attribution
            </div>
            <h2 className="text-lg font-bold text-white mt-1">Conversion Telemetry by Stage, Source &amp; Niche</h2>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#16191F] border border-white/10 text-xs font-semibold text-slate-300">
            Tracked Events: <span className="text-white font-bold">{funnelEvents.total.toLocaleString()}</span>
          </div>
        </div>

        {loading ? (
          <div className="h-40 flex items-center justify-center"><Loader2 className="w-5 h-5 text-emerald-400 animate-spin" /></div>
        ) : funnelEvents.total === 0 ? (
          <div className="p-6 rounded-xl bg-[#16191F] border border-white/10 text-sm text-slate-400">
            <strong className="text-emerald-400">Note.</strong> No funnel telemetry events have been recorded yet. Events populate automatically as visitors use <span className="text-white">/free-audit</span>, <span className="text-white">/missed-call-calculator</span>, and your Guided First Search.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Step Counts */}
            <div className="lg:col-span-2 p-4 rounded-xl bg-[#16191F] border border-white/10 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Funnel Step Counts</h3>
              {funnelEvents.byEvent.map((row) => {
                const pct = Math.round((row.count / maxStepCount) * 100)
                return (
                  <div key={row.event} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200 font-medium">{EVENT_LABELS[row.event] || row.event}</span>
                      <span className="text-white font-bold tabular-nums">{row.count.toLocaleString()}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#07080A] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${row.count > 0 ? Math.max(4, pct) : 0}%`,
                          backgroundColor: row.event === 'paid_conversion' ? '#10B981' : '#DC2626',
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Source & Niche Breakdown */}
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#16191F] border border-white/10">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                  <Globe className="w-3.5 h-3.5 text-emerald-400" />
                  Top Sources (UTM / Referrer)
                </div>
                {funnelEvents.bySource.length === 0 ? (
                  <p className="text-xs text-slate-500">No source tags recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {funnelEvents.bySource.map((s) => (
                      <div key={s.source} className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-300 truncate">{s.source}</span>
                        <span className="font-bold text-white tabular-nums">{s.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-[#16191F] border border-white/10">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                  <Tag className="w-3.5 h-3.5 text-red-400" />
                  Top Niches
                </div>
                {funnelEvents.byNiche.length === 0 ? (
                  <p className="text-xs text-slate-500">No niche tags recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {funnelEvents.byNiche.map((n) => (
                      <div key={n.niche} className="flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-300 truncate">{n.niche}</span>
                        <span className="font-bold text-white tabular-nums">{n.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="p-6 rounded-xl bg-[#111317] border border-white/10">
        <h2 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-6">Daily Leads &amp; Outreach (14 Days)</h2>
        {loading ? (
          <div className="h-64 flex items-center justify-center"><Loader2 className="w-6 h-6 text-emerald-400 animate-spin" /></div>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={dailyData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
              <defs>
                <linearGradient id="leadsGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="outreachGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#DC2626" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#DC2626" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
              <Tooltip content={customTooltip} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#9ca3af' }} />
              <Area type="monotone" dataKey="leads" name="Leads" stroke="#10B981" fill="url(#leadsGrad)" strokeWidth={2} />
              <Area type="monotone" dataKey="outreach" name="Outreach" stroke="#DC2626" fill="url(#outreachGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl bg-[#111317] border border-white/10">
          <h2 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-6">Revenue Timeline</h2>
          {loading ? (
            <div className="h-48 flex items-center justify-center"><Loader2 className="w-5 h-5 text-emerald-400 animate-spin" /></div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={dailyData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false}
                  tickFormatter={(v) => v >= 1000 ? `$${(v / 1000).toFixed(0)}k` : `$${v}`} />
                <Tooltip content={customTooltip} />
                <Line type="monotone" dataKey="revenue" name="Revenue ($)" stroke="#10B981" strokeWidth={2} dot={{ fill: '#10B981', r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="p-6 rounded-xl bg-[#111317] border border-white/10">
          <h2 className="text-sm font-bold text-slate-300 uppercase tracking-wider mb-6">Outreach Funnel</h2>
          {loading ? (
            <div className="h-48 flex items-center justify-center"><Loader2 className="w-5 h-5 text-emerald-400 animate-spin" /></div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={funnelData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                <Tooltip content={customTooltip} />
                <Bar dataKey="value" name="Count" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  )
}
