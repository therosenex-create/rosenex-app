import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Card, Choice, s } from '@/components/ui';
import { clockIn, getJobs, getOpenShift, getProfile, getRecentShifts, type Job, type Profile, type Shift } from '@/lib/clock';
import { formatTime, hoursBetween, paidHours, pacificWeekStart } from '@/lib/meal';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

const fmtH = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`;

export default function Home() {
  const { signOut } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [open, setOpen] = useState<Shift | null>(null);
  const [week, setWeek] = useState<Shift[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, o, w, j] = await Promise.all([getProfile(), getOpenShift(), getRecentShifts(pacificWeekStart(new Date())), getJobs()]);
      setProfile(p); setOpen(o); setWeek(w); setJobs(j);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  async function doClockIn() {
    setBusy(true);
    setError(null);
    try {
      await clockIn(job);
      setPicking(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const weekHours = week.reduce((sum, sh) => sum + (sh.clock_out
    ? paidHours(new Date(sh.clock_in), new Date(sh.clock_out), sh.meal_minutes ?? 0)
    : hoursBetween(new Date(sh.clock_in), new Date(now))), 0);

  if (profile && !profile.active) {
    return <View style={{ padding: 24 }}><Text style={s.body}>Your account is not active. Please contact the office.</Text></View>;
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Text style={s.h1}>Hi{profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}</Text>
      {error ? <Text style={s.error}>{error}</Text> : null}

      <Card style={{ gap: 12 }}>
        {open ? (
          <>
            <Text style={s.muted}>On the clock{open.job_name ? ` · ${open.job_name}` : ''}</Text>
            <Text style={[s.h1, { fontSize: 34 }]}>{fmtH(hoursBetween(new Date(open.clock_in), new Date(now)))}</Text>
            <Text style={s.muted}>Since {formatTime(new Date(open.clock_in))}. Meal 12:00 to 12:30 is confirmed when you clock out.</Text>
            <Button title="Clock out" kind="clock" onPress={() => router.push('/clock-out')} />
          </>
        ) : picking ? (
          <>
            <Text style={s.h2}>Which job?</Text>
            <Choice label="No specific job" selected={job === null} onPress={() => setJob(null)} />
            {jobs.map((j) => (
              <Choice key={j.id} label={j.name} detail={[j.job_no, j.location].filter(Boolean).join(' · ')}
                selected={job?.id === j.id} onPress={() => setJob(j)} />
            ))}
            <Button title="Clock in now" kind="clock" onPress={doClockIn} busy={busy} />
            <Button title="Cancel" kind="ghost" onPress={() => setPicking(false)} />
          </>
        ) : (
          <>
            <Text style={s.muted}>You’re off the clock</Text>
            <Button title="Clock in" kind="clock" onPress={() => (jobs.length ? setPicking(true) : doClockIn())} busy={busy} />
            <Text style={s.muted}>Your time is set by the server, and your location is saved only at clock in and clock out.</Text>
          </>
        )}
      </Card>

      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={s.h2}>This week</Text>
          <Text style={[s.h2, { color: colors.navySoft }]}>{weekHours.toFixed(1)} h</Text>
        </View>
        {week.length === 0 ? <Text style={s.muted}>No shifts yet this week.</Text> : week.map((sh) => (
          <View key={sh.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.line }}>
            <View style={{ flex: 1 }}>
              <Text style={s.body}>
                {new Date(sh.clock_in).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric' })}
              </Text>
              <Text style={s.muted}>
                {formatTime(new Date(sh.clock_in))} to {sh.clock_out ? formatTime(new Date(sh.clock_out)) : 'now'}
                {sh.meal_status && sh.meal_status !== 'Unconfirmed' ? ` · Meal: ${sh.meal_status.toLowerCase()}` : ''}
              </Text>
              {sh.meal_premium ? <Text style={[s.muted, { color: colors.amberDark }]}>Meal premium flagged for payroll</Text> : null}
            </View>
            <Text style={s.body}>{sh.clock_out ? paidHours(new Date(sh.clock_in), new Date(sh.clock_out), sh.meal_minutes ?? 0).toFixed(2) : '…'}</Text>
          </View>
        ))}
        <Text style={s.muted}>Hours shown are a preview. Your approved timesheet is final.</Text>
      </Card>

      <Button title="Sign out" kind="ghost" onPress={signOut} />
    </ScrollView>
  );
}
