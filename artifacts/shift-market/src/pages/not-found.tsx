import { FileQuestion, LayoutDashboard } from 'lucide-react';
import { Link } from 'wouter';
import { useI18n } from '@/lib/i18n';
import { EmptyState } from '@/components/common';
import { Card } from '@/components/ui';

/** A missing page is not an error the person made worse: a calm empty state with the way back, no red. */
export default function NotFound() {
  const { t } = useI18n();
  return (
    <main className="page">
      <Card padding="none">
        <EmptyState
          label="page"
          icon={<FileQuestion size={24} aria-hidden />}
          title={t('Страница не найдена')}
          hint={t('Проверьте адрес или вернитесь к нужному разделу.')}
          action={<Link href="/overview" className="rf-button rf-button--secondary"><span aria-hidden className="rf-button__icon"><LayoutDashboard /></span>{t('Обзор')}</Link>}
        />
      </Card>
    </main>
  );
}
