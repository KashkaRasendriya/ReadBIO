import { Router } from 'express';
import { DEFAULT_AVATAR_PATH } from '../../shared/defaults.js';
import { FIELD_LIMITS, getCustomFieldMaxLength } from '../../shared/field-limits.js';
import { slugify } from '../../shared/presets.js';
import {
  isValidItemId,
  isValidSectionId,
  sanitizeHref,
  sanitizeImagesList,
  sanitizeImageSrc,
  sanitizeLinksList,
} from '../../shared/sanitize.js';
import {
  COLLECTION_KEYS,
  type AuthorInfo,
  type CategoriesConfig,
  type CategoryLayout,
  type CategorySection,
  type CollectionKey,
  type ContentItemRecord,
  type CustomFieldDef,
  type CustomFieldPlacement,
  type CustomFieldType,
  type SeoConfig,
  type SiteConfig,
} from '../../shared/types.js';
import type { AuthStore } from '../auth/auth-store.js';
import { RevisionConflictError, type StorageAdapter } from '../storage/types.js';
import { UploadValidationError, validateBase64ImageUpload } from '../uploads/validator.js';
import { isRequestAuthenticated } from './auth.js';

const VALID_LAYOUTS = new Set<CategoryLayout>([
  'timeline',
  'list',
  'certification',
  'skill',
  'project',
]);

const VALID_FIELD_TYPES = new Set<CustomFieldType>([
  'text',
  'textarea',
  'number',
  'date',
  'period',
  'url',
  'slider',
  'tags',
]);

const VALID_PLACEMENTS = new Set<CustomFieldPlacement>([
  'left',
  'inline',
  'badge',
  'body',
  'bar',
]);

function isCollectionKey(value: unknown): value is CollectionKey {
  return typeof value === 'string' && (COLLECTION_KEYS as readonly string[]).includes(value);
}

function isValidOrderKey(key: string): boolean {
  if (key.startsWith('custom:')) {
    return isValidSectionId(key.slice('custom:'.length));
  }
  return isCollectionKey(key);
}

function stripDangerousKeys(value: unknown, depth = 0): any {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item, depth + 1));
  }
  const clean: Record<string, any> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    clean[key] = stripDangerousKeys(val, depth + 1);
  }
  return clean;
}

function sanitizeCustomFieldsDef(rawFields: unknown): CustomFieldDef[] | undefined {
  if (!Array.isArray(rawFields)) return undefined;
  const out: CustomFieldDef[] = [];
  const seen = new Set<string>();
  for (const f of rawFields) {
    if (!f || typeof f !== 'object') continue;
    const label =
      typeof f.label === 'string' ? f.label.trim().slice(0, FIELD_LIMITS.customFieldLabel) : '';
    const key = typeof f.key === 'string' ? f.key.trim().slice(0, 60) : '';
    if (!label || !key || !/^[a-zA-Z][a-zA-Z0-9_-]{0,59}$/.test(key)) continue;
    if (seen.has(key.toLowerCase())) continue;
    seen.add(key.toLowerCase());

    const type: CustomFieldType = VALID_FIELD_TYPES.has(f.type) ? f.type : 'text';
    const placement: CustomFieldPlacement = VALID_PLACEMENTS.has(f.placement)
      ? f.placement
      : 'inline';

    out.push({
      key,
      label,
      type,
      ...(typeof f.placeholder === 'string' && f.placeholder.trim()
        ? { placeholder: f.placeholder.trim().slice(0, FIELD_LIMITS.customFieldPlaceholder) }
        : {}),
      ...(f.required ? { required: true } : {}),
      placement,
      ...(f.showLabelOnSite ? { showLabelOnSite: true } : {}),
    });
  }
  return out;
}

