import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Card, s } from '@/components/ui';
import { supabase } from '@/lib/supabase';

export default function Safety() {
  const [talks, setTalks] = useState<{ id: string; topic: string; talk_date: string }[]>([]);
  const [training, setTraining] = useState<{ id: string; course: string; completed_on: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const { data: user } = await supabase.auth.getUser();
      const [t, tr] = await Promise.all([
        supabase.from('toolbox_talks').select('id, topic, talk_date').order('talk_date', { ascending: false }).limit(20),
        user.user
          ? supabase.from('safety_training_records').select('id, course, completed_on').eq('employee_id', user.user.id).order('completed_on', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (t.error) throw new Error(t.error.message);
      if (tr.error) throw new Error(tr.error.message);
      setTalks((t.data ?? []) as { id: string; topic: string; talk_date: string }[]);
      setTraining((tr.data ?? []) as { id: string; course: string; completed_on: string }[]);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Text style={s.h1}>Safety</Text>
      <Text style={s.muted}>Tailgate meetings and your training records.</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Card style={{ gap: 6 }}>
        <Text style={s.h2}>Tailgate meetings</Text>
        {talks.length === 0 ? <Text style={s.muted}>No tailgate meetings on file.</Text> : talks.map((t) => (
          <Text key={t.id} style={s.body}>{t.topic} · {t.talk_date}</Text>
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
