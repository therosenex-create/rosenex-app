import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { colors, fonts } from '@/lib/theme';

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = 'primary', busy, disabled }: {
  title: string; onPress: () => void; kind?: 'primary' | 'clock' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean;
}) {
  const bg = { primary: colors.navy, clock: colors.amber, ghost: 'transparent', danger: colors.red }[kind];
  const fg = kind === 'ghost' ? colors.navy : kind === 'clock' ? '#fff' : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy || disabled}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: pressed || disabled ? 0.7 : 1 },
        kind === 'ghost' && { borderWidth: 1, borderColor: colors.line },
        kind === 'clock' && { backgroundColor: colors.amberDark }]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Choice({ label, detail, selected, onPress }: {
  label: string; detail?: string; selected: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress}
      style={[s.choice, selected && { borderColor: colors.amberDark, backgroundColor: '#F4EDE3' }]}>
      <View style={[s.dot, selected && { borderColor: colors.navy }]}>{selected && <View style={s.dotIn} />}</View>
      <View style={{ flex: 1 }}>
        <Text style={s.choiceLabel}>{label}</Text>
        {detail ? <Text style={s.muted}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 20, padding: 18, borderWidth: 1, borderColor: colors.line, shadowColor: '#1A1917', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  btn: { height: 54, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnText: { fontSize: 16, fontWeight: '600', fontFamily: fonts.semibold },
  h1: { fontSize: 26, fontWeight: '600', fontFamily: fonts.semibold, color: colors.text, letterSpacing: -0.4 },
  h2: { fontSize: 18, fontWeight: '600', fontFamily: fonts.semibold, color: colors.text, letterSpacing: -0.3 },
  body: { fontSize: 16, fontFamily: fonts.regular, color: colors.text },
  muted: { fontSize: 14, fontFamily: fonts.regular, color: colors.muted },
  error: { fontSize: 14, fontFamily: fonts.medium, color: colors.red },
  input: { height: 50, borderRadius: 14, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, fontSize: 16, fontFamily: fonts.regular, backgroundColor: '#FFFDF9', color: colors.text },
  choice: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: '#FFFDF9' },
  choiceLabel: { fontSize: 16, fontWeight: '600', fontFamily: fonts.semibold, color: colors.text },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  dotIn: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.navy },
});
