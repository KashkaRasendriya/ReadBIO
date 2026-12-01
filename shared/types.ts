export interface ImageEntry {
  src: string;
  thumbSrc?: string;
  alt?: string;
}

export interface LinkItem {
  label?: string;
  url: string;
}

export type CategoryLayout = 'timeline' | 'list' | 'certification' | 'skill' | 'project';

export type CustomFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'period'
  | 'url'
  | 'slider'
  | 'tags';

export type CustomFieldPlacement = 'left' | 'inline' | 'badge' | 'body' | 'bar';

export interface CustomFieldDef {
  key: string;
  label: string;
  type: CustomFieldType;
  placeholder?: string;
  required?: boolean;
  placement?: CustomFieldPlacement;
  showLabelOnSite?: boolean;
}

export interface AuthorInfo {
  name: string;
  headline: string;
  location: string;
  pronouns: string;
  avatar: string;
}

export interface SeoConfig {
  title: string;
  description: string;
  type: string;
  twitterCreator: string;
  robots: string;
  keywords?: string;
  canonicalUrl?: string;
}

export interface SiteConfig {
  author: AuthorInfo;
  seo: SeoConfig;
}

export type BuiltinSectionId = 'about' | 'links' | 'talks' | 'awards' | 'jobs' | 'edu';

export interface CategorySection {
  id: string;
  label: string;
  kind: 'builtin' | 'custom';
  visible: boolean;
  layout?: CategoryLayout;
  titleLabel?: string;
  fields?: CustomFieldDef[];
  enableBody?: boolean;
  bodyLabel?: string;
  enableLinks?: boolean;
  enableImages?: boolean;
  imagesDisplay?: 'gallery' | 'icon';
}

export interface CategoriesConfig {
  sections: CategorySection[];
  itemOrders?: Record<string, string[]>;
}

export type CollectionKey =
  | 'links'
  | 'talks'
  | 'awards'
  | 'jobs'
  | 'edu'
  | 'posts'
  | 'custom';

export const COLLECTION_KEYS: readonly CollectionKey[] = [
  'links',
  'talks',
  'awards',
  'jobs',
  'edu',
  'posts',
  'custom',
] as const;

export interface ContentItemRecord {
  id: string;
  collection: CollectionKey;
  category?: string;
  frontmatter: Record<string, any>;
  body: string;
}

export interface AboutRecord {
  frontmatter: Record<string, any>;
  body: string;
}

export interface PortfolioBundle {
  revision: number;
  site: SiteConfig;
  categories: CategoriesConfig;
  about: AboutRecord;
  items: Record<CollectionKey, ContentItemRecord[]>;
}

export interface ResolvedCategorySchema {
  layout: CategoryLayout;
  titleLabel: string;
  fields: CustomFieldDef[];
  enableBody: boolean;
  bodyLabel: string;
  enableLinks: boolean;
  enableImages: boolean;
  imagesDisplay: 'gallery' | 'icon';
}

export interface CategoryPreset {
  id: CategoryLayout | 'blank';
  label: string;
  description: string;
  layout: CategoryLayout;
  titleLabel: string;
  fields: CustomFieldDef[];
  enableBody: boolean;
  bodyLabel: string;
  enableLinks: boolean;
  enableImages: boolean;
  imagesDisplay: 'gallery' | 'icon';
}

export interface AuthStatusResponse {
  pinConfigured: boolean;
  pinSource: 'env' | 'file' | 'blob' | 'none';
  canInteractiveSetup: boolean;
  setupBlockedReason?: 'remote_host' | 'readonly_filesystem' | null;
  storageMode: 'local' | 'blob' | 'unconfigured';
  storageConfigured: boolean;
  authenticated: boolean;
}

export interface PinCheckResult {
  valid: boolean;
  score: number; // 0-4
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  checks: {
    minLength: boolean;
    maxLength: boolean;
    hasLowercase: boolean;
    hasUppercase: boolean;
    hasDigit: boolean;
    notCommon: boolean;
  };
  error?: string;
}
