import { ChipGroup } from '@/components/ui/chip-group';
import { fetchContractors, fetchSites } from '@/lib/api';
import { useAsyncData } from '@/lib/use-async-data';

type SiteFilterProps = {
  /** The chosen site's id, or null for every site. */
  selected: string | null;
  onSelect: (siteId: string | null) => void;
};

const ALL_SITES = 'all';

/**
 * A row of chips for narrowing a manager's screen to one site. It draws
 * nothing for an organisation with a single site, where there is nothing
 * to choose, or while the list of sites cannot be loaded.
 */
export function SiteFilter({ selected, onSelect }: SiteFilterProps) {
  const { data: sites } = useAsyncData(fetchSites);

  if (!sites || sites.length < 2) {
    return null;
  }

  return (
    <ChipGroup
      options={[{ value: ALL_SITES, label: 'All sites' }, ...sites.map((site) => ({ value: site.id, label: site.name }))]}
      selected={selected ?? ALL_SITES}
      onSelect={(value) => onSelect(value === ALL_SITES ? null : value)}
    />
  );
}

const ALL_CONTRACTORS = 'all';

/**
 * The same kind of filter for contractors. It draws nothing for an
 * organisation that has no contractors.
 */
export function ContractorFilter({ selected, onSelect }: SiteFilterProps) {
  const { data: contractors } = useAsyncData(fetchContractors);

  if (!contractors || contractors.length === 0) {
    return null;
  }

  return (
    <ChipGroup
      options={[
        { value: ALL_CONTRACTORS, label: 'Everyone' },
        ...contractors.map((contractor) => ({ value: contractor.id, label: contractor.name })),
      ]}
      selected={selected ?? ALL_CONTRACTORS}
      onSelect={(value) => onSelect(value === ALL_CONTRACTORS ? null : value)}
    />
  );
}
