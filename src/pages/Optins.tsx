import { useState, useEffect, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Inbox,
  RefreshCw,
  Loader2,
  CheckCircle2,
  UserPlus,
  Search,
  MapPin,
  Tag,
  Globe,
  Phone,
  Mail,
  Calculator,
  FileSearch,
  Lock,
  ExternalLink,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { BACKEND_URL, authedFetch } from '@/lib/api'

interface OptinItem {
  id: string
  email: string
  name?: string | null
  business?: string | null
  city?: string | null
  phone?: string | null
  magnet: string
  source?: string | null
  utm?: Record<string, unknown> | null
  details?: Record<string, unknown> | null
  createdAt?: string | null
  matchedOfferId?: string
  matchedOfferName?: string
  converted?: boolean
  convertedLeadId?: string | null
}

function extractSource(item: OptinItem): string {
  const utm = item.utm && typeof item.utm === 'object' ? item.utm : null
  if (utm && typeof utm.utm_source === 'string' && utm.utm_source.trim()) {
    const camp = typeof utm.utm_campaign === 'string' && utm.utm_campaign.trim() ? ` / ${utm.utm_campaign.trim()}` : ''
    return `${utm.utm_source.trim()}${camp}`
  }
  if (utm && typeof utm.ref === 'string' && utm.ref.trim()) return `ref:${utm.ref.trim()}`
  return (item.source || 'direct').trim()
}

function extractNiche(item: OptinItem): string {
  const d = item.details && typeof item.details === 'object' ? item.details : null
  if (d && typeof d.trade === 'string' && d.trade.trim()) return d.trade.trim()
  if (item.magnet === 'missed-call-calculator') return 'Home Services'
  return 'Local Service'
}

function extractScore(item: OptinItem): number | null {
  const d = item.details && typeof item.details === 'object' ? item.details : null
  if (d && typeof d.auditScore === 'number' && Number.isFinite(d.auditScore)) return d.auditScore
  return null
}

function extractCalcMonthlyLeak(item: OptinItem): number | null {
  const d = item.details && typeof item.details === 'object' ? item.details : null
  if (!d) return null
  const missed = Number(d.missedCallsPerWeek)
  const job = Number(d.avgJob)
  const close = Number(d.closeRate)
  if (!Number.isFinite(missed) || !Number.isFinite(job) || !Number.isFinite(close)) return null
  if (missed <= 0 || job <= 0 || close <= 0) return null
  return Math.round(missed * 4.33 * (close / 100) * job)
}

export function OptinsPage() {
  const queryClient = useQueryClient()
  const [optins, setOptins] = useState<OptinItem[]>([])
  const [loading, setLoading] = useState(true)
  const [lockedError, setLockedError] = useState<string | null>(null)
  const [convertingId, setConvertingId] = useState<string | null>(null)
  const [filterMagnet, setFilterMagnet] = useState<'all' | 'lead-leak-audit' | 'missed-call-calculator'>('all')
  const [query, setQuery] = useState('')

  const loadOptins = async () => {
    setLoading(true)
    setLockedError(null)
    try {
      const res = await authedFetch(`${BACKEND_URL}/optins`)
      const data = await res.json().catch(() => ({}))
      if (res.status === 403) {
        setLockedError(data.error || 'Activate a paid plan to access public Opt-ins.')
        setOptins([])
        return
      }
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setOptins(Array.isArray(data.optins) ? data.optins : [])
    } catch (e: any) {
      toast.error('Failed to load opt-ins: ' + (e?.message || 'Unknown error'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadOptins()
  }, [])

  const handleImport = async (item: OptinItem) => {
    setConvertingId(item.id)
    try {
      const res = await authedFetch(`${BACKEND_URL}/optins/${encodeURIComponent(item.id)}/convert`, {
        method: 'POST',
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)

      setOptins((prev) =>
        prev.map((row) =>
          row.id === item.id
            ? { ...row, converted: true, convertedLeadId: data.lead?.id || row.convertedLeadId || 'imported' }
            : row
        )
      )
      queryClient.invalidateQueries({ queryKey: ['leads'] })
      queryClient.invalidateQueries({ queryKey: ['pipelineStats'] })
      toast.success(
        data.alreadyConverted
          ? `${item.business || item.email} is already in your Pipeline Leads.`
          : `Imported ${item.business || item.email} into Pipeline Leads (consent verified).`
      )
    } catch (e: any) {
      toast.error('Import failed: ' + (e?.message || 'Unknown error'))
    } finally {
      setConvertingId(null)
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return optins.filter((item) => {
      if (filterMagnet !== 'all' && item.magnet !== filterMagnet) return false
      if (!q) return true
      const haystack = [
        item.business,
        item.name,
        item.email,
        item.city,
        extractNiche(item),
        extractSource(item),
        item.matchedOfferName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [optins, filterMagnet, query])

  const auditCount = optins.filter((o) => o.magnet === 'lead-leak-audit').length
  const calcCount = optins.filter((o) => o.magnet === 'missed-call-calculator').length
  const importedCount = optins.filter((o) => o.converted).length

  if (lockedError) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-red-600/15 border border-red-600/40 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6 text-red-400" />
        </div>
        <h1 className="text-xl font-bold text-white">Opt-ins Inbox Locked</h1>
        <p className="text-sm text-slate-400">{lockedError}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight italic">Inbound Opt-ins Inbox</h1>
          <p className="text-sm text-slate-400 mt-1">
            Public Lead Leak Audit &amp; Missed-Call Calculator signups — import verified prospects into Pipeline Leads in one click.
          </p>
        </div>
        <Button
          onClick={loadOptins}
          disabled={loading}
          variant="outline"
          className="border-white/15 bg-[#16191F] text-slate-200 hover:bg-white/10 gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Refresh
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#111317] border border-white/10">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Opt-ins</p>
          <p className="text-2xl font-bold text-white mt-1">{optins.length}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#111317] border border-white/10">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Lead Leak Audits</p>
          <p className="text-2xl font-bold text-white mt-1">{auditCount}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#111317] border border-white/10">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Calculator Signups</p>
          <p className="text-2xl font-bold text-white mt-1">{calcCount}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#111317] border border-emerald-500/25">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">Imported to Leads</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">{importedCount}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(
            [
              ['all', `All (${optins.length})`],
              ['lead-leak-audit', `Free Audit (${auditCount})`],
              ['missed-call-calculator', `Calculator (${calcCount})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMagnet(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                filterMagnet === key
                  ? 'bg-[#DC2626] text-white border-[#DC2626]'
                  : 'bg-[#111317] text-slate-300 border-white/10 hover:border-white/25'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter business, city, niche, UTM…"
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111317] border border-white/15 text-sm text-white placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Opt-ins List */}
      {loading ? (
        <div className="p-12 rounded-xl bg-[#111317] border border-white/10 flex items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          Loading inbound opt-ins…
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#111317] border border-white/10 text-center space-y-3">
          <Inbox className="w-10 h-10 text-slate-500 mx-auto" />
          <h2 className="text-base font-semibold text-white">No inbound opt-ins match yet</h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Share your Lead Leak Audit or Missed-Call Calculator links to capture consent-verified local businesses automatically.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <a
              href="/free-audit"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-[#16191F] border border-white/15 text-white hover:border-red-500/50"
            >
              Open /free-audit <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="/missed-call-calculator"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-[#16191F] border border-white/15 text-white hover:border-red-500/50"
            >
              Open /missed-call-calculator <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const score = extractScore(item)
            const calcLeak = extractCalcMonthlyLeak(item)
            const niche = extractNiche(item)
            const source = extractSource(item)
            const isAudit = item.magnet === 'lead-leak-audit'
            const scoreStyle =
              score === null
                ? ''
                : score < 50
                  ? 'bg-red-600/15 text-red-400 border-red-600/40'
                  : score < 75
                    ? 'bg-amber-500/15 text-amber-400 border-amber-500/35'
                    : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'

            return (
              <div
                key={item.id}
                className="p-5 rounded-xl bg-[#111317] border border-white/10 hover:border-white/20 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-white truncate">
                      {item.business || item.name || item.email}
                    </h3>
                    <Badge className="bg-[#16191F] text-slate-300 border-white/15 gap-1">
                      {isAudit ? <FileSearch className="w-3 h-3 text-emerald-400" /> : <Calculator className="w-3 h-3 text-red-400" />}
                      {isAudit ? 'Lead Leak Audit' : 'Missed-Call Calculator'}
                    </Badge>
                    {score !== null && (
                      <Badge className={scoreStyle}>Audit Score: {score}/100</Badge>
                    )}
                    {calcLeak !== null && (
                      <Badge className="bg-red-600/15 text-red-400 border-red-600/40">
                        Est. Leak: ${calcLeak.toLocaleString()}/mo
                      </Badge>
                    )}
                    {item.matchedOfferName && (
                      <Badge className="bg-emerald-500/10 text-emerald-300 border-emerald-500/30">
                        Offer: {item.matchedOfferName}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                    {item.name && <span className="text-slate-300 font-medium">{item.name}</span>}
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-500" />
                      {item.email}
                    </span>
                    {item.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-slate-500" />
                        {item.phone}
                      </span>
                    )}
                    {item.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-500" />
                        {item.city}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Tag className="w-3.5 h-3.5 text-slate-500" />
                      {niche}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Globe className="w-3.5 h-3.5 text-slate-500" />
                      Source: <span className="text-slate-300">{source}</span>
                    </span>
                    {item.createdAt && (
                      <span className="text-slate-500">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {item.converted ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                      <CheckCircle2 className="w-4 h-4" />
                      Imported to Leads
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      disabled={convertingId === item.id}
                      onClick={() => handleImport(item)}
                      className="bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold gap-2"
                    >
                      {convertingId === item.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <UserPlus className="w-4 h-4" />
                      )}
                      Import to Pipeline Leads
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
