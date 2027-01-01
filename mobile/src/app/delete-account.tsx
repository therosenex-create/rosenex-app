import { Linking, ScrollView, Text } from 'react-native';
import { Button, Card, s } from '@/components/ui';

const REQUEST = 'mailto:info@rosenex.co?subject=Rosenex%20Crew%20account%20deletion%20request&body=Please%20close%20my%20Rosenex%20Crew%20login.%20I%20understand%20time%2C%20payroll%2C%20and%20safety%20records%20the%20company%20must%20keep%20are%20not%20deleted%20by%20this%20request.';

export default function DeleteAccount() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Text style={s.h1}>Request account deletion</Text>
      <Card style={{ gap: 8 }}>
        <Text style={s.body}>Rosenex Crew accounts are created by invitation. The app cannot delete a login by itself.</Text>
        <Text style={s.body}>Send a request to the office. Closing the login stops this app from opening your account. Time punches, payroll files, and safety records the company must keep stay on file. They are not edited or deleted from this screen.</Text>
        <Text style={s.muted}>Mail for Rosenex goes to P.O. Box 720254, San Diego, CA 92172.</Text>
      </Card>
      <Button title="Email a deletion request" kind="primary" onPress={() => Linking.openURL(REQUEST)} />
    </ScrollView>
  );
}
