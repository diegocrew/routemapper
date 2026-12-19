import portActivityData from "../data/portActivity.json";

export interface PortActivity {
  nodeId: string;
  portName: string;
  /** Mean port calls a day over the latest published week. */
  recent: number;
  /** The same port's two-year mean. */
  baseline: number;
  /** Multiplies the time cargo spends passing through the port. 1 = normal. */
  dwellFactor: number;
  /** Why the port is slowed; present only when it is. */
  label?: string;
}

/** PortWatch publishes about a week behind. Beyond this a reading says nothing about the port today. */
const MAX_AGE_DAYS = 21;

const { asOf, ports } = portActivityData as { asOf: string | null; ports: PortActivity[] };
const current = asOf !== null && Date.now() - Date.parse(asOf) <= MAX_AGE_DAYS * 86_400_000;
const byNode = new Map((current ? ports : []).map((p) => [p.nodeId, p]));

export const portActivity = (nodeId: string): PortActivity | undefined => byNode.get(nodeId);
export const portDwellFactor = (nodeId: string): number => byNode.get(nodeId)?.dwellFactor ?? 1;
