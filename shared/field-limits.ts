import type { CustomFieldDef } from './types.js';

/**
 * Centralized, proportional character limits for every form field across
 * Onboarding, Auth, Admin Dashboard, Category Configurator, Item Editor, and Backend API.
 */
export const FIELD_LIMITS = {
  // Authentication & Onboarding
  pin: 128,

  // Profile & SEO
  authorName: 100,
  authorHeadline: 160,
  authorLocation: 80,
  authorPronouns: 30,
  seoDescription: 160,
  aboutBody: 3000,

  // Categories & Sections
  categoryName: 60,
  categorySlug: 50,
  categoryTitleLabel: 50,
  categoryBodyLabel: 60,
  customFieldLabel: 50,
  customFieldPlaceholder: 100,

  // Dashboard Search
  searchQuery: 80,

  // Item Editor - Contact Links Collection
  contactLabel: 40,
  contactName: 80,
  contactUrl: 300,

  // Item Editor - Shared Fields
  itemTitle: 120,
  itemYear: 40,
  itemPeriod: 40,
  itemEvent: 100,
  itemCompany: 100,
  itemLocation: 80,
  itemToYear: 40,

  // Item Editor - Posts (Writing)
  postSeoKeywords: 160,
  postSeoDescription: 200,
  postBody: 25000,
  itemBody: 3000,

  // Item Editor - Nested Links & Images
  linkRowLabel: 40,
  linkRowUrl: 300,
  imageAlt: 160,
  imageSrcUrl: 500,

  // Item Editor - Dynamic Custom Fields
  customLeftText: 40,
  customCredentialId: 60,
  customText: 100,
  customTextarea: 1000,
  customUrl: 300,
  customTags: 200,
  customNumber: 16,
} as const;

/**
 * Computes the proportional maxLength for a dynamic Custom Category field
 * based on its input type, semantic key, and homepage placement.
 */
export function getCustomFieldMaxLength(field: Pick<CustomFieldDef, 'key' | 'type' | 'placement'>): number {
  if (field.type === 'textarea') return FIELD_LIMITS.customTextarea;
  if (field.type === 'url') return FIELD_LIMITS.customUrl;
  if (field.type === 'tags') return FIELD_LIMITS.customTags;
  if (field.type === 'number') return FIELD_LIMITS.customNumber;
  if (field.type === 'date') return 10;
  if (field.type === 'period') return FIELD_LIMITS.itemPeriod;
  if (field.type === 'slider') return 3;

  // Text fields: proportion depends on homepage column & semantic meaning
  if (field.key === 'credentialId') return FIELD_LIMITS.customCredentialId;
  if (field.key === 'location') return FIELD_LIMITS.itemLocation;
  if (field.placement === 'left') return FIELD_LIMITS.customLeftText;
  return FIELD_LIMITS.customText;
}

/**
 * Trims a value and validates it does not exceed maxLength.
 * Returns null if valid, or a user-facing error message if too long.
 */
export function validateFieldMaxLength(
  label: string,
  value: string,
  max: number
): string | null {
  if (value.length > max) {
    return `${label} cannot exceed ${max} characters (currently ${value.length}).`;
  }
  return null;
}
