import { useCallback, useEffect, useState } from "react";
import { getOnboarding } from "@/lib/onboarding-fns";

// One request per page: AppShell, the terminal and the funds page all read the
// same onboarding state, so the hook shares an in-flight call and a short cache.
let cache = null;
let cachedAt = 0;
let inflight = null;

export function useOnboarding() {
  const [state, setState] = useState(cache);
  const [loading, setLoading] = useState(!cache);

  const load = useCallback(async (force = false) => {
    if (force) inflight = null;
    const isFresh = cache && Date.now() - cachedAt < 15000;
    if (!force && isFresh) {
      setState(cache);
      setLoading(false);
      return cache;
    }
    setLoading(true);
    try {
      inflight = inflight ?? getOnboarding();
      const data = await inflight;
      cache = data;
      cachedAt = Date.now();
      setState(data);
      return data;
    } finally {
      inflight = null;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load().catch(() => setLoading(false));
  }, [load]);

  return { state, loading, reload: () => load(true) };
}