import { focusManager, onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

/**
 * Tells React Query about the phone's connection and whether the app is in front (browsers report
 * both by themselves). Reads refresh when either comes back; writes are never sent later on their own.
 */
export function installConnectionTracking() {
  if (Platform.OS === 'web') return;
  onlineManager.setEventListener((setOnline) => {
    // Only a definite "not connected" counts: isInternetReachable is unreliable on some networks.
    const report = (s: Network.NetworkState) => setOnline(s.isConnected !== false);
    void Network.getNetworkStateAsync().then(report, () => undefined);
    const sub = Network.addNetworkStateListener(report);
    return () => sub.remove();
  });
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}

export function useOnline(): boolean {
  return useSyncExternalStore((cb) => onlineManager.subscribe(cb), () => onlineManager.isOnline(), () => true);
}
