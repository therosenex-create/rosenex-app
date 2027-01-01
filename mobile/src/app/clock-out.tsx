import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Choice, s } from '@/components/ui';
import { clockOut, getOpenShift, here, type Shift } from '@/lib/clock';
import { isNetworkError, upsertQueue } from '@/lib/offline';
import { loadQueue, saveQueue } from '@/lib/queueStore';
import {
  defaultFitsShift, defaultMealWindow, formatTime, hoursBetween, mealRequired, paidHours, premiumReason, type MealStatus,
} from '@/lib/meal';
import { colors } from '@/lib/theme';

const STEP = 15 * 60_000;

function Stepper({ label, value, onMinus, onPlus }: { label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  const b = { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.line, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: '#fff' };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={[s.body, { width: 70 }]}>{label}</Text>
      <Pressable accessibilityLabel={`${label} earlier`} style={b} onPress={onMinus}><Text style={s.h2}>−</Text></Pressable>
      <Text style={[s.h2, { minWidth: 90, textAlign: 'center' }]}>{value}</Text>
      <Pressable accessibilityLabel={`${label} later`} style={b} onPress={onPlus}><Text style={s.h2}>+</Text></Pressable>
    </View>
  );
}

export default function ClockOut() {
  const [shift, setShift] = useState<Shift | null>(null);
  const [status, setStatus] = useState<MealStatus | null>(null);
  const [otherStart, setOtherStart] = useState<Date | null>(null);
  const [otherMinutes, setOtherMinutes] = useState(30);
  const [note, setNote] = useState('');
  const [restOk, setRestOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    getOpenShift().then((sh) => {
      if (!sh) { router.back(); return; }
      setShift(sh);
      const inn = new Date(sh.clock_in);
      const needed = mealRequired(inn, now);
      const fits = defaultFitsShift(inn, now);
      setStatus(!needed ? 'Not required' : fits ? 'Taken as scheduled' : null);
      // Start "another time" near the middle of the shift, on a quarter hour.
      const mid = inn.getTime() + Math.min(4 * 3_600_000, (now.getTime() - inn.getTime()) / 2);
      setOtherStart(new Date(Math.round(mid / STEP) * STEP));
    }).catch((e) => setError((e as Error).message));
  }, [now]);

  const inn = shift ? new Date(shift.clock_in) : null;
  if (!shift || !inn) {
    return <View style={{ padding: 24 }}>{error ? <Text style={s.error}>{error}</Text> : <Text style={s.muted}>Loading…</Text>}</View>;
  }

  const meal = status === 'Taken as scheduled' ? defaultMealWindow(inn)
    : status === 'Taken at another time' && otherStart ? { start: otherStart, end: new Date(otherStart.getTime() + otherMinutes * 60_000) }
    : null;
  const needed = mealRequired(inn, now);
  const fits = defaultFitsShift(inn, now);
  const otherValid = !!meal && status === 'Taken at another time' && meal.start >= inn && meal.end <= now;
  const why = status ? premiumReason(status, inn, meal) : null;
  const mealMins = meal ? Math.round((meal.end.getTime() - meal.start.getTime()) / 60_000) : 0;
  const canSubmit = status !== null && (status !== 'Taken at another time' || otherValid);

  async function submit() {
    if (!shift || !status) return;
    setBusy(true);
    setError(null);
    try {
      let r: { mealSaved: boolean };
      try {
        r = await clockOut(shift, {
          status,
          mealStart: status === 'Taken at another time' ? meal?.start : undefined,
          mealEnd: status === 'Taken at another time' ? meal?.end : undefined,
          note: note.trim() || undefined,
          restOk,
        });
      } catch (e) {
        if (!isNetworkError(e) || !status) throw e;
        const loc = await here();
        const q = await loadQueue();
        await saveQueue({ ...q, punches: upsertQueue(q.punches, {
          kind: 'close', entryId: shift.id, clockOut: new Date().toISOString(), outLat: loc.lat, outLng: loc.lng, outAcc: loc.acc, outStatus: loc.status,
          meal: { status, mealStart: meal ? meal.start.toISOString() : null, mealEnd: meal ? meal.end.toISOString() : null, note: note.trim() || null },
        }) });
        router.back();
        return;
      }
      if (!r.mealSaved) {
        const msg = 'Your punch is saved, but your meal answer was not. This shift is paid in full for now.';
        if (Platform.OS === 'web') globalThis.alert?.(msg); else Alert.alert('Clocked out', msg);
      }
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 4 }}>
        <Text style={s.muted}>Today’s shift{shift.job_name ? ` · ${shift.job_name}` : ''}</Text>
        <Text style={s.h2}>{formatTime(inn)} to {formatTime(now)} · {hoursBetween(inn, now).toFixed(2)} h</Text>
      </Card>

      {!needed ? (
        <Card><Text style={s.body}>No meal break is needed for shifts of 5 hours or less.</Text></Card>
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={s.h2}>Did you take your 12:00 to 12:30 meal?</Text>
          <Choice label="Yes, 12:00 to 12:30" detail={fits ? '30 minutes, unpaid' : 'Not possible: your shift did not cover 12:00 to 12:30'}
            selected={status === 'Taken as scheduled'} onPress={() => fits && setStatus('Taken as scheduled')} />
          <Choice label="I took it at another time" selected={status === 'Taken at another time'} onPress={() => setStatus('Taken at another time')} />
          {status === 'Taken at another time' && otherStart ? (
            <Card style={{ gap: 10 }}>
              <Stepper label="Start" value={formatTime(otherStart)}
                onMinus={() => setOtherStart(new Date(otherStart.getTime() - STEP))}
                onPlus={() => setOtherStart(new Date(otherStart.getTime() + STEP))} />
              <Stepper label="Length" value={`${otherMinutes} min`}
                onMinus={() => setOtherMinutes(Math.max(5, otherMinutes - 5))}
                onPlus={() => setOtherMinutes(Math.min(120, otherMinutes + 5))} />
              {!otherValid ? <Text style={s.error}>The meal has to fall inside your shift.</Text> : null}
            </Card>
          ) : null}
          <Choice label="I didn't get a meal break" selected={status === 'Not taken'} onPress={() => setStatus('Not taken')} />
        </View>
      )}

      {why && canSubmit ? (
        <Card style={{ backgroundColor: '#FFFBEB', borderColor: '#FCD34D', gap: 4 }}>
          <Text style={[s.body, { fontWeight: '600' }]}>{why}</Text>
          <Text style={s.muted}>You’ll be paid one extra hour for this day, and the office will review it. Please answer honestly; you won’t be penalized for a missed meal.</Text>
        </Card>
      ) : null}

      <Choice label="I got my rest breaks" selected={restOk} onPress={() => setRestOk(true)} />
      <Choice label="I missed a rest break" selected={!restOk} onPress={() => setRestOk(false)} />

      {status === 'Not taken' || status === 'Taken at another time' ? (
        <TextInput style={[s.input, { height: 80, paddingTop: 12 }]} multiline placeholder="Note for the office (optional)"
          value={note} onChangeText={setNote} />
      ) : null}

      <Card style={{ gap: 2 }}>
        <Text style={s.muted}>Paid time for this shift</Text>
        <Text style={s.h2}>{paidHours(inn, now, mealMins).toFixed(2)} h{mealMins ? ` (after ${mealMins} min meal)` : ''}</Text>
      </Card>

      {error ? <Text style={s.error}>{error}</Text> : null}
      <Button title="Confirm and clock out" kind="clock" onPress={submit} busy={busy} disabled={!canSubmit} />
      <Text style={s.muted}>You can change your meal answer for 72 hours. After that, ask for a correction.</Text>
      <Text style={s.muted}>Location is captured only at this check-out, to confirm jobsite presence. Rosenex does not track your location in the background or while you are off duty.</Text>
    </ScrollView>
  );
}