function sanitizeCategoriesPayload(raw: unknown): CategoriesConfig {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid categories payload.');
  }
  const obj = raw as CategoriesConfig;
  if (!Array.isArray(obj.sections)) {
    throw new Error('Categories sections must be an array.');
  }

  const seenIds = new Set<string>();
  const sections: CategorySection[] = [];

  for (const s of obj.sections) {
    if (!s || typeof s !== 'object') continue;
    const id = typeof s.id === 'string' ? s.id.trim().toLowerCase() : '';
    const label =
      typeof s.label === 'string' ? s.label.trim().slice(0, FIELD_LIMITS.categoryName) : '';
    if (!isValidSectionId(id) || !label || seenIds.has(id)) continue;
    seenIds.add(id);

    const kind = s.kind === 'builtin' ? 'builtin' : 'custom';
    const base: CategorySection = {
      id,
      label,
      kind,
      visible: s.visible !== false,
    };

    if (kind === 'custom') {
      base.layout = VALID_LAYOUTS.has(s.layout as CategoryLayout)
        ? (s.layout as CategoryLayout)
        : 'timeline';
      if (typeof s.titleLabel === 'string' && s.titleLabel.trim()) {
        base.titleLabel = s.titleLabel.trim().slice(0, FIELD_LIMITS.categoryTitleLabel);
      }
      const fields = sanitizeCustomFieldsDef(s.fields);
      if (fields) base.fields = fields;
      if (typeof s.enableBody === 'boolean') base.enableBody = s.enableBody;
      if (typeof s.bodyLabel === 'string' && s.bodyLabel.trim()) {
        base.bodyLabel = s.bodyLabel.trim().slice(0, FIELD_LIMITS.categoryBodyLabel);
      }
      if (typeof s.enableLinks === 'boolean') base.enableLinks = s.enableLinks;
      if (typeof s.enableImages === 'boolean') base.enableImages = s.enableImages;
      if (s.imagesDisplay === 'icon' || s.imagesDisplay === 'gallery') {
        base.imagesDisplay = s.imagesDisplay;
      }
    }

    sections.push(base);
  }

  const itemOrders: Record<string, string[]> = {};
  if (obj.itemOrders && typeof obj.itemOrders === 'object') {
    for (const [k, list] of Object.entries(obj.itemOrders)) {
      if (isValidOrderKey(k) && Array.isArray(list)) {
        itemOrders[k] = list.filter((id): id is string => isValidItemId(id));
      }
    }
  }

  return { sections, itemOrders };
}

