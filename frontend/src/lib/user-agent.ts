// The backend stores each session's User-Agent header as it came. This turns it into
// "Chrome on Windows". It only has to be good enough for a person to recognise a device.

export type DeviceKind = 'desktop' | 'mobile' | 'unknown'
export type DeviceDescription = { label: string; kind: DeviceKind }

const BROWSERS: [RegExp, string][] = [
  [/\bEdg(e|A|iOS)?\//, 'Edge'],
  [/\b(OPR|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(Firefox|FxiOS)\//, 'Firefox'],
  [/\b(Chrome|CriOS|Chromium)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*Safari\//, 'Safari'],
]

const SYSTEMS: [RegExp, string, DeviceKind][] = [
  [/\biPhone\b/, 'iPhone', 'mobile'],
  [/\biPad\b/, 'iPad', 'mobile'],
  [/\bAndroid\b/, 'Android', 'mobile'],
  [/\bCrOS\b/, 'ChromeOS', 'desktop'],
  [/\bWindows\b/, 'Windows', 'desktop'],
  [/\bMac OS X\b|\bMacintosh\b/, 'macOS', 'desktop'],
  [/\bLinux\b/, 'Linux', 'desktop'],
]

export function describeDevice(userAgent: string | null): DeviceDescription {
  if (!userAgent) return { label: 'Unknown device', kind: 'unknown' }
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1]
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))
  if (browser && system) return { label: `${browser} on ${system[1]}`, kind: system[2] }
  if (browser) return { label: browser, kind: 'unknown' }
  if (system) return { label: system[1], kind: system[2] }
  // An app or a script: its first word, e.g. "curl/8.5.0" or "PostmanRuntime/7.39".
  return { label: userAgent.split(/[\s/]/)[0] || 'Unknown device', kind: 'unknown' }
}
