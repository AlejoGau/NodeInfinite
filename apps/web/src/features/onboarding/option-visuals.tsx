import type { CurrentTool, Industry, Priority, TeamSize } from '@nodeinfinite/contracts';
import {
  Briefcase,
  Building,
  Building2,
  CalendarClock,
  CalendarDays,
  Database,
  Factory,
  GraduationCap,
  Headset,
  HeartPulse,
  ListChecks,
  Mail,
  MessageCircle,
  NotebookPen,
  Package,
  Plus,
  Receipt,
  Scissors,
  Sheet,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  User,
  Users,
  UsersRound,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';

import type { Hue } from '../../shared/palette';

/** Cada opción tiene su ícono y su tono: se reconoce de un vistazo, no solo por el texto. */
export type OptionVisual = { icon: LucideIcon; hue: Hue };

export const industryVisuals: Record<Industry, OptionVisual> = {
  beauty: { icon: Scissors, hue: 'pink' },
  retail: { icon: ShoppingBag, hue: 'orange' },
  food: { icon: UtensilsCrossed, hue: 'amber' },
  health: { icon: HeartPulse, hue: 'rose' },
  professional_services: { icon: Briefcase, hue: 'sky' },
  education: { icon: GraduationCap, hue: 'violet' },
  manufacturing: { icon: Factory, hue: 'slate' },
  other: { icon: Sparkles, hue: 'teal' },
};

export const teamSizeVisuals: Record<TeamSize, OptionVisual> = {
  solo: { icon: User, hue: 'teal' },
  small: { icon: Users, hue: 'sky' },
  medium: { icon: UsersRound, hue: 'violet' },
  large: { icon: Building, hue: 'indigo' },
  enterprise: { icon: Building2, hue: 'pink' },
};

export const toolVisuals: Record<CurrentTool, OptionVisual> = {
  whatsapp: { icon: MessageCircle, hue: 'emerald' },
  email: { icon: Mail, hue: 'sky' },
  spreadsheets: { icon: Sheet, hue: 'teal' },
  calendar: { icon: CalendarDays, hue: 'violet' },
  management_system: { icon: Database, hue: 'indigo' },
  paper: { icon: NotebookPen, hue: 'amber' },
  other: { icon: Plus, hue: 'slate' },
};

export const priorityVisuals: Record<Priority, OptionVisual> = {
  appointments: { icon: CalendarClock, hue: 'violet' },
  sales: { icon: ShoppingCart, hue: 'orange' },
  customer_service: { icon: Headset, hue: 'sky' },
  billing: { icon: Receipt, hue: 'emerald' },
  inventory: { icon: Package, hue: 'amber' },
  team_tasks: { icon: ListChecks, hue: 'pink' },
  other: { icon: Sparkles, hue: 'teal' },
};
