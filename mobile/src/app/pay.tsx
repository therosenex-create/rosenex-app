import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button, Card, s } from '@/components/ui';
import { CONSENT_TEXT, consentFor, grantConsent, latestConsent, loadPay, loadProfile, openPayDocument } from '@/lib/field';
import type { PayDoc } from '@/lib/documents';
import { docGroup } from '@/lib/documents';
import { supabase } from '@/lib/supabase';

function label(d: PayDoc) {
  if (d.doc_type === 'Pay stub' && d.pay_period_start && d.pay_period_end) {
    return `${d.pay_period_start} to ${d.pay_period_end}${d.pay_date ? ` · paid ${d.pay_date}` : ''}`;
  }
  return d.tax_year ? String(d.tax_year) : 'On file';
}

export default function Pay() {
  const [docs, setDocs] = useState<PayDoc[]>([]);
  const [worker, setWorker] = useState<'w2' | 'contractor'>('w2');
  const [former, setFormer] = useState(false);
  const [consented, setConsented] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) throw new Error('Please sign in again.');
      const profile = await loadProfile(user.user.id);
      const klass = profile?.worker_class ?? 'w2';
      setWorker(klass);
      setFormer(profile?.access_state === 'former');
      const list = await loadPay(klass);
      setDocs(list);
      const types = [...new Set(list.map((d) => consentFor(d.doc_type)))];
      const flags: Record<string, boolean> = {};
      await Promise.all(types.map(async (t) => { flags[t] = await latestConsent(t); }));
      setConsented(flags);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function open(doc: PayDoc, event: 'Viewed' | 'Downloaded' | 'Paper requested') {
    setBusy(doc.id + event);
    setError(null);
    setNote(null);
    try {
      await openPayDocument(doc, event);
      setNote(event === 'Paper requested' ? 'The office was asked for a paper copy.' : 'Opened. The link expires in a minute.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  }

  const payments = docs.filter((d) => docGroup(d.doc_type) === 'payments');
  const tax = docs.filter((d) => docGroup(d.doc_type) === 'tax');
  const needed = [...new Set(docs.map((d) => consentFor(d.doc_type)))].filter((t) => !consented[t]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Text style={s.h1}>{former ? 'Your documents' : 'Pay and tax documents'}</Text>
      <Text style={s.muted}>
        {worker === 'contractor'
          ? 'You are on file as a contractor. You can open your own 1099-NEC and W-9. QuickBooks remains the record. This app does not calculate pay.'
          : 'You are on file as a W-2 employee. You can open your own pay statements, W-2, and the W-4 on file. QuickBooks remains the record. This app does not calculate pay.'}
      </Text>
      {former ? <Text style={s.muted}>Your employment has ended. This sign-in opens only the documents you are still entitled to.</Text> : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
      {note ? <Text style={s.muted}>{note}</Text> : null}
      {needed.map((type) => (
        <Card key={type} style={{ gap: 8 }}>
          <Text style={s.h2}>{type}</Text>
          <Text style={s.body}>{CONSENT_TEXT[type]?.body}</Text>
          <Button title="I agree" onPress={async () => { try { await grantConsent(type); await load(); } catch (e) { setError((e as Error).message); } }} />
        </Card>
      ))}
      <Section title={worker === 'contractor' ? 'Payment records' : 'Pay statements'} docs={payments} locked={needed.length > 0} busy={busy} onOpen={open} />
      <Section title="Tax documents" docs={tax} locked={needed.length > 0} busy={busy} onOpen={open} />
      {!loading && docs.length === 0 ? <Card><Text style={s.body}>Nothing has been published for you yet.</Text></Card> : null}
    </ScrollView>
  );
}

function Section({ title, docs, locked, busy, onOpen }: {
  title: string; docs: PayDoc[]; locked: boolean; busy: string | null;
  onOpen: (d: PayDoc, event: 'Viewed' | 'Downloaded' | 'Paper requested') => void;
}) {
  if (!docs.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.h2}>{title}</Text>
      {docs.map((d) => (
        <Card key={d.id} style={{ gap: 8 }}>
          <Text style={s.body}>{d.doc_type}</Text>
          <Text style={s.muted}>{label(d)}</Text>
          {locked ? <Text style={s.muted}>Agree above before opening.</Text> : (
            <View style={{ gap: 8 }}>
              <Button title="Open" onPress={() => onOpen(d, 'Viewed')} busy={busy === d.id + 'Viewed'} />
              <Button title="Ask for a paper copy" kind="ghost" onPress={() => onOpen(d, 'Paper requested')} busy={busy === d.id + 'Paper requested'} />
            </View>
          )}
        </Card>
      ))}
    </View>
  );
}