function sanitizeFrontmatterForCollection(
  collection: CollectionKey,
  rawFrontmatter: Record<string, any>,
  customSection?: CategorySection
): Record<string, any> {
  const fm: Record<string, any> = stripDangerousKeys(rawFrontmatter || {});

  if (collection === 'links') {
    const label =
      typeof fm.label === 'string' ? fm.label.trim().slice(0, FIELD_LIMITS.contactLabel) : '';
    const name =
      typeof fm.name === 'string' ? fm.name.trim().slice(0, FIELD_LIMITS.contactName) : '';
    const safeUrl = sanitizeHref(fm.url);
    if (!label || !name) {
      throw new Error('Link label and display name are required.');
    }
    if (!safeUrl) {
      throw new Error(
        'Invalid URL scheme. Only https://, http://, mailto:, tel:, or relative / paths are allowed.'
      );
    }
    if (safeUrl.length > FIELD_LIMITS.contactUrl) {
      throw new Error(`Invalid Contact URL: exceeds maximum ${FIELD_LIMITS.contactUrl} characters.`);
    }
    return { label, name, url: safeUrl };
  }

  if (typeof fm.title === 'string') {
    fm.title = fm.title.trim().slice(0, FIELD_LIMITS.itemTitle);
  }
  if (typeof fm.event === 'string') {
    fm.event = fm.event.trim().slice(0, FIELD_LIMITS.itemEvent);
  }
  if (typeof fm.company === 'string') {
    fm.company = fm.company.trim().slice(0, FIELD_LIMITS.itemCompany);
  }
  if (typeof fm.location === 'string') {
    fm.location = fm.location.trim().slice(0, FIELD_LIMITS.itemLocation);
  }
  for (const periodKey of ['year', 'from', 'to'] as const) {
    if (typeof fm[periodKey] === 'string') {
      const cleaned = fm[periodKey].trim().slice(0, FIELD_LIMITS.itemPeriod);
      if (cleaned) {
        fm[periodKey] = cleaned;
      } else {
        delete fm[periodKey];
      }
    } else if (fm[periodKey] === null || fm[periodKey] === undefined) {
      delete fm[periodKey];
    }
  }
  if (collection === 'posts' && fm.seo && typeof fm.seo === 'object') {
    if (typeof fm.seo.title === 'string') {
      fm.seo.title = fm.seo.title.trim().slice(0, FIELD_LIMITS.itemTitle);
    }
    if (typeof fm.seo.description === 'string') {
      fm.seo.description = fm.seo.description.trim().slice(0, FIELD_LIMITS.postSeoDescription);
    }
    if (typeof fm.seo.keywords === 'string') {
      fm.seo.keywords = fm.seo.keywords.trim().slice(0, FIELD_LIMITS.postSeoKeywords);
    }
  }

  // Validate links array if provided
  if (Array.isArray(fm.links)) {
    const rawNonEmpty = fm.links.filter(
      (l: any) => l && typeof l.url === 'string' && l.url.trim().length > 0
    );
    const cleanLinks = sanitizeLinksList(rawNonEmpty);
    if (cleanLinks.length !== rawNonEmpty.length) {
      throw new Error(
        'One or more links use a disallowed URL scheme. Only https://, http://, mailto:, tel:, or / paths are permitted.'
      );
    }
    if (cleanLinks.length > 0) {
      fm.links = cleanLinks;
    } else {
      delete fm.links;
    }
  }

  // Remove legacy raw unsafe `url` on non-links collections if present
  if (typeof fm.url === 'string' && fm.url.trim()) {
    const safeLegacyUrl = sanitizeHref(fm.url);
    if (!safeLegacyUrl) {
      throw new Error('Invalid URL scheme.');
    }
    fm.url = safeLegacyUrl;
  } else {
    delete fm.url;
  }

  // Validate images array if provided
  if (Array.isArray(fm.images)) {
    const cleanImages = sanitizeImagesList(fm.images);
    if (cleanImages.length > 0) {
      fm.images = cleanImages;
    } else {
      delete fm.images;
    }
  }

  // Validate hero image for posts
  if (typeof fm.image === 'string' && fm.image.trim()) {
    const safeHero = sanitizeImageSrc(fm.image);
    if (!safeHero) {
      throw new Error('Invalid image URL.');
    }
    fm.image = safeHero;
  } else {
    delete fm.image;
  }

  // Enforce field lengths & URL schemes on custom fields (fixes S3 + consistent limits)
  if (collection === 'custom' && customSection?.fields) {
    for (const fieldDef of customSection.fields) {
      const maxLen = getCustomFieldMaxLength(fieldDef);
      if (fieldDef.type !== 'url') {
        if (typeof fm[fieldDef.key] === 'string') {
          fm[fieldDef.key] = fm[fieldDef.key].trim().slice(0, maxLen);
        }
        if (
          fm.customFields &&
          typeof fm.customFields === 'object' &&
          typeof fm.customFields[fieldDef.key] === 'string'
        ) {
          fm.customFields[fieldDef.key] = fm.customFields[fieldDef.key].trim().slice(0, maxLen);
        }
        continue;
      }
      if (typeof fm[fieldDef.key] === 'string' && fm[fieldDef.key].trim()) {
        const safe = sanitizeHref(fm[fieldDef.key]);
        if (!safe) {
          throw new Error(`Field "${fieldDef.label}" contains a disallowed URL scheme.`);
        }
        fm[fieldDef.key] = safe.slice(0, maxLen);
      }
      if (
        fm.customFields &&
        typeof fm.customFields === 'object' &&
        typeof fm.customFields[fieldDef.key] === 'string' &&
        fm.customFields[fieldDef.key].trim()
      ) {
        const safe = sanitizeHref(fm.customFields[fieldDef.key]);
        if (!safe) {
          throw new Error(`Field "${fieldDef.label}" contains a disallowed URL scheme.`);
        }
        fm.customFields[fieldDef.key] = safe.slice(0, maxLen);
      }
    }
  }

  return fm;
}

