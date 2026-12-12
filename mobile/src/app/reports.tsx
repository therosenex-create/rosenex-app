import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Card, s } from '@/components/ui';
import { loadJobSites, loadMyReports, type FieldReport, type JobSite } from '@/lib/field';

export default function Reports() {
  const [rows, setRows] = useState<FieldReport[]>([]);
  const [jobs, setJobs] = useState<JobSite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [r, j] = await Promise.all([loadMyReports(), loadJobSites()]);
      setRows(r); setJobs(j);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const name = (id: string) => jobs.find((j) => j.id === id)?.name ?? 'Job';
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Text style={s.h1}>Daily reports</Text>
      <Text style={s.muted}>What the crew finished, what slipped, and what you need on site.</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Button title="New report" kind="clock" onPress={() => router.push('/report-new')} />
      {rows.length === 0 && !loading ? <Card><Text style={s.body}>No reports yet.</Text></Card> : null}
      {rows.map((r) => (
        <Card key={r.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={s.h2}>{r.report_date}</Text>
            <Text style={s.muted}>{r.status}</Text>
          </View>
          <Text style={s.muted}>{name(r.project_id)}</Text>
          <Text style={s.body}>{r.work_performed}</Text>
          {r.delays ? <Text style={s.muted}>Delays: {r.delays}</Text> : null}
          {r.safety ? <Text style={s.muted}>Issues: {r.safety}</Text> : null}
          {r.materials ? <Text style={s.muted}>Materials: {r.materials}</Text> : null}
          {r.equipment ? <Text style={s.muted}>Equipment: {r.equipment}</Text> : null}
          {r.review_note ? <Text style={s.muted}>Supervisor: {r.review_note}</Text> : null}
        </Card>
      ))}
    </ScrollView>
  );
}
