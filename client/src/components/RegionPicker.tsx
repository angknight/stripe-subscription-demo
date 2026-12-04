/** Dropdown to choose the region, which sets the currency (and so the local payment methods). */
import { REGIONS, type Region } from '../config/regions';

interface Props {
  value: Region;
  onChange: (region: Region) => void;
}

export default function RegionPicker({ value, onChange }: Props) {
  return (
    <label className="region-picker">
      <span>Region</span>
      <select
        value={value.currency}
        onChange={(e) => onChange(REGIONS.find((region) => region.currency === e.target.value)!)}
      >
        {REGIONS.map((region) => (
          <option key={region.currency} value={region.currency}>
            {region.flag} {region.label} ({region.currency.toUpperCase()})
          </option>
        ))}
      </select>
    </label>
  );
}
