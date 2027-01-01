import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans';
import { SessionProvider, useSession } from '@/lib/session';
import { colors, fonts } from '@/lib/theme';
import LockScreen from '@/components/LockScreen';

const textDefaults = Text as typeof Text & { defaultProps?: { style?: object } };
const inputDefaults = TextInput as typeof TextInput & { defaultProps?: { style?: object } };
textDefaults.defaultProps = { ...textDefaults.defaultProps, style: { fontFamily: fonts.regular } };
inputDefaults.defaultProps = { ...inputDefaults.defaultProps, style: { fontFamily: fonts.regular } };

function Root() {
  const { ready, session, locked } = useSession();
  if (!ready) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator /></View>;
  }
  if (session && locked) return <LockScreen />;
  return (
    <Stack screenOptions={{
      headerTintColor: colors.navy,
      headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
      headerStyle: { backgroundColor: colors.card },
      headerShadowVisible: false,
      contentStyle: { backgroundColor: colors.bg },
    }}>
      <Stack.Screen name="privacy" options={{ title: 'Privacy and location' }} />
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
        <Stack.Screen name="delete-account" options={{ title: 'Request account deletion' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function Layout() {
  const [fontsReady] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
  });
  if (!fontsReady) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}><ActivityIndicator color={colors.navy} /></View>;
  }
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SessionProvider>
        <Root />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
