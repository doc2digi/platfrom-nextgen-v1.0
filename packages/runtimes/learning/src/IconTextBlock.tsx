import { BookOpen, Clock3, Database, FlaskConical, Lightbulb, ListChecks, Network, Sparkles } from 'lucide-react';
import { StudioMarkdown } from './StudioMarkdown';
import './iconTextBlock.css';

export const cardIcons = {
  clock: { label: 'Clock', Icon: Clock3, color: 'blue' },
  database: { label: 'Database', Icon: Database, color: 'teal' },
  book: { label: 'Book', Icon: BookOpen, color: 'blue' },
  idea: { label: 'Lightbulb', Icon: Lightbulb, color: 'gold' },
  checklist: { label: 'Checklist', Icon: ListChecks, color: 'teal' },
  network: { label: 'Network', Icon: Network, color: 'purple' },
  experiment: { label: 'Flask', Icon: FlaskConical, color: 'teal' },
  sparkles: { label: 'Sparkles', Icon: Sparkles, color: 'purple' },
};

export function CardIcon({ name }: { name: string }) {
  const { Icon, color } = Object.hasOwn(cardIcons, name) ? cardIcons[name as keyof typeof cardIcons] : cardIcons.idea;
  return <Icon size={19} className="cv-icon-card-icon" data-color={color} aria-hidden="true"/>;
}

export function IconTextBlock({ fields }: { fields: Record<string, string> }) {
  return <div className="cv-icon-card">
    <CardIcon name={fields.icon}/>
    {fields.title && <h3>{fields.title}</h3>}
    {fields.subtitle && <p className="cv-icon-card-subtitle">{fields.subtitle}</p>}
    {fields.body && <div className={'cv-icon-card-body' + (fields.subtitle ? ' has-divider' : '')}>
      <StudioMarkdown>{fields.body}</StudioMarkdown>
    </div>}
  </div>;
}
