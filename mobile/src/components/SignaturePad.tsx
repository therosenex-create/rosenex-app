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
        {paths.flatMap((stroke, i) => stroke.map((point, j) => (
          <View
            key={`${i}-${j}`}
            style={{
              position: 'absolute',
              left: point[0] - 1.5,
              top: point[1] - 1.5,
              width: 3,
              height: 3,
              borderRadius: 2,
              backgroundColor: colors.navy,
            }}
          />
        )))}
      </View>
      <Pressable onPress={() => { setCurrent([]); publish([]); }}>
        <Text style={s.muted}>Clear signature</Text>
      </Pressable>
      {!paths.some((stroke) => stroke.length >= 2) ? <Text style={s.muted}>Sign in the box to record attendance.</Text> : null}
    </View>
  );
}
