export const downloadPage = 'https://pentim.moclab.top/';

export async function publishedVersion(signal: AbortSignal): Promise<string> {
  const response = await fetch(downloadPage, {
    headers: {Range: 'bytes=0-131071'}, credentials: 'omit', referrerPolicy: 'no-referrer',
    cache: 'no-store', signal,
  });
  if (!response.ok) throw new Error('官网暂时不可用，请稍后重试');
  const html = await response.text();
  // The site embeds its release number near the start of the page. Older
  // deployments expose the same number in the official installer link.
  const version = html.match(/<meta\s+name="pentim-version"\s+content="([^"]*)"/i)?.[1]
    ?? html.match(/href="https:\/\/(?:pentim\.moclab\.top|www\.moclab\.top\/pentim)\/downloads\/Pentim-(\d+\.\d+\.\d+)-arm64\.dmg"/)?.[1];
  if (!version || !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version)) {
    throw new Error('无法识别官网发布的版本，请查看下载页');
  }
  return version;
}

// Only stable releases are advertised. A local prerelease precedes the
// stable version with the same three components, regardless of build metadata.
export function compareRelease(published: string, installed: string) {
  const current = /^(\d+\.\d+\.\d+)(-[\w.-]+)?(?:\+[\w.-]+)?$/.exec(installed);
  if (!current) throw new Error('无法识别当前应用版本');
  const oldParts = current[1].split('.').map(BigInt);
  for (const [i, part] of published.split('.').entries()) {
    const next = BigInt(part);
    if (next !== oldParts[i]) return next > oldParts[i] ? 1 : -1;
  }
  return current[2] ? 1 : 0;
}
