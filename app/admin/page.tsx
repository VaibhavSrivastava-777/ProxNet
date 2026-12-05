"use client";

import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import { UserTable } from "@/components/admin/UserTable";
import { AdminLogout } from "@/components/admin/AdminLogout";
import { SupabaseSetupBanner } from "@/components/admin/SupabaseSetupBanner";
import { ReferralOverview } from "@/components/admin/ReferralOverview";
import { ReferralRemindersTab } from "@/components/admin/ReferralRemindersTab";
import { AtsEngineTab } from "@/components/admin/AtsEngineTab";
import { BroadcastCommunicationsTab } from "@/components/admin/BroadcastCommunicationsTab";
import type { DashboardStatsData } from "@/components/admin/dashboard-stats-types";

type TabType = "overview" | "reminders" | "users" | "companies" | "broadcast";

const TABS: { id: TabType; label: string; description: string }[] = [
  { id: "overview", label: "Overview", description: "Referral readiness and activity" },
  { id: "reminders", label: "Profile reminders", description: "Email professionals who are not ready" },
  { id: "users", label: "Professionals", description: "Accounts, referral readiness and verification" },
  { id: "companies", label: "Company roles", description: "Job feeds that power the role picker" },
  { id: "broadcast", label: "Broadcasts", description: "Messages to selected groups" },
];

export default function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [stats, setStats] = useState<DashboardStatsData | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/dashboard-stats", { cache: "no-store" });
      if (res.ok) setStats(await res.json());
    } catch (e) {
      console.error("Failed to fetch dashboard stats:", e);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/dashboard-stats", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) setStats(json);
      })
      .catch((e: unknown) => console.error("Failed to fetch dashboard stats:", e));
    return () => {
      cancelled = true;
    };
  }, []);

  const unmappedCount = stats?.unmappedCompanies?.length || 0;
  const current = TABS.find((t) => t.id === activeTab)!;

  return (
    <div className="mx-auto max-w-7xl p-4 md:p-8 animate-fadeIn" style={{ minHeight: "100vh" }}>
      <div className="mb-4">
        <SupabaseSetupBanner />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6 bg-[var(--color-surface)] p-6 rounded-2xl border border-[var(--color-primary-subtle)] shadow-[var(--shadow-md)]">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--color-text-primary)] m-0 flex items-center gap-2.5">
            <span>ProxNet Referrals</span>
            <span className="badge badge-accent text-xs px-2.5 py-0.5 rounded-full font-bold">Admin</span>
          </h1>
          <p className="text-xs text-[var(--color-text-secondary)] mt-1">{current.description}</p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/" className="btn btn-ghost btn-sm text-xs hover:bg-[var(--color-surface-hover)]">
            Back to site ↗
          </Link>
          <AdminLogout />
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <aside className="w-full lg:w-64 shrink-0 bg-[var(--color-surface)] border border-[var(--color-border-light)] p-3 rounded-2xl shadow-[var(--shadow-sm)]">
          <nav className="flex lg:flex-col overflow-x-auto lg:overflow-x-visible no-scrollbar -mx-3 px-3 lg:mx-0 lg:px-0 gap-1.5 pb-2 lg:pb-0" aria-label="Admin sections">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              const badge =
                t.id === "companies" && unmappedCount > 0 ? unmappedCount : null;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap lg:w-full ${
                    active
                      ? "bg-[var(--color-primary)] text-white shadow-sm"
                      : "text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text-primary)]"
                  }`}
                >
                  <span>{t.label}</span>
                  {badge !== null && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                        active ? "bg-white/20 text-white" : "bg-amber-500/10 text-amber-600"
                      }`}
                      title="Companies without a job feed"
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 w-full min-w-0 space-y-6">
          {activeTab === "overview" && <ReferralOverview onNavigateTab={setActiveTab} />}

          {activeTab === "reminders" && <ReferralRemindersTab />}

          {activeTab === "users" && (
            <div className="bg-[var(--color-surface)] border border-[var(--color-border-light)] p-5 rounded-2xl shadow-[var(--shadow-sm)] animate-fadeIn text-left">
              <div className="mb-4">
                <h2 className="text-base font-bold text-[var(--color-text-primary)]">Professionals</h2>
                <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                  Accounts, referral readiness, verification and resumes.
                </p>
              </div>
              <UserTable />
            </div>
          )}

          {activeTab === "companies" && (
            <AtsEngineTab unmappedCompanies={stats?.unmappedCompanies || []} onRefresh={fetchStats} />
          )}

          {activeTab === "broadcast" && <BroadcastCommunicationsTab />}
        </main>
      </div>
    </div>
  );
}
