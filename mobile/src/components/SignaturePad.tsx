import { useState } from 'react';
import { Pressable, Text, View, type GestureResponderEvent } from 'react-native';
import { colors } from '@/lib/theme';
import { s } from '@/components/ui';

type Point = [number, number];

function pointFrom(e: GestureResponderEvent): Point {
  return [Math.round(e.nativeEvent.locationX), Math.round(e.nativeEvent.locationY)];
}

/** Collects a real drawn signature. It never invents strokes. */
export default function SignaturePad({ onChange }: { onChange: (signature: { strokes: Point[][] } | null) => void }) {
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [current, setCurrent] = useState<Point[]>([]);

  function publish(next: Point[][]) {
    setStrokes(next);
    onChange(next.some((stroke) => stroke.length >= 2) ? { strokes: next } : null);
  }

  const paths = current.length ? [...strokes, current] : strokes;

  return (
    <View style={{ gap: 6 }}>
      <View
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => setCurrent([pointFrom(e)])}
        onResponderMove={(e) => setCurrent((prev) => [...prev, pointFrom(e)])}
        onResponderRelease={() => {
          publish(current.length ? [...strokes, current] : strokes);
          setCurrent([]);
        }}
        style={{ height: 120, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: '#fff', overflow: 'hidden' }}
      >
        {paths.map((stroke, i) => stroke.slice(1).map((point, j) => {
          const prev = stroke[j];
          const left = Math.min(prev[0], point[0]);
          const top = Math.min(prev[1], point[1]);
          return <View key={`${i}-${j}`} style={{ position: 'absolute', left, top, width: Math.max(2, Math.abs(point[0] - prev[0])), height: Math.max(2, Math.abs(point[1] - prev[1])), backgroundColor: colors.navy }} />;
        }))}
      </View>
      <Pressable onPress={() => { setCurrent([]); publish([]); }}>
        <Text style={s.muted}>Clear signature</Text>
      </Pressable>
      {!paths.some((stroke) => stroke.length >= 2) ? <Text style={s.muted}>Sign in the box to record attendance.</Text> : null}
    </View>
  );
}
