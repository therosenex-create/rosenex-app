import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button, Card, s } from '@/components/ui';
import { getRecentShifts, type Shift } from '@/lib/clock';
import { loadTimesheet, loadWeekHours, mondayKey, submitWeek, type WeekSplit } from '@/lib/field';
import { paidHours, pacificDate, pacificWeekStart } from '@/lib/meal';
import { californiaWeek } from '@/lib/overtime';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';

const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export default function Timesheet() {
  const [week, setWeek] = useState(mondayKey(0));
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [split, setSplit] = useState<WeekSplit | null>(null);
  const [status, setStatus] = useState<string>('Draft');
  const [note, setNote] = useState('');
  const [review, setReview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) throw new Error('Please sign in again.');
      const start = pacificWeekStart(new Date(week + 'T12:00:00Z'));
      const [rows, hours, sheet] = await Promise.all([
        getRecentShifts(start),
        loadWeekHours(user.user.id, week),
        loadTimesheet(user.user.id, week),
      ]);
      const end = addDays(week, 7);
      setShifts(rows.filter((sh) => {
        const day = pacificDate(new Date(sh.clock_in));
        return day >= week && day < end && !(sh as Shift & { voided_at?: string | null }).voided_at;
      }));
      setSplit(hours);
      setStatus(sheet?.status ?? 'Draft');
      setReview(sheet?.review_note ?? null);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [week]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const perDay = days.map((d) => shifts.filter((sh) => pacificDate(new Date(sh.clock_in)) === d).reduce((t, sh) => {
    if (!sh.clock_out) return t;
    return t + paidHours(new Date(sh.clock_in), new Date(sh.clock_out), sh.meal_minutes ?? 0);
  }, 0));
  const preview = californiaWeek(perDay);
  const open = (split?.open_shifts ?? 0) > 0 || shifts.some((sh) => !sh.clock_out);
  const canSubmit = !open && (status === 'Draft' || status === 'Rejected') && ((split?.regular_hours ?? 0) + (split?.overtime_hours ?? 0) + (split?.double_hours ?? 0) > 0);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Text style={s.h1}>Timesheet</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Previous week" kind="ghost" onPress={() => setWeek(addDays(week, -7))} />
        <Button title="This week" kind="ghost" onPress={() => setWeek(mondayKey(0))} />
      </View>
      <Text style={s.muted}>Week of {week} · {status}</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {info ? <Text style={s.muted}>{info}</Text> : null}
      {review ? <Card><Text style={s.body}>Office note: {review}</Text></Card> : null}
      <Card style={{ gap: 6 }}>
        <Text style={s.h2}>Hours the office will use</Text>
        <Text style={s.body}>Regular {Number(split?.regular_hours ?? 0).toFixed(2)} · Overtime {Number(split?.overtime_hours ?? 0).toFixed(2)} · Double {Number(split?.double_hours ?? 0).toFixed(2)}</Text>
        <Text style={s.muted}>Preview from these punches, including a 7th consecutive day when all seven days are worked: regular {preview.regular.toFixed(2)}, overtime {preview.overtime.toFixed(2)}, double {preview.double.toFixed(2)}. Submitting uses the server numbers above.</Text>
        {days.map((d, i) => <Text key={d} style={s.muted}>{d}: {perDay[i] ? perDay[i].toFixed(2) : '—'} h</Text>)}
      </Card>
      {open ? <Text style={[s.body, { color: colors.amberDark }]}>Clock out before submitting this week.</Text> : null}
      {canSubmit ? (
        <View style={{ gap: 8 }}>
          <TextInput style={s.input} placeholder="Note for your supervisor (optional)" value={note} onChangeText={setNote} />
          <Button title={status === 'Rejected' ? 'Resubmit week' : 'Submit week for approval'} kind="clock" busy={busy} onPress={async () => {
            setBusy(true); setError(null);
            try { await submitWeek(week, note); setInfo('Submitted. Your supervisor reviews it.'); await load(); }
            catch (e) { setError((e as Error).message); }
            finally { setBusy(false); }
          }} />
        </View>
      ) : null}
    </ScrollView>
  );
}
