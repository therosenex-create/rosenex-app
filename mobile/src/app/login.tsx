import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Text, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { SITE_URL } from '@/lib/config';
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

  const resetUrl = SITE_URL
    ? `${SITE_URL}/login`
    : Platform.OS === 'web' && typeof window !== 'undefined'
      ? `${window.location.origin}/login`
      : '';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 14 }}>
        <Text style={[s.muted, { color: colors.amberDark, letterSpacing: 1.4, textTransform: 'uppercase' }]}>Rosenex</Text>
        <Text style={s.h1}>Rosenex Crew</Text>
        <Text style={[s.muted, { marginBottom: 8 }]}>Sign in with the account the office invited. This app does not create accounts.</Text>
        <TextInput style={s.input} placeholder="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address"
          textContentType="username" value={email} onChangeText={setEmail} />
        <TextInput style={s.input} placeholder="Password" secureTextEntry autoComplete="password"
          textContentType="password" value={password} onChangeText={setPassword} onSubmitEditing={signIn} />
        {error ? <Text style={s.error}>{error}</Text> : null}
        <Button title="Sign in" kind="clock" onPress={signIn} busy={busy} disabled={!email || !password} />
        {resetUrl ? (
          <Text style={[s.body, { color: colors.amberDark, textAlign: 'center' }]} onPress={() => Linking.openURL(resetUrl)}>
            Forgot password? Use the Rosenex sign-in page
          </Text>
        ) : (
          <Text style={[s.muted, { textAlign: 'center' }]}>Forgot your password? Ask the office. Accounts are by invitation.</Text>
        )}
        <Text style={[s.body, { color: colors.amberDark, textAlign: 'center' }]} onPress={() => router.push('/privacy')}>
          Privacy and location
        </Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
