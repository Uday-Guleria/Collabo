import { useEffect, useState } from 'react';

// What this server offers (fetched once). Today: whether public demo accounts exist.
let cached = null;
let pending = null;

export default function useAppConfig() {
  const [config, setConfig] = useState(cached || { demoEnabled: false });
  useEffect(() => {
    if (cached) return undefined;
    let live = true;
    pending ||= fetch('/api/config')
      .then((r) => (r.ok ? r.json() : { demoEnabled: false }))
      .catch(() => ({ demoEnabled: false }))
      .then((c) => (cached = c));
    pending.then((c) => live && setConfig(c));
    return () => {
      live = false;
    };
  }, []);
  return config;
}
