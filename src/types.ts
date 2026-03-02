export interface RecordingArgs {
  url: string;
  loginUrl?: string;
  username?: string;
  password?: string;
}

export interface RecordedRequest {
  url: string;
  method: string;
  requestHeaders: Record<string, string>;
  requestBody: unknown | null;
  responseStatus: number;
  responseHeaders: Record<string, string>;
  responseBody: unknown;
}

export interface RecordingResult {
  recordedAt: string;
  targetUrl: string;
  requests: RecordedRequest[];
}

export interface RecorderConfig {
  headless: boolean;
  networkIdleTimeout: number;
  stripSensitiveHeaders: boolean;
  ignoredUrlPatterns: string[];
  captureStaticAssets: boolean;
}

export const SENSITIVE_HEADERS = [
  'authorization',
  'cookie',
  'set-cookie',
  'x-csrf-token',
];

export const STATIC_ASSET_TYPES = [
  'stylesheet',
  'image',
  'media',
  'font',
  'script',
];
