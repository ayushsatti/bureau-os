import { useCallback, useEffect, useRef, useState } from "react";
import { api, onLive } from "./api";

/** Fetch JSON and refetch when live events of the given types arrive. */
export function useData<T = any>(url: string | null, liveTypes: string[] = [], deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!url);
  const urlRef = useRef(url);
  urlRef.current = url;
  const load = useCallback(async () => {
    if (!urlRef.current) return;
    try {
      const d = await api.get<T>(urlRef.current);
      setData(d);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? "Couldn't load");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    setLoading(!!url);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => {
    if (!liveTypes.length) return;
    let t: any;
    return onLive((type) => {
      if (liveTypes.includes(type) || liveTypes.includes("*")) {
        clearTimeout(t);
        t = setTimeout(load, 250);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveTypes.join(",")]);
  return { data, error, loading, reload: load, setData };
}

export function useMedia(query: string) {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setM(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [query]);
  return m;
}
