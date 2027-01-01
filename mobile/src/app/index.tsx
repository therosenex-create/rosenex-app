import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Card, Choice, s } from '@/components/ui';
import { clockIn, getJobs, getOpenShift, getRecentShifts, here, type Job, type Shift } from '@/lib/clock';
import { loadMyTasks, loadProfile, loadSchedule, syncQueued, toggleRest, type Assignment, type CrewProfile, type FieldTask } from '@/lib/field';
import { supabase } from '@/lib/supabase';
import { isNetworkError, upsertQueue, type ShiftItem } from '@/lib/offline';
import { loadQueue, saveQueue } from '@/lib/queueStore';
import { formatTime, hoursBetween, paidHours, pacificDate, pacificWeekStart } from '@/lib/meal';
import { useSession } from '@/lib/session';
import { accuracyText, LOCATION_DISCLOSURE } from '@/lib/locationCopy';
import { colors } from '@/lib/theme';

const fmtH = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`;

export default function Home() {
  const { signOut } = useSession();
  const [profile, setProfile] = useState<CrewProfile | null>(null);
  const [queued, setQueued] = useState(0);
  const [restNote, setRestNote] = useState<string | null>(null);
  const [open, setOpen] = useState<Shift | null>(null);
  const [week, setWeek] = useState<Shift[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [picking, setPicking] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [todaySchedule, setTodaySchedule] = useState<Assignment[]>([]);
  const [tasks, setTasks] = useState<FieldTask[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: user } = await supabase.auth.getUser();
      const today = pacificDate(new Date());
      const [p, o, w, j, q, sched, mine] = await Promise.all([
        user.user ? loadProfile(user.user.id) : Promise.resolve(null),
        getOpenShift(), getRecentShifts(pacificWeekStart(new Date())), getJobs(), loadQueue(),
        loadSchedule(today, today).catch(() => []),
        loadMyTasks().catch(() => []),
      ]);
      setProfile(p); setOpen(o); setWeek(w); setJobs(j); setTodaySchedule(sched); setTasks(mine);
      setJob((current) => {
        if (current) return current;
        const scheduled = sched.find((s) => s.project_id && j.some((job) => job.id === s.project_id));
        if (scheduled?.project_id) return j.find((job) => job.id === scheduled.project_id) ?? null;
        const last = w.find((sh) => sh.job_id);
        if (last?.job_id) return j.find((job) => job.id === last.job_id) ?? null;
        return j[0] ?? null;
      });
      setQueued(q.punches.length + q.photos.length + q.reports.length + q.documents.length);
      if (q.punches.length || q.photos.length || q.reports.length || q.documents.length) {
        const notes = await syncQueued();
        const again = await loadQueue();
        setQueued(again.punches.length + again.photos.length + again.reports.length + again.documents.length);
        if (notes.length) setError(notes[0]);
      }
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
      try {
        await clockIn(job, note);
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        const { data: user } = await supabase.auth.getUser();
        if (!user.user) throw e;
        const loc = await here();
        const item: ShiftItem = {
          kind: 'shift', clientId: crypto.randomUUID(), jobId: job?.id ?? null, jobName: job?.name ?? null,
          clockIn: new Date().toISOString(), clockOut: null, inLat: loc.lat, inLng: loc.lng, inAcc: loc.acc, inStatus: loc.status, outLat: null, outLng: null, outAcc: null, outStatus: null, meal: null,
        };
        const q = await loadQueue();
        await saveQueue({ ...q, punches: upsertQueue(q.punches, item) });
        setQueued((n) => n + 1);
        setError('No signal. The clock-in is saved on this phone and will sync when you are back online.');
        setPicking(false);
        return;
      }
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

  if (profile?.access_state === 'disabled' || (profile && !profile.active && profile.access_state !== 'former')) {
    return <View style={{ padding: 24 }}><Text style={s.body}>Your account is not active. Please contact the office.</Text></View>;
  }
  if (profile?.access_state === 'former') {
    return (
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Text style={s.h1}>Hi{profile.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}</Text>
        <Card><Text style={s.body}>Your employment has ended. You can still open your own pay statements and tax documents.</Text></Card>
        <Button title="Pay and tax documents" kind="primary" onPress={() => router.push('/pay')} />
        <Button title="My certifications and forms" kind="ghost" onPress={() => router.push('/my-docs')} />
        <Button title="Sign out" kind="ghost" onPress={signOut} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View style={{ borderRadius: 24, padding: 18, backgroundColor: '#F4EDE3', gap: 6 }}>
        <Text style={s.muted}>Field desk</Text>
        <Text style={s.h1}>Hi{profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}</Text>
        <Text style={s.muted}>{open ? 'You are checked in. Check out when you leave the job.' : 'Check in when you arrive. Your time is set by the server.'}</Text>
      </View>
      {error ? <Text style={s.error}>{error}</Text> : null}

      <Card style={{ gap: 8 }}>
        <Text style={s.h2}>Today’s schedule</Text>
        {todaySchedule.length === 0 ? <Text style={s.muted}>No published shift today.</Text> : todaySchedule.map((row) => (
          <View key={row.id} style={{ gap: 2 }}>
            <Text style={s.body}>{row.project_name ?? 'Job'}{row.job_no ? ` · ${row.job_no}` : ''}</Text>
            <Text style={s.muted}>Report by {String(row.report_time).slice(0, 5)} · {row.address ?? 'No address'}{row.contact_name ? ` · ${row.contact_name}` : ''}</Text>
          </View>
        ))}
      </Card>

      <Card style={{ gap: 12 }}>
        {open ? (
          <>
            <Text style={s.muted}>On the clock{open.job_name ? ` · ${open.job_name}` : ''}</Text>
            <Text style={[s.h1, { fontSize: 42, letterSpacing: -1 }]}>{fmtH(hoursBetween(new Date(open.clock_in), new Date(now)))}</Text>
            <Text style={s.muted}>Since {formatTime(new Date(open.clock_in))}. Meal 12:00 to 12:30 is confirmed when you clock out.</Text>
            <Text style={s.muted}>Check-in {accuracyText(open.in_accuracy_m)}.</Text>
            <Text style={s.muted}>{LOCATION_DISCLOSURE}</Text>
            <Button title="CHECK OUT" kind="clock" onPress={() => router.push('/clock-out')} />
            <Button title="Rest break" kind="ghost" onPress={async () => {
              setRestNote(null);
              try { setRestNote((await toggleRest(open.id)) === 'started' ? 'Rest break started.' : 'Rest break ended.'); }
              catch (e) { setError((e as Error).message); }
            }} />
            {restNote ? <Text style={s.muted}>{restNote}</Text> : null}
          </>
        ) : picking ? (
          <>
            <Text style={s.h2}>Which job?</Text>
            <Choice label="No specific job" selected={job === null} onPress={() => setJob(null)} />
            {jobs.map((j) => (
              <Choice key={j.id} label={j.name} detail={[j.job_no, j.location].filter(Boolean).join(' · ')}
                selected={job?.id === j.id} onPress={() => setJob(j)} />
            ))}
            <Button title="CHECK IN" kind="clock" onPress={doClockIn} busy={busy} />
            <Button title="Cancel" kind="ghost" onPress={() => setPicking(false)} />
          </>
        ) : (
          <>
            <Text style={s.muted}>You’re checked out · {pacificDate(new Date())}</Text>
            <Text onPress={() => setPicking(true)} style={s.body}>
              Project: {job ? `${job.name}${job.job_no ? ` · ${job.job_no}` : ''}` : 'No project'} · tap to change
            </Text>
            {noteOpen ? (
              <TextInput style={s.input} placeholder="Note (optional)" value={note} onChangeText={setNote} />
            ) : (
              <Text onPress={() => setNoteOpen(true)} style={s.muted}>Add note</Text>
            )}
            <Button title="CHECK IN" kind="clock" onPress={doClockIn} busy={busy} />
            <Text style={s.muted}>Your time is set by the server. {LOCATION_DISCLOSURE}</Text>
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

      <Card style={{ gap: 6 }}>
        <Text style={s.h2}>Assigned tasks</Text>
        {tasks.length === 0 ? <Text style={s.muted}>Nothing assigned to you.</Text> : tasks.slice(0, 6).map((t) => (
          <Text key={t.id} style={s.body}>{t.title}{t.due_date ? ` · due ${t.due_date}` : ''}</Text>
        ))}
      </Card>
      {queued > 0 ? <Text style={s.muted}>{queued} item{queued === 1 ? '' : 's'} saved on this phone, waiting for signal.</Text> : null}
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {([
          ['/schedule', 'Schedule', 'Where to be, and who to call'],
          ['/timesheet', 'Timesheet', 'Week hours and submit'],
          ['/reports', 'Daily reports', 'Work, delays, materials, photos'],
          ['/safety', 'Safety', 'Tailgate, inspections, training'],
          ['/correction', 'Fix a punch', 'Ask for a missing or wrong punch'],
          ['/pay', 'Pay and tax documents', 'Your files only'],
          ['/my-docs', 'My documents', 'Certifications, ID, and forms'],
          ['/privacy', 'Privacy and location', 'What this app collects, and when'],
          ['/delete-account', 'Request account deletion', 'Ask the office to close this login'],
        ] as const).map(([href, title, detail]) => (
          <Text key={href} onPress={() => router.push(href)} style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.line }}>
            <Text style={s.body}>{title}</Text>{'\n'}<Text style={s.muted}>{detail}</Text>
          </Text>
        ))}
      </Card>
      <Button title="Sign out" kind="ghost" onPress={signOut} />
    </ScrollView>
  );
}
