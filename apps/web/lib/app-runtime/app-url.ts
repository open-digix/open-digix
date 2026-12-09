/** The immutable app key is decorative; the UUID remains the lookup key. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APP_KEY = /^[a-z][a-z0-9_-]{1,63}$/;

export function appUrlSegment(appId: string, appKey?: string | null): string {
  return UUID.test(appId) && appKey && APP_KEY.test(appKey)
    ? `${appId}--${appKey}`
    : appId;
}

export function appIdFromUrlSegment(segment: string): string {
  const separator = segment.indexOf("--", 36);
  if (separator !== 36) return segment;
  const id = segment.slice(0, separator);
  const key = segment.slice(separator + 2);
  return UUID.test(id) && APP_KEY.test(key) ? id : segment;
}
