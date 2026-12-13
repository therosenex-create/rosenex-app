import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Card, Choice, s } from '@/components/ui';
import { requestCorrection } from '@/lib/field';
import { pacificInstant } from '@/lib/meal';

const KINDS = ['Missing punch', 'Wrong time', 'Wrong project', 'Missed break'] as const;

export default function Correction() {
  const [kind, setKind] = useState<(typeof KINDS)[number]>('Missing punch');
  const [day, setDay] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true); setError(null);
    try {
      if (reason.trim().length < 3) throw new Error('Say what was wrong, in a sentence.');
      await requestCorrection({
        timeEntryId: null,
        kind,
        clockIn: day && start ? pacificInstant(day, start).toISOString() : null,
        clockOut: day && end ? pacificInstant(day, end).toISOString() : null,
        jobId: null,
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
      {KINDS.map((k) => <Choice key={k} label={k} selected={kind === k} onPress={() => setKind(k)} />)}
      <TextInput style={s.input} placeholder="Date YYYY-MM-DD" value={day} onChangeText={setDay} autoCapitalize="none" />
      <TextInput style={s.input} placeholder="Start HH:MM (24-hour Pacific)" value={start} onChangeText={setStart} autoCapitalize="none" />
      <TextInput style={s.input} placeholder="End HH:MM (optional)" value={end} onChangeText={setEnd} autoCapitalize="none" />
      <TextInput style={[s.input, { height: 90 }]} multiline placeholder="What happened" value={reason} onChangeText={setReason} />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Button title="Send to supervisor" kind="clock" busy={busy} onPress={send} />
    </ScrollView>
  );
}
