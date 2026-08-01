import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui';
import { ReportEmptyState } from './ReportEmptyState';

export type ReportChartDatum = Record<string, unknown>;

export function ReportChartCard({
  title,
  description,
  data,
  dataKey,
  nameKey,
  type = 'bar',
  height = 280,
  color = 'var(--accent)',
  emptyMessage,
}: {
  title: string;
  description?: string;
  data: ReportChartDatum[];
  dataKey: string;
  nameKey: string;
  type?: 'bar' | 'line';
  height?: number;
  color?: string;
  emptyMessage: string;
}) {
  const { i18n } = useTranslation();
  const isRtl = i18n.language === 'ar';

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4">
        <div className="text-base font-extrabold tracking-tight">{title}</div>
        {description ? (
          <div className="mt-1 text-xs font-medium text-(--text-muted)">
            {description}
          </div>
        ) : null}
      </div>
      {!data.length ? (
        <ReportEmptyState message={emptyMessage} />
      ) : (
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            {type === 'line' ? (
              <LineChart data={data}>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--border-soft)"
                  strokeDasharray="4 6"
                />
                <XAxis
                  dataKey={nameKey}
                  stroke="var(--text-muted)"
                  tickLine={false}
                  axisLine={false}
                  reversed={isRtl}
                  tick={{ fontSize: 10, fontWeight: 600 }}
                  minTickGap={16}
                />
                <YAxis
                  stroke="var(--text-muted)"
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  orientation={isRtl ? 'right' : 'left'}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ stroke: 'var(--accent)', strokeWidth: 1 }}
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 16,
                    boxShadow: 'var(--shadow-card)',
                  }}
                  labelStyle={{ color: 'var(--text)', fontWeight: 800 }}
                />
                <Line
                  type="monotone"
                  dataKey={dataKey}
                  stroke={color}
                  strokeWidth={2.5}
                  dot={false}
                />
              </LineChart>
            ) : (
              <BarChart data={data} barCategoryGap="34%">
                <CartesianGrid
                  vertical={false}
                  stroke="var(--border-soft)"
                  strokeDasharray="4 6"
                />
                <XAxis
                  dataKey={nameKey}
                  stroke="var(--text-muted)"
                  tickLine={false}
                  axisLine={false}
                  reversed={isRtl}
                  tick={{ fontSize: 10, fontWeight: 600 }}
                  minTickGap={16}
                />
                <YAxis
                  stroke="var(--text-muted)"
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  orientation={isRtl ? 'right' : 'left'}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--accent-soft)', radius: 10 }}
                  contentStyle={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 16,
                    boxShadow: 'var(--shadow-card)',
                  }}
                  labelStyle={{ color: 'var(--text)', fontWeight: 800 }}
                />
                <Bar dataKey={dataKey} fill={color} radius={[10, 10, 3, 3]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
