import { OrganizationDocumentsSettings } from '~/components/documents/DocumentsPanel';
import { AccessDeniedPanel } from '~/views/Settings';
import { SCHEDULING_ADMIN_ROLE, useIsSchedulingAdmin } from '~/utils/adminRole';

/** Settings → Documents: administrators manage organization documents. */
export function DocumentsSettingsTab() {
  const isAdmin = useIsSchedulingAdmin();
  if (isAdmin === false) {
    return <AccessDeniedPanel role={SCHEDULING_ADMIN_ROLE} />;
  }
  return <OrganizationDocumentsSettings />;
}
