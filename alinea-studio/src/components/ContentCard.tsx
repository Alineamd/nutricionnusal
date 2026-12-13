import { forwardRef, type HTMLAttributes } from 'react';
import { Link } from 'react-router';
import { MessageSquare, Paperclip } from 'lucide-react';
import type { ContentListItem, Profile, Workspace } from '@/lib/types';
import { dayAndTime, isPast } from '@/lib/dates';
import { Avatar, ClientTag, FormatIcon, FormatTag, StatusDot } from './ui';

export function CoverThumb({ item, url, className = 'cc-thumb' }: { item: ContentListItem; url?: string; className?: string }) {
  return (
    <span className={className} aria-hidden="true">
      {item.cover && url ? (
        item.cover.mime_type?.startsWith('video/') ? (
          <video src={`${url}#t=0.5`} muted preload="metadata" playsInline />
        ) : (
          <img src={url} alt="" loading="lazy" decoding="async" />
        )
      ) : (
        <FormatIcon format={item.format} size={20} />
      )}
    </span>
  );
}

interface CardProps extends HTMLAttributes<HTMLAnchorElement> {
  item: ContentListItem;
  to: string;
  workspace?: Workspace;
  assignee?: Profile;
  coverUrl?: string;
  showClient?: boolean;
  showStatus?: boolean;
  className?: string;
}

export const ContentCard = forwardRef<HTMLAnchorElement, CardProps>(function ContentCard(
  { item, to, workspace, assignee, coverUrl, showClient, showStatus, className = '', ...rest },
  ref,
) {
  const late = isPast(item.scheduled_date) && item.status !== 'publicado';
  return (
    <Link ref={ref} to={to} className={`content-card ${className}`} {...rest}>
      <div className="cc-top">
        {showStatus && <StatusDot status={item.status} />}
        {showClient ? <ClientTag workspace={workspace} short /> : <FormatTag format={item.format} />}
        {showClient && (
          <span className="spacer" style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <FormatTag format={item.format} />
          </span>
        )}
      </div>
      <div className="cc-body">
        <span className="cc-title">{item.title}</span>
        <CoverThumb item={item} url={coverUrl} />
      </div>
      <div className="cc-meta">
        <span className={`mono${late ? ' late' : ''}`} title={late ? 'Fecha pasada sin publicar' : undefined}>
          {dayAndTime(item.scheduled_date, item.scheduled_time)}
        </span>
        {item.comment_count > 0 && (
          <span title={`${item.comment_count} comentarios`}>
            <MessageSquare size={13} aria-hidden="true" />
            <span className="mono">{item.comment_count}</span>
            <span className="sr-only">comentarios</span>
          </span>
        )}
        {item.asset_count > 0 && (
          <span title={`${item.asset_count} archivos o enlaces`}>
            <Paperclip size={13} aria-hidden="true" />
            <span className="mono">{item.asset_count}</span>
            <span className="sr-only">materiales</span>
          </span>
        )}
        <span className="spacer" />
        {assignee && <Avatar profile={assignee} size="sm" />}
      </div>
    </Link>
  );
});
