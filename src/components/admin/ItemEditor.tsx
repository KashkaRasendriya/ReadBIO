import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Edit3, Eye, Image as ImageIcon, Link2, Plus, Trash2, Upload, X } from 'lucide-react';
import {
  FIELD_LIMITS,
  getCustomFieldMaxLength,
  validateFieldMaxLength,
} from '@shared/field-limits';
import {
  getResolvedCategorySchema,
  readEntryFieldValue,
  slugify,
  STANDARD_CUSTOM_FIELD_KEYS,
} from '@shared/presets';
import { sanitizeHref, sanitizeImageSrc } from '@shared/sanitize';
import type {
  CategoryLayout,
  CategorySection,
  CollectionKey,
  ContentItemRecord,
  CustomFieldDef,
  ImageEntry,
  LinkItem,
} from '@shared/types';
import {
  createEmptyDatePeriod,
  formatDateForInput,
  formatDatePeriod,
  isDatePeriodEmpty,
  parseDatePeriod,
  validateDatePeriod,
  type DatePeriodValue,
} from '@shared/utils';
import CharCounter from '@/components/ui/CharCounter';
import SafeMarkdown from '@/components/ui/SafeMarkdown';
import { apiFetch } from '@/lib/api';
import { optimizeImageInBrowser } from '@/lib/image-optimizer';
import DatePeriodInput from './DatePeriodInput';

export const NEW_ITEM_DRAFT_ID = '__active_new_item_draft__';

export interface ItemSavePayload {
  collection: CollectionKey;
  id: string;
  previousId?: string;
  category?: string;
  frontmatter: Record<string, any>;
  body: string;
}

export interface ItemEditorHandle {
  validateAndBuildPayload: () => ItemSavePayload | null;
}

function isPeriodCustomField(field: CustomFieldDef): boolean {
  if (field.type === 'period') return true;
  if (field.key === 'meta' && /date\s*\/\s*period/i.test(field.label)) return true;
  return false;
}

interface ItemEditorProps {
  collection: CollectionKey;
  customCategoryId?: string;
  customLayout?: CategoryLayout;
  categorySection?: CategorySection;
  initialItem: ContentItemRecord | null;
  submitLabel?: string;
  onLiveChange?: (previewRecord: ContentItemRecord | null) => void;
  onCancel: () => void;
  onSave: (payload: ItemSavePayload) => Promise<void>;
}

function getProficiencyLabel(score: number): string {
  if (score >= 85) return 'Expert';
  if (score >= 65) return 'Advanced';
  if (score >= 40) return 'Intermediate';
  return 'Beginner';
}