function sanitizeSitePayload(
  incomingSite: Partial<SiteConfig>,
  currentSite: SiteConfig
): SiteConfig {
  const incomingAuthor: Partial<AuthorInfo> = incomingSite.author || {};
  const nextAuthor = {
    name: String(incomingAuthor.name ?? currentSite.author.name ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.authorName),
    headline: String(incomingAuthor.headline ?? currentSite.author.headline ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.authorHeadline),
    location: String(incomingAuthor.location ?? currentSite.author.location ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.authorLocation),
    pronouns: String(incomingAuthor.pronouns ?? currentSite.author.pronouns ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.authorPronouns),
    avatar: currentSite.author.avatar || DEFAULT_AVATAR_PATH,
  };

  const rawAvatar =
    typeof incomingAuthor.avatar === 'string'
      ? incomingAuthor.avatar.trim()
      : currentSite.author.avatar;
  if (rawAvatar) {
    const safeAvatar = sanitizeImageSrc(rawAvatar);
    if (!safeAvatar) {
      throw new Error('Invalid avatar image URL.');
    }
    nextAuthor.avatar = safeAvatar;
  } else {
    nextAuthor.avatar = DEFAULT_AVATAR_PATH;
  }

  const incomingSeo: Partial<SeoConfig> = incomingSite.seo || {};
  const rawCanonical =
    typeof incomingSeo.canonicalUrl === 'string' && incomingSeo.canonicalUrl.trim()
      ? sanitizeHref(incomingSeo.canonicalUrl)
      : undefined;
  if (
    typeof incomingSeo.canonicalUrl === 'string' &&
    incomingSeo.canonicalUrl.trim() &&
    !rawCanonical
  ) {
    throw new Error('Invalid canonical URL.');
  }

  const nextSeo = {
    title: String(incomingSeo.title || nextAuthor.name || currentSite.seo.title || 'Portfolio')
      .trim()
      .slice(0, FIELD_LIMITS.authorName),
    description: String(incomingSeo.description ?? currentSite.seo.description ?? '')
      .trim()
      .slice(0, FIELD_LIMITS.seoDescription),
    type: String(incomingSeo.type ?? currentSite.seo.type ?? 'website')
      .trim()
      .slice(0, 40),
    twitterCreator: String(incomingSeo.twitterCreator ?? currentSite.seo.twitterCreator ?? '')
      .trim()
      .slice(0, 80),
    robots: String(incomingSeo.robots ?? currentSite.seo.robots ?? 'index, follow')
      .trim()
      .slice(0, 80),
    ...(typeof incomingSeo.keywords === 'string' && incomingSeo.keywords.trim()
      ? { keywords: incomingSeo.keywords.trim().slice(0, 240) }
      : currentSite.seo.keywords && incomingSeo.keywords === undefined
      ? { keywords: currentSite.seo.keywords }
      : {}),
    ...(rawCanonical ? { canonicalUrl: rawCanonical } : {}),
  };

  return { author: nextAuthor, seo: nextSeo };
}

