import { useCallback, useState } from 'react';
import { ScrollView, Text, TextInput } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { Button, Choice, s } from '@/components/ui';
import { loadJobSites, saveReport, syncQueued, uploadPhoto, type JobSite } from '@/lib/field';
import { isNetworkError } from '@/lib/offline';
import { enqueuePhoto, type PhotoItem } from '@/lib/photos';
import { loadQueue, saveQueue, type ReportDraft } from '@/lib/queueStore';

type LocalPhoto = { uri: string; name: string; description: string };

export default function NewReport() {
  const [jobs, setJobs] = useState<JobSite[]>([]);
  const [job, setJob] = useState<string | null>(null);
  const [work, setWork] = useState('');
  const [delays, setDelays] = useState('');
  const [issues, setIssues] = useState('');
  const [materials, setMaterials] = useState('');
  const [equipment, setEquipment] = useState('');
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    loadJobSites().then(setJobs).catch((e) => setError((e as Error).message));
  }, []));

  async function addPhotos(fromCamera: boolean) {
    const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setError('Photo access was not allowed.'); return; }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 0.6 });
    if (result.canceled) return;
    setPhotos((prev) => [...prev, ...result.assets.map((a, i) => ({
      uri: a.uri, name: `${Date.now()}-${i}.jpg`, description: '',
    }))]);
  }

  async function submit() {
    if (!job) { setError('Choose the job.'); return; }
    if (work.trim().length < 1) { setError('Describe the work completed.'); return; }
    setBusy(true); setError(null);
    const id = crypto.randomUUID();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const draft: ReportDraft = { id, projectId: job, reportDate: today, work: work.trim(), delays: delays.trim(), issues: issues.trim(), materials: materials.trim(), equipment: equipment.trim() };
    const queuedPhotos: PhotoItem[] = photos.map((p) => ({
      id: crypto.randomUUID(), projectId: job, reportId: id, uri: p.uri, name: p.name, description: p.description, takenAt: new Date().toISOString(), attempts: 0,
    }));
    try {
      await saveReport(draft);
      for (const photo of queuedPhotos) {
        try { await uploadPhoto(photo); }
        catch (e) {
          if (!isNetworkError(e)) throw e;
          const q = await loadQueue();
          await saveQueue({ ...q, photos: enqueuePhoto(q.photos, photo) });
        }
      }
      await syncQueued();
      router.back();
    } catch (e) {
      if (isNetworkError(e)) {
        const q = await loadQueue();
        await saveQueue({ ...q, reports: [...q.reports, draft], photos: queuedPhotos.reduce((list, p) => enqueuePhoto(list, p), q.photos) });
        router.back();
        return;
      }
      setError((e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h2}>Job</Text>
      {jobs.map((j) => <Choice key={j.id} label={j.name} detail={[j.job_no, j.location].filter(Boolean).join(' · ')} selected={job === j.id} onPress={() => setJob(j.id)} />)}
      {jobs.length === 0 ? <Text style={s.muted}>You are not on a job site yet. The office adds you to the crew or publishes your shift.</Text> : null}
      <TextInput style={[s.input, { height: 90 }]} multiline placeholder="Work completed" value={work} onChangeText={setWork} />
      <TextInput style={[s.input, { height: 70 }]} multiline placeholder="Delays" value={delays} onChangeText={setDelays} />
      <TextInput style={[s.input, { height: 70 }]} multiline placeholder="Issues" value={issues} onChangeText={setIssues} />
      <TextInput style={[s.input, { height: 70 }]} multiline placeholder="Materials needed" value={materials} onChangeText={setMaterials} />
      <TextInput style={[s.input, { height: 70 }]} multiline placeholder="Equipment needed" value={equipment} onChangeText={setEquipment} />
      <Button title="Take a photo" kind="ghost" onPress={() => addPhotos(true)} />
      <Button title="Choose photos" kind="ghost" onPress={() => addPhotos(false)} />
      {photos.map((p, i) => (
        <TextInput key={p.name} style={s.input} placeholder={`Description for photo ${i + 1}`} value={p.description}
          onChangeText={(description) => setPhotos((list) => list.map((x) => x.name === p.name ? { ...x, description } : x))} />
      ))}
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Button title={photos.length ? `Submit with ${photos.length} photo${photos.length === 1 ? '' : 's'}` : 'Submit report'} kind="clock" busy={busy} onPress={submit} />
    </ScrollView>
  );
}