const ItemEditor = forwardRef<ItemEditorHandle, ItemEditorProps>(function ItemEditor(
  {
    collection,
    customCategoryId,
    customLayout = 'timeline',
    categorySection,
    initialItem,
    submitLabel = 'Save Changes',
    onLiveChange,
    onCancel,
    onSave,
  },
  ref
) {
  const fm = useMemo(() => initialItem?.frontmatter || {}, [initialItem]);
  const isEditing = Boolean(initialItem);

  const resolvedCustomSchema = useMemo(
    () =>
      collection === 'custom'
        ? getResolvedCategorySchema(categorySection || { layout: customLayout })
        : null,
    [collection, categorySection, customLayout]
  );

  const [title, setTitle] = useState(String(fm.title || ''));
  const [label, setLabel] = useState(String(fm.label || ''));
  const [name, setName] = useState(String(fm.name || ''));
  const [contactUrl, setContactUrl] = useState(String(fm.url || ''));
  const [event, setEvent] = useState(String(fm.event || ''));
  const [location, setLocation] = useState(String(fm.location || ''));
  const [company, setCompany] = useState(String(fm.company || ''));
  const [period, setPeriod] = useState<DatePeriodValue>(() => {
    if (collection === 'jobs' || collection === 'edu') {
      return parseDatePeriod(fm.from, fm.to);
    }
    if (collection === 'talks' || collection === 'awards') {
      return parseDatePeriod(fm.year);
    }
    return createEmptyDatePeriod();
  });

  const [customValues, setCustomValues] = useState<Record<string, any>>(() => {
    if (!resolvedCustomSchema) return {};
    const initial: Record<string, any> = {};
    for (const f of resolvedCustomSchema.fields) {
      if (isPeriodCustomField(f)) continue;
      const existing = readEntryFieldValue(fm, f.key);
      if (f.type === 'slider') {
        initial[f.key] =
          typeof existing === 'number' ? Math.max(1, Math.min(100, existing)) : 80;
      } else if (f.type === 'tags') {
        initial[f.key] = Array.isArray(existing) ? existing.join(', ') : String(existing || '');
      } else if (f.type === 'date' && existing) {
        initial[f.key] = formatDateForInput(existing);
      } else {
        initial[f.key] = existing !== undefined && existing !== null ? String(existing) : '';
      }
    }
    return initial;
  });

  const [customPeriodValues, setCustomPeriodValues] = useState<Record<string, DatePeriodValue>>(
    () => {
      if (!resolvedCustomSchema) return {};
      const initial: Record<string, DatePeriodValue> = {};
      for (const f of resolvedCustomSchema.fields) {
        if (isPeriodCustomField(f)) {
          initial[f.key] = parseDatePeriod(readEntryFieldValue(fm, f.key));
        }
      }
      return initial;
    }
  );
  const [sliderTouched, setSliderTouched] = useState(false);
  const [dateSubmitAttempted, setDateSubmitAttempted] = useState(false);

  const [links, setLinks] = useState<LinkItem[]>(() => {
    if (Array.isArray(fm.links) && fm.links.length > 0) {
      return fm.links.map((l: any) => ({
        label: String(l?.label || ''),
        url: String(l?.url || ''),
      }));
    }
    if (collection !== 'links' && typeof fm.url === 'string' && fm.url.trim()) {
      return [{ label: '', url: fm.url.trim() }];
    }
    return [];
  });

  const [postDate, setPostDate] = useState(formatDateForInput(fm.date));
  const [seoDesc, setSeoDesc] = useState(String(fm.seo?.description || ''));
  const [seoKeywords, setSeoKeywords] = useState(String(fm.seo?.keywords || ''));

  const [body, setBody] = useState(initialItem?.body || '');
  const [images, setImages] = useState<ImageEntry[]>(Array.isArray(fm.images) ? fm.images : []);
  const [newImageSrc, setNewImageSrc] = useState('');
  const [newImageAlt, setNewImageAlt] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const bodyMaxLength =
    collection === 'posts' ? FIELD_LIMITS.postBody : FIELD_LIMITS.itemBody;

  const autoSlug = slugify(
    collection === 'links' ? label || name || 'link' : title || 'entry'
  );

  const supportsBody =
    collection !== 'links' && (collection !== 'custom' || Boolean(resolvedCustomSchema?.enableBody));
  const supportsLinks =
    collection !== 'links' && (collection !== 'custom' || Boolean(resolvedCustomSchema?.enableLinks));
  const supportsImages =
    collection === 'talks' ||
    collection === 'awards' ||
    collection === 'jobs' ||
    collection === 'edu' ||
    collection === 'posts' ||
    (collection === 'custom' && Boolean(resolvedCustomSchema?.enableImages));

  const onLiveChangeRef = useRef(onLiveChange);
  onLiveChangeRef.current = onLiveChange;
  const initialEditSnapshotRef = useRef<string | null>(null);

  useEffect(() => {
    const emit = onLiveChangeRef.current;
    if (!emit) return;

    const hasCustomInput =
      collection === 'custom' && resolvedCustomSchema
        ? resolvedCustomSchema.fields.some((f) => {
            if (isPeriodCustomField(f)) {
              return !isDatePeriodEmpty(customPeriodValues[f.key] || createEmptyDatePeriod());
            }
            if (f.type === 'slider') {
              return sliderTouched;
            }
            return String(customValues[f.key] ?? '').trim().length > 0;
          })
        : false;

    const hasLinksInput = links.some(
      (item) => item.url.trim().length > 0 || (item.label?.trim().length ?? 0) > 0
    );

    const hasInput =
      isEditing ||
      Boolean(
        title.trim() ||
          label.trim() ||
          name.trim() ||
          contactUrl.trim() ||
          event.trim() ||
          company.trim() ||
          location.trim() ||
          body.trim() ||
          images.length > 0 ||
          hasLinksInput ||
          !isDatePeriodEmpty(period) ||
          (collection === 'posts' && (seoDesc.trim() || seoKeywords.trim())) ||
          hasCustomInput
      );

    if (!hasInput) {
      emit(null);
      return;
    }

    const previewLinks: LinkItem[] = [];
    for (const item of links) {
      const safe = sanitizeHref(item.url.trim());
      if (safe) {
        previewLinks.push({
          ...(item.label?.trim() ? { label: item.label.trim() } : {}),
          url: safe,
        });
      }
    }

    const resolvedCustomCat =
      collection === 'custom' ? customCategoryId || fm.category || 'general' : undefined;

    let previewFm: Record<string, any> = {};
    if (collection === 'links') {
      previewFm = {
        label: label.trim() || 'Link',
        name: name.trim() || contactUrl.trim() || 'Preview',
        url: sanitizeHref(contactUrl) || 'https://example.com',
      };
    } else if (collection === 'talks' || collection === 'awards') {
      const formattedCombined = formatDatePeriod(period).combined;
      previewFm = {
        title: title.trim() || 'Untitled',
        ...(formattedCombined ? { year: formattedCombined } : {}),
        event: event.trim(),
        location: location.trim(),
        ...(previewLinks.length > 0 ? { links: previewLinks } : {}),
        ...(images.length > 0 ? { images } : {}),
      };
    } else if (collection === 'jobs' || collection === 'edu') {
      const { from: formattedFrom, to: formattedTo } = formatDatePeriod(period);
      previewFm = {
        title: title.trim() || 'Untitled',
        company: company.trim(),
        location: location.trim(),
        ...(formattedFrom ? { from: formattedFrom } : {}),
        ...(formattedTo ? { to: formattedTo } : {}),
        ...(previewLinks.length > 0 ? { links: previewLinks } : {}),
        ...(images.length > 0 ? { images } : {}),
      };
    } else if (collection === 'posts') {
      previewFm = {
        ...fm,
        title: title.trim() || 'Untitled post',
        ...(postDate ? { date: postDate } : {}),
        ...(previewLinks.length > 0 ? { links: previewLinks } : {}),
        ...(images.length > 0 ? { images } : {}),
        seo: {
          ...(fm.seo || {}),
          title: title.trim() || 'Untitled post',
          description: seoDesc.trim() || title.trim(),
          type: 'article',
          ...(seoKeywords.trim() ? { keywords: seoKeywords.trim() } : {}),
        },
      };
    } else if (collection === 'custom' && resolvedCustomSchema) {
      const standardFields: Record<string, any> = {};
      const extraCustomFields: Record<string, any> = {};
      for (const f of resolvedCustomSchema.fields) {
        let val: any;
        if (isPeriodCustomField(f)) {
          const formattedCombined = formatDatePeriod(
            customPeriodValues[f.key] || createEmptyDatePeriod()
          ).combined;
          if (formattedCombined) val = formattedCombined;
        } else {
          const raw = customValues[f.key];
          if (f.type === 'slider') {
            val = typeof raw === 'number' ? raw : Number(raw) || 80;
          } else if (f.type === 'tags') {
            const parsedTags = String(raw || '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean);
            if (parsedTags.length > 0) val = parsedTags;
          } else if (f.type === 'number') {
            const trimmed = String(raw ?? '').trim();
            if (trimmed !== '' && !Number.isNaN(Number(trimmed))) val = Number(trimmed);
          } else if (f.type === 'url') {
            const safe = sanitizeHref(String(raw ?? '').trim());
            if (safe) val = safe;
          } else {
            const trimmed = String(raw ?? '').trim();
            if (trimmed !== '') val = trimmed;
          }
        }
        if (val !== undefined) {
          if (STANDARD_CUSTOM_FIELD_KEYS.has(f.key)) {
            standardFields[f.key] = val;
          } else {
            extraCustomFields[f.key] = val;
          }
        }
      }
      previewFm = {
        category: resolvedCustomCat || 'general',
        title: title.trim() || 'Untitled',
        ...(resolvedCustomSchema.enableLinks && previewLinks.length > 0
          ? { links: previewLinks }
          : {}),
        ...standardFields,
        ...(Object.keys(extraCustomFields).length > 0 ? { customFields: extraCustomFields } : {}),
        ...(resolvedCustomSchema.enableImages && images.length > 0 ? { images } : {}),
      };
    }

    const previewId =
      initialItem?.id ||
      (resolvedCustomCat ? `${resolvedCustomCat}/${NEW_ITEM_DRAFT_ID}` : NEW_ITEM_DRAFT_ID);

    const candidate: ContentItemRecord = {
      id: previewId,
      collection,
      ...(resolvedCustomCat ? { category: resolvedCustomCat } : {}),
      frontmatter: previewFm,
      body: supportsBody ? body : '',
    };

    if (isEditing) {
      const serialized = JSON.stringify({
        candidate,
        raw: {
          title,
          label,
          name,
          contactUrl,
          event,
          location,
          company,
          period,
          postDate,
          seoDesc,
          seoKeywords,
          customValues,
          customPeriodValues,
          links,
          images,
          body,
        },
      });
      if (initialEditSnapshotRef.current === null) {
        initialEditSnapshotRef.current = serialized;
        emit(null);
        return;
      }
      if (serialized === initialEditSnapshotRef.current) {
        emit(null);
        return;
      }
    }

    emit(candidate);
  }, [
    isEditing,
    initialItem?.id,
    collection,
    customCategoryId,
    fm,
    resolvedCustomSchema,
    supportsBody,
    title,
    label,
    name,
    contactUrl,
    event,
    location,
    company,
    period,
    postDate,
    seoDesc,
    seoKeywords,
    customValues,
    customPeriodValues,
    sliderTouched,
    links,
    images,
    body,
  ]);

  useEffect(() => {
    return () => {
      onLiveChangeRef.current?.(null);
    };
  }, []);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    setUploading(true);
    setError('');

    try {
      for (const file of Array.from(files)) {
        const optimized = await optimizeImageInBrowser(file);
        const uploaded = await apiFetch<{ src: string; thumbSrc?: string }>('/api/admin/upload', {
          method: 'POST',
          body: {
            dataBase64: optimized.fullDataUrl,
            thumbBase64: optimized.thumbDataUrl,
          },
        });

        setImages((prev) => [
          ...prev,
          {
            src: uploaded.src,
            ...(uploaded.thumbSrc ? { thumbSrc: uploaded.thumbSrc } : {}),
            alt: title || file.name.replace(/\.[^.]+$/, ''),
          },
        ]);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to upload image.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAddImageUrl = () => {
    const trimmed = newImageSrc.trim();
    if (!trimmed) return;
    if (trimmed.length > FIELD_LIMITS.imageSrcUrl) {
      setError(`Image URL cannot exceed ${FIELD_LIMITS.imageSrcUrl} characters.`);
      return;
    }
    const safe = sanitizeImageSrc(trimmed);
    if (!safe) {
      setError('Invalid image URL. Use an https://, http://, or relative /uploads/... path.');
      return;
    }
    setError('');
    setImages((prev) => [
      ...prev,
      {
        src: safe,
        alt: (newImageAlt.trim() || title || 'Image').slice(0, FIELD_LIMITS.imageAlt),
      },
    ]);
    setNewImageSrc('');
    setNewImageAlt('');
  };

  const handleAddLinkRow = () => {
    setLinks((prev) => [...prev, { label: '', url: '' }]);
  };

  const handleUpdateLinkRow = (idx: number, field: 'label' | 'url', value: string) => {
    const maxLen = field === 'label' ? FIELD_LIMITS.linkRowLabel : FIELD_LIMITS.linkRowUrl;
    const clamped = value.slice(0, maxLen);
    setLinks((prev) => prev.map((item, i) => (i === idx ? { ...item, [field]: clamped } : item)));
  };

  const handleRemoveLinkRow = (idx: number) => {
    setLinks((prev) => prev.filter((_, i) => i !== idx));
  };

  const buildValidatedPayload = (): ItemSavePayload => {
    const cleanLinks: LinkItem[] = [];
    for (const item of links) {
      const rawUrl = item.url.trim();
      if (!rawUrl) continue;
      const urlErr = validateFieldMaxLength('Link URL', rawUrl, FIELD_LIMITS.linkRowUrl);
      if (urlErr) throw new Error(urlErr);
      const rawLabel = item.label?.trim() || '';
      const lblErr = validateFieldMaxLength('Link label', rawLabel, FIELD_LIMITS.linkRowLabel);
      if (lblErr) throw new Error(lblErr);
      const safeUrl = sanitizeHref(rawUrl);
      if (!safeUrl) {
        throw new Error(
          `Disallowed link URL "${rawUrl}". Only https://, http://, mailto:, tel:, or / paths are permitted.`
        );
      }
      cleanLinks.push({
        ...(rawLabel ? { label: rawLabel } : {}),
        url: safeUrl,
      });
    }

    if (supportsBody) {
      const bodyErr = validateFieldMaxLength('Body content', body, bodyMaxLength);
      if (bodyErr) throw new Error(bodyErr);
    }

    let frontmatter: Record<string, any> = {};

    if (collection === 'links') {
      if (!label.trim()) throw new Error('Label is required.');
      if (!name.trim()) throw new Error('Display Name is required.');
      if (!contactUrl.trim()) throw new Error('Contact URL is required.');
      const lErr = validateFieldMaxLength('Label', label.trim(), FIELD_LIMITS.contactLabel);
      if (lErr) throw new Error(lErr);
      const nErr = validateFieldMaxLength('Display Name', name.trim(), FIELD_LIMITS.contactName);
      if (nErr) throw new Error(nErr);
      const uErr = validateFieldMaxLength('Contact URL', contactUrl.trim(), FIELD_LIMITS.contactUrl);
      if (uErr) throw new Error(uErr);

      const safeContactUrl = sanitizeHref(contactUrl);
      if (!safeContactUrl) {
        throw new Error(
          'Invalid Contact URL. Only https://, http://, mailto:, tel:, or / paths are permitted.'
        );
      }
      frontmatter = {
        label: label.trim(),
        name: name.trim(),
        url: safeContactUrl,
      };
    } else if (collection === 'talks' || collection === 'awards') {
      if (!title.trim()) throw new Error('Title is required.');
      if (!event.trim()) throw new Error('Event / Organizer is required.');
      if (!location.trim()) throw new Error('Location is required.');
      const tErr = validateFieldMaxLength('Title', title.trim(), FIELD_LIMITS.itemTitle);
      if (tErr) throw new Error(tErr);
      const eErr = validateFieldMaxLength('Event / Organizer', event.trim(), FIELD_LIMITS.itemEvent);
      if (eErr) throw new Error(eErr);
      const locErr = validateFieldMaxLength('Location', location.trim(), FIELD_LIMITS.itemLocation);
      if (locErr) throw new Error(locErr);
      const periodCheck = validateDatePeriod(period);
      if (periodCheck.firstError) throw new Error(periodCheck.firstError);
      const formattedPeriod = formatDatePeriod(period).combined;
      const yErr = validateFieldMaxLength('Date / Period', formattedPeriod, FIELD_LIMITS.itemPeriod);
      if (yErr) throw new Error(yErr);
      frontmatter = {
        title: title.trim(),
        ...(formattedPeriod ? { year: formattedPeriod } : {}),
        event: event.trim(),
        location: location.trim(),
        ...(cleanLinks.length > 0 ? { links: cleanLinks } : {}),
        ...(images.length > 0 ? { images } : {}),
      };
    } else if (collection === 'jobs' || collection === 'edu') {
      const companyLabel = collection === 'edu' ? 'School / Institution' : 'Company / Organization';
      if (!title.trim()) throw new Error('Title is required.');
      if (!company.trim()) throw new Error(`${companyLabel} is required.`);
      if (!location.trim()) throw new Error('Location is required.');
      const tErr = validateFieldMaxLength('Title', title.trim(), FIELD_LIMITS.itemTitle);
      if (tErr) throw new Error(tErr);
      const cErr = validateFieldMaxLength(companyLabel, company.trim(), FIELD_LIMITS.itemCompany);
      if (cErr) throw new Error(cErr);
      const locErr = validateFieldMaxLength('Location', location.trim(), FIELD_LIMITS.itemLocation);
      if (locErr) throw new Error(locErr);
      const periodCheck = validateDatePeriod(period);
      if (periodCheck.firstError) throw new Error(periodCheck.firstError);
      const { from: formattedFrom, to: formattedTo } = formatDatePeriod(period);
      const fromErr = validateFieldMaxLength(
        'Date Start',
        formattedFrom,
        FIELD_LIMITS.itemPeriod
      );
      if (fromErr) throw new Error(fromErr);
      const toErr = validateFieldMaxLength(
        'Date End',
        formattedTo,
        FIELD_LIMITS.itemPeriod
      );
      if (toErr) throw new Error(toErr);

      frontmatter = {
        title: title.trim(),
        company: company.trim(),
        location: location.trim(),
        ...(formattedFrom ? { from: formattedFrom } : {}),
        ...(formattedTo ? { to: formattedTo } : {}),
        ...(cleanLinks.length > 0 ? { links: cleanLinks } : {}),
        ...(images.length > 0 ? { images } : {}),
      };
    } else if (collection === 'posts') {
      if (!title.trim()) throw new Error('Title is required.');
      if (!seoDesc.trim()) throw new Error('Short Description (SEO) is required.');
      const tErr = validateFieldMaxLength('Title', title.trim(), FIELD_LIMITS.itemTitle);
      if (tErr) throw new Error(tErr);
      const kwErr = validateFieldMaxLength('SEO Keywords', seoKeywords.trim(), FIELD_LIMITS.postSeoKeywords);
      if (kwErr) throw new Error(kwErr);
      const descErr = validateFieldMaxLength('Short Description (SEO)', seoDesc.trim(), FIELD_LIMITS.postSeoDescription);
      if (descErr) throw new Error(descErr);

      const preservedFm = { ...fm };
      delete preservedFm.images;
      delete preservedFm.links;
      frontmatter = {
        ...preservedFm,
        title: title.trim(),
        ...(postDate ? { date: postDate } : {}),
        ...(cleanLinks.length > 0 ? { links: cleanLinks } : {}),
        ...(images.length > 0 ? { images } : {}),
        seo: {
          ...(fm.seo || {}),
          title: title.trim(),
          description: seoDesc.trim() || title.trim(),
          type: 'article',
          ...(seoKeywords.trim() ? { keywords: seoKeywords.trim() } : {}),
        },
      };
    } else if (collection === 'custom' && resolvedCustomSchema) {
      if (!title.trim()) throw new Error(`${resolvedCustomSchema.titleLabel} is required.`);
      const tErr = validateFieldMaxLength(
        resolvedCustomSchema.titleLabel,
        title.trim(),
        FIELD_LIMITS.itemTitle
      );
      if (tErr) throw new Error(tErr);

      const standardFields: Record<string, any> = {};
      const extraCustomFields: Record<string, any> = {};

      for (const f of resolvedCustomSchema.fields) {
        const maxLen = getCustomFieldMaxLength(f);
        let finalVal: any;
        if (isPeriodCustomField(f)) {
          const pVal = customPeriodValues[f.key] || createEmptyDatePeriod();
          const pCheck = validateDatePeriod(pVal);
          if (pCheck.firstError) throw new Error(pCheck.firstError);
          const combined = formatDatePeriod(pVal).combined;
          if (f.required && !combined) {
            throw new Error(`${f.label} is required.`);
          }
          const pLenErr = validateFieldMaxLength(f.label, combined, maxLen);
          if (pLenErr) throw new Error(pLenErr);
          if (combined) finalVal = combined;
        } else {
          const raw = customValues[f.key];
          if (f.type === 'slider') {
            finalVal = typeof raw === 'number' ? raw : Number(raw) || 80;
          } else if (f.type === 'tags') {
            const rawStr = String(raw || '');
            const tagErr = validateFieldMaxLength(f.label, rawStr, maxLen);
            if (tagErr) throw new Error(tagErr);
            const parsedTags = rawStr
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean);
            if (f.required && parsedTags.length === 0) {
              throw new Error(`${f.label} is required.`);
            }
            if (parsedTags.length > 0) finalVal = parsedTags;
          } else if (f.type === 'number') {
            const trimmed = String(raw ?? '').trim();
            if (f.required && !trimmed) {
              throw new Error(`${f.label} is required.`);
            }
            const numErr = validateFieldMaxLength(f.label, trimmed, maxLen);
            if (numErr) throw new Error(numErr);
            if (trimmed !== '' && !Number.isNaN(Number(trimmed))) {
              finalVal = Number(trimmed);
            }
          } else if (f.type === 'url') {
            const trimmed = String(raw ?? '').trim();
            if (f.required && !trimmed) {
              throw new Error(`${f.label} is required.`);
            }
            if (trimmed !== '') {
              const urlErr = validateFieldMaxLength(f.label, trimmed, maxLen);
              if (urlErr) throw new Error(urlErr);
              const safe = sanitizeHref(trimmed);
              if (!safe) {
                throw new Error(`Field "${f.label}" contains a disallowed URL scheme.`);
              }
              finalVal = safe;
            }
          } else {
            const trimmed = String(raw ?? '').trim();
            if (f.required && !trimmed) {
              throw new Error(`${f.label} is required.`);
            }
            const textErr = validateFieldMaxLength(f.label, trimmed, maxLen);
            if (textErr) throw new Error(textErr);
            if (trimmed !== '') finalVal = trimmed;
          }
        }

        if (finalVal !== undefined) {
          if (STANDARD_CUSTOM_FIELD_KEYS.has(f.key)) {
            standardFields[f.key] = finalVal;
          } else {
            extraCustomFields[f.key] = finalVal;
          }
        }
      }

      frontmatter = {
        category: customCategoryId || fm.category || 'general',
        title: title.trim(),
        ...(resolvedCustomSchema.enableLinks && cleanLinks.length > 0
          ? { links: cleanLinks }
          : {}),
        ...standardFields,
        ...(Object.keys(extraCustomFields).length > 0
          ? { customFields: extraCustomFields }
          : {}),
        ...(resolvedCustomSchema.enableImages && images.length > 0 ? { images } : {}),
      };
    }

    return {
      collection,
      id: autoSlug,
      previousId: initialItem?.id,
      category: customCategoryId,
      frontmatter,
      body: supportsBody ? body : '',
    };
  };

  useImperativeHandle(ref, () => ({
    validateAndBuildPayload: () => {
      setError('');
      setDateSubmitAttempted(true);
      if (uploading) {
        setError('Please wait for image upload to finish before saving.');
        return null;
      }
      try {
        return buildValidatedPayload();
      } catch (err: any) {
        setError(err?.message || 'Please fix the highlighted fields before saving.');
        return null;
      }
    },
  }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setDateSubmitAttempted(true);

    try {
      const payload = buildValidatedPayload();
      await onSave(payload);
    } catch (err: any) {
      setError(err?.message || 'Failed to save changes.');
    } finally {
      // Always reset saving flag to prevent stuck "Saving..." state (fixes B5)
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-background p-4 sm:p-6 min-w-0">
      <div className="mb-5 flex items-start justify-between gap-3 border-b border-border/60 pb-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-headings">
            {isEditing ? 'Edit Item' : 'Add New Item'}
          </h2>
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {initialItem ? `ID: ${initialItem.id}` : 'Will be saved as a new entry'}
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 rounded-full p-2 text-muted-foreground transition-colors hover:bg-muted-foreground/20 hover:text-headings cursor-pointer"
          aria-label="Close editor"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-500 [overflow-wrap:anywhere]"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4 min-w-0">
        {collection === 'links' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-sm min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="item-link-label" className="font-medium text-headings">
                  Label
                </label>
                <CharCounter current={label.length} max={FIELD_LIMITS.contactLabel} />
              </div>
              <input
                id="item-link-label"
                type="text"
                value={label}
                maxLength={FIELD_LIMITS.contactLabel}
                onChange={(e) => setLabel(e.target.value.slice(0, FIELD_LIMITS.contactLabel))}
                placeholder="GitHub, LinkedIn, Email..."
                required
                className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-sm min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="item-link-name" className="font-medium text-headings">
                  Display Name
                </label>
                <CharCounter current={name.length} max={FIELD_LIMITS.contactName} />
              </div>
              <input
                id="item-link-name"
                type="text"
                value={name}
                maxLength={FIELD_LIMITS.contactName}
                onChange={(e) => setName(e.target.value.slice(0, FIELD_LIMITS.contactName))}
                placeholder="username or email"
                required
                className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-sm sm:col-span-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="item-link-url" className="font-medium text-headings">
                  URL
                </label>
                <CharCounter current={contactUrl.length} max={FIELD_LIMITS.contactUrl} />
              </div>
              <input
                id="item-link-url"
                type="text"
                value={contactUrl}
                maxLength={FIELD_LIMITS.contactUrl}
                onChange={(e) => setContactUrl(e.target.value.slice(0, FIELD_LIMITS.contactUrl))}
                placeholder="https://... or mailto:..."
                required
                className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-sm sm:col-span-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="item-title-input" className="font-medium text-headings">
                  {collection === 'custom' && resolvedCustomSchema
                    ? resolvedCustomSchema.titleLabel
                    : 'Title'}
                </label>
                <CharCounter current={title.length} max={FIELD_LIMITS.itemTitle} />
              </div>
              <input
                id="item-title-input"
                type="text"
                value={title}
                maxLength={FIELD_LIMITS.itemTitle}
                onChange={(e) => setTitle(e.target.value.slice(0, FIELD_LIMITS.itemTitle))}
                placeholder="Enter title..."
                required
                className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
              />
            </div>

            {(collection === 'talks' || collection === 'awards') && (
              <>
                <div className="flex flex-col gap-1.5 text-sm min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="item-event-input" className="font-medium text-headings">
                      Event / Organizer
                    </label>
                    <CharCounter current={event.length} max={FIELD_LIMITS.itemEvent} />
                  </div>
                  <input
                    id="item-event-input"
                    type="text"
                    value={event}
                    maxLength={FIELD_LIMITS.itemEvent}
                    onChange={(e) => setEvent(e.target.value.slice(0, FIELD_LIMITS.itemEvent))}
                    required
                    className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5 text-sm min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="item-location-input" className="font-medium text-headings">
                      Location
                    </label>
                    <CharCounter current={location.length} max={FIELD_LIMITS.itemLocation} />
                  </div>
                  <input
                    id="item-location-input"
                    type="text"
                    value={location}
                    maxLength={FIELD_LIMITS.itemLocation}
                    onChange={(e) => setLocation(e.target.value.slice(0, FIELD_LIMITS.itemLocation))}
                    required
                    className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                  />
                </div>
                <DatePeriodInput
                  label="Date / Period"
                  value={period}
                  onChange={setPeriod}
                  showAllErrors={dateSubmitAttempted}
                  idPrefix="item-period"
                />
              </>
            )}

            {(collection === 'jobs' || collection === 'edu') && (
              <>
                <div className="flex flex-col gap-1.5 text-sm min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="item-company-input" className="font-medium text-headings">
                      {collection === 'edu' ? 'School / Institution' : 'Company / Organization'}
                    </label>
                    <CharCounter current={company.length} max={FIELD_LIMITS.itemCompany} />
                  </div>
                  <input
                    id="item-company-input"
                    type="text"
                    value={company}
                    maxLength={FIELD_LIMITS.itemCompany}
                    onChange={(e) => setCompany(e.target.value.slice(0, FIELD_LIMITS.itemCompany))}
                    required
                    className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5 text-sm min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="item-job-location-input" className="font-medium text-headings">
                      Location
                    </label>
                    <CharCounter current={location.length} max={FIELD_LIMITS.itemLocation} />
                  </div>
                  <input
                    id="item-job-location-input"
                    type="text"
                    value={location}
                    maxLength={FIELD_LIMITS.itemLocation}
                    onChange={(e) => setLocation(e.target.value.slice(0, FIELD_LIMITS.itemLocation))}
                    required
                    className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                  />
                </div>
                <DatePeriodInput
                  label="Date / Period"
                  value={period}
                  onChange={setPeriod}
                  showAllErrors={dateSubmitAttempted}
                  idPrefix="item-period"
                />
              </>
            )}

            {collection === 'posts' && (
              <>
                <div className="flex flex-col gap-1.5 text-sm min-w-0">
                  <label htmlFor="item-post-date" className="font-medium text-headings">
                    Publish Date (Optional)
                  </label>
                  <input
                    id="item-post-date"
                    type="date"
                    value={postDate}
                    onChange={(e) => setPostDate(e.target.value)}
                    className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5 text-sm min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="item-seo-keywords" className="font-medium text-headings">
                      SEO Keywords
                    </label>
                    <CharCounter
                      current={seoKeywords.length}
                      max={FIELD_LIMITS.postSeoKeywords}
                    />
                  </div>
                  <input
                    id="item-seo-keywords"
                    type="text"
                    value={seoKeywords}
                    maxLength={FIELD_LIMITS.postSeoKeywords}
                    onChange={(e) =>
                      setSeoKeywords(e.target.value.slice(0, FIELD_LIMITS.postSeoKeywords))
                    }
                    placeholder="engineering, react, notes"
                    className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5 text-sm sm:col-span-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="item-seo-desc" className="font-medium text-headings">
                      Short Description (SEO)
                    </label>
                    <CharCounter
                      current={seoDesc.length}
                      max={FIELD_LIMITS.postSeoDescription}
                    />
                  </div>
                  <input
                    id="item-seo-desc"
                    type="text"
                    value={seoDesc}
                    maxLength={FIELD_LIMITS.postSeoDescription}
                    onChange={(e) =>
                      setSeoDesc(e.target.value.slice(0, FIELD_LIMITS.postSeoDescription))
                    }
                    placeholder="Article summary..."
                    required
                    className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                  />
                </div>
              </>
            )}

            {collection === 'custom' && resolvedCustomSchema && (
              <>
                {resolvedCustomSchema.fields.map((field) => {
                  if (isPeriodCustomField(field)) {
                    const pVal = customPeriodValues[field.key] || createEmptyDatePeriod();
                    return (
                      <DatePeriodInput
                        key={field.key}
                        label={field.label}
                        value={pVal}
                        onChange={(nextPeriod) =>
                          setCustomPeriodValues((prev) => ({
                            ...prev,
                            [field.key]: nextPeriod,
                          }))
                        }
                        showAllErrors={dateSubmitAttempted}
                        idPrefix={`custom-period-${field.key}`}
                      />
                    );
                  }

                  const val = customValues[field.key];
                  const maxLen = getCustomFieldMaxLength(field);
                  const setVal = (nextVal: any) =>
                    setCustomValues((prev) => ({
                      ...prev,
                      [field.key]: typeof nextVal === 'string' ? nextVal.slice(0, maxLen) : nextVal,
                    }));

                  if (field.type === 'slider') {
                    const num = typeof val === 'number' ? val : Number(val) || 80;
                    return (
                      <div
                        key={field.key}
                        className="flex flex-col gap-2.5 rounded-xl border border-border p-4 sm:col-span-2 min-w-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span className="font-medium text-headings [overflow-wrap:anywhere]">
                            {field.label}
                          </span>
                          <span className="rounded-full bg-muted-foreground/20 px-2.5 py-0.5 text-xs font-medium text-headings tabular-nums shrink-0">
                            {num}% · {getProficiencyLabel(num)}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={100}
                          value={num}
                          onChange={(e) => {
                            setSliderTouched(true);
                            setVal(Number(e.target.value));
                          }}
                          className="w-full accent-headings cursor-pointer"
                        />
                        <div className="h-1.5 w-full rounded-full bg-muted-foreground/20 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-headings transition-all duration-200"
                            style={{ width: `${num}%` }}
                          />
                        </div>
                      </div>
                    );
                  }

                  if (field.type === 'textarea') {
                    const strVal = String(val || '');
                    return (
                      <div
                        key={field.key}
                        className="flex flex-col gap-1.5 text-sm sm:col-span-2 min-w-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`custom-field-${field.key}`}
                            className="font-medium text-headings [overflow-wrap:anywhere]"
                          >
                            {field.label}
                            {!field.required && ' (Optional)'}
                          </label>
                          <CharCounter current={strVal.length} max={maxLen} />
                        </div>
                        <textarea
                          id={`custom-field-${field.key}`}
                          rows={3}
                          value={strVal}
                          maxLength={maxLen}
                          onChange={(e) => setVal(e.target.value)}
                          placeholder={field.placeholder || ''}
                          required={Boolean(field.required)}
                          className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                        />
                      </div>
                    );
                  }

                  if (field.type === 'tags') {
                    const strVal = String(val || '');
                    const tagPreview = strVal
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean);
                    return (
                      <div key={field.key} className="flex flex-col gap-1.5 text-sm min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`custom-field-${field.key}`}
                            className="font-medium text-headings [overflow-wrap:anywhere]"
                          >
                            {field.label} (comma-separated){!field.required && ' (Optional)'}
                          </label>
                          <CharCounter current={strVal.length} max={maxLen} />
                        </div>
                        <input
                          id={`custom-field-${field.key}`}
                          type="text"
                          value={strVal}
                          maxLength={maxLen}
                          onChange={(e) => setVal(e.target.value)}
                          placeholder={field.placeholder || 'Item 1, Item 2'}
                          required={Boolean(field.required)}
                          className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                        />
                        {tagPreview.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {tagPreview.map((tag, i) => (
                              <span
                                key={`${tag}-${i}`}
                                className="max-w-full rounded-full border border-border/70 bg-muted-foreground/15 px-2 py-0.5 text-[11px] text-foreground [overflow-wrap:anywhere]"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const strVal = String(val ?? '');
                  return (
                    <div key={field.key} className="flex flex-col gap-1.5 text-sm min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`custom-field-${field.key}`}
                          className="font-medium text-headings [overflow-wrap:anywhere]"
                        >
                          {field.label}
                          {!field.required && ' (Optional)'}
                        </label>
                        {field.type !== 'date' && (
                          <CharCounter current={strVal.length} max={maxLen} />
                        )}
                      </div>
                      <input
                        id={`custom-field-${field.key}`}
                        type={
                          field.type === 'number'
                            ? 'number'
                            : field.type === 'date'
                            ? 'date'
                            : 'text'
                        }
                        step={field.type === 'number' ? 'any' : undefined}
                        maxLength={field.type === 'date' ? undefined : maxLen}
                        value={strVal}
                        onChange={(e) => setVal(e.target.value)}
                        placeholder={field.placeholder || ''}
                        required={Boolean(field.required)}
                        className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                      />
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}

        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-border/60 bg-muted-foreground/10 px-3.5 py-2 text-xs text-muted-foreground min-w-0">
          <span className="shrink-0">Auto-generated slug from title:</span>
          <code className="font-mono text-headings [overflow-wrap:anywhere]">{autoSlug}</code>
        </div>

        {supportsLinks && (
          <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-headings">
                <Link2 className="h-4 w-4" />
                <span>Links ({links.length})</span>
              </div>
              <button
                type="button"
                onClick={handleAddLinkRow}
                className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs font-medium text-headings transition-colors hover:bg-muted-foreground/20 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Link
              </button>
            </div>

            {links.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No links yet. Click &ldquo;Add Link&rdquo; to add one or more URLs (displayed as a
                link icon next to the title).
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {links.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-2 rounded-xl border border-border/60 p-2.5 sm:border-0 sm:p-0 sm:flex-row sm:items-center min-w-0"
                  >
                    <div className="flex items-center gap-1.5 sm:w-52 min-w-0">
                      <input
                        type="text"
                        value={item.label || ''}
                        maxLength={FIELD_LIMITS.linkRowLabel}
                        onChange={(e) => handleUpdateLinkRow(idx, 'label', e.target.value)}
                        placeholder="Label (e.g. GitHub / Demo)"
                        aria-label={`Link label ${idx + 1}`}
                        className="min-w-0 flex-1 rounded-xl border border-border bg-transparent px-3 py-1.5 text-xs text-headings focus:border-headings focus:outline-none"
                      />
                      <CharCounter
                        current={(item.label || '').length}
                        max={FIELD_LIMITS.linkRowLabel}
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <input
                        type="text"
                        value={item.url}
                        maxLength={FIELD_LIMITS.linkRowUrl}
                        onChange={(e) => handleUpdateLinkRow(idx, 'url', e.target.value)}
                        placeholder="https://..."
                        aria-label={`Link URL ${idx + 1}`}
                        className="min-w-0 flex-1 rounded-xl border border-border bg-transparent px-3 py-1.5 text-xs text-headings focus:border-headings focus:outline-none"
                      />
                      <CharCounter
                        current={item.url.length}
                        max={FIELD_LIMITS.linkRowUrl}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveLinkRow(idx)}
                      className="self-end sm:self-auto shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                      aria-label="Remove link"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {supportsBody && (
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-sm font-medium text-headings [overflow-wrap:anywhere]">
                  {collection === 'custom' && resolvedCustomSchema
                    ? resolvedCustomSchema.bodyLabel
                    : 'Content / Description (Markdown)'}
                </span>
                <CharCounter current={body.length} max={bodyMaxLength} />
              </div>
              <div className="inline-flex shrink-0 rounded-full border border-border p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewMode(false)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition-colors cursor-pointer ${
                    !previewMode
                      ? 'bg-muted-foreground/30 text-headings font-medium'
                      : 'text-muted-foreground'
                  }`}
                >
                  <Edit3 className="h-3 w-3" />
                  Write
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode(true)}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition-colors cursor-pointer ${
                    previewMode
                      ? 'bg-muted-foreground/30 text-headings font-medium'
                      : 'text-muted-foreground'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  Preview
                </button>
              </div>
            </div>

            {previewMode ? (
              <div className="min-h-[140px] rounded-xl border border-border p-4 text-sm text-foreground min-w-0">
                {body.trim() ? (
                  <SafeMarkdown content={body} className="prose dark:prose-invert prose-sm max-w-none" />
                ) : (
                  <p className="text-muted-foreground">No text yet...</p>
                )}
              </div>
            ) : (
              <textarea
                rows={collection === 'custom' && customLayout === 'skill' ? 3 : 6}
                value={body}
                maxLength={bodyMaxLength}
                onChange={(e) => setBody(e.target.value.slice(0, bodyMaxLength))}
                placeholder="Write a description or article in Markdown..."
                className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-sm text-headings leading-relaxed focus:border-headings focus:outline-none"
              />
            )}
          </div>
        )}

        {supportsImages && (
          <div className="flex flex-col gap-3 rounded-xl border border-border p-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-headings">
                <ImageIcon className="h-4 w-4 shrink-0" />
                <span>Image Gallery ({images.length})</span>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-xs font-medium text-headings transition-colors hover:bg-muted-foreground/20 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Uploading...' : 'Upload Photos'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  multiple
                  disabled={uploading}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {images.map((img, idx) => (
                  <div
                    key={`${img.src}-${idx}`}
                    className="flex items-center gap-3 rounded-xl border border-border/70 p-2 min-w-0"
                  >
                    <img
                      src={img.thumbSrc || img.src}
                      alt={img.alt || ''}
                      className="h-10 w-14 sm:h-12 sm:w-20 shrink-0 rounded-md object-cover bg-muted-foreground/10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <input
                          type="text"
                          value={img.alt || ''}
                          maxLength={FIELD_LIMITS.imageAlt}
                          onChange={(e) => {
                            const val = e.target.value.slice(0, FIELD_LIMITS.imageAlt);
                            setImages((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, alt: val } : item))
                            );
                          }}
                          placeholder="Alt text..."
                          aria-label={`Image alt text ${idx + 1}`}
                          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs text-headings focus:border-border focus:outline-none"
                        />
                        <CharCounter
                          current={(img.alt || '').length}
                          max={FIELD_LIMITS.imageAlt}
                        />
                      </div>
                      <p className="truncate px-1.5 text-[11px] text-muted-foreground">{img.src}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="shrink-0 rounded-full p-1.5 text-muted-foreground hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                      aria-label="Remove image"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center min-w-0">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <input
                  type="text"
                  value={newImageSrc}
                  maxLength={FIELD_LIMITS.imageSrcUrl}
                  onChange={(e) =>
                    setNewImageSrc(e.target.value.slice(0, FIELD_LIMITS.imageSrcUrl))
                  }
                  placeholder="Or paste an image URL (https://... or /uploads/...)"
                  aria-label="Image URL"
                  className="min-w-0 flex-1 rounded-xl border border-border bg-transparent px-3 py-1.5 text-xs text-headings focus:border-headings focus:outline-none"
                />
                <CharCounter
                  current={newImageSrc.length}
                  max={FIELD_LIMITS.imageSrcUrl}
                />
              </div>
              <div className="flex items-center gap-1.5 sm:w-44 min-w-0">
                <input
                  type="text"
                  value={newImageAlt}
                  maxLength={FIELD_LIMITS.imageAlt}
                  onChange={(e) => setNewImageAlt(e.target.value.slice(0, FIELD_LIMITS.imageAlt))}
                  placeholder="Caption / Alt"
                  aria-label="Image caption or alt"
                  className="min-w-0 flex-1 rounded-xl border border-border bg-transparent px-3 py-1.5 text-xs text-headings focus:border-headings focus:outline-none"
                />
                <CharCounter current={newImageAlt.length} max={FIELD_LIMITS.imageAlt} />
              </div>
              <button
                type="button"
                onClick={handleAddImageUrl}
                className="inline-flex shrink-0 items-center justify-center gap-1 rounded-full border border-border px-3.5 py-1.5 text-xs font-medium text-headings hover:bg-muted-foreground/20 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center justify-end gap-2.5 border-t border-border/60 pt-4">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-full border border-border px-4 py-2 text-sm text-foreground transition-colors hover:text-headings cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="rounded-full bg-headings px-5 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
});

export default ItemEditor;