export function createAdminRouter(deps: {
  authStore: AuthStore;
  storage: StorageAdapter;
}): Router {
  const router = Router();
  const { authStore, storage } = deps;

  // All /api/admin/* endpoints require a valid authenticated session
  router.use(async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const auth = await isRequestAuthenticated(req, authStore);
      if (!auth.authenticated) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!storage.isConfigured()) {
        res.status(503).json({
          error:
            'Persistent storage is not configured. Connect Vercel Blob Storage (BLOB_READ_WRITE_TOKEN) and redeploy.',
        });
        return;
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  router.get('/bundle', async (_req, res, next) => {
    try {
      const bundle = await storage.readBundle();
      res.json(bundle);
    } catch (err) {
      next(err);
    }
  });

  /**
   * Atomic draft publish endpoint: validates and saves site, about, categories,
   * and all collection items inside a single mutex-guarded revision check.
   */
  router.put('/bundle', async (req, res, next) => {
    try {
      const body = (req.body || {}) as {
        site?: Partial<SiteConfig>;
        about?: { frontmatter?: Record<string, any>; body?: string };
        categories?: unknown;
        items?: Partial<Record<CollectionKey, unknown>>;
        expectedRevision?: number;
      };

      const { bundle } = await storage.mutateBundle((current) => {
        if (body.site) {
          current.site = sanitizeSitePayload(body.site, current.site);
        }

        if (body.about) {
          current.about = {
            frontmatter: body.about.frontmatter
              ? stripDangerousKeys(body.about.frontmatter)
              : current.about.frontmatter || {},
            body:
              typeof body.about.body === 'string'
                ? body.about.body.slice(0, FIELD_LIMITS.aboutBody)
                : current.about.body,
          };
        }

        if (body.categories !== undefined) {
          current.categories = sanitizeCategoriesPayload(body.categories);
        }

        const customSectionMap = new Map<string, CategorySection>();
        for (const sec of current.categories.sections) {
          if (sec.kind === 'custom') {
            customSectionMap.set(sec.id, sec);
          }
        }

        if (body.items && typeof body.items === 'object') {
          for (const collection of COLLECTION_KEYS) {
            const rawList = body.items[collection];
            if (!Array.isArray(rawList)) continue;

            const seenIds = new Set<string>();
            const sanitizedList: ContentItemRecord[] = [];
            const maxBodyLength =
              collection === 'posts' ? FIELD_LIMITS.postBody : FIELD_LIMITS.itemBody;

            for (const rawItem of rawList) {
              if (!rawItem || typeof rawItem !== 'object') continue;
              const rec = rawItem as Partial<ContentItemRecord>;

              let resolvedCategory: string | undefined;
              let customSection: CategorySection | undefined;
              if (collection === 'custom') {
                const candidateCat = slugify(
                  String(rec.category || rec.frontmatter?.category || '')
                );
                customSection = customSectionMap.get(candidateCat);
                if (!customSection) continue;
                resolvedCategory = customSection.id;
              }

              const sanitizedFm = sanitizeFrontmatterForCollection(
                collection,
                rec.frontmatter || {},
                customSection
              );

              const rawSlug =
                typeof rec.id === 'string' && rec.id.trim()
                  ? rec.id.split('/').pop() || rec.id
                  : slugify(sanitizedFm.title || sanitizedFm.label || 'entry');
              const baseSlug = slugify(rawSlug);
              const toFullId = (slug: string) =>
                collection === 'custom' && resolvedCategory
                  ? `${resolvedCategory}/${slug}`
                  : slug;

              let candidateSlug = baseSlug;
              let counter = 2;
              while (seenIds.has(toFullId(candidateSlug).toLowerCase())) {
                candidateSlug = `${baseSlug}-${counter++}`;
              }
              const finalId = toFullId(candidateSlug);
              if (!isValidItemId(finalId)) {
                throw new Error('Generated item identifier is invalid.');
              }
              seenIds.add(finalId.toLowerCase());

              sanitizedList.push({
                id: finalId,
                collection,
                ...(resolvedCategory ? { category: resolvedCategory } : {}),
                frontmatter: resolvedCategory
                  ? { ...sanitizedFm, category: resolvedCategory }
                  : sanitizedFm,
                body:
                  typeof rec.body === 'string' ? rec.body.slice(0, maxBodyLength) : '',
              });
            }

            current.items[collection] = sanitizedList;
          }
        } else if (body.categories !== undefined) {
          // Prune orphaned custom items whose category was removed
          current.items.custom = (current.items.custom || []).filter(
            (item) => Boolean(item.category && customSectionMap.has(item.category))
          );
        }
      }, body.expectedRevision);

      res.json({ ok: true, revision: bundle.revision, bundle });
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        res.status(409).json({ error: err.message, currentRevision: err.currentRevision });
        return;
      }
      if (
        err instanceof Error &&
        (err.message.includes('Invalid') ||
          err.message.includes('disallowed') ||
          err.message.includes('required') ||
          err.message.includes('Categories'))
      ) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  router.put('/site', async (req, res, next) => {
    try {
      const body = (req.body || {}) as {
        site?: Partial<SiteConfig>;
        about?: { frontmatter?: Record<string, any>; body?: string };
        expectedRevision?: number;
      };

      const { bundle } = await storage.mutateBundle((current) => {
        if (body.site) {
          current.site = sanitizeSitePayload(body.site, current.site);
        }

        if (body.about) {
          current.about = {
            frontmatter: body.about.frontmatter
              ? stripDangerousKeys(body.about.frontmatter)
              : current.about.frontmatter || {},
            body:
              typeof body.about.body === 'string'
                ? body.about.body.slice(0, FIELD_LIMITS.aboutBody)
                : current.about.body,
          };
        }
      }, body.expectedRevision);

      res.json({ ok: true, revision: bundle.revision, bundle });
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        res.status(409).json({ error: err.message, currentRevision: err.currentRevision });
        return;
      }
      if (err instanceof Error && err.message.startsWith('Invalid')) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  router.put('/categories', async (req, res, next) => {
    try {
      const body = (req.body || {}) as {
        categories?: unknown;
        deleteCategoryId?: string;
        expectedRevision?: number;
      };

      const sanitized = sanitizeCategoriesPayload(body.categories);

      const { bundle } = await storage.mutateBundle((current) => {
        current.categories = sanitized;
        if (body.deleteCategoryId) {
          const safeCat = slugify(body.deleteCategoryId);
          current.items.custom = (current.items.custom || []).filter(
            (item) => item.category !== safeCat
          );
          if (current.categories.itemOrders) {
            delete current.categories.itemOrders[`custom:${safeCat}`];
          }
        }
      }, body.expectedRevision);

      res.json({ ok: true, revision: bundle.revision, bundle });
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        res.status(409).json({ error: err.message, currentRevision: err.currentRevision });
        return;
      }
      if (err instanceof Error && err.message.includes('Invalid')) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  router.post('/items', async (req, res, next) => {
    try {
      const body = (req.body || {}) as {
        collection?: unknown;
        id?: string;
        previousId?: string;
        category?: string;
        frontmatter?: Record<string, any>;
        body?: string;
        expectedRevision?: number;
      };

      if (!isCollectionKey(body.collection)) {
        res.status(400).json({ error: 'Unknown collection.' });
        return;
      }

      const collection = body.collection;
      const previousId =
        typeof body.previousId === 'string' && body.previousId.trim()
          ? body.previousId.trim()
          : undefined;
      if (previousId && !isValidItemId(previousId)) {
        res.status(400).json({ error: 'Invalid previous item identifier.' });
        return;
      }

      const { bundle, result } = await storage.mutateBundle((current) => {
        let customSection: CategorySection | undefined;
        let resolvedCategory: string | undefined;

        if (collection === 'custom') {
          const candidateCat = slugify(
            body.category || body.frontmatter?.category || ''
          );
          customSection = current.categories.sections.find(
            (s) => s.kind === 'custom' && s.id === candidateCat
          );
          if (!customSection) {
            throw new Error(`Custom category "${candidateCat}" does not exist.`);
          }
          resolvedCategory = customSection.id;
        }

        const sanitizedFm = sanitizeFrontmatterForCollection(
          collection,
          body.frontmatter || {},
          customSection
        );

        const rawSlug = body.id
          ? body.id.split('/').pop() || body.id
          : slugify(sanitizedFm.title || sanitizedFm.label || 'entry');
        const safeSlug = slugify(rawSlug);
        const toFullId = (slug: string) =>
          collection === 'custom' && resolvedCategory ? `${resolvedCategory}/${slug}` : slug;

        const list = [...(current.items[collection] || [])];

        if (previousId) {
          // Server-side ownership check when updating existing item (fixes S4)
          const existingIdx = list.findIndex((it) => {
            if (it.id !== previousId) return false;
            if (collection === 'custom' && it.category !== resolvedCategory) return false;
            return true;
          });

          if (existingIdx === -1) {
            throw new Error('NOT_FOUND');
          }

          const otherIds = new Set(
            list.filter((_, idx) => idx !== existingIdx).map((it) => it.id.toLowerCase())
          );
          let candidateSlug = safeSlug;
          let counter = 2;
          while (otherIds.has(toFullId(candidateSlug).toLowerCase())) {
            candidateSlug = `${safeSlug}-${counter++}`;
          }
          const finalItemId = toFullId(candidateSlug);
          if (!isValidItemId(finalItemId)) {
            throw new Error('Generated item identifier is invalid.');
          }

          const maxBodyLength =
            collection === 'posts' ? FIELD_LIMITS.postBody : FIELD_LIMITS.itemBody;
          const sanitizedBody =
            typeof body.body === 'string' ? body.body.slice(0, maxBodyLength) : '';

          const record: ContentItemRecord = {
            id: finalItemId,
            collection,
            ...(resolvedCategory ? { category: resolvedCategory } : {}),
            frontmatter: resolvedCategory
              ? { ...sanitizedFm, category: resolvedCategory }
              : sanitizedFm,
            body: sanitizedBody,
          };

          const oldId = list[existingIdx].id;
          list[existingIdx] = record;

          // Keep itemOrders consistent if the slug changed during edit
          if (oldId !== finalItemId && current.categories.itemOrders) {
            const orderKey =
              collection === 'custom' && resolvedCategory
                ? `custom:${resolvedCategory}`
                : collection;
            const orderArr = current.categories.itemOrders[orderKey];
            if (Array.isArray(orderArr)) {
              current.categories.itemOrders[orderKey] = orderArr.map((id) =>
                id === oldId ? finalItemId : id
              );
            }
          }

          current.items[collection] = list;
          return record;
        }

        // Creating a new item: auto-disambiguate slug so existing items are never overwritten
        const existingIds = new Set(list.map((it) => it.id.toLowerCase()));
        let candidateSlug = safeSlug;
        let counter = 2;
        while (existingIds.has(toFullId(candidateSlug).toLowerCase())) {
          candidateSlug = `${safeSlug}-${counter++}`;
        }
        const finalItemId = toFullId(candidateSlug);
        if (!isValidItemId(finalItemId)) {
          throw new Error('Generated item identifier is invalid.');
        }

        const maxBodyLength =
          collection === 'posts' ? FIELD_LIMITS.postBody : FIELD_LIMITS.itemBody;
        const sanitizedBody =
          typeof body.body === 'string' ? body.body.slice(0, maxBodyLength) : '';

        const record: ContentItemRecord = {
          id: finalItemId,
          collection,
          ...(resolvedCategory ? { category: resolvedCategory } : {}),
          frontmatter: resolvedCategory
            ? { ...sanitizedFm, category: resolvedCategory }
            : sanitizedFm,
          body: sanitizedBody,
        };

        list.push(record);
        current.items[collection] = list;
        return record;
      }, body.expectedRevision);

      res.json({ ok: true, id: result.id, revision: bundle.revision, item: result });
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        res.status(409).json({ error: err.message, currentRevision: err.currentRevision });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Item not found in specified collection.' });
        return;
      }
      if (
        err instanceof Error &&
        (err.message.includes('Invalid') ||
          err.message.includes('disallowed') ||
          err.message.includes('required') ||
          err.message.includes('does not exist'))
      ) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  /**
   * Atomic duplicate endpoint: clones item + updates itemOrders inside a single
   * mutex-guarded mutation (fixes B7).
   */
  router.post('/items/duplicate', async (req, res, next) => {
    try {
      const body = (req.body || {}) as {
        collection?: unknown;
        id?: unknown;
        category?: string;
        tabKey?: string;
        expectedRevision?: number;
      };

      if (!isCollectionKey(body.collection) || !isValidItemId(body.id)) {
        res.status(400).json({ error: 'Valid collection and item ID are required.' });
        return;
      }

      const collection = body.collection;
      const sourceId = body.id;
      const requestedCategory =
        collection === 'custom' && typeof body.category === 'string'
          ? slugify(body.category)
          : undefined;

      const { bundle, result } = await storage.mutateBundle((current) => {
        const list = [...(current.items[collection] || [])];
        const source = list.find((it) => {
          if (it.id !== sourceId) return false;
          if (collection === 'custom' && requestedCategory && it.category !== requestedCategory) {
            return false;
          }
          return true;
        });

        if (!source) {
          throw new Error('NOT_FOUND');
        }

        const clonedFm = JSON.parse(JSON.stringify(source.frontmatter || {})) as Record<string, any>;
        let baseTitle = '';
        if (collection === 'links') {
          baseTitle = `${String(clonedFm.label || source.id)} (Copy)`;
          clonedFm.label = baseTitle;
        } else {
          baseTitle = `${String(clonedFm.title || source.id)} (Copy)`;
          clonedFm.title = baseTitle;
          if (collection === 'posts' && clonedFm.seo && typeof clonedFm.seo === 'object') {
            clonedFm.seo.title = baseTitle;
          }
        }

        const existingIds = new Set(list.map((it) => it.id.toLowerCase()));
        const baseSlug = slugify(baseTitle);
        const toFullId = (slug: string) =>
          collection === 'custom' && source.category ? `${source.category}/${slug}` : slug;

        let candidateSlug = baseSlug;
        let counter = 2;
        while (existingIds.has(toFullId(candidateSlug).toLowerCase())) {
          candidateSlug = `${baseSlug}-${counter++}`;
        }

        const newId = toFullId(candidateSlug);
        const duplicated: ContentItemRecord = {
          id: newId,
          collection,
          ...(source.category ? { category: source.category } : {}),
          frontmatter: clonedFm,
          body: source.body || '',
        };

        list.push(duplicated);
        current.items[collection] = list;

        const orderKey =
          collection === 'custom' && source.category
            ? `custom:${source.category}`
            : collection;

        const scopeIds = (
          collection === 'custom'
            ? list.filter((it) => it.category === source.category)
            : list
        ).map((it) => it.id);

        const prevOrder = current.categories.itemOrders?.[orderKey];
        const baseOrder =
          Array.isArray(prevOrder) && prevOrder.length > 0
            ? [
                ...prevOrder.filter((id) => scopeIds.includes(id) && id !== newId),
                ...scopeIds.filter((id) => !prevOrder.includes(id) && id !== newId),
              ]
            : scopeIds.filter((id) => id !== newId);

        const originIdx = baseOrder.indexOf(source.id);
        const nextOrder = [...baseOrder];
        if (originIdx >= 0) {
          nextOrder.splice(originIdx + 1, 0, newId);
        } else {
          nextOrder.push(newId);
        }

        current.categories.itemOrders = {
          ...(current.categories.itemOrders || {}),
          [orderKey]: nextOrder,
        };

        return duplicated;
      }, body.expectedRevision);

      res.status(201).json({ ok: true, item: result, revision: bundle.revision, bundle });
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        res.status(409).json({ error: err.message, currentRevision: err.currentRevision });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Item not found in specified collection.' });
        return;
      }
      next(err);
    }
  });

  /**
   * Delete item strictly by validated collection + opaque id (+ category ownership check).
   * Never trusts client-supplied filesystem paths (fixes S4).
   */
  router.delete('/items', async (req, res, next) => {
    try {
      const body = (req.body || {}) as {
        collection?: unknown;
        id?: unknown;
        category?: string;
        expectedRevision?: number;
      };

      if (!isCollectionKey(body.collection) || !isValidItemId(body.id)) {
        res.status(400).json({ error: 'Valid collection and item ID are required.' });
        return;
      }

      const collection = body.collection;
      const targetId = body.id;
      let requestedCategory: string | undefined;
      if (collection === 'custom') {
        const rawCat = typeof body.category === 'string' ? body.category.trim().toLowerCase() : '';
        if (!isValidSectionId(rawCat)) {
          res.status(400).json({ error: 'Valid custom category is required when deleting custom items.' });
          return;
        }
        requestedCategory = rawCat;
      }

      const { bundle } = await storage.mutateBundle((current) => {
        const list = current.items[collection] || [];
        const targetIdx = list.findIndex((it) => {
          if (it.id !== targetId) return false;
          if (collection === 'custom' && it.category !== requestedCategory) {
            return false;
          }
          return true;
        });

        if (targetIdx === -1) {
          throw new Error('NOT_FOUND');
        }

        const removed = list[targetIdx];
        current.items[collection] = list.filter((_, idx) => idx !== targetIdx);

        const orderKey =
          collection === 'custom' && removed.category
            ? `custom:${removed.category}`
            : collection;
        if (current.categories.itemOrders?.[orderKey]) {
          current.categories.itemOrders[orderKey] = current.categories.itemOrders[
            orderKey
          ].filter((id) => id !== targetId);
        }
      }, body.expectedRevision);

      res.json({ ok: true, revision: bundle.revision });
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        res.status(409).json({ error: err.message, currentRevision: err.currentRevision });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Item not found in specified collection.' });
        return;
      }
      next(err);
    }
  });

  /**
   * Raster-only image upload with magic-byte validation, 5 MB limit, and UUID filenames (fixes S6).
   */
  router.post('/upload', async (req, res, next) => {
    try {
      const body = (req.body || {}) as {
        dataBase64?: unknown;
        thumbBase64?: unknown;
      };

      const validatedMain = validateBase64ImageUpload(String(body.dataBase64 || ''));
      const validatedThumb =
        typeof body.thumbBase64 === 'string' && body.thumbBase64.trim()
          ? validateBase64ImageUpload(body.thumbBase64)
          : null;

      const src = await storage.saveUpload(validatedMain);
      const thumbSrc = validatedThumb ? await storage.saveUpload(validatedThumb) : undefined;

      res.status(201).json({
        ok: true,
        src,
        ...(thumbSrc ? { thumbSrc } : {}),
        mimeType: validatedMain.mimeType,
      });
    } catch (err) {
      if (err instanceof UploadValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  return router;
}
