import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, Text, TextInput } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { Button, Card, Choice, s } from '@/components/ui';
import { DocRowSavedError, PERSONAL_DOC_CATEGORIES, enqueueDoc, looksLikeSsn, type DocUpload, type PersonalDocCategory } from '@/lib/employeeDocs';
import { loadMyDocuments, loadProfile, openMyDocument, syncQueued, uploadEmployeeDocument, type MyDocument } from '@/lib/field';
import { isNetworkError } from '@/lib/offline';
import { loadQueue, saveQueue } from '@/lib/queueStore';
import { supabase } from '@/lib/supabase';

function dateOrNull(value: string, label: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error(`${label} needs a date like 2026-12-01.`);
  return text;
}

export default function MyDocs() {
  const [docs, setDocs] = useState<MyDocument[]>([]);
  const [former, setFormer] = useState(false);
  const [category, setCategory] = useState<PersonalDocCategory>('Certification');
  const [name, setName] = useState('');
  const [issuer, setIssuer] = useState('');
  const [number, setNumber] = useState('');
  const [issued, setIssued] = useState('');
  const [expires, setExpires] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; fileName: string } | null>(null);
  const [queued, setQueued] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: user } = await supabase.auth.getUser();
      const profile = user.user ? await loadProfile(user.user.id) : null;
      setFormer(profile?.access_state === 'former');
      setDocs(await loadMyDocuments());
      const q = await loadQueue();
      setQueued(q.documents.length);
      if (q.documents.length) {
        await syncQueued();
        const again = await loadQueue();
        setQueued(again.documents.length);
        setDocs(await loadMyDocuments());
      }
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function capture(fromCamera: boolean) {
    const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setError('Photo access was not allowed.'); return; }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (result.canceled || !result.assets[0]) return;
    setPhoto({ uri: result.assets[0].uri, fileName: `${Date.now()}.jpg` });
  }

  async function submit() {
    setError(null);
    setNote(null);
    const title = name.trim();
    if (title.length < 1) { setError('Enter the document name.'); return; }
    if (looksLikeSsn(title) || (issuer.trim() && looksLikeSsn(issuer)) || (number.trim() && looksLikeSsn(number))) {
      setError('Do not type a Social Security number. Photograph the document instead.');
      return;
    }
    if (!photo) { setError('Take or choose a photo of the document.'); return; }
    let issuedOn: string | null;
    let expiresOn: string | null;
    try {
      issuedOn = dateOrNull(issued, 'Issued');
      expiresOn = dateOrNull(expires, 'Expires');
    } catch (e) { setError((e as Error).message); return; }
    setBusy(true);
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) { setBusy(false); setError('Please sign in again.'); return; }
    const upload: DocUpload = {
      id: crypto.randomUUID(), category, name: title, issuer: issuer.trim() || null, documentNumber: number.trim() || null,
      issuedOn, expiresOn, replacesId: null, uri: photo.uri, fileName: photo.fileName, rowSaved: false, attempts: 0,
    };
    try {
      await uploadEmployeeDocument(user.user.id, upload);
      setPhoto(null); setName(''); setIssuer(''); setNumber(''); setIssued(''); setExpires('');
      setNote('Submitted. The office reviews it.');
      await load();
    } catch (e) {
      if (!isNetworkError(e)) {
        setError((e as Error).message);
        if (e instanceof DocRowSavedError) await load();
        setBusy(false);
        return;
      }
      const q = await loadQueue();
      await saveQueue({ ...q, documents: enqueueDoc(q.documents, { ...upload, rowSaved: e instanceof DocRowSavedError }) });
      setQueued((n) => n + 1);
      setNote('No signal. The document stays on this phone and will upload when you are back online.');
      setPhoto(null); setName('');
    } finally { setBusy(false); }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Text style={s.h1}>My documents</Text>
      <Text style={s.muted}>Certifications, identification, and forms you upload. Pay statements and tax forms stay on the pay screen, and they follow your W-2 or 1099 status. QuickBooks remains the payroll record.</Text>
      {former ? <Text style={s.muted}>Your employment has ended. You can still open these files. New uploads are closed.</Text> : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
      {note ? <Text style={s.muted}>{note}</Text> : null}
      {queued > 0 ? <Text style={s.muted}>{queued} document{queued === 1 ? '' : 's'} waiting to upload.</Text> : null}
      {docs.map((d) => (
        <Card key={d.id} style={{ gap: 6 }}>
          <Text style={s.h2}>{d.name}</Text>
          <Text style={s.muted}>{d.category} · {d.status}{d.expires_on ? ` · expires ${d.expires_on}` : ''}{d.review_note ? ` · ${d.review_note}` : ''}</Text>
          <Button title="Open" kind="ghost" onPress={() => openMyDocument(d.storage_path).catch((e) => setError((e as Error).message))} />
        </Card>
      ))}
      {!docs.length && !loading ? <Text style={s.muted}>Nothing uploaded yet.</Text> : null}
      {!former && (
        <Card style={{ gap: 10 }}>
          <Text style={s.h2}>Upload</Text>
          {PERSONAL_DOC_CATEGORIES.map((c) => (
            <Choice key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
          ))}
          <TextInput style={s.input} placeholder="Name, such as OSHA 30 or driver license" value={name} onChangeText={setName} />
          <TextInput style={s.input} placeholder="Issuer (optional)" value={issuer} onChangeText={setIssuer} />
          <TextInput style={s.input} placeholder="Number, not a Social Security number" value={number} onChangeText={setNumber} />
          <TextInput style={s.input} placeholder="Issued YYYY-MM-DD" value={issued} onChangeText={setIssued} />
          <TextInput style={s.input} placeholder="Expires YYYY-MM-DD" value={expires} onChangeText={setExpires} />
          <Button title={photo ? 'Photo attached' : 'Take a photo'} kind="ghost" onPress={() => capture(true)} />
          <Button title="Choose a photo" kind="ghost" onPress={() => capture(false)} />
          <Button title="Submit document" kind="primary" busy={busy} onPress={submit} />
        </Card>
      )}
    </ScrollView>
  );
}
