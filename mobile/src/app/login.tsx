import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Button, s } from '@/components/ui';
import { colors } from '@/lib/theme';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (e) setError(e.message === 'Invalid login credentials' ? 'Email or password is incorrect.' : e.message);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.navy }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 14 }}>
        <Text style={[s.h1, { color: '#fff' }]}>Rosenex Crew</Text>
        <Text style={{ color: '#CBD5E1', fontSize: 16, marginBottom: 8 }}>Sign in with your Rosenex account.</Text>
        <TextInput style={s.input} placeholder="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address"
          textContentType="username" value={email} onChangeText={setEmail} />
        <TextInput style={s.input} placeholder="Password" secureTextEntry autoComplete="password"
          textContentType="password" value={password} onChangeText={setPassword} onSubmitEditing={signIn} />
        {error ? <Text style={[s.error, { color: '#FCA5A5' }]}>{error}</Text> : null}
        <Button title="Sign in" kind="clock" onPress={signIn} busy={busy} disabled={!email || !password} />
        <View style={{ alignItems: 'center', marginTop: 8 }}>
          <Text style={{ color: '#CBD5E1' }} onPress={() => Linking.openURL(`${Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : ''}/login`)}>
            Forgot password or need an invite? Use this site’s sign-in page
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
