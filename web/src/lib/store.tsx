import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, connectStream, onLive } from "./api";

export interface Boot {
  app: { name: string; tagline: string; base_url: string; billing_enabled: boolean; local?: boolean; work_dir?: string | null; engines_ready?: Record<string, boolean>; push_public_key: string | null; platform_keys: { anthropic: boolean; openai: boolean } };
  user: { id: string; email: string; name: string; avatar_url: string | null; is_superadmin: boolean; has_password: boolean };
  role: "owner" | "admin" | "member" | "viewer";
  memberships: { workspace_id: string; role: string; name: string; brand: any; onboarded: number }[];
  workspace: {
    id: string;
    name: string;
    slug: string;
    profile: Record<string, string>;
    brand: { app_name?: string; tagline?: string; color?: string; monogram?: string };
    settings: Record<string, any>;
    plan: string;
    subscription_status: string;
    trial_ends_at: string | null;
    locked: boolean;
    onboarded: boolean;
  } | null;
  keys: { provider: string; hint: string; created_at: string }[];
  models: Record<string, { id: string; label: string; tier: string; input: number; output: number }[]>;
  approval_categories: Record<string, string>;
  email_configured: boolean;
  library: { total: number; by_library: { library: string; n: number }[]; playbooks: number } | null;
  providers: { id: string; label: string; enabled: boolean }[];
  overview: any;
}

const Ctx = createContext<{ boot: Boot | null; reload: () => Promise<void>; theme: string; setTheme: (t: string) => void }>({ boot: null, reload: async () => {}, theme: "light", setTheme: () => {} });

export function BootProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [theme, setThemeState] = useState(() => localStorage.getItem("theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  const reload = useCallback(async () => {
    const b = await api.get<Boot>("/api/app/bootstrap");
    setBoot(b);
  }, []);
  useEffect(() => {
    void reload();
    connectStream();
    let t: any;
    return onLive((type) => {
      if (["question.created", "question.answered", "team.changed", "record.changed", "job.updated", "inbox.received"].includes(type)) {
        clearTimeout(t);
        t = setTimeout(reload, 600);
      }
    });
  }, [reload]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const color = boot?.workspace?.brand?.color;
    if (color) document.documentElement.style.setProperty("--brand", color);
    document.title = boot?.workspace?.brand?.app_name ?? boot?.app.name ?? "Bureau";
  }, [boot]);
  const setTheme = (t: string) => {
    localStorage.setItem("theme", t);
    setThemeState(t);
  };
  return <Ctx.Provider value={{ boot, reload, theme, setTheme }}>{children}</Ctx.Provider>;
}

export const useBoot = () => useContext(Ctx);
export const canEdit = (b: Boot | null) => !!b && b.role !== "viewer";
export const isAdmin = (b: Boot | null) => !!b && (b.role === "owner" || b.role === "admin");
