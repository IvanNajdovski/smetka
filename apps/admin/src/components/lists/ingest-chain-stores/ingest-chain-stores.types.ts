export interface IIngestChainStoresProps {
  runId: string;
  chain: string;
  /** the run is still working on the chain: refresh every 15 s */
  live: boolean;
}
