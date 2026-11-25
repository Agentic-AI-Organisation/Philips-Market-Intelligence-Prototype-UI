import { humanize } from '~/api/client';

export function areaLabel(name: string | undefined, fallback: string) {
  return name ? humanize(name) : fallback;
}
