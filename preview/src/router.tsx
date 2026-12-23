// Preview-only stand-in for react-router-dom: the same API, but routes live in memory,
// so the app runs inside a sandboxed page with no server behind it.
export * from "react-router";
import { MemoryRouter, useNavigate } from "react-router";
import { useEffect, type ReactNode } from "react";

function NavBridge() {
  const nav = useNavigate();
  useEffect(() => {
    (window as any).__previewNav = (to: string) => nav(to.replace(/^https?:\/\/[^/]+/, ""));
  }, [nav]);
  return null;
}

export function BrowserRouter({ children }: { children?: ReactNode }) {
  const start = (window as any).__previewStart ?? "/";
  return (
    <MemoryRouter initialEntries={[start]}>
      <NavBridge />
      {children}
    </MemoryRouter>
  );
}
