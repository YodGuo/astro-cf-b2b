import { useEffect, useState } from 'preact/hooks';

interface DashboardData {
  todayInquiries: number;
  openInquiries: number;
  pendingComments: number;
  totalProducts: number;
  publishedProducts: number;
  totalNews: number;
  publishedNews: number;
  todayAuditWrites: number;
  totalUsers: number;
}

const D1_WRITE_LIMIT = 100_000;

function MetricCard({ label, value, sub, alert }: { label: string; value: number | string; sub?: string; alert?: boolean }) {
  return (
    <div class="bg-white border border-gray-100 rounded-xl p-5 hover:shadow-sm transition">
      <div class="text-[11px] font-medium text-gray-400 uppercase tracking-wider mb-2">{label}</div>
      <div class={`text-2xl font-bold ${alert ? 'text-red-600' : 'text-gray-800'}`}>{value}</div>
      {sub && <div class="text-[12px] text-gray-400 mt-1">{sub}</div>}
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetch('/api/admin/dashboard')
      .then((r) => { if (!r.ok) throw new Error('failed'); return r.json(); })
      .then(setData)
      .catch(() => setError(true));
  }, []);

  if (error) {
    return (
      <div class="text-[13px] text-red-500 bg-red-50 border border-red-100 rounded-lg p-4">
        Failed to load dashboard data. Please try refreshing.
      </div>
    );
  }

  if (!data) {
    return (
      <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} class="bg-white border border-gray-100 rounded-xl p-5 animate-pulse">
            <div class="h-3 bg-gray-100 rounded w-16 mb-3" />
            <div class="h-7 bg-gray-100 rounded w-12" />
          </div>
        ))}
      </div>
    );
  }

  const writePct = data.todayAuditWrites > 0
    ? ((data.todayAuditWrites / D1_WRITE_LIMIT) * 100).toFixed(1)
    : '0.0';

  return (
    <div class="space-y-6">
      <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <MetricCard
          label="Today Inquiries"
          value={data.todayInquiries}
          sub={`${data.openInquiries} open`}
        />
        <MetricCard
          label="Pending Comments"
          value={data.pendingComments}
          alert={data.pendingComments > 20}
        />
        <MetricCard
          label="Products"
          value={data.publishedProducts}
          sub={`${data.totalProducts} total`}
        />
        <MetricCard
          label="News"
          value={data.publishedNews}
          sub={`${data.totalNews} total`}
        />
        <MetricCard
          label="Users"
          value={data.totalUsers}
        />
      </div>

      <div class="bg-white border border-gray-100 rounded-xl p-5">
        <div class="flex items-center justify-between mb-3">
          <span class="text-[13px] font-semibold text-gray-700">D1 Write Usage Today</span>
          <span class={`text-[12px] font-medium ${Number(writePct) > 80 ? 'text-red-600' : Number(writePct) > 50 ? 'text-amber-600' : 'text-gray-500'}`}>
            {data.todayAuditWrites.toLocaleString()} / {D1_WRITE_LIMIT.toLocaleString()} ({writePct}%)
          </span>
        </div>
        <div class="w-full bg-gray-100 rounded-full h-2.5">
          <div
            class={`h-2.5 rounded-full transition-all ${
              Number(writePct) > 80 ? 'bg-red-500' : Number(writePct) > 50 ? 'bg-amber-500' : 'bg-blue-500'
            }`}
            style={{ width: `${Math.min(Number(writePct), 100)}%` }}
          />
        </div>
        {Number(writePct) > 80 && (
          <p class="text-[12px] text-red-600 mt-2 font-medium">
            Warning: D1 write usage is approaching the daily limit. Consider batching writes or upgrading your plan.
          </p>
        )}
      </div>
    </div>
  );
}