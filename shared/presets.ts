import type {
  CategoryLayout,
  CategoryPreset,
  CategorySection,
  ResolvedCategorySchema,
} from './types.js';

export const STANDARD_CUSTOM_FIELD_KEYS = new Set([
  'meta',
  'subtitle',
  'location',
  'issuer',
  'issueDate',
  'expiryDate',
  'credentialId',
  'skillGroup',
  'proficiency',
  'role',
  'techStack',
]);

export const CATEGORY_PRESETS: CategoryPreset[] = [
  {
    id: 'timeline',
    label: 'Timeline & Gallery',
    description: 'Left period, subtitle, location & photos',
    layout: 'timeline',
    titleLabel: 'Title',
    fields: [
      { key: 'meta', label: 'Date / Period', type: 'period', placeholder: 'e.g. 12 Jan 2025 - 20 Dec 2025', placement: 'left' },
      { key: 'subtitle', label: 'Organization / Subtitle', type: 'text', placeholder: 'Organization / Publisher', placement: 'inline' },
      { key: 'location', label: 'Location', type: 'text', placeholder: 'City / Remote', placement: 'inline' },
    ],
    enableBody: true,
    bodyLabel: 'Description (Markdown)',
    enableLinks: true,
    enableImages: true,
    imagesDisplay: 'gallery',
  },
  {
    id: 'project',
    label: 'Project & Tech Stack',
    description: 'Period, role, tech tags & screenshot gallery',
    layout: 'project',
    titleLabel: 'Project Name',
    fields: [
      { key: 'meta', label: 'Date / Period', type: 'period', placeholder: 'e.g. Jan 2025 - Present', placement: 'left' },
      { key: 'role', label: 'Role', type: 'text', placeholder: 'Lead Developer / Solo Builder', placement: 'inline' },
      { key: 'techStack', label: 'Tech Stack', type: 'tags', placeholder: 'TypeScript, React, Tailwind', placement: 'badge' },
    ],
    enableBody: true,
    bodyLabel: 'Description (Markdown)',
    enableLinks: true,
    enableImages: true,
    imagesDisplay: 'gallery',
  },
  {
    id: 'certification',
    label: 'Certification & Course',
    description: 'Compact row with issuer, ID & certificate icon',
    layout: 'certification',
    titleLabel: 'Certificate / Course Name',
    fields: [
      { key: 'issuer', label: 'Issuer / Institution', type: 'text', placeholder: 'e.g. Coursera / AWS / CompTIA', required: true, placement: 'inline' },
      { key: 'issueDate', label: 'Issue Date', type: 'text', placeholder: 'e.g. 12 Jan 2025 or Nov 2025', placement: 'left' },
      { key: 'expiryDate', label: 'Expiry Date', type: 'text', placeholder: 'e.g. Nov 2028 or No Expiry', placement: 'left' },
      { key: 'credentialId', label: 'Credential ID', type: 'text', placeholder: 'e.g. CERT-98234', placement: 'inline', showLabelOnSite: true },
    ],
    enableBody: true,
    bodyLabel: 'Notes (Optional)',
    enableLinks: true,
    enableImages: true,
    imagesDisplay: 'icon',
  },
  {
    id: 'skill',
    label: 'Skill / Level',
    description: 'Group label with 1-100% slider bar',
    layout: 'skill',
    titleLabel: 'Skill / Language Name',
    fields: [
      { key: 'skillGroup', label: 'Group / Category', type: 'text', placeholder: 'e.g. Frontend / Security', placement: 'left' },
      { key: 'proficiency', label: 'Proficiency Level', type: 'slider', placement: 'bar' },
    ],
    enableBody: true,
    bodyLabel: 'Additional Notes (Optional)',
    enableLinks: true,
    enableImages: false,
    imagesDisplay: 'gallery',
  },
  {
    id: 'list',
    label: 'Compact List',
    description: 'Tight rows without gallery clutter',
    layout: 'list',
    titleLabel: 'Title',
    fields: [
      { key: 'meta', label: 'Date / Left Label', type: 'text', placeholder: 'e.g. 12 Jan 2025 or 2025', placement: 'left' },
      { key: 'subtitle', label: 'Subtitle / Detail', type: 'text', placeholder: 'Detail...', placement: 'inline' },
      { key: 'location', label: 'Location', type: 'text', placeholder: 'City / Remote', placement: 'inline' },
    ],
    enableBody: true,
    bodyLabel: 'Notes (Markdown)',
    enableLinks: true,
    enableImages: false,
    imagesDisplay: 'gallery',
  },
  {
    id: 'blank',
    label: 'Custom Blank',
    description: 'Start from scratch & pick every field yourself',
    layout: 'timeline',
    titleLabel: 'Title',
    fields: [],
    enableBody: true,
    bodyLabel: 'Description (Markdown)',
    enableLinks: true,
    enableImages: false,
    imagesDisplay: 'gallery',
  },
];

export function getResolvedCategorySchema(
  section?: Partial<CategorySection>
): ResolvedCategorySchema {
  const layout = (section?.layout || 'timeline') as CategoryLayout;
  const preset = CATEGORY_PRESETS.find((p) => p.id === layout) || CATEGORY_PRESETS[0];

  return {
    layout,
    titleLabel: section?.titleLabel?.trim() || preset.titleLabel,
    fields: Array.isArray(section?.fields)
      ? section.fields.map((f) => ({ ...f }))
      : preset.fields.map((f) => ({ ...f })),
    enableBody: section?.enableBody !== undefined ? section.enableBody : preset.enableBody,
    bodyLabel: section?.bodyLabel?.trim() || preset.bodyLabel,
    enableLinks: section?.enableLinks !== undefined ? section.enableLinks : preset.enableLinks,
    enableImages: section?.enableImages !== undefined ? section.enableImages : preset.enableImages,
    imagesDisplay: section?.imagesDisplay || preset.imagesDisplay,
  };
}

export function readEntryFieldValue(
  frontmatter: Record<string, any> | undefined,
  key: string
): any {
  if (!frontmatter) return undefined;
  if (frontmatter[key] !== undefined && frontmatter[key] !== '') {
    return frontmatter[key];
  }
  if (frontmatter.customFields && typeof frontmatter.customFields === 'object') {
    const val = frontmatter.customFields[key];
    if (val !== undefined && val !== '') return val;
  }
  return undefined;
}

export function slugify(input: string): string {
  return (
    String(input || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || `item-${Date.now()}`
  );
}

export function applyItemOrder<T extends { id: string }>(
  items: T[],
  orderList?: string[]
): T[] {
  if (!orderList || orderList.length === 0) return [...items];
  const orderMap = new Map<string, number>();
  orderList.forEach((id, idx) => {
    orderMap.set(id.toLowerCase(), idx);
  });

  return items
    .map((item, originalIdx) => ({
      item,
      originalIdx,
      rank: orderMap.get(item.id.toLowerCase()),
    }))
    .sort((a, b) => {
      if (a.rank !== undefined && b.rank !== undefined) return a.rank - b.rank;
      if (a.rank !== undefined) return -1;
      if (b.rank !== undefined) return 1;
      return a.originalIdx - b.originalIdx;
    })
    .map((entry) => entry.item);
}
