import { Stack } from 'expo-router';
import { ConsentGate } from '@/features/compliance/ConsentGate';
import { SessionRoleTheme } from '@/features/RoleLayout';
import { useTheme } from '@/providers/theme';

function ClinicianStack() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="add-credential" options={{ presentation: 'modal' }} />
    </Stack>
  );
}

export default function ClinicianLayout() {
  return (
    <SessionRoleTheme>
      <ConsentGate>
        <ClinicianStack />
      </ConsentGate>
    </SessionRoleTheme>
  );
}
