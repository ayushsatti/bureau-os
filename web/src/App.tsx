import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { BootProvider, useBoot } from "./lib/store";
import { Shell } from "./components/Shell";
import { Loading, ToastProvider } from "./components/ui";
import Landing from "./pages/Landing";
import { Login, Signup, Forgot, Reset, Invite } from "./pages/Auth";
import { PublicDoc } from "./pages/Public";

const Home = lazy(() => import("./pages/Home"));
const Team = lazy(() => import("./pages/Team"));
const Work = lazy(() => import("./pages/Work"));
const Questions = lazy(() => import("./pages/Work").then((m) => ({ default: m.Questions })));
const Reports = lazy(() => import("./pages/Reports").then((m) => ({ default: m.Reports })));
const ReportView = lazy(() => import("./pages/Reports").then((m) => ({ default: m.ReportView })));
const Clients = lazy(() => import("./pages/Clients"));
const Money = lazy(() => import("./pages/Money"));
const Inbox = lazy(() => import("./pages/Inbox"));
const Content = lazy(() => import("./pages/Content"));
const Knowledge = lazy(() => import("./pages/Workspace").then((m) => ({ default: m.Knowledge })));
const Tasks = lazy(() => import("./pages/Workspace").then((m) => ({ default: m.Tasks })));
const Skills = lazy(() => import("./pages/System").then((m) => ({ default: m.Skills })));
const Usage = lazy(() => import("./pages/System").then((m) => ({ default: m.Usage })));
const Settings = lazy(() => import("./pages/Settings"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Company = lazy(() => import("./pages/Company"));
const Admin = lazy(() => import("./pages/Admin"));

function AppArea() {
  const { boot } = useBoot();
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => {
    if (boot?.workspace && !boot.workspace.onboarded && loc.pathname !== "/app/onboarding" && (boot.role === "owner" || boot.role === "admin")) nav("/app/onboarding", { replace: true });
  }, [boot, loc.pathname, nav]);
  if (!boot) return <div style={{ display: "grid", placeItems: "center", height: "100vh" }}><span className="spinner" /></div>;
  if (loc.pathname === "/app/onboarding") return <Suspense fallback={null}><Onboarding key={loc.search} /></Suspense>;
  return (
    <Shell>
      <Suspense fallback={<div className="page"><Loading /></div>}>
        <Routes>
          <Route index element={<Home />} />
          <Route path="team" element={<Team />} />
          <Route path="questions" element={<Questions />} />
          <Route path="work" element={<Work />} />
          <Route path="reports" element={<Reports />} />
          <Route path="reports/:id" element={<ReportView />} />
          <Route path="clients" element={<Clients />} />
          <Route path="money" element={<Money />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="content" element={<Content />} />
          <Route path="knowledge" element={<Knowledge />} />
          <Route path="company" element={<Company />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="skills" element={<Skills />} />
          <Route path="usage" element={<Usage />} />
          <Route path="settings" element={<Navigate to="/app/settings/business" replace />} />
          <Route path="settings/:tab" element={<Settings />} />
          <Route path="admin" element={<Admin />} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </Suspense>
    </Shell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/forgot" element={<Forgot />} />
          <Route path="/reset" element={<Reset />} />
          <Route path="/invite/:token" element={<Invite />} />
          <Route path="/p/:kind/:token" element={<PublicDoc />} />
          <Route path="/app/*" element={<BootProvider><AppArea /></BootProvider>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
