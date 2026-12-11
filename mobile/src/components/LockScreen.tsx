import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { Button, s } from './ui';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

export default function LockScreen() {
  const { unlock, signOut } = useSession();
  useEffect(() => { unlock(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, backgroundColor: colors.navy, padding: 24, justifyContent: 'center', gap: 16 }}>
      <Text style={[s.h1, { color: '#fff' }]}>Rosenex Crew</Text>
      <Text style={{ color: '#CBD5E1', fontSize: 16 }}>Unlock with Face ID to see your time and pay documents.</Text>
      <Button title="Unlock" kind="clock" onPress={unlock} />
      <Button title="Sign out" kind="ghost" onPress={signOut} />
    </View>
  );
}
