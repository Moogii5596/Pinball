import { simulate, type SimParams, type SimResult } from "@/lib/simulate";

self.onmessage = (e: MessageEvent<SimParams>) => {
  const result: SimResult = simulate(e.data);
  self.postMessage(result);
};
