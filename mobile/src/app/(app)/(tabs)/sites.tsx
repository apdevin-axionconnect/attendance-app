import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ListRow } from '@/components/ui/list-row';
import { LoadState } from '@/components/ui/load-state';
import { Screen } from '@/components/ui/screen';
import { ScreenTitle } from '@/components/ui/screen-title';
import { fetchSites } from '@/lib/api';
import { formatDistance } from '@/lib/geo';
import { useAsyncData } from '@/lib/use-async-data';
import { colors, spacing } from '@/theme/tokens';

/** Admin and manager screen: the organisation's work sites. */
export default function SitesScreen() {
  const { data: sites, error, isLoading, reload } = useAsyncData(fetchSites);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Coming back from "Add site" or a site's detail screen shows fresh data.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  async function handleRefresh() {
    setIsRefreshing(true);
    await reload();
    setIsRefreshing(false);
  }

  return (
    <Screen hasTabBar isRefreshing={isRefreshing} onRefresh={handleRefresh}>
      <View style={styles.header}>
        <ScreenTitle title="Sites" subtitle="Places where your team clocks in." />
      </View>

      <Button label="Add site" onPress={() => router.push('/add-site')} />

      <LoadState isLoading={isLoading} error={sites ? null : error} onRetry={reload} />

      {sites && sites.length === 0 && (
        <EmptyState
          icon="location-outline"
          title="No sites yet"
          message="Stand at your workplace and tap Add site to set its location."
        />
      )}

      {sites && sites.length > 0 && (
        <Card>
          {sites.map((site) => (
            <ListRow
              key={site.id}
              title={site.name}
              subtitle={`${formatDistance(site.radius_m)} radius · ${site.assigned_count} assigned`}
              leading={<Ionicons name="location" size={24} color={colors.primary} />}
              trailing={site.is_active ? undefined : <Badge label="Inactive" />}
              onPress={() => router.push({ pathname: '/site/[siteId]', params: { siteId: site.id } })}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: spacing.lg,
  },
});
