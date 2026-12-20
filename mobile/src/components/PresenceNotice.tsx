import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, spacing } from '../constants/theme';
import { useNow } from '../hooks/useNow';
import { describePresence, type LastSeen } from '../lib/connection';
import { useNetworkStore } from '../store/networkStore';

/** Tells a contact whether the location is live or only the last one known. */
export function PresenceNotice({ lastSeenAt, lastLocationAt }: LastSeen) {
  const now = useNow(2_000);
  const viewerOnline = useNetworkStore((store) => store.state === 'online');
  const presence = describePresence({ lastSeenAt, lastLocationAt }, now, viewerOnline);
  const live = presence.state === 'live';
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.box, { backgroundColor: live ? colors.successSoft : colors.warningSoft }]}
    >
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: live ? colors.success : colors.warning }]} />
        <Text style={styles.title}>{presence.title}</Text>
      </View>
      <Text style={styles.detail}>{presence.detail}</Text>
      {presence.state === 'lost' ? (
        <Text style={styles.detail}>The phone may be offline, locked or out of battery.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, padding: spacing.md, gap: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 9, height: 9, borderRadius: 5 },
  title: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '700',
    fontFamily: fonts.bold,
    color: colors.navy,
  },
  detail: { fontSize: 13, lineHeight: 18, fontFamily: fonts.regular, color: colors.navyMuted },
});
