import type { CalculationOutcome, Catalogue, ErrorReason, Progress, RouteInput, Scene } from './state.ts';

export type WorkerRequest = { readonly id: number; readonly type: 'initialize' }
  | { readonly id: number; readonly type: 'calculate'; readonly input: RouteInput; readonly includeScene: boolean };

export type WorkerReply = { readonly id: number } & (
  | { readonly type: 'progress'; readonly progress: Progress }
  | { readonly type: 'catalogue'; readonly catalogue: Catalogue }
  | { readonly type: 'outcome'; readonly outcome: CalculationOutcome; readonly scene: Scene | null;
      readonly computeMs: number }
  | { readonly type: 'error'; readonly reason: ErrorReason; readonly detail?: string }
);

export interface AppWorker {
  onmessage: ((event: MessageEvent<WorkerReply>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(request: WorkerRequest): void;
  terminate(): void;
}
