import { FinNexusEvent } from '@/types';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000/api/v1';

export interface ApiResponse<T> {
  data: T;
  source: 'api' | 'mock';
  error?: string;
}

class FinNexusApiClient {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
  }

  getBaseUrl(): string {
    return API_BASE_URL;
  }

  async requestWithFallback<T>(
    path: string,
    options: RequestInit | undefined,
    mockFallback: () => T | Promise<T>
  ): Promise<ApiResponse<T>> {
    // Only attempt network call if explicitly enabled via NEXT_PUBLIC_USE_LIVE_API=true
    // so sandbox mode stays fast, deterministic, and offline-resilient.
    const useLiveApi = process.env.NEXT_PUBLIC_USE_LIVE_API === 'true';
    if (!useLiveApi) {
      const data = await mockFallback();
      return { data, source: 'mock' };
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options?.headers as Record<string, string> | undefined),
      };
      if (this.token) {
        headers['Authorization'] = `Bearer ${this.token}`;
      }
      const res = await fetch(`${API_BASE_URL}${path}`, {
        ...options,
        headers,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as T;
      return { data, source: 'api' };
    } catch (err) {
      const data = await mockFallback();
      return {
        data,
        source: 'mock',
        error: err instanceof Error ? err.message : 'Backend unavailable; using sandbox adapter',
      };
    }
  }

  // Prepared service methods for FastAPI endpoints
  login(userId: string) {
    return this.requestWithFallback('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    }, () => ({ token: 'sandbox-jwt-token', user_id: userId, role: 'owner' }));
  }

  getAccounts<T>(fallback: () => T) {
    return this.requestWithFallback('/accounts', undefined, fallback);
  }

  getTransactions<T>(accountId: string, fallback: () => T) {
    return this.requestWithFallback(`/transactions?account_id=${encodeURIComponent(accountId)}`, undefined, fallback);
  }

  submitTransaction<T>(payload: Record<string, unknown>, fallback: () => T) {
    return this.requestWithFallback('/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, fallback);
  }

  getEvents(afterSeq: number, fallback: () => FinNexusEvent[]) {
    return this.requestWithFallback(`/events?after_seq=${afterSeq}`, undefined, fallback);
  }

  getForecast<T>(accountId: string, days: number, fallback: () => T) {
    return this.requestWithFallback(`/forecast?account_id=${encodeURIComponent(accountId)}&days=${days}`, undefined, fallback);
  }

  runScenario<T>(body: Record<string, unknown>, fallback: () => T) {
    return this.requestWithFallback('/forecast/scenario', {
      method: 'POST',
      body: JSON.stringify(body),
    }, fallback);
  }
}

export const apiClient = new FinNexusApiClient();

/**
 * WebSocket client abstraction with last-seq tracking and reconnect catch-up.
 */
export class FinNexusEventStream {
  private lastSeq = 1012;
  private seenIds = new Set<string>();
  private ws: WebSocket | null = null;

  getLastSeq(): number {
    return this.lastSeq;
  }

  connect(token: string, onEvent: (evt: FinNexusEvent) => void, onStatus?: (status: 'connected' | 'sandbox') => void) {
    if (process.env.NEXT_PUBLIC_USE_LIVE_API !== 'true' || typeof window === 'undefined') {
      onStatus?.('sandbox');
      return;
    }
    try {
      const wsBase = API_BASE_URL.replace(/^http/, 'ws').replace(/\/api\/v1$/, '');
      this.ws = new WebSocket(`${wsBase}/ws?token=${encodeURIComponent(token)}&after_seq=${this.lastSeq}`);
      this.ws.onopen = () => onStatus?.('connected');
      this.ws.onmessage = (msg) => {
        try {
          const evt = JSON.parse(msg.data) as FinNexusEvent;
          if (!this.seenIds.has(evt.event_id)) {
            this.seenIds.add(evt.event_id);
            this.lastSeq = Math.max(this.lastSeq, evt.seq);
            onEvent(evt);
          }
        } catch {
          // ignore malformed frames
        }
      };
      this.ws.onerror = () => onStatus?.('sandbox');
      this.ws.onclose = () => onStatus?.('sandbox');
    } catch {
      onStatus?.('sandbox');
    }
  }

  disconnect() {
    this.ws?.close();
    this.ws = null;
  }
}

export const eventStream = new FinNexusEventStream();

