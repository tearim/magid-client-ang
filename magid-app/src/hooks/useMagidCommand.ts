import { useMagidStoreApi } from '../store/magidStore';

export function useMagidCommand(): (cmd: string) => void {
  const store = useMagidStoreApi();
  return (cmd: string) => { void store.getState().sendCommand(cmd); };
}
