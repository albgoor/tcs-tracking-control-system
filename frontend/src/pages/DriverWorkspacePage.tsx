import { useTranslation } from 'react-i18next';
import { driverWorkspaceApi } from '@/services/endpoints';
import { WorkspacePage } from './WorkspacePage';

export function DriverWorkspacePage() {
  const { t } = useTranslation();
  return (
    <WorkspacePage
      title={t('nav.driverWorkspace')}
      description={t('workspace.driverDescription')}
      api={driverWorkspaceApi}
      tabs={[
        { key: 'profile', apiKey: 'workspace', label: t('workspace.profile') },
        { key: 'assignment', apiKey: 'assignments', label: t('workspace.currentAssignment') },
        { key: 'permits', apiKey: 'permits', label: t('workspace.permits') },
        { key: 'documents', apiKey: 'documents', label: t('workspace.documents') },
        { key: 'history', apiKey: 'history', label: t('workspace.history') },
      ]}
    />
  );
}
