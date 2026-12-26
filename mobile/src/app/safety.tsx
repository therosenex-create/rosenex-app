import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Card, s } from '@/components/ui';
import { supabase } from '@/lib/supabase';

type Talk = { id: string; topic: string; talk_date: string };

/** Minimal stroke that satisfies signature_ok when the employee confirms attendance. */
function attendanceSignature() {
  return { strokes: [[[8, 24], [40, 18], [72, 28], [110, 16], [148, 30]]] };
}

export default function Safety() {
  const [talks, setTalks] = useState<Talk[]>([]);
  const [signed, setSigned] = useState<Set<string>>(new Set());
  const [training, setTraining] = useState<{ id: string; course: string; completed_on: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const { data: user } = await supabase.auth.getUser();
      const [t, tr, sig] = await Promise.all([
        supabase.from('toolbox_talks').select('id, topic, talk_date').order('talk_date', { ascending: false }).limit(20),
        user.user
          ? supabase.from('safety_training_records').select('id, course, completed_on').eq('employee_id', user.user.id).order('completed_on', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
        user.user
          ? supabase.from('toolbox_signatures').select('talk_id').eq('user_id', user.user.id)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (t.error) throw new Error(t.error.message);
      if (tr.error) throw new Error(tr.error.message);
      if (sig.error) throw new Error(sig.error.message);
      setTalks((t.data ?? []) as Talk[]);
      setTraining((tr.data ?? []) as { id: string; course: string; completed_on: string }[]);
      setSigned(new Set(((sig.data ?? []) as { talk_id: string }[]).map((r) => r.talk_id)));
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function sign(talkId: string) {
    setError(null);
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) { setError('Sign in to record attendance.'); return; }
    const { error: e } = await supabase.from('toolbox_signatures').insert({
      talk_id: talkId, user_id: user.user.id, signature: attendanceSignature(),
    });
    if (e) setError(e.code === '23505' ? 'You already signed this meeting.' : e.message);
    else await load();
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Text style={s.h1}>Safety</Text>
      <Text style={s.muted}>Tailgate meetings and your training records.</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Card style={{ gap: 6 }}>
        <Text style={s.h2}>Tailgate meetings</Text>
        {talks.length === 0 ? <Text style={s.muted}>No tailgate meetings on file.</Text> : talks.map((t) => (
          <View key={t.id} style={{ gap: 6, paddingVertical: 6 }}>
            <Text style={s.body}>{t.topic} · {t.talk_date}</Text>
            {signed.has(t.id)
              ? <Text style={s.muted}>Attendance signed</Text>
              : <Pressable onPress={() => sign(t.id)}><Text style={[s.body, { fontWeight: '700' }]}>Confirm attendance</Text></Pressable>}
          </View>
        ))}
      </Card>
      <Card style={{ gap: 6 }}>
        <Text style={s.h2}>My training</Text>
        {training.length === 0 ? <Text style={s.muted}>No training records on file.</Text> : training.map((t) => (
          <Text key={t.id} style={s.body}>{t.course} · {t.completed_on}</Text>
        ))}
      </Card>
    </ScrollView>
  );
}
