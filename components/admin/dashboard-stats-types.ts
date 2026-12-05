/** Shape of GET /api/admin/dashboard-stats (used by the admin company roles tab). */
export interface DashboardStatsData {
  summary: {
    totalUsers: number;
    activeUsers: number;
    blockedUsers: number;
    totalJobs: number;
    freshJobs7d: number;
    totalCarpools: number;
    totalNetworkCompanies: number;
    mappedNetworkCompanies: number;
    unmappedNetworkCompanies: number;
  };
  leadingIndicators: {
    embeddings: {
      readyCount: number;
      missingCount: number;
      coveragePct: number;
      status: "healthy" | "warning" | "critical";
      actionTitle: string;
      endpoint: string;
      method: string;
    };
    atsCoverage: {
      totalNetworkCompanies: number;
      mappedCount: number;
      unmappedCount: number;
      coveragePct: number;
      status: "healthy" | "warning" | "critical";
      actionTitle: string;
      endpoint: string;
      method: string;
    };
    jobFreshness: {
      totalJobs: number;
      freshJobs7d: number;
      freshPct: number;
      latestJobDate: string | null;
      status: "healthy" | "warning";
      actionTitle: string;
      endpoint: string;
      method: string;
    };
    profileCompleteness: {
      completeCount: number;
      incompleteCount: number;
      completenessPct: number;
      status: "healthy" | "warning";
      actionTitle: string;
      endpoint: string;
      method: string;
    };
    geocoding: {
      missingCount: number;
      status: "healthy" | "warning";
      actionTitle: string;
      endpoint: string;
      method: string;
    };
  };
  unmappedCompanies: { name: string; userCount: number }[];
  cronStatus?: any;
}
