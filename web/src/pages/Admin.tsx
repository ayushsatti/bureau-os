import { useData } from "../lib/hooks";
import { ago, usd } from "../lib/format";
import { Badge, Loading, PageHead } from "../components/ui";

/** For the company selling the OS: every customer workspace, its plan and AI cost. */
export default function Admin() {
  const d = useData<any>("/api/admin/overview");
  if (d.error) return <div className="page"><div className="banner">{d.error}</div></div>;
  if (!d.data) return <div className="page"><Loading /></div>;
  const x = d.data;
  return (
    <div className="page">
      <PageHead title={<>Admin</>} sub="All customers on this server." />
      <div className="grid grid-4 mb-16">
        <div className="card stat"><div className="label">Users</div><div className="value">{x.users}</div></div>
        <div className="card stat"><div className="label">Workspaces</div><div className="value">{x.counts.total}</div></div>
        <div className="card stat"><div className="label">Paying</div><div className="value">{x.counts.active}</div></div>
        <div className="card stat"><div className="label">On trial</div><div className="value">{x.counts.trialing}</div></div>
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Workspace</th><th>Plan</th><th>Status</th><th>People</th><th>Jobs</th><th>AI cost (month)</th><th>Platform-key cost</th><th>Created</th></tr></thead>
          <tbody>
            {x.workspaces.map((w: any) => (
              <tr key={w.id}><td><b>{w.name}</b><div className="tiny faint">{w.slug}{w.onboarded ? "" : " · not set up"}</div></td><td>{w.plan}</td><td><Badge tone={w.subscription_status === "active" ? "good" : w.subscription_status === "trialing" ? "info" : "bad"}>{w.subscription_status}</Badge></td><td>{w.members}</td><td>{w.jobs}</td><td>{usd(w.month_cost)}</td><td>{usd(w.platform_cost)}</td><td className="small muted">{ago(w.created_at)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
