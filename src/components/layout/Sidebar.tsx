import { useState } from 'react';
import { cn } from '@/lib/utils';
import { useLeads, useAgentRuns, useEntitlements } from '@/store/pipeline-store';
import { useBlinkAuth } from '@/lib/auth-context';
import { isPlatformOwner } from '@/lib/auth';
import { startOfferCheckout } from '@/lib/api';
import { isNavItemLocked, getNavLockTooltip } from '../../../shared/tiers';
import { toast } from 'sonner';
import {
  LayoutDashboard,
  Users,
  BarChart3,
  Sparkles,
  Send,
  Receipt,
  ScrollText,
  Settings,
  Zap,
  ChevronLeft,
  ChevronRight,
  Search,
  TrendingUp,
  UserCheck,
  Bell,
  Lock,
  ArrowUpRight,
  Loader2,
  Inbox
} from 'lucide-react';

interface SidebarProps {
  activeView: string;
  onViewChange: (view: string) => void;
}

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analytics', label: 'Analytics', icon: TrendingUp },
  { id: 'leads', label: 'Leads', icon: Users },
  { id: 'optins', label: 'Opt-ins', icon: Inbox },
  { id: 'scores', label: 'Scores', icon: BarChart3 },
  { id: 'assets', label: 'Assets', icon: Sparkles },
  { id: 'outreach', label: 'Outreach', icon: Send },
  { id: 'audits', label: 'Audits', icon: Search },
  { id: 'invoices', label: 'Invoices', icon: Receipt },
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'affiliates', label: 'Affiliates', icon: UserCheck, ownerOnly: true },
  { id: 'billing', label: 'Billing', icon: Zap, ownerOnly: true },
  { id: 'logs', label: 'Logs', icon: ScrollText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ activeView, onViewChange }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const { data: leads } = useLeads();
  const { data: agentRuns } = useAgentRuns();
  const { data: entitlements } = useEntitlements();
  const { user } = useBlinkAuth();
  const isOwner = isPlatformOwner(user?.email);
  const visibleNavItems = navItems.filter(item => !item.ownerOnly || isOwner);
  const isNavLocked = (id: string) =>
    id === 'optins'
      ? Boolean(entitlements && !entitlements.canRunPipeline && !isOwner)
      : isNavItemLocked(id, entitlements);
  const getLockTitle = (id: string) =>
    id === 'optins' && isNavLocked(id)
      ? 'Upgrade to a paid plan to unlock Opt-ins'
      : getNavLockTooltip(id, entitlements);
  const needsUpgrade = Boolean(entitlements && (!entitlements.canRunPipeline || !entitlements.canUseOutreach));
  const activeLeadCount = leads?.filter(l => l.status !== 'client' && l.status !== 'lost').length ?? 0;
  const isRunning = agentRuns?.some(run => run.status === 'running');

  const handleUpgradeClick = async () => {
    setUpgrading(true);
    try {
      window.location.href = await startOfferCheckout('review_growth');
    } catch (err: any) {
      toast.error(err?.message || 'Checkout unavailable');
      setUpgrading(false);
    }
  };

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 h-screen flex flex-col transition-all duration-300",
        "bg-slate-900 border-r border-slate-800",
        collapsed ? "w-[72px]" : "w-[280px]"
      )}
    >
      {/* Logo */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800 flex-shrink-0">
        {!collapsed && (
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-teal-500 to-teal-600 flex items-center justify-center">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <span className="font-semibold text-white tracking-tight">AImHighAI</span>
          </div>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className={cn(
            "p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors",
            collapsed && "mx-auto"
          )}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
        {visibleNavItems.map((item) => {
          const locked = isNavLocked(item.id);
          const lockTooltip = getLockTitle(item.id);
          return (
            <button
              key={item.id}
              onClick={() => onViewChange(item.id)}
              title={lockTooltip}
              aria-label={locked ? `${item.label} (locked — upgrade required)` : item.label}
              className={cn(
                "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200 relative",
                activeView === item.id
                  ? "bg-teal-500/10 text-teal-400 border-l-2 border-teal-400"
                  : locked
                    ? "text-slate-500 hover:text-slate-200 hover:bg-slate-800/70"
                    : "text-slate-400 hover:text-white hover:bg-slate-800"
              )}
            >
              <div className="relative flex-shrink-0">
                <item.icon className={cn("w-5 h-5", activeView === item.id && "text-teal-400", locked && activeView !== item.id && "opacity-75")} />
                {collapsed && locked && (
                  <Lock className="w-2.5 h-2.5 text-amber-400 absolute -top-1 -right-1.5" />
                )}
              </div>
              {!collapsed && <span className="text-sm font-medium flex-1 text-left">{item.label}</span>}
              {!collapsed && locked && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-400 flex-shrink-0">
                  <Lock className="w-2.5 h-2.5" />
                  Upgrade
                </span>
              )}
            </button>
          );
        })}

        {/* Compliance Links */}
        {!collapsed && (
          <div className="px-3 pt-4 pb-2 flex flex-col gap-1">
            <button
              onClick={() => onViewChange('privacy')}
              className="text-[10px] text-slate-500 hover:text-teal-400 transition-colors text-left"
            >
              Privacy Policy
            </button>
            <button
              onClick={() => onViewChange('terms')}
              className="text-[10px] text-slate-500 hover:text-teal-400 transition-colors text-left"
            >
              Terms & Conditions
            </button>
          </div>
        )}
      </nav>

      {/* Bottom section */}
      <div className="p-3 border-t border-slate-800 flex-shrink-0 space-y-2">
        <div className={cn(
          "flex items-center gap-3 px-3 py-2.5 rounded-lg",
          "bg-gradient-to-r from-amber-500/10 to-orange-500/5 border border-amber-500/20",
          collapsed && "justify-center px-2"
        )}>
          <div className="w-8 h-8 rounded-full bg-amber-500/20 flex items-center justify-center flex-shrink-0">
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-medium text-amber-400">
                {isRunning ? 'AI Active' : 'AI Idle'} · {entitlements?.label || 'Free'}
              </p>
              <p className="text-xs text-slate-500 truncate">
                {activeLeadCount > 0 ? `Tracking ${activeLeadCount} active lead${activeLeadCount === 1 ? '' : 's'}` : 'No active leads yet'}
              </p>
            </div>
          )}
        </div>
        {!collapsed && needsUpgrade && (
          <button
            type="button"
            disabled={upgrading}
            onClick={handleUpgradeClick}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-teal-500 hover:bg-teal-400 text-slate-950 transition-colors disabled:opacity-60"
          >
            {upgrading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Opening checkout…
              </>
            ) : (
              <>
                {entitlements?.canRunPipeline ? 'Unlock Outreach' : 'Upgrade Plan'}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        )}
      </div>
    </aside>
  );
}