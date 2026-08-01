import { useTranslation } from 'react-i18next';
import { companyWorkspaceApi } from '@/services/endpoints';
import { WorkspacePage } from './WorkspacePage';

export function CompanyWorkspacePage() {
  const { t } = useTranslation();
  return (
    <WorkspacePage
      title={t('nav.companyWorkspace')}
      description={t('workspace.companyDescription')}
      api={companyWorkspaceApi}
      tabs={[
        { key: 'overview', apiKey: 'workspace', label: t('workspace.overview') },
        { key: 'drivers', apiKey: 'drivers', label: t('workspace.drivers') },
        { key: 'vehicles', apiKey: 'vehicles', label: t('workspace.vehicles') },
        { key: 'cases', apiKey: 'cases', label: t('workspace.cases') },
        { key: 'permits', apiKey: 'permits', label: t('workspace.permits') },
        { key: 'documents', apiKey: 'documents', label: t('workspace.documents') },
        { key: 'history', apiKey: 'history', label: t('workspace.history') },
      ]}
    />
  );
}
