import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  LogOut,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_AVATAR_PATH } from '@shared/defaults';
import { FIELD_LIMITS, validateFieldMaxLength } from '@shared/field-limits';
import {
  applyItemOrder,
  getResolvedCategorySchema,
  readEntryFieldValue,
  slugify,
} from '@shared/presets';
import type {
  CategoriesConfig,
  CategoryLayout,
  CategorySection,
  CollectionKey,
  ContentItemRecord,
  PortfolioBundle,
  SiteConfig,
} from '@shared/types';
import { formatPeriodRange, formatSinglePeriod } from '@shared/utils';
import CharCounter from '@/components/ui/CharCounter';
import SafeMarkdown from '@/components/ui/SafeMarkdown';
import { useAuthStatus } from '@/hooks/auth-status-context';
import { ApiError, apiFetch, isAbortError } from '@/lib/api';
import AuthGate from './AuthGate';
import AvatarCropModal from './AvatarCropModal';
import CategoryConfigurator from './CategoryConfigurator';
import ItemEditor, { type ItemEditorHandle, type ItemSavePayload } from './ItemEditor';
import LivePreviewPanel from './LivePreviewPanel';

type DashboardTab = 'content' | 'categories' | 'profile';

const DEFAULT_BUILTIN_LABELS: Record<Exclude<CollectionKey, 'custom'>, string> = {
  jobs: 'Volunteering',
  edu: 'Education',
  awards: 'Awards',
  talks: 'Speaking',
  links: 'Contact',
  posts: 'Writing',
};

const BUILTIN_ORDER: Exclude<CollectionKey, 'custom'>[] = [
  'jobs',
  'edu',
  'awards',
  'talks',
  'links',
  'posts',
];

function cloneBundle(bundle: PortfolioBundle): PortfolioBundle {
  return JSON.parse(JSON.stringify(bundle)) as PortfolioBundle;
}

function serializeComparableBundle(bundle: PortfolioBundle | null): string {
  if (!bundle) return '';
  return JSON.stringify({
    site: bundle.site,
    categories: bundle.categories,
    about: bundle.about,
    items: bundle.items,
  });
}

function applyItemPayloadToBundle(
  prev: PortfolioBundle,
  payload: ItemSavePayload
): PortfolioBundle {
  const next = cloneBundle(prev);
  const collection = payload.collection;
  const resolvedCategory =
    collection === 'custom'
      ? slugify(payload.category || payload.frontmatter?.category || 'general')
      : undefined;

  const list = [...(next.items[collection] || [])];
  const baseSlug = slugify(payload.id.split('/').pop() || payload.id || 'entry');
  const toFullId = (slug: string) =>
    collection === 'custom' && resolvedCategory ? `${resolvedCategory}/${slug}` : slug;

  if (payload.previousId) {
    const existingIdx = list.findIndex((it) => {
      if (it.id !== payload.previousId) return false;
      if (collection === 'custom' && resolvedCategory && it.category !== resolvedCategory) {
        return false;
      }
      return true;
    });

    const otherIds = new Set(
      list.filter((_, idx) => idx !== existingIdx).map((it) => it.id.toLowerCase())
    );
    let candidateSlug = baseSlug;
    let counter = 2;
    while (otherIds.has(toFullId(candidateSlug).toLowerCase())) {
      candidateSlug = `${baseSlug}-${counter++}`;
    }
    const finalId = toFullId(candidateSlug);
    const record: ContentItemRecord = {
      id: finalId,
      collection,
      ...(resolvedCategory ? { category: resolvedCategory } : {}),
      frontmatter: resolvedCategory
        ? { ...payload.frontmatter, category: resolvedCategory }
        : payload.frontmatter,
      body: payload.body,
    };

    if (existingIdx >= 0) {
      const oldId = list[existingIdx].id;
      list[existingIdx] = record;
      if (oldId !== finalId && next.categories.itemOrders) {
        const orderKey =
          collection === 'custom' && resolvedCategory
            ? `custom:${resolvedCategory}`
            : collection;
        const orderArr = next.categories.itemOrders[orderKey];
        if (Array.isArray(orderArr)) {
          next.categories.itemOrders[orderKey] = orderArr.map((id) =>
            id === oldId ? finalId : id
          );
        }
      }
    } else {
      list.push(record);
    }
  } else {
    const existingIds = new Set(list.map((it) => it.id.toLowerCase()));
    let candidateSlug = baseSlug;
    let counter = 2;
    while (existingIds.has(toFullId(candidateSlug).toLowerCase())) {
      candidateSlug = `${baseSlug}-${counter++}`;
    }
    const finalId = toFullId(candidateSlug);
    const record: ContentItemRecord = {
      id: finalId,
      collection,
      ...(resolvedCategory ? { category: resolvedCategory } : {}),
      frontmatter: resolvedCategory
        ? { ...payload.frontmatter, category: resolvedCategory }
        : payload.frontmatter,
      body: payload.body,
    };
    list.push(record);
  }

  next.items[collection] = list;
  return next;
}

