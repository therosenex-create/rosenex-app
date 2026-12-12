import { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Card, s } from '@/components/ui';
import { loadMyTasks, loadSchedule, mondayKey, type Assignment, type FieldTask } from '@/lib/field';
import { colors } from '@/lib/theme';

function clock(t: string) {
  const [h, m] = t.split(':').map(Number);
  const hr = h % 12 || 12;
  return `${hr}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
function dayLabel(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long', month: 'short', day: 'numeric' });
}
const addDays = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export default function Schedule() {
  const [rows, setRows] = useState<Assignment[]>([]);
  const [tasks, setTasks] = useState<FieldTask[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const from = mondayKey(0);
      const [a, t] = await Promise.all([loadSchedule(from, addDays(from, 13)), loadMyTasks()]);
      setRows(a); setTasks(t);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const days = [...new Set(rows.map((r) => r.work_date))];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Text style={s.h1}>Your schedule</Text>
      <Text style={s.muted}>Published shifts for the next two weeks. The office sets these.</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {days.length === 0 && !loading ? <Card><Text style={s.body}>No published shifts in the next two weeks.</Text></Card> : null}
      {days.map((day) => (
        <View key={day} style={{ gap: 8 }}>
          <Text style={s.h2}>{dayLabel(day)}</Text>
          {rows.filter((r) => r.work_date === day).map((r) => {
            const mine = tasks.filter((t) => t.project_id && t.project_id === r.project_id);
            return (
              <Card key={r.id} style={{ gap: 6 }}>
                <Text style={s.h2}>{r.project_name ?? 'Job'}</Text>
                <Text style={s.body}>Report by {clock(r.report_time)} · work {clock(r.start_time)} to {clock(r.end_time)}</Text>
                {r.address ? <Text style={[s.body, { color: colors.navySoft }]} onPress={() => Linking.openURL(`https://maps.apple.com/?daddr=${encodeURIComponent(r.address!)}`)}>{r.address}</Text> : <Text style={s.muted}>No street address on this job yet.</Text>}
                {r.contact_name ? (
                  <Text style={s.body}>{r.contact_role ?? 'Supervisor'}: {r.contact_name}{r.contact_phone ? ` · ${r.contact_phone}` : ''}</Text>
                ) : <Text style={s.muted}>No supervisor listed.</Text>}
                {r.contact_phone ? <Text style={[s.body, { color: colors.navySoft }]} onPress={() => Linking.openURL(`tel:${r.contact_phone}`)}>Call</Text> : null}
                {r.notes ? <Text style={s.muted}>{r.notes}</Text> : null}
                <Text style={s.muted}>{mine.length ? `Tasks: ${mine.map((t) => t.title).join('; ')}` : 'No open tasks assigned to you on this job.'}</Text>
              </Card>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}
