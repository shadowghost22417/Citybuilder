type Handler<T> = (payload: T) => void;

export interface GameEvents {
  roadsChanged: void;
  zonesChanged: void;
  treesChanged: void;
  buildingAdded: number;
  buildingRemoved: number;
  buildingChanged: number;
  monthPassed: void;
  overlayDataChanged: void;
  notify: { text: string; kind?: 'info' | 'warn' | 'good' };
  worldReset: void;
  transitChanged: void;
  districtsChanged: void;
}

export class EventBus {
  private handlers = new Map<keyof GameEvents, Handler<any>[]>();

  on<K extends keyof GameEvents>(event: K, handler: Handler<GameEvents[K]>): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
  }

  emit<K extends keyof GameEvents>(event: K, ...payload: GameEvents[K] extends void ? [] : [GameEvents[K]]): void {
    const list = this.handlers.get(event);
    if (!list) return;
    for (const h of list) h(payload[0]);
  }
}
