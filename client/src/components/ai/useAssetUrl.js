import { useEffect, useState } from 'react';

// A displayable URL for a private board image (fetched with the login token, cached per session).
const urls = new Map();

export default function useAssetUrl(workspaceId, assetId) {
  const key = `${workspaceId}/${assetId}`;
  const [url, setUrl] = useState(() => urls.get(key) || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!assetId) return undefined;
    if (urls.has(key)) {
      setUrl(urls.get(key));
      return undefined;
    }
    let cancelled = false;
    fetch(`/api/workspaces/${workspaceId}/assets/${assetId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('collabo_token')}` }
    })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.blob();
      })
      .then((blob) => {
        const objectUrl = URL.createObjectURL(blob);
        urls.set(key, objectUrl);
        if (!cancelled) setUrl(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [key, workspaceId, assetId]);

  return { url, failed };
}
