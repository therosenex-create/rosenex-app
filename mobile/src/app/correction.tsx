import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Card, Choice, s } from '@/components/ui';
import { getRecentShifts, type Shift } from '@/lib/clock';
import { requestCorrection } from '@/lib/field';
import { formatTime, pacificDate, pacificInstant } from '@/lib/meal';

const KINDS = ['Missing punch', 'Wrong time', 'Wrong project', 'Missed break'] as const;

function hhmm(iso: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const n = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${n('hour')}:${n('minute')}`;
}

export default function Correction() {
  const [kind, setKind] = useState<(typeof KINDS)[number]>('Missing punch');
  const [punches, setPunches] = useState<Shift[]>([]);
  const [punchId, setPunchId] = useState<string | null>(null);
  const [day, setDay] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [breakMinutes, setBreakMinutes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const needsPunch = kind !== 'Missing punch';

  useEffect(() => {
    getRecentShifts(new Date(Date.now() - 45 * 864e5)).then(setPunches).catch((e) => setError((e as Error).message));
  }, []);

  function pick(shift: Shift) {
    setPunchId(shift.id);
    setDay(pacificDate(new Date(shift.clock_in)));
    setStart(hhmm(shift.clock_in));
    setEnd(shift.clock_out ? hhmm(shift.clock_out) : '');
  }

  async function send() {
    setBusy(true); setError(null);
    try {
      if (reason.trim().length < 3) throw new Error('Say what was wrong, in a sentence.');
      if (needsPunch && !punchId) throw new Error('Choose the punch that needs correcting.');
      if (kind === 'Missed break' && (breakMinutes.trim() === '' || Number(breakMinutes) < 0 || !Number.isFinite(Number(breakMinutes)))) {
        throw new Error('Enter the break minutes that should have been recorded.');
      }
      await requestCorrection({
        timeEntryId: punchId,
        kind,
        clockIn: day && start ? pacificInstant(day, start).toISOString() : null,
        clockOut: day && end ? pacificInstant(day, end).toISOString() : null,
        jobId: punches.find((p) => p.id === punchId)?.job_id ?? null,
        breakMinutes: kind === 'Missed break' ? Math.round(Number(breakMinutes)) : null,
        reason: reason.trim(),
      });
      setDone(true);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  if (done) {
    return <View style={{ padding: 16 }}><Card><Text style={s.body}>Request sent. Your supervisor approves or declines it. The original punch is kept either way.</Text></Card></View>;
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>Fix a punch</Text>
      <Text style={s.muted}>Punches are not edited. If this is approved, a replacement is added and the original is marked void.</Text>
      {KINDS.map((k) => <Choice key={k} label={k} selected={kind === k} onPress={() => { setKind(k); if (k === 'Missing punch') setPunchId(null); }} />)}
      <Text style={s.h2}>{needsPunch ? 'Punch to correct' : 'Original punch (optional)'}</Text>
      {punches.map((sh) => (
        <Choice key={sh.id} label={`${pacificDate(new Date(sh.clock_in))} · ${formatTime(new Date(sh.clock_in))} to ${sh.clock_out ? formatTime(new Date(sh.clock_out)) : 'open'}`}
          detail={sh.job_name ?? 'No job'} selected={punchId === sh.id} onPress={() => pick(sh)} />
      ))}
      <TextInput style={s.input} placeholder="Date YYYY-MM-DD" value={day} onChangeText={setDay} autoCapitalize="none" />
      <TextInput style={s.input} placeholder="Start HH:MM (24-hour Pacific)" value={start} onChangeText={setStart} autoCapitalize="none" />
      <TextInput style={s.input} placeholder="End HH:MM (optional)" value={end} onChangeText={setEnd} autoCapitalize="none" />
      {kind === 'Missed break' ? (
        <TextInput style={s.input} placeholder="Break minutes that should have been recorded" value={breakMinutes} onChangeText={setBreakMinutes} keyboardType="number-pad" />
      ) : null}
      <TextInput style={[s.input, { height: 90 }]} multiline placeholder="What happened" value={reason} onChangeText={setReason} />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Button title="Send to supervisor" kind="clock" busy={busy} onPress={send} />
    </ScrollView>
  );
}
