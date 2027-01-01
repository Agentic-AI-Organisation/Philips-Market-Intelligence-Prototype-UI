import { OrganizationDocumentsSettings } from '~/components/documents/DocumentsPanel';
import { AccessDeniedPanel } from '~/views/Settings';
import {
  SCHEDULING_ADMIN_ROLE,
  SUPER_USER_ROLE,
  useIsDocumentsAdmin,
} from '~/utils/adminRole';

/**
 * Settings → Documents: administrators and super users manage organization
 * documents.
 */
export function DocumentsSettingsTab() {
  const isAdmin = useIsDocumentsAdmin();
  if (isAdmin === false) {
    return (
      <AccessDeniedPanel
        role={`${SCHEDULING_ADMIN_ROLE} or ${SUPER_USER_ROLE}`}
      />
    );
  }
  return <OrganizationDocumentsSettings />;
}
