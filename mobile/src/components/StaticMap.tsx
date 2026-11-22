import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, spacing } from '../constants/theme';
import { mapImageHeaders } from '../services/places';

interface StaticMapProps {
  uri: string;
  height?: number;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const length = bytes.length;
  let result = '';
  for (let i = 0; i < length; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < length ? bytes[i + 1]! : 0;
    const c = i + 2 < length ? bytes[i + 2]! : 0;
    const bitmap = (a << 16) | (b << 8) | c;
    result += BASE64_CHARS.charAt((bitmap >> 18) & 63);
    result += BASE64_CHARS.charAt((bitmap >> 12) & 63);
    result += i + 1 < length ? BASE64_CHARS.charAt((bitmap >> 6) & 63) : '=';
    result += i + 2 < length ? BASE64_CHARS.charAt(bitmap & 63) : '=';
  }
  return result;
}

export function StaticMap({ uri, height = 180 }: StaticMapProps) {
  const [sourceUri, setSourceUri] = useState(uri);
  const [failed, setFailed] = useState(false);
  const triedFallback = useRef(false);

  useEffect(() => {
    setSourceUri(uri);
    setFailed(false);
    triedFallback.current = false;
  }, [uri]);

  const handleError = async () => {
    if (triedFallback.current) {
      setFailed(true);
      return;
    }
    triedFallback.current = true;
    try {
      const response = await axios.get<ArrayBuffer>(uri, {
        responseType: 'arraybuffer',
        headers: mapImageHeaders(),
        timeout: 15000,
      });
      const contentType = response.headers?.['content-type'] ?? 'image/png';
      const base64 = arrayBufferToBase64(response.data);
      setSourceUri(`data:${contentType};base64,${base64}`);
    } catch {
      setFailed(true);
    }
  };

  if (failed) {
    return (
      <View style={[styles.unavailable, { height }]}>
        <Ionicons name="map-outline" size={26} color={colors.textMuted} />
        <Text style={styles.unavailableText}>Map preview unavailable right now.</Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: sourceUri, headers: mapImageHeaders() }}
      style={[{ width: '100%', height }, styles.image]}
      onError={() => void handleError()}
      accessibilityIgnoresInvertColors
    />
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: colors.border, borderRadius: radius.md },
  unavailable: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unavailableText: {
    fontSize: 12,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
});