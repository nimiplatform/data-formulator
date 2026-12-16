import { createContext } from 'react';

export const WorkspaceConnection = createContext(true);

export type QualityStatus = {
  state: 'off' | 'starting' | 'ready' | 'stopping' | 'failed';
  completed?: number;
  preview?: string;
};
export type QualityAction = (action: 'start' | 'stop' | 'status') => Promise<QualityStatus>;
export const QualityHost = createContext<QualityAction | undefined>(undefined);
