import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import LockScreen from '@/components/LockScreen';

function Root() {
  const { ready, session, locked } = useSession();
  if (!ready) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator /></View>;
  }
  if (session && locked) return <LockScreen />;
  return (
    <Stack screenOptions={{ headerTintColor: colors.navy, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="index" options={{ title: 'Rosenex Crew' }} />
        <Stack.Screen name="clock-out" options={{ title: 'Clock out', presentation: 'modal' }} />
        <Stack.Screen name="schedule" options={{ title: 'Schedule' }} />
        <Stack.Screen name="timesheet" options={{ title: 'Timesheet' }} />
        <Stack.Screen name="reports" options={{ title: 'Daily reports' }} />
        <Stack.Screen name="report-new" options={{ title: 'New daily report' }} />
        <Stack.Screen name="correction" options={{ title: 'Fix a punch' }} />
        <Stack.Screen name="pay" options={{ title: 'Pay and tax documents' }} />
        <Stack.Screen name="my-docs" options={{ title: 'My documents' }} />
        <Stack.Screen name="safety" options={{ title: 'Safety' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SessionProvider>
        <Root />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
