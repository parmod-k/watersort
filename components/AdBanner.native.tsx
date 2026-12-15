import React, { useEffect, useReducer } from 'react';
import { StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { BANNER_UNIT, useCanRequestAds } from '../game/ads';
import { ADS } from '../game/economy';
import { useProgress } from '../game/progress';
import { isAdFree } from '../game/wallet';

/**
 * Anchored adaptive banner under the menu screens (ADS.bannerScreens). Not shown on the Play board,
 * where taps near the bottles would be accidental clicks, nor for Remove Ads / VIP / Ad-free Pass players.
 */
export default function AdBanner() {
  const canRequestAds = useCanRequestAds();
  const { entitlements } = useProgress();
  const pathname = usePathname();
  const [tick, rerender] = useReducer((n: number) => n + 1, 0);
  // The Ad-free Pass ends by the clock, not by a state change: re-render when it runs out so the
  // banner comes back even if the app stays open. Timers cap at ~24.8 days, so wake up and re-arm.
  const passEnds = entitlements.adPass?.expiresAt;
  useEffect(() => {
    if (!passEnds) return;
    const ms = passEnds - Date.now();
    if (ms <= 0) return;
    const id = setTimeout(rerender, Math.min(ms + 500, 2 ** 31 - 1));
    return () => clearTimeout(id);
  }, [passEnds, tick]);
  if (!canRequestAds || isAdFree(entitlements) || !ADS.bannerScreens.includes(pathname)) return null;
  return (
    <View style={styles.wrap}>
      <BannerAd unitId={BANNER_UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
});
