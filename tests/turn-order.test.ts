import { expect, it } from "vitest";
import { TurnOrder } from "@/lib/interview/turn-order";

function answer(itemId: string, providerEventId = itemId) {
  return {
    kind: "transcript" as const, itemId,
    segment: { speaker: "participant" as const, text: "Same words.", providerEventId },
  };
}

it("orders consecutive answers by commit, even with reversed completions and replays", () => {
  const order = new TurnOrder();
  for (const itemId of ["a", "b", "a"]) {
    order.reserve({ kind: "turn", speaker: "participant", itemId });
  }
  expect(order.finish(answer("b"))).toBe(2);
  expect(order.finish(answer("b"))).toBeNull();
  expect(order.finish(answer("b", "replayed"))).toBeNull();
  expect(order.reconciled).toBe(false);
  expect(order.finish(answer("a"))).toBe(1);
  expect(order.reconciled).toBe(true);
});

it("retains unmatched text but refuses to certify its position", () => {
  const order = new TurnOrder();
  expect(order.finish(answer("unknown"))).toBe(1);
  expect(order.reconciled).toBe(false);
});

it("rejects a broken predecessor chain even with contiguous numbers", () => {
  const order = new TurnOrder();
  order.reserve({ kind: "turn", speaker: "participant", itemId: "a" });
  order.reserve({ kind: "turn", speaker: "participant", itemId: "b", previousItemId: "unknown" });
  order.finish(answer("a"));
  order.finish(answer("b"));
  expect(order.reconciled).toBe(false);
});
