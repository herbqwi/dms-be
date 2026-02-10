import { EventEmitter } from 'node:events';

export type SubscriptionEventType =
  | 'trial_started'
  | 'trial_ended'
  | 'trial_expired'
  | 'subscription_created'
  | 'subscription_activated'
  | 'subscription_updated'
  | 'subscription_canceled'
  | 'subscription_deleted'
  | 'payment_succeeded'
  | 'payment_failed'
  | 'trial_ending_soon';

export interface SubscriptionEventData {
  subscriptionId: string;
  referenceId: string;
  plan?: string;
  status?: string;
  previousStatus?: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

type EventCallback = (data: SubscriptionEventData) => void | Promise<void>;

class SubscriptionEventEmitter {
  private emitter: EventEmitter;

  constructor() {
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(20);
  }

  on(event: SubscriptionEventType, callback: EventCallback): void {
    this.emitter.on(event, callback);
  }

  once(event: SubscriptionEventType, callback: EventCallback): void {
    this.emitter.once(event, callback);
  }

  off(event: SubscriptionEventType, callback: EventCallback): void {
    this.emitter.off(event, callback);
  }

  emit(event: SubscriptionEventType, data: Omit<SubscriptionEventData, 'timestamp'>): void {
    const eventData: SubscriptionEventData = {
      ...data,
      timestamp: new Date(),
    };
    this.emitter.emit(event, eventData);
  }

  removeAllListeners(event?: SubscriptionEventType): void {
    if (event) {
      this.emitter.removeAllListeners(event);
    } else {
      this.emitter.removeAllListeners();
    }
  }

  listenerCount(event: SubscriptionEventType): number {
    return this.emitter.listenerCount(event);
  }
}

export const subscriptionEvents = new SubscriptionEventEmitter();
