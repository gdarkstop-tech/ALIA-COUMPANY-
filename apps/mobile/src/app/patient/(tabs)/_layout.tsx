import { Tabs } from 'expo-router';
import { tabIcon, useTabScreenOptions } from '@/features/TabBar';
import { useI18n } from '@/providers/i18n';
import { InsideTabs } from '@/ui';

export default function PatientTabs() {
  const { t } = useI18n();
  const options = useTabScreenOptions(6);
  return (
    <InsideTabs.Provider value={true}>
      <Tabs screenOptions={options}>
        <Tabs.Screen name="index" options={{ title: t('nav.home'), tabBarIcon: tabIcon('house'), tabBarButtonTestID: 'tab-home' }} />
        <Tabs.Screen name="health" options={{ title: t('nav.health'), tabBarIcon: tabIcon('heart-pulse'), tabBarButtonTestID: 'tab-health' }} />
        <Tabs.Screen name="wounds" options={{ title: t('nav.scan'), tabBarIcon: tabIcon('scan-line'), tabBarButtonTestID: 'tab-scan' }} />
        <Tabs.Screen name="assistant" options={{ title: t('nav.assistant'), tabBarIcon: tabIcon('message-circle-question-mark'), tabBarButtonTestID: 'tab-assistant' }} />
        <Tabs.Screen name="appointments" options={{ title: t('nav.bookings'), tabBarIcon: tabIcon('calendar-days'), tabBarButtonTestID: 'tab-appointments' }} />
        <Tabs.Screen name="store" options={{ title: t('nav.store'), tabBarIcon: tabIcon('shopping-bag'), tabBarButtonTestID: 'tab-store' }} />
        {/* Opened from the picture at the top of each of these pages. */}
        <Tabs.Screen name="me" options={{ title: t('nav.me'), href: null }} />
      </Tabs>
    </InsideTabs.Provider>
  );
}
