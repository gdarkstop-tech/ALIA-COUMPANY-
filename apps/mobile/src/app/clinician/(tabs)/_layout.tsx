import { Tabs } from 'expo-router';
import { tabIcon, useTabScreenOptions } from '@/features/TabBar';
import { useI18n } from '@/providers/i18n';
import { activeExperience, useMe } from '@/providers/session';
import { InsideTabs } from '@/ui';

/** Doctors work from their appointments, nurses from their route and services; the rest of the bar is the same. */
export default function ClinicianTabs() {
  const { t } = useI18n();
  const options = useTabScreenOptions();
  const isNurse = activeExperience(useMe().data) === 'NURSE';
  return (
    <InsideTabs.Provider value={true}>
      <Tabs screenOptions={options}>
        <Tabs.Screen name="index" options={{ title: t('nav.today'), tabBarIcon: tabIcon(isNurse ? 'route' : 'calendar-days'), tabBarButtonTestID: 'tab-today' }} />
        <Tabs.Screen name="appointments" options={{ title: t('nav.appointments'), tabBarIcon: tabIcon('clock'), href: isNurse ? null : undefined, tabBarButtonTestID: 'tab-appointments' }} />
        <Tabs.Screen name="services" options={{ title: t('nav.services'), tabBarIcon: tabIcon('stethoscope'), href: isNurse ? undefined : null, tabBarButtonTestID: 'tab-services' }} />
        <Tabs.Screen name="store" options={{ title: t('nav.store'), tabBarIcon: tabIcon('shopping-bag'), tabBarButtonTestID: 'tab-store' }} />
        <Tabs.Screen name="earnings" options={{ title: t('nav.earnings'), tabBarIcon: tabIcon('wallet'), tabBarButtonTestID: 'tab-earnings' }} />
        <Tabs.Screen name="me" options={{ title: t('nav.me'), tabBarIcon: tabIcon('user'), tabBarButtonTestID: 'tab-me' }} />
      </Tabs>
    </InsideTabs.Provider>
  );
}
