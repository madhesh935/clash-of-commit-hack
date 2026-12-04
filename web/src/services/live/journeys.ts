/**
 * The story of each payment, rebuilt from the event log:
 * requested -> categorized -> (held) -> posted or failed, plus any flags.
 */

import type { ServerEvent } from './types';

export interface Journey {
  id: string; // request_event_id
  key: string; // the idempotency key the payment was sent with
  accountId: string;
  counterpartyAccountId: string;
  direction: 'debit' | 'credit';
  amountPaise: number;
  merchant: string;
  description: string;
  requestedAt: string;
  lastSeq: number;
  events: ServerEvent[];
  state: 'unfinished' | 'held' | 'posted' | 'failed';
  recovery: 'retry' | 'restart' | null;
}

const REQUESTED = ':txn.requested';

/** Newest first. History loaded at start-up was never a request, so it is not here. */
export function toJourneys(events: ServerEvent[]): Journey[] {
  const journeys = new Map<string, Journey>();
  const byPosted = new Map<string, Journey>(); // txn.created event_id -> journey

  for (const event of events) {
    if (event.type === 'txn.requested') {
      journeys.set(event.event_id, {
        id: event.event_id,
        key: event.idempotency_key.slice(0, -REQUESTED.length),
        accountId: event.account_id ?? '',
        counterpartyAccountId: event.counterparty_account_id ?? 'ext_world',
        direction: event.direction ?? 'debit',
        amountPaise: event.amount_paise ?? 0,
        merchant: String(event.payload.merchant ?? ''),
        description: String(event.payload.description ?? ''),
        requestedAt: event.occurred_at,
        lastSeq: event.seq,
        events: [event],
        state: 'unfinished',
        recovery: null,
      });
      continue;
    }
    const journey =
      event.type === 'anomaly.flagged'
        ? byPosted.get(String(event.payload.event_ref))
        : journeys.get(String(event.payload.request_event_id));
    if (!journey) continue;

    journey.events.push(event);
    journey.lastSeq = event.seq;
    if (event.type === 'approval.requested') journey.state = 'held';
    if (event.type === 'txn.created') {
      journey.state = 'posted';
      byPosted.set(event.event_id, journey);
    }
    if (event.type === 'txn.failed') journey.state = 'failed';
    const rule = event.payload.trace?.agent === 'resilience' && event.payload.trace.steps[0]?.rule;
    if (rule) journey.recovery = rule === 'restart_recovery' ? 'restart' : 'retry';
  }

  return [...journeys.values()].sort((a, b) => b.lastSeq - a.lastSeq);
}

/** Find a payment by its request id or by the id of any of its events. */
export const findJourney = (journeys: Journey[], id: string) =>
  journeys.find((j) => j.id === id || j.events.some((e) => e.event_id === id));

/** The body that sends this payment again, with the same key. */
export const sameRequest = (j: Journey) => ({
  idempotency_key: j.key,
  account_id: j.accountId,
  amount_paise: j.amountPaise,
  merchant: j.merchant,
  description: j.description,
  direction: j.direction,
  counterparty_account_id: j.counterpartyAccountId,
});
