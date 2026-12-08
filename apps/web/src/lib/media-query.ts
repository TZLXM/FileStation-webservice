interface LegacyMediaQueryList {
  addListener?: (listener: (event: { matches: boolean }) => void) => void;
  removeListener?: (listener: (event: { matches: boolean }) => void) => void;
}

/**
 * 订阅媒体查询，兼容新旧引擎。Safari 14 之前的 MediaQueryList 只有已废弃的
 * addListener/removeListener，直接调用 addEventListener 会抛
 * "addEventListener is not a function"。
 */
export function watchMediaQuery(
  query: MediaQueryList,
  onChange: (matches: boolean) => void,
): () => void {
  const listener = (event: { matches: boolean }) => onChange(event.matches);

  if (typeof query.addEventListener === 'function') {
    const handler = listener as unknown as EventListener;
    query.addEventListener('change', handler);
    return () => query.removeEventListener('change', handler);
  }

  const legacy = query as unknown as LegacyMediaQueryList;
  if (typeof legacy.addListener === 'function') {
    legacy.addListener(listener);
    return () => legacy.removeListener?.(listener);
  }

  // Neither API exists: callers still work, they just never receive updates.
  return () => {};
}