export default function AdminDashboard() {
  const { status, loading: authLoading, refreshStatus } = useAuthStatus();

  // Separate Saved State (permanent storage) and Draft State (live edits & Live Preview)
  const [savedBundle, setSavedBundle] = useState<PortfolioBundle | null>(null);
  const [draftBundle, setDraftBundle] = useState<PortfolioBundle | null>(null);
  const [bundleLoading, setBundleLoading] = useState(false);
  const [savingBundle, setSavingBundle] = useState(false);

  const [tab, setTab] = useState<DashboardTab>('content');
  const [activeCategoryKey, setActiveCategoryKey] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingItem, setEditingItem] = useState<ContentItemRecord | null | undefined>(undefined);
  const [activeNewItemDraft, setActiveNewItemDraft] = useState<ContentItemRecord | null>(null);
  const itemEditorRef = useRef<ItemEditorHandle | null>(null);

  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);
  const [dragOverSectionId, setDragOverSectionId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Live Preview controls (split-screen on xl desktop, toggle/tab on mobile & tablet)
  const [showDesktopPreview, setShowDesktopPreview] = useState(true);
  const [mobilePane, setMobilePane] = useState<'editor' | 'preview'>('editor');
  const [previewPage, setPreviewPage] = useState<'home' | 'writing'>('home');

  // Category configuration state
  const [showAddCategory, setShowAddCategory] = useState(true);
  const [configuringSection, setConfiguringSection] = useState<CategorySection | null>(null);
  const [editingSectionDraft, setEditingSectionDraft] = useState<{
    id: string;
    value: string;
    initialValue: string;
  } | null>(null);

  // Profile & About UI helpers
  const [aboutPreview, setAboutPreview] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarCropFile, setAvatarCropFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);

  const bundle = draftBundle;
  const siteDraft = draftBundle?.site ?? null;
  const aboutBodyDraft = draftBundle?.about.body ?? '';

  const savedSnapshot = useMemo(() => serializeComparableBundle(savedBundle), [savedBundle]);
  const draftSnapshot = useMemo(() => serializeComparableBundle(draftBundle), [draftBundle]);
  const hasUnsavedChanges = Boolean(
    savedBundle && draftBundle && savedSnapshot !== draftSnapshot
  );
  const hasPendingItemDraft = editingItem !== undefined && activeNewItemDraft !== null;
  const hasAnyUnsavedWork = hasUnsavedChanges || hasPendingItemDraft;

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Warn user before leaving page with unsaved draft changes
  useEffect(() => {
    if (!hasAnyUnsavedWork) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasAnyUnsavedWork]);

  const syncFromSavedBundle = useCallback((data: PortfolioBundle) => {
    const clean = cloneBundle(data);
    setSavedBundle(clean);
    setDraftBundle(cloneBundle(data));
    setAvatarPreviewUrl(null);
    document.title = data.site?.author?.name
      ? `${data.site.author.name} — Dashboard`
      : 'Dashboard';
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof ApiError && err.status === 401) {
        notify('err', 'Session expired. Please sign in again.');
        void refreshStatus();
        return;
      }
      const msg = err instanceof Error && err.message ? err.message : fallbackMessage;
      notify('err', msg);
    },
    [notify, refreshStatus]
  );

  const loadBundle = useCallback(
    async (showSpinner = false, signal?: AbortSignal) => {
      if (showSpinner) setBundleLoading(true);
      try {
        const data = await apiFetch<PortfolioBundle>('/api/admin/bundle', { signal });
        syncFromSavedBundle(data);
      } catch (err: any) {
        if (isAbortError(err)) return;
        handleApiError(err, 'Failed to load dashboard content.');
      } finally {
        if (showSpinner && !signal?.aborted) setBundleLoading(false);
      }
    },
    [handleApiError, syncFromSavedBundle]
  );

  useEffect(() => {
    if (!status?.authenticated || !status.storageConfigured) return;
    const controller = new AbortController();
    loadBundle(true, controller.signal);
    return () => controller.abort();
  }, [status?.authenticated, status?.storageConfigured, loadBundle]);

  const handleLogout = async () => {
    if (
      hasAnyUnsavedWork &&
      !window.confirm('You have unsaved draft changes. Sign out and discard them?')
    ) {
      return;
    }
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setSavedBundle(null);
    setDraftBundle(null);
    setEditingItem(undefined);
    setActiveNewItemDraft(null);
    await refreshStatus();
  };

  /**
   * Explicitly persist the entire Draft State (including any open modified ItemEditor form)
   * into permanent storage.
   */
  const handlePublishDraft = async () => {
    if (!draftBundle || !savedBundle || savingBundle || uploadingAvatar) return;

    let bundleToSave = draftBundle;
    let committedPendingItem = false;

    if (hasPendingItemDraft) {
      const pendingPayload = itemEditorRef.current?.validateAndBuildPayload();
      if (!pendingPayload) {
        setMobilePane('editor');
        notify('err', 'Please complete or fix the highlighted fields in the open item form before saving.');
        return;
      }
      bundleToSave = applyItemPayloadToBundle(draftBundle, pendingPayload);
      committedPendingItem = true;
    }

    const checks = [
      validateFieldMaxLength('Full Name', bundleToSave.site.author.name, FIELD_LIMITS.authorName),
      validateFieldMaxLength(
        'Headline',
        bundleToSave.site.author.headline,
        FIELD_LIMITS.authorHeadline
      ),
      validateFieldMaxLength(
        'Location',
        bundleToSave.site.author.location,
        FIELD_LIMITS.authorLocation
      ),
      validateFieldMaxLength(
        'Pronouns',
        bundleToSave.site.author.pronouns,
        FIELD_LIMITS.authorPronouns
      ),
      validateFieldMaxLength(
        'Meta Description (SEO)',
        bundleToSave.site.seo.description,
        FIELD_LIMITS.seoDescription
      ),
      validateFieldMaxLength('About Section', bundleToSave.about.body, FIELD_LIMITS.aboutBody),
    ].filter(Boolean);

    if (checks.length > 0) {
      notify('err', checks[0] as string);
      return;
    }

    setSavingBundle(true);
    try {
      const cleanedSite: SiteConfig = {
        ...bundleToSave.site,
        author: {
          name: bundleToSave.site.author.name.trim(),
          headline: bundleToSave.site.author.headline.trim(),
          location: bundleToSave.site.author.location.trim(),
          pronouns: bundleToSave.site.author.pronouns.trim(),
          avatar: bundleToSave.site.author.avatar || DEFAULT_AVATAR_PATH,
        },
        seo: {
          ...bundleToSave.site.seo,
          title: bundleToSave.site.author.name.trim() || 'Portfolio',
          description: bundleToSave.site.seo.description.trim(),
        },
      };

      const data = await apiFetch<{ bundle: PortfolioBundle }>('/api/admin/bundle', {
        method: 'PUT',
        body: {
          site: cleanedSite,
          about: bundleToSave.about,
          categories: bundleToSave.categories,
          items: bundleToSave.items,
          expectedRevision: savedBundle.revision,
        },
      });

      if (committedPendingItem) {
        setEditingItem(undefined);
        setActiveNewItemDraft(null);
      }
      syncFromSavedBundle(data.bundle);
      notify('ok', 'Changes saved! Your website is now live.');
    } catch (err: any) {
      handleApiError(err, 'Failed to save changes.');
    } finally {
      setSavingBundle(false);
    }
  };

  /**
   * Discard all unsaved draft modifications and restore the last saved snapshot.
   */
  const handleDiscardDraft = () => {
    if (!savedBundle || !hasAnyUnsavedWork) return;
    setDraftBundle(cloneBundle(savedBundle));
    setEditingItem(undefined);
    setActiveNewItemDraft(null);
    setConfiguringSection(null);
    setEditingSectionDraft(null);
    setAvatarPreviewUrl(null);
    notify('ok', 'Draft changes discarded.');
  };

  const categoryTabs = useMemo(() => {
    const sections = bundle?.categories.sections || [];
    const labelById = new Map<string, string>(sections.map((s) => [s.id, s.label]));

    const builtins = BUILTIN_ORDER.map((id) => ({
      key: id,
      collection: id as CollectionKey,
      customId: undefined as string | undefined,
      layout: 'timeline' as CategoryLayout,
      section: undefined as CategorySection | undefined,
      label: labelById.get(id) || DEFAULT_BUILTIN_LABELS[id],
      count: (bundle?.items[id] || []).length,
    }));

    const customSecs = sections
      .filter((s) => s.kind === 'custom')
      .map((s) => ({
        key: `custom:${s.id}`,
        collection: 'custom' as CollectionKey,
        customId: s.id,
        layout: (s.layout || 'timeline') as CategoryLayout,
        section: s,
        label: s.label,
        count: (bundle?.items.custom || []).filter((it) => it.category === s.id).length,
      }));

    return [...builtins, ...customSecs];
  }, [bundle]);

  // Dynamically initialize active category tab instead of hardcoding 'talks' (fixes B9)
  useEffect(() => {
    if (categoryTabs.length === 0) return;
    if (!activeCategoryKey || !categoryTabs.some((t) => t.key === activeCategoryKey)) {
      setActiveCategoryKey(categoryTabs[0].key);
    }
  }, [categoryTabs, activeCategoryKey]);

  const currentTabMeta =
    categoryTabs.find((c) => c.key === activeCategoryKey) || categoryTabs[0];

  const currentItems = useMemo(() => {
    if (!bundle || !currentTabMeta) return [];
    const rawList =
      currentTabMeta.collection === 'custom'
        ? bundle.items.custom.filter((it) => it.category === currentTabMeta.customId)
        : bundle.items[currentTabMeta.collection] || [];

    const orderedList = applyItemOrder(
      rawList,
      bundle.categories.itemOrders?.[currentTabMeta.key]
    );

    const q = searchQuery.trim().toLowerCase();
    if (!q) return orderedList;
    return orderedList.filter((it) => {
      const customVals =
        it.frontmatter.customFields && typeof it.frontmatter.customFields === 'object'
          ? Object.values(it.frontmatter.customFields).flatMap((v) =>
              Array.isArray(v) ? v : [v]
            )
          : [];
      const text = [
        it.frontmatter.title,
        it.frontmatter.label,
        it.frontmatter.name,
        it.frontmatter.event,
        it.frontmatter.company,
        it.frontmatter.subtitle,
        it.frontmatter.issuer,
        it.frontmatter.role,
        it.frontmatter.skillGroup,
        ...(Array.isArray(it.frontmatter.techStack) ? it.frontmatter.techStack : []),
        ...customVals,
        it.body,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    });
  }, [bundle, currentTabMeta, searchQuery]);

  // Merge active Draft Bundle + transient activeNewItemDraft / live edits + local avatar preview for Live Preview
  const effectivePreviewBundle = useMemo<PortfolioBundle | null>(() => {
    if (!draftBundle) return null;

    let merged: PortfolioBundle = draftBundle;

    if (avatarPreviewUrl) {
      merged = {
        ...merged,
        site: {
          ...merged.site,
          author: {
            ...merged.site.author,
            avatar: avatarPreviewUrl,
          },
        },
      };
    }

    if (editingItem !== undefined && activeNewItemDraft) {
      const col = activeNewItemDraft.collection;
      const existingList = [...(merged.items[col] || [])];
      if (editingItem) {
        const idx = existingList.findIndex(
          (it) =>
            it.id === editingItem.id &&
            (col !== 'custom' || it.category === editingItem.category)
        );
        if (idx >= 0) {
          existingList[idx] = { ...activeNewItemDraft, id: editingItem.id };
        } else {
          existingList.push(activeNewItemDraft);
        }
      } else {
        // Adding a new item: replace any prior synthetic draft entry cleanly (zero duplication)
        const existingDraftIdx = existingList.findIndex((it) => it.id === activeNewItemDraft.id);
        if (existingDraftIdx >= 0) {
          existingList[existingDraftIdx] = activeNewItemDraft;
        } else {
          existingList.push(activeNewItemDraft);
        }
      }
      merged = {
        ...merged,
        items: {
          ...merged.items,
          [col]: existingList,
        },
      };
    }

    return merged;
  }, [draftBundle, avatarPreviewUrl, editingItem, activeNewItemDraft]);

  const hiddenActiveSection = useMemo(() => {
    if (!draftBundle || tab !== 'content' || !currentTabMeta) return null;
    if (currentTabMeta.collection === 'posts') return null;
    const sectionId =
      currentTabMeta.collection === 'custom' ? currentTabMeta.customId : currentTabMeta.collection;
    if (!sectionId) return null;
    const secIndex = draftBundle.categories.sections.findIndex((s) => s.id === sectionId);
    if (secIndex === -1) return null;
    const sec = draftBundle.categories.sections[secIndex];
    return sec.visible === false ? { index: secIndex, label: sec.label } : null;
  }, [draftBundle, tab, currentTabMeta]);

  /**
   * Apply ItemEditor changes into Draft State (live preview updates immediately;
   * permanent save happens only when clicking Save Changes).
   */
  const handleApplyItemToDraft = async (payload: ItemSavePayload) => {
    setDraftBundle((prev) => (prev ? applyItemPayloadToBundle(prev, payload) : prev));

    setEditingItem(undefined);
    setActiveNewItemDraft(null);
    notify('ok', 'Item applied to draft. Click "Save Changes" to publish.');
  };

  const handleDeleteItem = (item: ContentItemRecord) => {
    const label = item.frontmatter.title || item.frontmatter.label || item.id;
    if (!window.confirm(`Remove "${label}" from draft?`)) return;

    setDraftBundle((prev) => {
      if (!prev) return prev;
      const next = cloneBundle(prev);
      const list = next.items[item.collection] || [];
      next.items[item.collection] = list.filter((it) => {
        if (it.id !== item.id) return true;
        if (item.collection === 'custom' && it.category !== item.category) return true;
        return false;
      });
      const orderKey =
        item.collection === 'custom' && item.category
          ? `custom:${item.category}`
          : item.collection;
      if (next.categories.itemOrders?.[orderKey]) {
        next.categories.itemOrders[orderKey] = next.categories.itemOrders[orderKey].filter(
          (id) => id !== item.id
        );
      }
      return next;
    });
    notify('ok', `"${label}" removed from draft. Click "Save Changes" to publish.`);
  };

  const handleDuplicateItem = (item: ContentItemRecord) => {
    if (!draftBundle || !currentTabMeta) return;
    const originalLabel = item.frontmatter.title || item.frontmatter.label || item.id;

    setDraftBundle((prev) => {
      if (!prev) return prev;
      const next = cloneBundle(prev);
      const list = [...(next.items[item.collection] || [])];
      const clonedFm = JSON.parse(JSON.stringify(item.frontmatter || {})) as Record<string, any>;

      let baseTitle = '';
      if (item.collection === 'links') {
        baseTitle = `${String(clonedFm.label || item.id)} (Copy)`.slice(
          0,
          FIELD_LIMITS.contactLabel
        );
        clonedFm.label = baseTitle;
      } else {
        baseTitle = `${String(clonedFm.title || item.id)} (Copy)`.slice(0, FIELD_LIMITS.itemTitle);
        clonedFm.title = baseTitle;
        if (item.collection === 'posts' && clonedFm.seo && typeof clonedFm.seo === 'object') {
          clonedFm.seo.title = baseTitle;
        }
      }

      const existingIds = new Set(list.map((it) => it.id.toLowerCase()));
      const baseSlug = slugify(baseTitle);
      const toFullId = (slug: string) =>
        item.collection === 'custom' && item.category ? `${item.category}/${slug}` : slug;

      let candidateSlug = baseSlug;
      let counter = 2;
      while (existingIds.has(toFullId(candidateSlug).toLowerCase())) {
        candidateSlug = `${baseSlug}-${counter++}`;
      }
      const newId = toFullId(candidateSlug);
      const duplicated: ContentItemRecord = {
        id: newId,
        collection: item.collection,
        ...(item.category ? { category: item.category } : {}),
        frontmatter: clonedFm,
        body: item.body || '',
      };

      list.push(duplicated);
      next.items[item.collection] = list;

      const orderKey =
        item.collection === 'custom' && item.category
          ? `custom:${item.category}`
          : item.collection;
      const scopeIds = (
        item.collection === 'custom'
          ? list.filter((it) => it.category === item.category)
          : list
      ).map((it) => it.id);
      const prevOrder = next.categories.itemOrders?.[orderKey];
      const baseOrder =
        Array.isArray(prevOrder) && prevOrder.length > 0
          ? [
              ...prevOrder.filter((id) => scopeIds.includes(id) && id !== newId),
              ...scopeIds.filter((id) => !prevOrder.includes(id) && id !== newId),
            ]
          : scopeIds.filter((id) => id !== newId);

      const originIdx = baseOrder.indexOf(item.id);
      const nextOrder = [...baseOrder];
      if (originIdx >= 0) {
        nextOrder.splice(originIdx + 1, 0, newId);
      } else {
        nextOrder.push(newId);
      }

      next.categories.itemOrders = {
        ...(next.categories.itemOrders || {}),
        [orderKey]: nextOrder,
      };
      return next;
    });

    notify('ok', `"${originalLabel}" duplicated in draft. Click "Save Changes" to publish.`);
  };

  const handleCreateCategory = async (newSection: CategorySection): Promise<boolean> => {
    if (!draftBundle) return false;
    if (draftBundle.categories.sections.some((s) => s.id === newSection.id)) {
      notify('err', `A category with ID "${newSection.id}" already exists.`);
      return false;
    }

    setDraftBundle((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        categories: {
          ...prev.categories,
          sections: [...prev.categories.sections, newSection],
        },
      };
    });
    setActiveCategoryKey(`custom:${newSection.id}`);
    notify('ok', `Category "${newSection.label}" added to draft.`);
    return true;
  };

  const handleUpdateCustomCategory = async (updatedSection: CategorySection): Promise<boolean> => {
    if (!draftBundle) return false;
    setDraftBundle((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        categories: {
          ...prev.categories,
          sections: prev.categories.sections.map((s) =>
            s.id === updatedSection.id ? updatedSection : s
          ),
        },
      };
    });
    setConfiguringSection(null);
    notify('ok', `"${updatedSection.label}" updated in draft.`);
    return true;
  };

  const canDragSections = (bundle?.categories.sections.length || 0) > 1 && !savingBundle;

  const handleSectionDragStart = (e: DragEvent<HTMLLIElement>, sectionId: string) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('input, button, select, textarea') || !canDragSections) {
      e.preventDefault();
      return;
    }
    setDraggedSectionId(sectionId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', sectionId);
  };

  const handleSectionDragOver = (e: DragEvent<HTMLLIElement>, sectionId: string) => {
    if (!canDragSections || !draggedSectionId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverSectionId !== sectionId) {
      setDragOverSectionId(sectionId);
    }
  };

  const handleSectionDrop = (e: DragEvent<HTMLLIElement>, targetId: string) => {
    e.preventDefault();
    const sourceId = draggedSectionId;
    setDraggedSectionId(null);
    setDragOverSectionId(null);

    if (!draftBundle || !sourceId || sourceId === targetId) return;

    const currentSections = [...draftBundle.categories.sections];
    const fromIdx = currentSections.findIndex((s) => s.id === sourceId);
    const toIdx = currentSections.findIndex((s) => s.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const [moved] = currentSections.splice(fromIdx, 1);
    currentSections.splice(toIdx, 0, moved);

    setDraftBundle({
      ...draftBundle,
      categories: {
        ...draftBundle.categories,
        sections: currentSections,
      },
    });
  };

  const handleSectionDragEnd = () => {
    setDraggedSectionId(null);
    setDragOverSectionId(null);
  };

  const handleToggleSectionVisible = (index: number) => {
    setDraftBundle((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        categories: {
          ...prev.categories,
          sections: prev.categories.sections.map((s, i) =>
            i === index ? { ...s, visible: s.visible === false } : s
          ),
        },
      };
    });
  };

  const handleRenameSection = (index: number, newLabel: string) => {
    if (!newLabel.trim()) return;
    setDraftBundle((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        categories: {
          ...prev.categories,
          sections: prev.categories.sections.map((s, i) =>
            i === index ? { ...s, label: newLabel.trim() } : s
          ),
        },
      };
    });
  };

  const handleDeleteCategory = (sec: CategorySection) => {
    if (!draftBundle || sec.kind !== 'custom') return;
    if (
      !window.confirm(
        `Remove category "${sec.label}" and all of its items from draft?`
      )
    ) {
      return;
    }

    setDraftBundle((prev) => {
      if (!prev) return prev;
      const next = cloneBundle(prev);
      next.categories.sections = next.categories.sections.filter((s) => s.id !== sec.id);
      if (next.categories.itemOrders) {
        delete next.categories.itemOrders[`custom:${sec.id}`];
      }
      next.items.custom = (next.items.custom || []).filter((it) => it.category !== sec.id);
      return next;
    });

    if (activeCategoryKey === `custom:${sec.id}`) {
      setActiveCategoryKey('');
    }
    notify('ok', `Category "${sec.label}" removed from draft.`);
  };

  const canDragItems = !searchQuery.trim() && currentItems.length > 1 && !savingBundle;

  const handleItemDragStart = (e: DragEvent<HTMLLIElement>, itemId: string) => {
    if (!canDragItems) return;
    setDraggedItemId(itemId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', itemId);
  };

  const handleItemDragOver = (e: DragEvent<HTMLLIElement>, itemId: string) => {
    if (!canDragItems || !draggedItemId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverItemId !== itemId) {
      setDragOverItemId(itemId);
    }
  };

  const handleItemDrop = (e: DragEvent<HTMLLIElement>, targetId: string) => {
    e.preventDefault();
    const sourceId = draggedItemId;
    setDraggedItemId(null);
    setDragOverItemId(null);

    if (!draftBundle || !currentTabMeta || !sourceId || sourceId === targetId) return;

    const currentIds = currentItems.map((it) => it.id);
    const fromIdx = currentIds.indexOf(sourceId);
    const toIdx = currentIds.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const nextIds = [...currentIds];
    const [moved] = nextIds.splice(fromIdx, 1);
    nextIds.splice(toIdx, 0, moved);

    const nextCategories: CategoriesConfig = {
      ...draftBundle.categories,
      itemOrders: {
        ...(draftBundle.categories.itemOrders || {}),
        [currentTabMeta.key]: nextIds,
      },
    };

    setDraftBundle({ ...draftBundle, categories: nextCategories });
  };

  const handleItemDragEnd = () => {
    setDraggedItemId(null);
    setDragOverItemId(null);
  };

  const updateSiteDraft = (updater: (site: SiteConfig) => SiteConfig) => {
    setDraftBundle((prev) => (prev ? { ...prev, site: updater(prev.site) } : prev));
  };

  const handleAvatarFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !draftBundle) return;
    setAvatarCropFile(file);
  };

  const handleAvatarCropped = async (croppedDataUrl: string) => {
    if (!draftBundle) return;
    setAvatarCropFile(null);
    setUploadingAvatar(true);

    try {
      const uploaded = await apiFetch<{ src: string }>('/api/admin/upload', {
        method: 'POST',
        body: {
          dataBase64: croppedDataUrl,
        },
      });

      updateSiteDraft((site) => ({
        ...site,
        author: { ...site.author, avatar: uploaded.src },
      }));
      setAvatarPreviewUrl(croppedDataUrl);
      notify('ok', 'Profile photo updated in draft. Click "Save Changes" to publish.');
    } catch (err: any) {
      handleApiError(err, 'Failed to upload profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfileForm = async (e: FormEvent) => {
    e.preventDefault();
    await handlePublishDraft();
  };

  if (
    authLoading ||
    (status?.authenticated && status.storageConfigured && bundleLoading && !bundle)
  ) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading Dashboard...
      </div>
    );
  }

  if (!status?.authenticated) {
    return (
      <AuthGate
        pinConfigured={Boolean(status?.pinConfigured)}
        onSuccess={async () => {
          await refreshStatus();
        }}
      />
    );
  }

  if (!status.storageConfigured) {
    return (
      <div className="mx-auto w-full max-w-[46rem] lg:max-w-[54rem] px-4 sm:px-6 pb-20 pt-16 sm:pt-10">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-5 pr-0 sm:pr-12">
          <div className="flex items-center gap-3">
            <span className="text-lg font-semibold text-headings">Dashboard</span>
            <span className="inline-flex items-center rounded-full border border-border bg-muted-foreground/15 px-2.5 py-0.5 text-[11px] font-medium text-headings">
              Setup Required
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-xs font-medium text-headings transition-colors hover:bg-muted-foreground/20"
            >
              View Website
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-full border border-border px-3.5 py-1.5 text-xs text-muted-foreground transition-colors hover:text-headings cursor-pointer"
            >
              <LogOut className="h-3 w-3" />
              Sign Out
            </button>
          </div>
        </header>

        <div className="rounded-2xl border border-border p-5 sm:p-6 space-y-3">
          <h1 className="text-base font-semibold text-headings">Connect Vercel Blob Storage</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Your password login works, and you only need to connect a Vercel Blob store to this
            project so live edits are persisted automatically (<code>BLOB_READ_WRITE_TOKEN</code>).
          </p>
          <p className="text-xs text-muted-foreground">
            Open Vercel Project &rarr; Storage &rarr; Create/Connect Blob Store, then redeploy.
          </p>
        </div>
      </div>
    );
  }

  const currentAvatarDisplay =
    avatarPreviewUrl || siteDraft?.author.avatar || DEFAULT_AVATAR_PATH;

  return (
    <div
      className={`mx-auto w-full px-4 sm:px-6 pb-28 sm:pb-32 pt-16 sm:pt-10 transition-[max-width] duration-200 ${
        showDesktopPreview
          ? 'max-w-[54rem] xl:max-w-[84rem] 2xl:max-w-[92rem]'
          : 'max-w-[46rem] lg:max-w-[54rem]'
      }`}
    >
      {/* Fixed Top-Center Toast Notification */}
      {toast && (
        <div
          className="pointer-events-none fixed inset-x-0 top-16 sm:top-5 z-[55] flex justify-center px-4"
          role="status"
          aria-live="polite"
        >
          <div
            className={`pointer-events-auto animate-toast-in flex max-w-[calc(100vw-2rem)] sm:max-w-md items-center gap-2.5 rounded-2xl sm:rounded-full border px-4 py-2.5 text-sm shadow-lg backdrop-blur-md ${
              toast.type === 'ok'
                ? 'border-border bg-background/95 text-headings'
                : 'border-red-500/40 bg-background/95 text-red-500'
            }`}
          >
            {toast.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
            )}
            <span className="min-w-0 [overflow-wrap:anywhere]">{toast.text}</span>
          </div>
        </div>
      )}

      {/* Top Bar */}
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-5 pr-0 sm:pr-12">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-lg font-semibold text-headings">Dashboard</span>
          <span className="inline-flex items-center rounded-full border border-border/80 bg-muted-foreground/10 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-muted-foreground">
            {status.storageMode === 'local' ? 'Local' : 'Live'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDesktopPreview((v) => !v)}
            className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-xs font-medium text-headings transition-colors hover:bg-muted-foreground/20 cursor-pointer"
          >
            {showDesktopPreview ? (
              <>
                <PanelRightClose className="h-3.5 w-3.5" />
                <span>Hide Preview</span>
              </>
            ) : (
              <>
                <PanelRightOpen className="h-3.5 w-3.5" />
                <span>Show Preview</span>
              </>
            )}
          </button>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-xs font-medium text-headings transition-colors hover:bg-muted-foreground/20"
          >
            View Website
            <ExternalLink className="h-3 w-3" />
          </a>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-full border border-border px-3.5 py-1.5 text-xs text-muted-foreground transition-colors hover:text-headings cursor-pointer"
          >
            <LogOut className="h-3 w-3" />
            Sign Out
          </button>
        </div>
      </header>

      {/* Navigation Row: Main Pill Tabs + Mobile/Tablet Preview Switcher */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav className="flex w-full sm:w-max max-w-full flex-wrap items-center gap-1 rounded-2xl sm:rounded-full border border-border bg-muted-foreground/20 p-1">
          {(
            [
              { id: 'content', label: 'Content' },
              { id: 'categories', label: 'Categories & Order' },
              { id: 'profile', label: 'Profile & About' },
            ] as { id: DashboardTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setEditingItem(undefined);
                setActiveNewItemDraft(null);
                setMobilePane('editor');
              }}
              className={`flex-1 sm:flex-initial rounded-full px-3.5 sm:px-4 py-1.5 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-muted-foreground/35 text-headings'
                  : 'text-foreground hover:text-headings'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Mobile & Tablet (< xl) Editor / Live Preview Toggle */}
        <div className="flex xl:hidden w-full sm:w-max items-center gap-1 rounded-full border border-border bg-muted-foreground/15 p-1">
          <button
            type="button"
            onClick={() => setMobilePane('editor')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mobilePane === 'editor'
                ? 'bg-headings text-background'
                : 'text-foreground hover:text-headings'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Editor</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('preview')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              mobilePane === 'preview'
                ? 'bg-headings text-background'
                : 'text-foreground hover:text-headings'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Live Preview</span>
          </button>
        </div>
      </div>

      {/* Responsive Split-Screen Container (Editor Left, Sticky Live Preview Right on xl+) */}
      <div
        className={
          showDesktopPreview
            ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(380px,45%)] xl:gap-8 xl:items-start'
            : ''
        }
      >
        {/* LEFT COLUMN: DASHBOARD EDITOR */}
        <div className={`${mobilePane === 'preview' ? 'hidden xl:block' : 'block'} min-w-0`}>
          {/* TAB 1: CONTENT */}
          {tab === 'content' && bundle && (
            <section className="flex flex-col gap-6 min-w-0">
              <div className="flex flex-wrap gap-2 min-w-0">
                {categoryTabs.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      setActiveCategoryKey(cat.key);
                      setEditingItem(undefined);
                      setActiveNewItemDraft(null);
                      setSearchQuery('');
                      setPreviewPage(cat.collection === 'posts' ? 'writing' : 'home');
                    }}
                    className={`inline-flex max-w-full min-w-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                      currentTabMeta?.key === cat.key
                        ? 'border-headings bg-headings text-background'
                        : 'border-border text-foreground hover:border-headings/50 hover:text-headings'
                    }`}
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">{cat.label}</span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] ${
                        currentTabMeta?.key === cat.key
                          ? 'bg-background/20 text-background'
                          : 'bg-muted-foreground/20 text-muted-foreground'
                      }`}
                    >
                      {cat.count}
                    </span>
                  </button>
                ))}
              </div>

              {editingItem !== undefined && currentTabMeta ? (
                <ItemEditor
                  ref={itemEditorRef}
                  key={
                    editingItem
                      ? `${editingItem.collection}:${editingItem.id}`
                      : `new:${currentTabMeta.key}`
                  }
                  collection={currentTabMeta.collection}
                  customCategoryId={currentTabMeta.customId}
                  customLayout={currentTabMeta.layout}
                  categorySection={currentTabMeta.section}
                  initialItem={editingItem}
                  submitLabel="Apply to Draft"
                  onLiveChange={setActiveNewItemDraft}
                  onCancel={() => {
                    setEditingItem(undefined);
                    setActiveNewItemDraft(null);
                  }}
                  onSave={handleApplyItemToDraft}
                />
              ) : (
                <>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative flex-1 min-w-0">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        value={searchQuery}
                        maxLength={FIELD_LIMITS.searchQuery}
                        onChange={(e) =>
                          setSearchQuery(e.target.value.slice(0, FIELD_LIMITS.searchQuery))
                        }
                        placeholder={`Search in ${currentTabMeta?.label || ''}...`}
                        aria-label={`Search in ${currentTabMeta?.label || 'items'}`}
                        className="w-full rounded-full border border-border bg-transparent py-2 pl-10 pr-16 text-sm text-headings placeholder:text-muted-foreground focus:border-headings focus:outline-none"
                      />
                      <CharCounter
                        current={searchQuery.length}
                        max={FIELD_LIMITS.searchQuery}
                        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(null);
                        setPreviewPage(currentTabMeta?.collection === 'posts' ? 'writing' : 'home');
                      }}
                      className="inline-flex max-w-full shrink-0 items-center justify-center gap-1.5 rounded-full bg-headings px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 cursor-pointer [overflow-wrap:anywhere]"
                    >
                      <Plus className="h-4 w-4 shrink-0" />
                      <span>Add {currentTabMeta?.label}</span>
                    </button>
                  </div>

                  {currentItems.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
                      No items in <strong>{currentTabMeta?.label}</strong> yet. Click the Add button
                      above to get started.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {canDragItems && (
                        <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                          <GripVertical className="h-3.5 w-3.5" />
                          <span>Drag items up or down to reorder them on the website.</span>
                        </p>
                      )}
                      <ul className="flex flex-col divide-y divide-border/70 rounded-2xl border border-border overflow-hidden">
                        {currentItems.map((item) => {
                          const fm = item.frontmatter;
                          const primaryTitle = fm.title || fm.name || item.id;
                          const resolvedSchema = currentTabMeta?.section
                            ? getResolvedCategorySchema(currentTabMeta.section)
                            : null;
                          const customLeftField = resolvedSchema?.fields.find(
                            (f) => f.placement === 'left'
                          );
                          const customLeftVal = customLeftField
                            ? readEntryFieldValue(fm, customLeftField.key)
                            : undefined;
                          const leftMeta =
                            customLeftVal ||
                            fm.label ||
                            formatSinglePeriod(fm.year) ||
                            fm.issueDate ||
                            fm.skillGroup ||
                            fm.meta ||
                            formatPeriodRange(fm.from, fm.to) ||
                            (fm.date ? String(fm.date).slice(0, 10) : '');
                          const customInlineVals = resolvedSchema
                            ? resolvedSchema.fields
                                .filter((f) => f.placement === 'inline' || f.placement === 'body')
                                .map((f) => readEntryFieldValue(fm, f.key))
                                .filter((v) => v !== undefined && v !== '')
                                .map((v) => (Array.isArray(v) ? v.join(', ') : String(v)))
                            : [];
                          const sub =
                            customInlineVals.length > 0
                              ? customInlineVals.join(' · ')
                              : [
                                  fm.event || fm.company || fm.issuer || fm.role || fm.subtitle,
                                  fm.location,
                                ]
                                  .filter(Boolean)
                                  .join(', ');
                          const customSliderField = resolvedSchema?.fields.find(
                            (f) => f.type === 'slider' || f.placement === 'bar'
                          );
                          const sliderValRaw = customSliderField
                            ? readEntryFieldValue(fm, customSliderField.key)
                            : fm.proficiency;
                          const sliderPercent =
                            typeof sliderValRaw === 'number'
                              ? sliderValRaw
                              : typeof fm.proficiency === 'number'
                              ? fm.proficiency
                              : undefined;
                          const imgCount = Array.isArray(fm.images) ? fm.images.length : 0;
                          const linkCount = Array.isArray(fm.links)
                            ? fm.links.length
                            : fm.url && item.collection !== 'links'
                            ? 1
                            : 0;
                          const isDragging = draggedItemId === item.id;
                          const isDragOver =
                            dragOverItemId === item.id && draggedItemId !== item.id;

                          return (
                            <li
                              key={`${item.collection}:${item.id}`}
                              draggable={canDragItems}
                              onDragStart={(e) => handleItemDragStart(e, item.id)}
                              onDragOver={(e) => handleItemDragOver(e, item.id)}
                              onDragLeave={() => {
                                if (dragOverItemId === item.id) setDragOverItemId(null);
                              }}
                              onDrop={(e) => handleItemDrop(e, item.id)}
                              onDragEnd={handleItemDragEnd}
                              className={`flex flex-col justify-between gap-3 p-4 transition-colors sm:flex-row sm:items-center ${
                                canDragItems ? 'cursor-grab active:cursor-grabbing' : ''
                              } ${isDragging ? 'opacity-45' : ''} ${
                                isDragOver
                                  ? 'bg-muted-foreground/15 ring-1 ring-inset ring-headings/40'
                                  : ''
                              }`}
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
                                {canDragItems && (
                                  <span
                                    className="mt-0.5 sm:mt-0 shrink-0 text-muted-foreground/70 hover:text-headings"
                                    aria-hidden="true"
                                  >
                                    <GripVertical className="h-4 w-4" />
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    {leftMeta && (
                                      <span className="max-w-full text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                        {leftMeta}
                                      </span>
                                    )}
                                    <span className="min-w-0 max-w-full font-medium text-headings [overflow-wrap:anywhere]">
                                      {primaryTitle}
                                    </span>
                                    {typeof sliderPercent === 'number' && (
                                      <span className="rounded-full bg-muted-foreground/20 px-2 py-0.5 text-[11px] text-headings tabular-nums shrink-0">
                                        {sliderPercent}%
                                      </span>
                                    )}
                                    {imgCount > 0 && (
                                      <span className="rounded-full bg-muted-foreground/20 px-2 py-0.5 text-[11px] text-muted-foreground shrink-0">
                                        {imgCount} {imgCount === 1 ? 'photo' : 'photos'}
                                      </span>
                                    )}
                                    {linkCount > 0 && (
                                      <span className="rounded-full bg-muted-foreground/20 px-2 py-0.5 text-[11px] text-muted-foreground shrink-0">
                                        {linkCount} {linkCount === 1 ? 'link' : 'links'}
                                      </span>
                                    )}
                                  </div>
                                  {sub && (
                                    <p className="mt-0.5 text-xs text-foreground [overflow-wrap:anywhere] line-clamp-2">
                                      {sub}
                                    </p>
                                  )}
                                  {fm.url && item.collection === 'links' && (
                                    <p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere] line-clamp-1">
                                      {fm.url}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingItem(item);
                                    setPreviewPage(item.collection === 'posts' ? 'writing' : 'home');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-headings transition-colors hover:bg-muted-foreground/20 cursor-pointer"
                                >
                                  <Pencil className="h-3 w-3" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDuplicateItem(item)}
                                  className="inline-flex items-center justify-center rounded-full border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted-foreground/20 hover:text-headings cursor-pointer"
                                  aria-label="Duplicate item"
                                  title="Duplicate"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(item)}
                                  className="inline-flex items-center justify-center rounded-full border border-border p-1.5 text-muted-foreground transition-colors hover:border-red-500/40 hover:text-red-500 cursor-pointer"
                                  aria-label="Delete item"
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* TAB 2: CATEGORIES & ORDER */}
          {tab === 'categories' && bundle && (
            <section className="flex flex-col gap-8 min-w-0">
              <div className="rounded-2xl border border-border p-5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowAddCategory((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div>
                    <h2 className="text-base font-semibold text-headings">Add New Category</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Build a custom category with your own fields, input types, and website
                      display.
                    </p>
                  </div>
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground hover:text-headings">
                    {showAddCategory ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </button>

                {showAddCategory && (
                  <div className="mt-5 border-t border-border/60 pt-5">
                    <CategoryConfigurator
                      mode="create"
                      existingIds={bundle.categories.sections.map((s) => s.id)}
                      saving={savingBundle}
                      onSubmit={handleCreateCategory}
                    />
                  </div>
                )}
              </div>

              {/* Homepage Sections: Drag-and-drop only, NO Up/Down arrows, NO Built-in/Custom pills */}
              <div className="flex flex-col gap-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-headings">Homepage Sections</h2>
                </div>
                {bundle.categories.sections.length > 1 && (
                  <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                    <GripVertical className="h-3.5 w-3.5" />
                    <span>Drag sections up or down to reorder them on the website.</span>
                  </p>
                )}
                <ul
                  data-testid="homepage-sections-list"
                  className="flex flex-col divide-y divide-border/70 rounded-2xl border border-border overflow-hidden"
                >
                  {bundle.categories.sections.map((sec, idx) => {
                    const isDragging = draggedSectionId === sec.id;
                    const isDragOver =
                      dragOverSectionId === sec.id && draggedSectionId !== sec.id;
                    const currentDraftLen =
                      editingSectionDraft?.id === sec.id
                        ? editingSectionDraft.value.length
                        : sec.label.length;

                    return (
                      <li
                        key={sec.id}
                        draggable={canDragSections}
                        onDragStart={(e) => handleSectionDragStart(e, sec.id)}
                        onDragOver={(e) => handleSectionDragOver(e, sec.id)}
                        onDragLeave={() => {
                          if (dragOverSectionId === sec.id) setDragOverSectionId(null);
                        }}
                        onDrop={(e) => handleSectionDrop(e, sec.id)}
                        onDragEnd={handleSectionDragEnd}
                        className={`flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3 p-4 transition-colors ${
                          canDragSections ? 'cursor-grab active:cursor-grabbing' : ''
                        } ${isDragging ? 'opacity-45' : ''} ${
                          isDragOver
                            ? 'bg-muted-foreground/15 ring-1 ring-inset ring-headings/40'
                            : ''
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {bundle.categories.sections.length > 1 && (
                            <span
                              className="shrink-0 text-muted-foreground/70 hover:text-headings"
                              aria-hidden="true"
                            >
                              <GripVertical className="h-4 w-4" />
                            </span>
                          )}
                          <input
                            key={sec.id}
                            type="text"
                            value={
                              editingSectionDraft?.id === sec.id
                                ? editingSectionDraft.value
                                : sec.label
                            }
                            maxLength={FIELD_LIMITS.categoryName}
                            aria-label={`Section name for ${sec.id}`}
                            onFocus={() =>
                              setEditingSectionDraft({
                                id: sec.id,
                                value: sec.label,
                                initialValue: sec.label,
                              })
                            }
                            onChange={(e) => {
                              const nextVal = e.currentTarget.value.slice(
                                0,
                                FIELD_LIMITS.categoryName
                              );
                              setEditingSectionDraft((prev) => ({
                                id: sec.id,
                                value: nextVal,
                                initialValue:
                                  prev?.id === sec.id ? prev.initialValue : sec.label,
                              }));
                              if (nextVal.trim()) {
                                handleRenameSection(idx, nextVal);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              } else if (e.key === 'Escape') {
                                if (editingSectionDraft?.id === sec.id) {
                                  handleRenameSection(idx, editingSectionDraft.initialValue);
                                }
                                setEditingSectionDraft(null);
                                e.currentTarget.blur();
                              }
                            }}
                            onBlur={(e) => {
                              const trimmed = e.target.value
                                .trim()
                                .slice(0, FIELD_LIMITS.categoryName);
                              if (!trimmed && editingSectionDraft?.id === sec.id) {
                                handleRenameSection(idx, editingSectionDraft.initialValue);
                              } else if (trimmed && trimmed !== sec.label) {
                                handleRenameSection(idx, trimmed);
                              }
                              setEditingSectionDraft((prev) =>
                                prev?.id === sec.id ? null : prev
                              );
                            }}
                            className="min-w-0 w-full sm:w-auto sm:min-w-[140px] sm:max-w-[260px] flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-headings hover:border-border focus:border-headings focus:outline-none cursor-text"
                          />
                          <CharCounter current={currentDraftLen} max={FIELD_LIMITS.categoryName} />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {sec.kind === 'custom' && (
                            <button
                              type="button"
                              disabled={savingBundle}
                              onClick={() => setConfiguringSection(sec)}
                              className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs text-headings hover:bg-muted-foreground/20 cursor-pointer"
                              title="Configure custom fields & layout"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              <span>Configure</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={savingBundle}
                            onClick={() => handleToggleSectionVisible(idx)}
                            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs text-headings hover:bg-muted-foreground/20 cursor-pointer"
                          >
                            {sec.visible === false ? (
                              <>
                                <EyeOff className="h-3 w-3 text-muted-foreground" />
                                <span>Hidden</span>
                              </>
                            ) : (
                              <>
                                <Eye className="h-3 w-3" />
                                <span>Visible</span>
                              </>
                            )}
                          </button>
                          {sec.kind === 'custom' && (
                            <button
                              type="button"
                              disabled={savingBundle}
                              onClick={() => handleDeleteCategory(sec)}
                              className="rounded-full border border-border p-1.5 text-muted-foreground hover:border-red-500/40 hover:text-red-500 cursor-pointer"
                              aria-label="Delete category"
                              title="Delete category"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {configuringSection && (
                <div
                  className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-2 sm:p-4 backdrop-blur-sm overflow-y-auto"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Configure ${configuringSection.label}`}
                >
                  <div className="my-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-background p-4 sm:p-6 shadow-xl">
                    <div className="mb-4 flex items-start justify-between gap-3 border-b border-border/60 pb-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-semibold text-headings [overflow-wrap:anywhere]">
                          Configure Category: {configuringSection.label}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Customize fields, input types, and how items appear on your homepage.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfiguringSection(null)}
                        className="shrink-0 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted-foreground/20 hover:text-headings cursor-pointer"
                        aria-label="Close"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <CategoryConfigurator
                      key={configuringSection.id}
                      mode="edit"
                      existingIds={bundle.categories.sections.map((s) => s.id)}
                      initialSection={configuringSection}
                      saving={savingBundle}
                      onCancel={() => setConfiguringSection(null)}
                      onSubmit={handleUpdateCustomCategory}
                    />
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: PROFILE & ABOUT */}
          {tab === 'profile' && siteDraft && (
            <form onSubmit={handleSaveProfileForm} className="flex flex-col gap-6 min-w-0">
              <div className="rounded-2xl border border-border p-4 sm:p-5 min-w-0">
                <h2 className="mb-4 text-base font-semibold text-headings">
                  Profile Photo &amp; Identity
                </h2>

                <div className="mb-6 flex flex-wrap items-center gap-4 border-b border-border/60 pb-5 min-w-0">
                  <img
                    key={currentAvatarDisplay}
                    src={currentAvatarDisplay}
                    alt={siteDraft.author.name}
                    className="h-20 w-20 shrink-0 rounded-full border border-border object-cover bg-muted-foreground/15"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (img.dataset.fallbackApplied) return;
                      img.dataset.fallbackApplied = '1';
                      img.src = DEFAULT_AVATAR_PATH;
                    }}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-xs font-medium text-headings transition-colors hover:bg-muted-foreground/20 cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{uploadingAvatar ? 'Uploading...' : 'Change Profile Photo'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/avif"
                          disabled={uploadingAvatar}
                          onChange={handleAvatarFileSelect}
                          className="hidden"
                        />
                      </label>
                      {siteDraft.author.avatar && siteDraft.author.avatar !== DEFAULT_AVATAR_PATH && (
                        <button
                          type="button"
                          onClick={() => {
                            updateSiteDraft((site) => ({
                              ...site,
                              author: { ...site.author, avatar: DEFAULT_AVATAR_PATH },
                            }));
                            setAvatarPreviewUrl(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-headings cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset Default
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Drag and zoom to adjust your photo framing before saving (400&times;400px).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5 text-sm min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="profile-author-name" className="font-medium text-headings">
                        Full Name
                      </label>
                      <CharCounter
                        current={siteDraft.author.name.length}
                        max={FIELD_LIMITS.authorName}
                      />
                    </div>
                    <input
                      id="profile-author-name"
                      type="text"
                      value={siteDraft.author.name}
                      maxLength={FIELD_LIMITS.authorName}
                      onChange={(e) =>
                        updateSiteDraft((site) => ({
                          ...site,
                          author: {
                            ...site.author,
                            name: e.target.value.slice(0, FIELD_LIMITS.authorName),
                          },
                        }))
                      }
                      required
                      className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5 text-sm min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="profile-author-headline"
                        className="font-medium text-headings"
                      >
                        Headline
                      </label>
                      <CharCounter
                        current={siteDraft.author.headline.length}
                        max={FIELD_LIMITS.authorHeadline}
                      />
                    </div>
                    <input
                      id="profile-author-headline"
                      type="text"
                      value={siteDraft.author.headline}
                      maxLength={FIELD_LIMITS.authorHeadline}
                      onChange={(e) =>
                        updateSiteDraft((site) => ({
                          ...site,
                          author: {
                            ...site.author,
                            headline: e.target.value.slice(0, FIELD_LIMITS.authorHeadline),
                          },
                        }))
                      }
                      required
                      className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5 text-sm min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="profile-author-location"
                        className="font-medium text-headings"
                      >
                        Location
                      </label>
                      <CharCounter
                        current={siteDraft.author.location.length}
                        max={FIELD_LIMITS.authorLocation}
                      />
                    </div>
                    <input
                      id="profile-author-location"
                      type="text"
                      value={siteDraft.author.location}
                      maxLength={FIELD_LIMITS.authorLocation}
                      onChange={(e) =>
                        updateSiteDraft((site) => ({
                          ...site,
                          author: {
                            ...site.author,
                            location: e.target.value.slice(0, FIELD_LIMITS.authorLocation),
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5 text-sm min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="profile-author-pronouns"
                        className="font-medium text-headings"
                      >
                        Pronouns
                      </label>
                      <CharCounter
                        current={siteDraft.author.pronouns.length}
                        max={FIELD_LIMITS.authorPronouns}
                      />
                    </div>
                    <input
                      id="profile-author-pronouns"
                      type="text"
                      value={siteDraft.author.pronouns}
                      maxLength={FIELD_LIMITS.authorPronouns}
                      onChange={(e) =>
                        updateSiteDraft((site) => ({
                          ...site,
                          author: {
                            ...site.author,
                            pronouns: e.target.value.slice(0, FIELD_LIMITS.authorPronouns),
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5 text-sm sm:col-span-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="profile-seo-description"
                        className="font-medium text-headings"
                      >
                        Meta Description (SEO)
                      </label>
                      <CharCounter
                        current={siteDraft.seo.description.length}
                        max={FIELD_LIMITS.seoDescription}
                      />
                    </div>
                    <input
                      id="profile-seo-description"
                      type="text"
                      value={siteDraft.seo.description}
                      maxLength={FIELD_LIMITS.seoDescription}
                      onChange={(e) =>
                        updateSiteDraft((site) => ({
                          ...site,
                          seo: {
                            ...site.seo,
                            description: e.target.value.slice(0, FIELD_LIMITS.seoDescription),
                          },
                        }))
                      }
                      required
                      className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2 text-headings focus:border-headings focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border p-4 sm:p-5 min-w-0">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-semibold text-headings">About Section</h2>
                    <CharCounter current={aboutBodyDraft.length} max={FIELD_LIMITS.aboutBody} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setAboutPreview((v) => !v)}
                    className="rounded-full border border-border px-3 py-1 text-xs text-headings hover:bg-muted-foreground/20 cursor-pointer"
                  >
                    {aboutPreview ? 'Back to Edit' : 'Preview'}
                  </button>
                </div>
                {aboutPreview ? (
                  <div className="min-h-[140px] rounded-xl border border-border p-4 text-sm text-foreground min-w-0">
                    {aboutBodyDraft.trim() ? (
                      <SafeMarkdown
                        content={aboutBodyDraft}
                        className="prose dark:prose-invert prose-sm max-w-none"
                      />
                    ) : (
                      <p className="text-muted-foreground">No bio written yet...</p>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={6}
                    value={aboutBodyDraft}
                    maxLength={FIELD_LIMITS.aboutBody}
                    onChange={(e) =>
                      setDraftBundle((prev) =>
                        prev
                          ? {
                              ...prev,
                              about: {
                                ...prev.about,
                                body: e.target.value.slice(0, FIELD_LIMITS.aboutBody),
                              },
                            }
                          : prev
                      )
                    }
                    aria-label="About Section Markdown"
                    placeholder="Write a short introduction about yourself in Markdown..."
                    className="w-full rounded-xl border border-border bg-transparent px-3.5 py-2.5 text-sm text-headings leading-relaxed focus:border-headings focus:outline-none"
                  />
                )}
              </div>
            </form>
          )}
        </div>

        {/* RIGHT COLUMN (xl+) / TOGGLED PANE (< xl): REAL-TIME LIVE PREVIEW */}
        {effectivePreviewBundle && (
          <div
            className={`${
              mobilePane === 'preview'
                ? 'block'
                : showDesktopPreview
                ? 'hidden xl:block'
                : 'hidden'
            } min-w-0`}
          >
            <LivePreviewPanel
              bundle={effectivePreviewBundle}
              hasUnsavedChanges={hasAnyUnsavedWork}
              activePage={previewPage}
              onChangePage={setPreviewPage}
              draftPreviewItemId={activeNewItemDraft?.id ?? null}
              hiddenSectionLabel={hiddenActiveSection?.label ?? null}
              onShowHiddenSection={
                hiddenActiveSection
                  ? () => handleToggleSectionVisible(hiddenActiveSection.index)
                  : undefined
              }
            />
          </div>
        )}
      </div>

      {/* Floating Sticky Minimalist Save Changes Pill Bar (Bottom-Center) */}
      <div
        data-testid="draft-save-bar"
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-max max-w-[calc(100vw-1rem)]"
      >
        <div className="flex max-w-full items-center gap-2 sm:gap-3 rounded-full border border-white/10 bg-neutral-950/85 px-2.5 py-1.5 sm:px-4 sm:py-2 text-neutral-100 shadow-[0_12px_36px_-8px_rgba(0,0,0,0.55)] backdrop-blur-md transition-all">
          <div className="flex items-center pl-1.5 sm:pl-2 min-w-0">
            <span
              className={`whitespace-nowrap text-[11px] sm:text-xs ${
                hasAnyUnsavedWork ? 'font-medium text-neutral-100' : 'font-normal text-neutral-400'
              }`}
            >
              {hasAnyUnsavedWork ? (
                <>
                  <span className="hidden min-[360px]:inline">Unsaved changes</span>
                  <span className="min-[360px]:hidden" aria-hidden="true">
                    Unsaved
                  </span>
                </>
              ) : (
                'Saved'
              )}
            </span>
          </div>

          <span className="hidden sm:block h-4 w-px bg-white/10" aria-hidden="true" />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {hasAnyUnsavedWork && (
              <button
                type="button"
                disabled={savingBundle}
                onClick={handleDiscardDraft}
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium text-neutral-200 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="hidden min-[380px]:inline-block h-3 w-3 shrink-0" />
                <span>Discard</span>
              </button>
            )}

            <button
              type="button"
              disabled={!hasAnyUnsavedWork || savingBundle || uploadingAvatar}
              onClick={() => void handlePublishDraft()}
              className={`inline-flex items-center gap-1.5 rounded-full border border-transparent px-3 sm:px-4 py-1.5 text-[11px] sm:text-xs font-medium transition-all whitespace-nowrap ${
                hasAnyUnsavedWork && !savingBundle && !uploadingAvatar
                  ? 'bg-white text-neutral-950 hover:bg-neutral-200 shadow-sm cursor-pointer'
                  : 'bg-white/10 text-neutral-400 cursor-not-allowed opacity-70'
              }`}
            >
              <Save className="hidden min-[380px]:inline-block h-3 w-3 shrink-0" />
              <span>{savingBundle ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </div>
      </div>

      {avatarCropFile && (
        <AvatarCropModal
          file={avatarCropFile}
          onCancel={() => setAvatarCropFile(null)}
          onConfirm={(dataUrl) => handleAvatarCropped(dataUrl)}
        />
      )}
    </div>
  );
}
