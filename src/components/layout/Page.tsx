import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import clsx from 'clsx';
import { IconButton } from '@/components/ui/Button';

interface PageProps {
  title: string;
  /** Shown instead of the title in the header on small screens (e.g. a back target). */
  back?: string | true;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  /** Hide the large title (the header still names the page for screen readers). */
  compactTitle?: boolean;
  subtitle?: ReactNode;
}

export function Page({ title, back, actions, children, wide, compactTitle, subtitle }: PageProps) {
  const navigate = useNavigate();
  useEffect(() => {
    document.title = `${title} | IRONLOG`;
  }, [title]);
  return (
    <div className={clsx('mx-auto w-full px-4 sm:px-6 lg:px-10', wide ? 'max-w-6xl' : 'max-w-3xl')}>
      <header className="sticky top-0 z-20 -mx-4 sm:-mx-6 lg:-mx-10 mb-2 flex h-14 items-center gap-1 bg-bg/90 px-2 sm:px-4 lg:px-8 backdrop-blur safe-top box-content">
        {back && (
          <IconButton label="Back" onClick={() => (back === true ? navigate(-1) : navigate(back))}>
            <ChevronLeft size={24} />
          </IconButton>
        )}
        <p className={clsx('flex-1 min-w-0 truncate font-display text-lg font-semibold', !back && 'pl-2', !compactTitle && 'invisible')} aria-hidden="true">
          {title}
        </p>
        <div className="flex items-center gap-1">{actions}</div>
      </header>
      {!compactTitle && (
        <div className="mb-5">
          <h1 className="text-[34px] sm:text-[40px] leading-none">{title}</h1>
          {subtitle && <div className="mt-2 text-muted">{subtitle}</div>}
        </div>
      )}
      {compactTitle && <h1 className="sr-only">{title}</h1>}
      <div className="pb-10">{children}</div>
    </div>
  );
}

export function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('mb-8', className)}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 className="text-[22px]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
