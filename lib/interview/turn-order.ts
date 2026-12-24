import type { SidebandParsedEvent } from "./sideband-events";

type Turn = Extract<SidebandParsedEvent, { kind: "turn" }>;
type Final = Extract<SidebandParsedEvent, { kind: "transcript" }>;

// One instance per sideband stream. These positions are relative to any
// previously persisted turns for this interview.
export class TurnOrder {
  private readonly items = new Map<string, { speaker: Turn["speaker"]; position: number; text?: string }>();
  private readonly events = new Set<string>();
  private count = 0;
  private unresolved = 0;
  private invalid = false;

  reserve(turn: Turn) {
    const { itemId, speaker, previousItemId } = turn;
    const existing = this.items.get(itemId);
    if (existing) {
      if (existing.speaker !== speaker) this.invalid = true;
      return;
    }

    // System timing messages may occur between speech turns. Remember their
    // position for predecessor checks without consuming a transcript number.
    if (speaker !== "system") {
      if (this.count && previousItemId !== undefined &&
          (!previousItemId || this.items.get(previousItemId)?.position !== this.count)) {
        this.invalid = true;
      }
      this.count++;
      this.unresolved++;
    }
    this.items.set(itemId, { speaker, position: this.count });
  }

  finish({ itemId, segment }: Final): number | null {
    const { speaker, providerEventId } = segment;
    const text = segment.text.trim();
    if (providerEventId && this.events.has(providerEventId)) return null;
    if (providerEventId) this.events.add(providerEventId);
    if (!text) {
      this.invalid = true;
      return null;
    }
    const item = itemId && this.items.get(itemId);
    if (!item) {
      // A late-attaching sideband may see only the opening response. Never
      // infer the position of an unannounced participant from completion time.
      if (speaker !== "interviewer" || this.count !== 0) this.invalid = true;
      const position = ++this.count;
      if (itemId) this.items.set(itemId, { speaker, position, text });
      return position;
    }
    if (item.speaker !== speaker) {
      this.invalid = true;
      return ++this.count;
    }
    if (item.text !== undefined) {
      if (item.text !== text) this.invalid = true;
      return null;
    }
    item.text = text;
    this.unresolved--;
    return item.position;
  }

  get reconciled() {
    return !this.invalid && this.unresolved === 0;
  }
}
