import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Critter } from "./Critters";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { I } from "./icons";
import { initials, STATUS_TONE, STATUS_LABEL } from "../lib/format";

// ------------------------------------------------------------------ toasts
type Toast = { id: number; text: string; tone?: "bad" };
const ToastCtx = createContext<(text: string, tone?: "bad") => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone?: "bad") => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, text, tone }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), tone ? 6000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.tone ?? ""}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Wrap an async action: shows errors as toasts and tracks busy state. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const r = await fn();
        if (success) toast(success);
        return r;
      } catch (e: any) {
        toast(e?.message ?? "Something went wrong", "bad");
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { busy, run };
}

// ------------------------------------------------------------------ primitives
export function Button({ variant, size, icon, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "accent"; size?: "sm" | "lg"; icon?: boolean }) {
  return (
    <button {...rest} className={`btn ${variant ?? ""} ${size ?? ""} ${icon ? "icon" : ""} ${rest.className ?? ""}`}>
      {children}
    </button>
  );
}

export function Badge({ tone, children }: { tone?: string; children: ReactNode }) {
  return <span className={`badge ${tone ?? ""}`}>{children}</span>;
}
export function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_TONE[status] ?? "";
  return (
    <Badge tone={tone}>
      {status === "running" && <span className="dot live" style={{ width: 6, height: 6 }} />}
      {STATUS_LABEL[status] ?? status.charAt(0).toUpperCase() + status.slice(1)}
    </Badge>
  );
}

export function AgentAvatar({ name, color, size, live }: { name: string; color?: string; size?: "sm" | "lg"; live?: boolean }) {
  return (
    <span className={`avatar ${size ?? ""}`} style={{ background: color || "#0a0a0a" }} title={name}>
      {initials(name)}
      {live !== undefined && <span className={`status ${live ? "on" : ""}`} />}
    </span>
  );
}

export function Field({ label, hint, children, error }: { label?: string; hint?: ReactNode; children: ReactNode; error?: string | null }) {
  return (
    <div className="field">
      {label && <label>{label}</label>}
      {children}
      {hint && <div className="hint">{hint}</div>}
      {error && <div className="err">{error}</div>}
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)} />;
}

export function Spinner() {
  return <span className="spinner" aria-label="Loading" />;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <Critter kind={(["stampy", "clip", "blot", "tack"] as const)[title.length % 4]} size={64} style={{ marginBottom: 10 }} />
      <span className="serif">{title}</span>
      {children && <div style={{ maxWidth: 440, margin: "0 auto" }}>{children}</div>}
      {action && <div className="mt-16">{action}</div>}
    </div>
  );
}

export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="col">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton" style={{ height: 54 }} />
      ))}
    </div>
  );
}

export function PageHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div className="grow">
        <h1 className="page-title">{title}</h1>
        {sub && <div className="page-sub">{sub}</div>}
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? "active" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ overlays
export function Drawer({ open, onClose, title, children, footer, width }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return;
    const fn = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" style={width ? { width: `min(${width}px, 100%)` } : undefined} role="dialog" aria-modal="true">
        <div className="drawer-head">
          <div className="grow" style={{ fontWeight: 650, fontSize: 16 }}>
            {title}
          </div>
          <Button variant="ghost" icon onClick={onClose} aria-label="Close">
            <I.x />
          </Button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </div>
  );
}

export function Modal({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const fn = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

export function useConfirm() {
  const [state, setState] = useState<{ text: string; resolve: (v: boolean) => void; danger?: boolean } | null>(null);
  const confirm = (text: string, danger = false) => new Promise<boolean>((resolve) => setState({ text, resolve, danger }));
  const el = (
    <Modal open={!!state} onClose={() => (state?.resolve(false), setState(null))}>
      <p style={{ marginTop: 0, fontSize: 15 }}>{state?.text}</p>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <Button onClick={() => (state?.resolve(false), setState(null))}>Cancel</Button>
        <Button variant={state?.danger ? "accent" : "primary"} onClick={() => (state?.resolve(true), setState(null))}>
          {state?.danger ? "Yes, do it" : "OK"}
        </Button>
      </div>
    </Modal>
  );
  return { confirm, el };
}

// ------------------------------------------------------------------ markdown
marked.setOptions({ gfm: true, breaks: true });
export function Markdown({ text }: { text: string }) {
  const html = DOMPurify.sanitize(marked.parse(text ?? "", { async: false }) as string, { ADD_ATTR: ["target"] });
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      onClick={() => {
        void navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      <I.copy /> {done ? "Copied" : label}
    </Button>
  );
}

export function AutoTextarea({ inputRef, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { inputRef?: React.RefObject<HTMLTextAreaElement | null> }) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? own;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} />;
}
