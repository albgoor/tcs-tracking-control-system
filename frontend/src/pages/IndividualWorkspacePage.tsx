import { useTranslation } from 'react-i18next';
import { individualWorkspaceApi } from '@/services/endpoints';
import { WorkspaceLinkActions, WorkspacePage } from './WorkspacePage';

export function IndividualWorkspacePage() {
  const { t } = useTranslation();
  return (
    <WorkspacePage
      title={t('nav.individualWorkspace')}
      description={t('workspace.individualDescription')}
      api={individualWorkspaceApi}
      actions={<WorkspaceLinkActions caseLink queueLink />}
      tabs={[
        { key: 'profile', apiKey: 'workspace', label: t('workspace.profile') },
        { key: 'vehicles', apiKey: 'vehicles', label: t('workspace.vehicles') },
        { key: 'cases', apiKey: 'cases', label: t('workspace.cases') },
        { key: 'queue', apiKey: 'queue', label: t('workspace.queue') },
        { key: 'permits', apiKey: 'permits', label: t('workspace.permits') },
        { key: 'documents', apiKey: 'documents', label: t('workspace.documents') },
        { key: 'history', apiKey: 'history', label: t('workspace.history') },
      ]}
    />
  );
}
