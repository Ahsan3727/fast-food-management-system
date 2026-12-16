import { EmptyState as SharedEmptyState } from '@fastfood/ui';
import type { IconName } from '@fastfood/ui';

interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState(props: EmptyStateProps) {
  return <SharedEmptyState {...props} />;
}