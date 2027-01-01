import { ScrollView, Text } from 'react-native';
import { Card, s } from '@/components/ui';
import { LOCATION_DISCLOSURE } from '@/lib/locationCopy';

export default function Privacy() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Text style={s.h1}>Privacy and location</Text>
      <Card style={{ gap: 8 }}>
        <Text style={s.h2}>Location</Text>
        <Text style={s.body}>{LOCATION_DISCLOSURE}</Text>
        <Text style={s.body}>Each reading stores the coordinates and the accuracy in meters when the phone provides them. A missing or weak reading is flagged for office review. It is not treated as a verified jobsite check.</Text>
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={s.h2}>What the app keeps</Text>
        <Text style={s.body}>Rosenex Crew uses your invited account, name, time punches, meal answers, schedule, daily reports, photos you attach, safety signatures, and the pay or tax files the office has already stored for you.</Text>
        <Text style={s.body}>The app does not calculate pay. Hours shown on the phone are a preview. Approved timesheets and payroll stay with the office.</Text>
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={s.h2}>Questions</Text>
        <Text style={s.body}>Ask the office at info@rosenex.co. Mail for Rosenex goes to P.O. Box 720254, San Diego, CA 92172.</Text>
        <Text style={s.muted}>A public privacy-policy page is not published yet. This screen is the in-app notice until that page is approved.</Text>
      </Card>
    </ScrollView>
  );
}
