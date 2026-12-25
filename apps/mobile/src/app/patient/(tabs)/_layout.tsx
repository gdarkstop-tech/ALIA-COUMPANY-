import { Tabs } from 'expo-router';
import { tabIcon, useTabScreenOptions } from '@/features/TabBar';
import { useI18n } from '@/providers/i18n';
import { InsideTabs } from '@/ui';

export default function PatientTabs() {
  const { t } = useI18n();
  const options = useTabScreenOptions();
  return (
    <InsideTabs.Provider value={true}>
      <Tabs screenOptions={options}>
        <Tabs.Screen name="index" options={{ title: t('nav.home'), tabBarIcon: tabIcon('house'), tabBarButtonTestID: 'tab-home' }} />
        <Tabs.Screen name="health" options={{ title: t('nav.health'), tabBarIcon: tabIcon('heart-pulse'), tabBarButtonTestID: 'tab-health' }} />
        <Tabs.Screen name="appointments" options={{ title: t('nav.appointments'), tabBarIcon: tabIcon('calendar-days'), tabBarButtonTestID: 'tab-appointments' }} />
        <Tabs.Screen name="store" options={{ title: t('nav.store'), tabBarIcon: tabIcon('shopping-bag'), tabBarButtonTestID: 'tab-store' }} />
        <Tabs.Screen name="me" options={{ title: t('nav.me'), tabBarIcon: tabIcon('user'), tabBarButtonTestID: 'tab-me' }} />
      </Tabs>
    </InsideTabs.Provider>
  );
}
