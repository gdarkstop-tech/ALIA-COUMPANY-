import { Tabs } from 'expo-router';
import { tabIcon, useTabScreenOptions } from '@/features/TabBar';
import { useI18n } from '@/providers/i18n';
import { activeExperience, useMe } from '@/providers/session';
import { InsideTabs } from '@/ui';

/** The same bar, in the same order, as the patient's: home first, store fourth, account last. */
export default function ClinicianTabs() {
  const { t } = useI18n();
  const options = useTabScreenOptions();
  const isNurse = activeExperience(useMe().data) === 'NURSE';
  return (
    <InsideTabs.Provider value={true}>
      <Tabs screenOptions={options}>
        <Tabs.Screen name="index" options={{ title: t('nav.home'), tabBarIcon: tabIcon('house'), tabBarButtonTestID: 'tab-home' }} />
        <Tabs.Screen name="appointments" options={{ title: t(isNurse ? 'nav.visits' : 'nav.appointments'), tabBarIcon: tabIcon('calendar-days'), tabBarButtonTestID: 'tab-appointments' }} />
        <Tabs.Screen name="earnings" options={{ title: t('nav.earnings'), tabBarIcon: tabIcon('wallet'), tabBarButtonTestID: 'tab-earnings' }} />
        <Tabs.Screen name="store" options={{ title: t('nav.store'), tabBarIcon: tabIcon('shopping-bag'), tabBarButtonTestID: 'tab-store' }} />
        <Tabs.Screen name="me" options={{ title: t('nav.me'), tabBarIcon: tabIcon('user'), tabBarButtonTestID: 'tab-me' }} />
      </Tabs>
    </InsideTabs.Provider>
  );
}
