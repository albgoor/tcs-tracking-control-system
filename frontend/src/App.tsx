import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { useTranslation } from 'react-i18next';
import { AuthProvider } from '@/contexts/AuthContext';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AppLayout } from '@/layouts/AppLayout';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { UsersPage } from '@/pages/UsersPage';
import { CompaniesPage } from '@/pages/CompaniesPage';
import { VehiclesPage } from '@/pages/VehiclesPage';
import { VehicleDetailPage } from '@/pages/VehicleDetailPage';
import { TransportRequestsPage } from '@/pages/TransportRequestsPage';
import { TransportRequestDetailPage } from '@/pages/TransportRequestDetailPage';
import { QueueBoardPage } from '@/pages/QueueBoardPage';
import { QueueDepthPage } from '@/pages/QueueDepthPage';
import { QueueOperationsBoardPage } from '@/pages/QueueOperationsBoardPage';
import { QueueOperationsDashboardPage } from '@/pages/QueueOperationsDashboardPage';
import { QueueArchivePage } from '@/pages/QueueArchivePage';
import { QueueStatisticsPage } from '@/pages/QueueStatisticsPage';
import { ObjectionsPage } from '@/pages/ObjectionsPage';
import { AllocationPage } from '@/pages/AllocationPage';
import { AllocationDashboardPage } from '@/pages/AllocationDashboardPage';
import { PermitsDashboardPage } from '@/pages/PermitsDashboardPage';
import { PermitDetailPage } from '@/pages/PermitDetailPage';
import { DocumentsDashboardPage } from '@/pages/DocumentsDashboardPage';
import { DocumentDetailPage } from '@/pages/DocumentDetailPage';
import { CompanyWorkspacePage } from '@/pages/CompanyWorkspacePage';
import { DriverWorkspacePage } from '@/pages/DriverWorkspacePage';
import { IndividualWorkspacePage } from '@/pages/IndividualWorkspacePage';
import { ReportsPage } from '@/pages/ReportsPage';
import { OperationsTimelinePage } from '@/pages/OperationsTimelinePage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});

function LocalizedToaster() {
  const { i18n } = useTranslation();
  return (
    <Toaster
      richColors
      position={i18n.language === 'en' ? 'top-right' : 'top-left'}
      dir={i18n.language === 'en' ? 'ltr' : 'rtl'}
    />
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route index element={<DashboardPage />} />
                <Route element={<ProtectedRoute roles={['TRANSPORT_COMPANY']} />}>
                  <Route path="company-workspace" element={<CompanyWorkspacePage />} />
                </Route>
                <Route element={<ProtectedRoute roles={['DRIVER']} />}>
                  <Route path="driver-workspace" element={<DriverWorkspacePage />} />
                </Route>
                <Route element={<ProtectedRoute roles={['INDIVIDUAL_CARRIER']} />}>
                  <Route path="individual-workspace" element={<IndividualWorkspacePage />} />
                </Route>
                <Route element={<ProtectedRoute roles={['ADMIN']} />}>
                  <Route path="users" element={<UsersPage />} />
                </Route>
                <Route path="companies" element={<CompaniesPage />} />
                <Route path="vehicles" element={<VehiclesPage />} />
                <Route path="vehicles/:id" element={<VehicleDetailPage />} />
                <Route
                  path="transport-requests"
                  element={<TransportRequestsPage />}
                />
                <Route
                  path="transport-requests/:id"
                  element={<TransportRequestDetailPage />}
                />
                <Route
                  element={
                    <ProtectedRoute
                      roles={[
                        'ADMIN',
                        'SUPERVISOR',
                        'LOGISTICS_OPERATOR',
                      ]}
                    />
                  }
                >
                  <Route path="allocation" element={<AllocationPage />} />
                  <Route
                    path="allocation/dashboard"
                    element={<AllocationDashboardPage />}
                  />
                  <Route
                    path="allocation/:requestId"
                    element={<AllocationPage />}
                  />
                </Route>
                <Route
                  element={
                    <ProtectedRoute
                      roles={['ADMIN', 'CONTROLLER', 'SUPERVISOR']}
                    />
                  }
                >
                  <Route path="permits" element={<PermitsDashboardPage />} />
                  <Route path="permits/:id" element={<PermitDetailPage />} />
                </Route>
                <Route element={<ProtectedRoute roles={['ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR']} />}>
                  <Route path="documents" element={<DocumentsDashboardPage />} />
                  <Route path="documents/:id" element={<DocumentDetailPage />} />
                </Route>
                <Route
                  element={<ProtectedRoute roles={['ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR']} />}
                >
                  <Route path="queue/depth" element={<QueueDepthPage />} />
                  <Route
                    path="queue/operations/dashboard"
                    element={<QueueOperationsDashboardPage />}
                  />
                  <Route
                    path="queue/operations/archive"
                    element={<QueueArchivePage />}
                  />
                  <Route
                    path="queue/operations/statistics"
                    element={<QueueStatisticsPage />}
                  />
                </Route>
                <Route
                  element={
                    <ProtectedRoute
                      roles={[
                        'ADMIN',
                        'SUPERVISOR',
                        'LOGISTICS_OPERATOR',
                        'TRANSPORT_COMPANY',
                        'INDIVIDUAL_CARRIER',
                      ]}
                    />
                  }
                >
                  <Route
                    path="queue/operations"
                    element={<QueueOperationsBoardPage />}
                  />
                </Route>
                <Route
                  element={
                    <ProtectedRoute
                      roles={[
                        'ADMIN',
                        'SUPERVISOR',
                        'LOGISTICS_OPERATOR',
                        'INDIVIDUAL_CARRIER',
                      ]}
                    />
                  }
                >
                  <Route path="queue" element={<QueueBoardPage />} />
                  <Route path="queue/:requestId" element={<QueueBoardPage />} />
                </Route>
                <Route path="objections" element={<ObjectionsPage />} />
                <Route
                  element={
                    <ProtectedRoute
                      roles={[
                        'ADMIN',
                        'SUPERVISOR',
                        'CONTROLLER',
                        'LOGISTICS_OPERATOR',
                        'TRANSPORT_COMPANY',
                        'DRIVER',
                        'INDIVIDUAL_CARRIER',
                      ]}
                    />
                  }
                >
                  <Route path="reports" element={<ReportsPage />} />
                </Route>
                <Route
                  element={
                    <ProtectedRoute
                      roles={[
                        'ADMIN',
                        'SUPERVISOR',
                        'CONTROLLER',
                        'LOGISTICS_OPERATOR',
                        'TRANSPORT_COMPANY',
                        'INDIVIDUAL_CARRIER',
                      ]}
                    />
                  }
                >
                  <Route path="operations-timeline" element={<OperationsTimelinePage />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <LocalizedToaster />
      </AuthProvider>
    </QueryClientProvider>
  );
}
