import {
  Database,
  FileText,
  Globe,
  Link2,
  StickyNote,
  type LucideIcon,
} from 'lucide-react';

import type { SourceGroup } from '~/utils/chatSources';

/** Icon for each kind of source, in chips, their cards and the Sources list. */
export const SOURCE_GROUP_ICON: Record<SourceGroup, LucideIcon> = {
  notes: StickyNote,
  external: Globe,
  seismic: FileText,
  internal: Database,
  other: Link2,
};
